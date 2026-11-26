const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const ROOT = require('./config').current().videoRoot;
const TYPES = {'Films':'film','Séries':'serie','Dessins Animés':'dessin-anime','Documentaires':'documentaire'};
const EXT = new Set(['.mp4','.mkv','.avi','.mov','.m4v','.wmv','.webm','.mpg','.mpeg','.ts','.flv']);
const clean = s => String(s || '').replace(/\.[^.]+$/,'').replace(/[._]+/g,' ').replace(/\s+/g,' ').trim();
const cleanCategory = s => s.replace(/^\[|\]$/g,'').replace(/[-_]/g,' ').trim();
function installVideoModule(app, dataDir, opts = {}) {
 const isAdminName = opts.isAdminProfile;
 const db = new Database(path.join(dataDir,'videos.sqlite'));
 db.pragma('journal_mode = WAL');
 db.exec(`CREATE TABLE IF NOT EXISTS videos (id TEXT PRIMARY KEY, title TEXT NOT NULL, type TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Non classé', relative_path TEXT NOT NULL, filename TEXT NOT NULL, extension TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, modified_at TEXT, last_seen TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP); CREATE INDEX IF NOT EXISTS video_type_cat ON videos(type,category); CREATE TABLE IF NOT EXISTS video_ratings (profile TEXT NOT NULL, video_id TEXT NOT NULL, rating INTEGER NOT NULL DEFAULT 0, watched INTEGER NOT NULL DEFAULT 0, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(profile,video_id));`);
 // Additive migration: keep all existing videos and ratings intact.
 const columns=new Set(db.prepare('PRAGMA table_info(videos)').all().map(x=>x.name));
 for(const [name,sql] of Object.entries({series_name:"TEXT NOT NULL DEFAULT ''",season:'INTEGER',episode:'INTEGER',series_index:'INTEGER',manual_edit:'INTEGER NOT NULL DEFAULT 0'}))if(!columns.has(name))db.exec(`ALTER TABLE videos ADD COLUMN ${name} ${sql}`);
 db.exec("CREATE TABLE IF NOT EXISTS video_visibility (video_id TEXT PRIMARY KEY, hidden INTEGER NOT NULL DEFAULT 0)");
 const normalized=s=>String(s||'').replace(/[._]+/g,' ').replace(/\s+/g,' ').trim();
 // Catégories personnalisables par type, indépendantes du contenu du disque.
 db.exec(`CREATE TABLE IF NOT EXISTS video_categories (type TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(type,name));`);
 const presets={'film':['Action','Aventure','Comédie','Drame','Fantastique','Science-fiction','Thriller','Autres'],'serie':['Action','Comédie','Drame','Fantastique','Policier','Science-fiction','Autres'],'dessin-anime':['Classiques','Philosophiques','Manga','Romantiques','Aventures'],'documentaire':['Société','Économie','Médicale','Ésotérique','Autres']};
 const seedCat=db.prepare('INSERT OR IGNORE INTO video_categories(type,name) VALUES (?,?)');
 for(const [type,names] of Object.entries(presets))for(const name of names)seedCat.run(type,name);
 const admin=req=>req.actor?.role==='admin';
 const media=require('./file-safety');
 const classes=['tout_public','12+','16+','18+','non_classifie'];
 function visible(row,req) {
  if (!row) return false;
  if (admin(req)) return true;
  if (row.hidden) return false;
  if (req.actor.role==='adult') return true;
  if (row.classification==='tout_public') return true;
  const bound={'12+':12,'16+':16}[row.classification];
  if (!bound || !req.grants['video_'+bound]) return false;
  const date=opts.accountFor(req.actor.legacy_key)?.birth_date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return false;
  const today=new Date().toISOString().slice(0,10);
  const age=Number(today.slice(0,4))-Number(date.slice(0,4))-Number(today.slice(5)<date.slice(5));
  return age>=bound;
 }
 const select=`SELECT v.*,COALESCE(h.hidden,0) AS hidden FROM videos v LEFT JOIN video_visibility h ON h.video_id=v.id`;
 const byId=id=>db.prepare(select+' WHERE v.id=?').get(id);
 const visibleRows=req=>db.prepare(select+' ORDER BY v.title COLLATE NOCASE').all().filter(row=>visible(row,req));
 function publicVideo(row) {
  const {relative_path,poster_file,poster_source,poster_checked_at,...safe}=row;
  return {...safe,poster_file:Boolean(poster_file)};
 }
 app.post('/api/videos/visibility',(req,res)=>{
  if(!admin(req))return res.status(403).json({error:'Administrateur uniquement'});
  const ids=Array.isArray(req.body.ids)?[...new Set(req.body.ids.filter(x=>typeof x==='string'))].slice(0,2000):[];
  if(!ids.length||typeof req.body.hidden!=='boolean')return res.status(400).json({error:'Sélection invalide'});
  const stmt=db.prepare('INSERT INTO video_visibility(video_id,hidden) SELECT id,? FROM videos WHERE id=? ON CONFLICT(video_id) DO UPDATE SET hidden=excluded.hidden');
  const changed=db.transaction(()=>ids.reduce((n,id)=>n+stmt.run(req.body.hidden?1:0,id).changes,0))();
  res.json({ok:true,changed});
 });
 app.get('/api/videos/categories',(req,res)=>{
  const items=admin(req)?db.prepare('SELECT type,name FROM video_categories ORDER BY type,name COLLATE NOCASE').all():
   [...new Map(visibleRows(req).map(row=>[JSON.stringify([row.type,row.category]),{type:row.type,name:row.category}])).values()];
  res.json({items});
 });
 app.post('/api/videos/categories',(req,res)=>{
  if(!admin(req))return res.status(403).json({error:'Administrateur uniquement'});
  const action=String(req.body.action||'add'),type=String(req.body.type||''),name=String(req.body.name||'').trim().slice(0,100),newName=String(req.body.newName||'').trim().slice(0,100);
  if(!Object.values(TYPES).includes(type)||!name||name==='Non classé')return res.status(400).json({error:'Catégorie ou type invalide'});
  try{
   if(action==='add')db.prepare('INSERT OR IGNORE INTO video_categories(type,name) VALUES (?,?)').run(type,name);
   else if(action==='rename'&&newName){db.transaction(()=>{db.prepare('INSERT OR IGNORE INTO video_categories(type,name) VALUES (?,?)').run(type,newName);db.prepare('UPDATE videos SET category=?,manual_edit=1 WHERE type=? AND category=?').run(newName,type,name);db.prepare('DELETE FROM video_categories WHERE type=? AND name=?').run(type,name)})();}
   else if(action==='delete'){db.transaction(()=>{db.prepare("UPDATE videos SET category='Non classé',manual_edit=1 WHERE type=? AND category=?").run(type,name);db.prepare('DELETE FROM video_categories WHERE type=? AND name=?').run(type,name)})();}
   else return res.status(400).json({error:'Action invalide'});
   res.json({ok:true});
  }catch(e){require('./http-errors').send(res,e)}
 });
 // Édition d'une collection entière : les épisodes sont mis à jour ensemble.
 app.post('/api/videos/collection-edit',(req,res)=>{
  if(!admin(req))return res.status(403).json({error:'Administrateur uniquement'});
  const ids=Array.isArray(req.body.ids)?[...new Set(req.body.ids.filter(x=>typeof x==='string'))].slice(0,2000):[];
  const type=String(req.body.type||''),category=String(req.body.category||'Non classé').trim().slice(0,100)||'Non classé',series_name=String(req.body.series_name||'').trim().slice(0,200);
  if(!ids.length||!Object.values(TYPES).includes(type)||!series_name)return res.status(400).json({error:'Collection, type ou nom manquant'});
  const stmt=db.prepare('UPDATE videos SET type=?,category=?,series_name=?,manual_edit=1 WHERE id=?');
  const changed=db.transaction(()=>ids.reduce((n,id)=>n+stmt.run(type,category,series_name,id).changes,0))();
  res.json({ok:true,changed});
 });


 // Affiches stockées localement : visibles même si le disque externe est débranché.
 const posterDir=path.join(dataDir,'video-posters');fs.mkdirSync(posterDir,{recursive:true});
 const posterCols=new Set(db.prepare('PRAGMA table_info(videos)').all().map(x=>x.name));
 for(const [col,def] of Object.entries({poster_file:'TEXT',poster_source:'TEXT',poster_checked_at:'TEXT'}))if(!posterCols.has(col))db.exec(`ALTER TABLE videos ADD COLUMN ${col} ${def}`);
 // Sources publiques sans clé : TVmaze (séries) et Apple iTunes Search (films/animation).
 const tidyTitle=t=>String(t||'').replace(/\b(19|20)\d{2}\b/g,' ').replace(/\b(1080p|720p|2160p|bluray|webrip|x264|x265)\b/ig,' ').replace(/\s+/g,' ').trim();
 // v9 Beta 1 (3d) : requêtes externes encadrées (external-net.js) et désactivables.
 const externalNet=opts.externalNet||require('./external-net').create({enabled:()=>require('./config').current().externalMetadata!==false});
 const VIDEO_SERVICES=['api.tvmaze.com','itunes.apple.com','fr.wikipedia.org','en.wikipedia.org'];
 const POSTER_HOSTS=['static.tvmaze.com','*.mzstatic.com','upload.wikimedia.org','thumb.wikimedia.org'];
 const fetchJson=async url=>{const r=await externalNet.fetchJson(url,{allowed:VIDEO_SERVICES,timeout:10000});if(!r.ok)throw Error('HTTP '+r.status);return r.data};
 const offline=res=>{if(externalNet.enabled())return false;res.status(503).json({error:require('./external-net').DISABLED_MESSAGE,code:'EXTERNAL_DISABLED'});return true};
 const itunesPoster=url=>{if(!url)return null;try{const u=new URL(url);if(!/(^|\.)mzstatic\.com$/.test(u.hostname)&&u.hostname!=='a1.mzstatic.com')return null;u.pathname=u.pathname.replace(/\d+x\d+(bb|sc)?(?=\.)/i,'600x900bb');return u.toString()}catch{return null}};
 // A film d'animation is still a movie. Query both FR and US storefronts;
 // iTunes returns empty sets for some titles when entity=movie is combined with a regional catalogue.
 const normTitle=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\([^)]*\)/g,' ').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
 const plausible=(wanted,got)=>{const a=normTitle(wanted),b=normTitle(got);if(!a||!b)return false;if(a===b)return true;
  const strip=s=>s.replace(/\b(film|movie|serie|series|tv|television|animation|animated|the|le|la|les|un|une|de|des|du|of|and)\b/g,' ').replace(/\s+/g,' ').trim();
  const x=strip(a),y=strip(b);return x.length>=4&&y.length>=4&&(x===y||y.startsWith(x+' ')||x.startsWith(y+' '));};
 const posterName=row=>row.series_name&&row.series_name.trim()?row.series_name:row.title;
 async function posterCandidates(row,title){
  const candidates=[],errors=[];const query=tidyTitle(title||posterName(row));if(!query)return {candidates,errors:['Titre vide']};
  const isSeries=row.type==='serie';
  const add=(item)=>{if(item.url&&item.title)candidates.push(item)};
  // A TV series may be stored under "dessin-anime", and films may be in a series folder.
  if(isSeries||row.type==='dessin-anime')try{
   const results=await fetchJson('https://api.tvmaze.com/search/shows?q='+encodeURIComponent(query));
   for(const item of results.slice(0,15)){const sh=item.show;if(sh?.image?.medium||sh?.image?.original)add({title:sh.name,year:(sh.premiered||'').slice(0,4),source:'TVmaze',url:sh.image.original||sh.image.medium})}
  }catch(e){errors.push('TVmaze : '+e.message)}
  // iTunes: the documented lang values are en_us and ja_jp (not fr_fr).
  for(const country of ['FR','US']){
   for(const media of isSeries?['tvShow']:row.type==='dessin-anime'?['movie','tvShow']:['movie']){
    try{
     const params=new URLSearchParams({term:query,media,limit:'35',country,lang:'en_us'});
     const result=await fetchJson('https://itunes.apple.com/search?'+params);
     for(const x of result.results||[]){const url=itunesPoster(x.artworkUrl100||x.artworkUrl60);if(url)add({title:x.trackName||x.collectionName||query,year:(x.releaseDate||'').slice(0,4),source:'Apple '+country+' '+media,url})}
    }catch(e){errors.push('Apple '+country+' '+media+' : '+e.message)}
   }
  }
  // Wikipedia thumbnails: public MediaWiki API, no account/key required.
  // This is a fallback; the thumbnail may be a film still/logo instead of a theatrical poster.
  for(const lang of ['fr','en']){
   try{
    const params=new URLSearchParams({action:'query',generator:'search',gsrsearch:query+(isSeries?' série télévision':' film'),gsrlimit:'8',prop:'pageimages|info',piprop:'thumbnail',pithumbsize:'600',inprop:'url',format:'json',formatversion:'2'});
    const result=await fetchJson('https://'+lang+'.wikipedia.org/w/api.php?'+params);
    for(const page of result.query?.pages||[]){const url=page.thumbnail?.source;if(url)add({title:page.title,year:'',source:'Wikipédia '+lang,url})}
   }catch(e){errors.push('Wikipédia '+lang+' : '+e.message)}
  }
  const canonical=t=>normTitle(t).replace(/\b(film|movie|serie|series|television|tv|animated|animation)\b/g,' ').trim();
  const ranked=candidates.map((c,i)=>({...c,_rank:(plausible(query,c.title)?100:0)+(canonical(query)===canonical(c.title)?40:0)+(c.source.startsWith('Wikipédia fr')?12:0)+(c.source.startsWith('Apple FR')?8:0)-i/1000})).sort((a,b)=>b._rank-a._rank);
  const unique=[],seenUrls=new Set(),seenTitles=new Set();
  for(const c of ranked){const sourceFamily=c.source.startsWith('Apple')?'Apple':c.source.startsWith('Wikipédia')?'Wikipédia':c.source;const key=sourceFamily+'|'+canonical(c.title)+'|'+(c.year||'');if(seenUrls.has(c.url)||seenTitles.has(key))continue;seenUrls.add(c.url);seenTitles.add(key);unique.push(c)}
  return {candidates:unique.slice(0,36).map(({_rank,...c})=>c),errors};
 }
 const posterLookup=async row=>{const result=await posterCandidates(row);return {match:result.candidates.find(c=>plausible(posterName(row),c.title))||null,errors:result.errors,candidatesCount:result.candidates.length};};
 async function downloadPoster(url) {
  const buffer=await externalNet.fetchImage(url,POSTER_HOSTS);
  return path.basename(await media.saveImage(posterDir,buffer));
 }
 app.get('/api/videos/poster/:id',(req,res)=>{
  const row=byId(req.params.id);
  if (!visible(row,req) || !row.poster_file || path.basename(row.poster_file)!==row.poster_file) return res.sendStatus(404);
  media.serveImage(res,posterDir,path.join(posterDir,row.poster_file));
 });
 app.get('/api/videos/posters/config',(req,res)=>res.json({sources:['TVmaze','Apple iTunes FR/US','Wikipédia FR/EN'],requiresKey:false,enabled:externalNet.enabled()}));
 // Preview-only search: the browser supplies IDs from its CURRENT visible filters.
 // No database updates or image downloads until the user explicitly confirms.
 app.post('/api/videos/posters/preview',async(req,res)=>{
  if(!isAdminName(req.body.profile))return res.status(403).json({error:'Administrateur uniquement'});
  if(offline(res))return;
  const ids=Array.isArray(req.body.ids)?[...new Set(req.body.ids.filter(id=>typeof id==='string'))].slice(0,10):[];
  if(!ids.length)return res.json({items:[],errors:[]});
  const results=[],errors=[],cache=new Map();
  for(const id of ids){
   const row=db.prepare('SELECT * FROM videos WHERE id=? AND poster_file IS NULL').get(id);
   if(!row)continue;
   const title=(row.series_name||row.title).trim();const key=row.type+'|'+title.toLowerCase();
   try{
    let result=cache.get(key);if(!result){result=await posterCandidates(row,title);cache.set(key,result)}
    // Prefer title-matching images, but allow alternatives for explicit human review.
    results.push({id:row.id,title,category:row.category,type:row.type,candidates:result.candidates.slice(0,2)});
    for(const error of result.errors)errors.push(title+' : '+error);
   }catch(e){results.push({id:row.id,title,category:row.category,type:row.type,candidates:[]});errors.push(title+' : '+e.message)}
  }
  res.json({items:results,errors:errors.slice(0,15)});
 });
 app.post('/api/videos/posters/fetch',async(req,res)=>{
  if(!isAdminName(req.body.profile))return res.status(403).json({error:'Action réservée à l’administrateur'});
  if(offline(res))return;
  const limit=Math.max(1,Math.min(20,Number(req.body.limit)||10));const force=!!req.body.force;
  const rows=db.prepare(`SELECT * FROM videos WHERE ${force?'poster_file IS NULL':'poster_file IS NULL AND poster_checked_at IS NULL'} ORDER BY type,series_name,title LIMIT ?`).all(limit);
  let found=0,missed=0;const errors=[];const cache=new Map();const unmatched=[];
  for(const row of rows){try{const groupKey=row.type+'|'+(row.series_name||row.title).toLowerCase();let match=cache.get(groupKey);if(match===undefined){match=await posterLookup(row);cache.set(groupKey,match)}if(match.errors.length)errors.push(row.title+' : '+match.errors.join(' / '));if(match.match){const file=await downloadPoster(match.match.url,row.id);db.prepare('UPDATE videos SET poster_file=?,poster_source=?,poster_checked_at=CURRENT_TIMESTAMP WHERE id=?').run(file,match.match.source,row.id);found++}else{db.prepare('UPDATE videos SET poster_checked_at=CURRENT_TIMESTAMP WHERE id=?').run(row.id);missed++;unmatched.push({title:posterName(row),suggestions:match.candidatesCount||0})}}catch(e){errors.push(row.title+': '+e.message);db.prepare('UPDATE videos SET poster_checked_at=CURRENT_TIMESTAMP WHERE id=?').run(row.id)}}
  res.json({processed:rows.length,found,missed,unmatched:unmatched.slice(0,10),errors:errors.slice(0,5),requiresKey:false});
 });

 function episodeInfo(filename,parts){
  const raw=path.parse(filename).name;
  let m=raw.match(/(?:^|[\s._-])S(\d{1,2})[\s._-]*E(\d{1,3})(?:\b|[\s._-])/i)||raw.match(/(?:^|[\s._-])(\d{1,2})x(\d{1,3})(?:\b|[\s._-])/i);
  if(!m)m=raw.match(/(?:^|[\s._-])Saison[\s._-]*(\d{1,2})[\s._-]*(?:Episode|Ep)[\s._-]*(\d{1,3})/i);
  const season=m?Number(m[1]):null,episode=m?Number(m[2]):null;
  let name=m?raw.slice(0,m.index).replace(/[\s._-]+$/,''):'';
  if(!name)name=parts.find(x=>!/^saison[\s._-]*\d+$/i.test(x))||'';
  if(!name)name=raw.replace(/(?:S\d+E\d+|\d+x\d+).*/i,'');
  return {series_name:normalized(name)||'Série inconnue',season,episode};
 }
 const upsert=db.prepare(`INSERT INTO videos (id,title,type,category,relative_path,filename,extension,size,modified_at,last_seen,series_name,season,episode) VALUES (@id,@title,@type,@category,@relative_path,@filename,@extension,@size,@modified_at,@last_seen,@series_name,@season,@episode) ON CONFLICT(id) DO UPDATE SET title=CASE WHEN videos.manual_edit=1 THEN videos.title ELSE excluded.title END,type=CASE WHEN videos.manual_edit=1 THEN videos.type ELSE excluded.type END,category=CASE WHEN videos.manual_edit=1 THEN videos.category ELSE excluded.category END,series_name=CASE WHEN videos.manual_edit=1 THEN videos.series_name ELSE excluded.series_name END,season=CASE WHEN videos.manual_edit=1 THEN videos.season ELSE excluded.season END,episode=CASE WHEN videos.manual_edit=1 THEN videos.episode ELSE excluded.episode END,relative_path=excluded.relative_path,filename=excluded.filename,extension=excluded.extension,size=excluded.size,modified_at=excluded.modified_at,last_seen=excluded.last_seen`);
 app.get('/api/videos/config',(req,res)=>res.json({connected:fs.existsSync(ROOT),types:TYPES}));
 app.get('/api/videos',(req,res)=>{
  const rows=visibleRows(req), {type,category,q}=req.query;
  const query=typeof q==='string'?q.trim().toLowerCase():'';
  const getRating=db.prepare('SELECT rating,watched FROM video_ratings WHERE profile=? AND video_id=?');
  const cats=new Map();
  for (const row of rows) {
   const key=JSON.stringify([row.type,row.category]);
   const value=cats.get(key) || {type:row.type,category:row.category,count:0};
   value.count++;
   cats.set(key,value);
  }
  const filtered=rows.filter(row=>(!type||type===row.type)&&(!category||category===row.category)&&
   (!query||[row.title,row.category,row.filename,row.series_name].some(value=>String(value).toLowerCase().includes(query))));
  // v9 Beta 1 (3g) : pagination (offset, limit ≤ 5000). Auparavant, la liste était
  // coupée à 5 000 vidéos sans le signaler.
  const limit=Math.max(1,Math.min(parseInt(req.query.limit,10)||5000,5000));
  const offset=Math.max(parseInt(req.query.offset,10)||0,0);
  const items=filtered.slice(offset,offset+limit).map(row=>({...publicVideo(row),rating:0,watched:0,...getRating.get(req.actor.legacy_key,row.id)}));
  res.json({items,categories:[...cats.values()],total:filtered.length,offset,limit,hasMore:offset+items.length<filtered.length});
 });
 app.post('/api/videos/rating',(req,res)=>{
  const id=String(req.body.id||'');
  if (!visible(byId(id),req)) return res.sendStatus(404);
  const rating=Math.max(0,Math.min(5,Number(req.body.rating)||0)), watched=req.body.watched?1:0;
  db.prepare('INSERT INTO video_ratings(profile,video_id,rating,watched) VALUES (?,?,?,?) ON CONFLICT(profile,video_id) DO UPDATE SET rating=excluded.rating,watched=excluded.watched,updated_at=CURRENT_TIMESTAMP').run(req.actor.legacy_key,id,rating,watched);
  res.json({ok:true,rating,watched});
 });
 app.post('/api/videos/edit',(req,res)=>{
  if(!isAdminName(req.body.profile))return res.status(403).json({error:'Édition réservée au profil administrateur'});
  const id=String(req.body.id||'');const old=db.prepare('SELECT * FROM videos WHERE id=?').get(id);
  if(!old)return res.status(404).json({error:'Vidéo introuvable'});
  const type=String(req.body.type||'');if(!Object.values(TYPES).includes(type))return res.status(400).json({error:'Type invalide'});
  const title=String(req.body.title||'').trim().slice(0,250),category=String(req.body.category||'').trim().slice(0,120)||'Non classé',series_name=String(req.body.series_name||'').trim().slice(0,200);
  if(!title)return res.status(400).json({error:'Titre obligatoire'});
  const numeric=(x)=>x===''||x===null||x===undefined?null:(Number.isInteger(Number(x))&&Number(x)>=0&&Number(x)<10000?Number(x):NaN);
  const season=numeric(req.body.season),episode=numeric(req.body.episode),series_index=numeric(req.body.series_index);
  if([season,episode,series_index].some(Number.isNaN))return res.status(400).json({error:'Numérotation invalide'});
  const classification=req.body.classification ?? old.classification;
  if (!classes.includes(classification)) return res.sendStatus(400);
  db.prepare('UPDATE videos SET title=?,type=?,category=?,series_name=?,season=?,episode=?,series_index=?,classification=?,manual_edit=1 WHERE id=?').run(title,type,category,series_name,season,episode,series_index,classification,id);
  res.json({ok:true,item:publicVideo(byId(id))});
 });

 // Manual poster picker: show candidates, then cache the chosen image locally.
 app.get('/api/videos/posters/search/:id',async(req,res)=>{
  if(!isAdminName(req.query.profile))return res.status(403).json({error:'Administrateur uniquement'});
  if(offline(res))return;
  const row=db.prepare('SELECT * FROM videos WHERE id=?').get(req.params.id);
  if(!row)return res.status(404).json({error:'Vidéo introuvable'});
  const title=String(req.query.q||row.series_name||row.title).slice(0,180);
  const {candidates,errors}=await posterCandidates(row,title);
  res.json({candidates,errors,requiresKey:false});
 });
 app.post('/api/videos/posters/assign',async(req,res)=>{
  if(!isAdminName(req.body.profile))return res.status(403).json({error:'Administrateur uniquement'});
  if(offline(res))return;
  const row=db.prepare('SELECT id FROM videos WHERE id=?').get(String(req.body.id||''));if(!row)return res.status(404).json({error:'Vidéo introuvable'});
  try{const file=await downloadPoster(String(req.body.url||''),row.id);db.prepare('UPDATE videos SET poster_file=?,poster_source=?,poster_checked_at=CURRENT_TIMESTAMP WHERE id=?').run(file,String(req.body.source||'Sélection manuelle').slice(0,40),row.id);res.json({ok:true})}catch(e){require('./http-errors').send(res,e)}
 });
 app.post('/api/videos/bulk-edit',(req,res)=>{
  if(!isAdminName(req.body.profile))return res.status(403).json({error:'Administrateur uniquement'});
  const ids=Array.isArray(req.body.ids)?[...new Set(req.body.ids.filter(x=>typeof x==='string'))].slice(0,1000):[];
  if(!ids.length)return res.status(400).json({error:'Sélection vide'});
  const fields={};for(const key of ['type','category','series_name'])if(Object.hasOwn(req.body.changes||{},key))fields[key]=String(req.body.changes[key]??'').trim().slice(0,key==='series_name'?200:120);
  if(fields.type&&!Object.values(TYPES).includes(fields.type))return res.status(400).json({error:'Type invalide'});
  if(Object.hasOwn(fields,'category')&&!fields.category)fields.category='Non classé';
  if(!Object.keys(fields).length)return res.status(400).json({error:'Aucun changement demandé'});
  const query='UPDATE videos SET '+Object.keys(fields).map(k=>k+'=?').join(',')+',manual_edit=1 WHERE id=?';const stmt=db.prepare(query);
  const transaction=db.transaction(()=>{let changed=0;for(const id of ids)changed+=stmt.run(...Object.values(fields),id).changes;return changed});
  res.json({ok:true,changed:transaction()});
 });
 app.post('/api/videos/scan',(req,res)=>{
  if(!isAdminName(req.body.profile))return res.status(403).json({error:'Scan réservé au profil administrateur'});
  if(!fs.existsSync(ROOT))return res.status(409).json({error:'Disque absent : le catalogue reste disponible. Rebranche le périphérique pour scanner.'});
  const now=new Date().toISOString();let count=0;const warnings=[];const scannedTypes=[];
  const scanDir=(dir,type,parts,depth)=>{
   if(depth>16)return;
   let entries;try{entries=fs.readdirSync(dir,{withFileTypes:true})}catch(e){warnings.push(`${dir}: ${e.message}`);return}
   for(const entry of entries){if(entry.isSymbolicLink())continue;const full=path.join(dir,entry.name);
    if(entry.isDirectory()){scanDir(full,type,[...parts,entry.name],depth+1);continue}
    if(!entry.isFile()||!EXT.has(path.extname(entry.name).toLowerCase()))continue;
    try{const st=fs.statSync(full);const relative=path.relative(ROOT,full);const category=parts.length?cleanCategory(parts[0]):'Non classé';
     let title=clean(entry.name).replace(/\b(1080p|720p|2160p|x264|x265|h264|h265|bluray|webrip|web-dl)\b/ig,'').trim();
     if(type==='serie'){const parsed=episodeInfo(entry.name,parts);const suffix=path.parse(entry.name).name.match(/(?:^|[\s._-])S\d{1,2}[\s._-]*E\d{1,3}[\s._-]*[-–—]?[\s._-]*(.*)$/i);title=suffix&&suffix[1]?clean(suffix[1]):parsed.series_name+' — '+(parsed.season??'?')+'x'+(parsed.episode??'?')}
     const ep=type==='serie'?episodeInfo(entry.name,parts):{series_name:'',season:null,episode:null};
     upsert.run({...ep,id:require('crypto').createHash('sha256').update(relative).digest('hex'),title,type,category,relative_path:relative,filename:entry.name,extension:path.extname(entry.name).slice(1).toUpperCase(),size:st.size,modified_at:st.mtime.toISOString(),last_seen:now});count++;
    }catch(e){warnings.push(`${full}: ${e.message}`)}
   }
  };
  const transaction=db.transaction(()=>{for(const [folder,type] of Object.entries(TYPES)){const dir=path.join(ROOT,folder);if(!fs.existsSync(dir)||fs.lstatSync(dir).isSymbolicLink()){warnings.push(`Dossier absent : ${folder}`);continue}scannedTypes.push(type);scanDir(dir,type,[],0)}
   // Never delete files from the offline catalogue: external media may be temporarily missing.
  });
  try{transaction();res.json({ok:true,scanned:count,types:scannedTypes,warnings:warnings.slice(0,30),offlinePreserved:true})}catch(e){require('./http-errors').send(res,e,'analyse vidéo')}
 });
}
module.exports={installVideoModule};
