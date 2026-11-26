'use strict';
/* Charly 7.6: annual reading plans, explainable suggestions, family affinities.
   All changes additive. Existing reading history is never rewritten. */
module.exports = function readingIntelligence(app, db, ctx) {
  db.exec(`CREATE TABLE IF NOT EXISTS charly_year_plan (
    profile TEXT NOT NULL, year INTEGER NOT NULL, book_id TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '',
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(profile,year,book_id));
    CREATE INDEX IF NOT EXISTS idx_charly_year_plan_year ON charly_year_plan(profile,year);`);
  // Migration additive : identifier les sélections explicitement déposées par un parent.
  if (!db.prepare('PRAGMA table_info(charly_year_plan)').all().some(c=>c.name==='added_by')) {
    db.exec("ALTER TABLE charly_year_plan ADD COLUMN added_by TEXT NOT NULL DEFAULT ''");
  }
  const s = x => x == null ? '' : String(x);
  const err = (res, status, error) => res.status(status).json({ok:false,error});
  const profiles = () => ctx.getProfiles();
  const known = p => profiles().includes(p);
  const allowed = (b,p) => b && !b.hidden && ctx.isVisibleToProfile(b,p);
  const admin = p => ctx.isAdminProfile(p);
  const cols = 'b.id,b.title,b.author,b.series,b.series_index,b.type,b.category,b.bd_style,b.book_style,b.hidden';
  const book = id => db.prepare(`SELECT ${cols} FROM books b WHERE b.id=?`).get(id);
  const publicBook = b => ({id:b.id,title:b.title,author:b.author,series:b.series,seriesIndex:b.series_index,type:b.type});
  const yearOf = v => { const n = Number(v); return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null; };
  // v8.0 : historique lu depuis le suivi unifié (charly_reading). status 'envie' est exposé en 'a_lire'.
  const getItems = (p) => new Map(db.prepare(`SELECT book_id id, CASE status WHEN 'envie' THEN 'a_lire' ELSE status END status,
      started_at, finished_at, appreciation,
      CASE appreciation WHEN 'adore' THEN 5 WHEN 'bien' THEN 3 WHEN 'moyen' THEN 2 WHEN 'pas_aime' THEN 1 ELSE 0 END rating
      FROM charly_reading WHERE profile=?`).all(p).map(x => [s(x.id), x]));
  app.get('/api/reading/search',(req,res)=>{
    const viewer=s(req.query.profile),target=s(req.query.target||viewer),q=s(req.query.q).trim().slice(0,100);
    if(!known(viewer)||!known(target))return err(res,403,'Profil inconnu');
    if(viewer!==target && (!admin(viewer) || !ctx.isChildProfile?.(target)))return err(res,403,'Accès refusé');
    if(q.length<2)return res.json({ok:true,books:[]});
    const pattern='%'+q.replace(/[\\%_]/g,'')+'%';
    const rows=db.prepare(`SELECT ${cols} FROM books b WHERE b.hidden=0 AND
      (b.title LIKE ? OR b.author LIKE ? OR b.series LIKE ?) ORDER BY b.title`).all(pattern,pattern,pattern);
    res.json({ok:true,books:rows.filter(b=>allowed(b,target)).slice(0,50).map(publicBook)});
  });
  app.get('/api/reading/years', (req,res) => {
    const p=s(req.query.profile), y=yearOf(req.query.year);
    if (!known(p)||!y) return err(res,400,'Profil ou année invalide');
    const rows=db.prepare(`SELECT ${cols},p.priority,p.note,p.added_at,p.added_by FROM charly_year_plan p JOIN books b ON b.id=p.book_id
      WHERE p.profile=? AND p.year=? ORDER BY p.priority DESC,p.added_at DESC`).all(p,y);
    const history=getItems(p);
    const items=rows.filter(b=>allowed(b,p)).map(b=>({...publicBook(b),priority:b.priority,note:b.note,
      addedBy:b.added_by||'',guided:!!b.added_by&&b.added_by!==p,status:history.get(s(b.id))?.status||'a_lire',rating:history.get(s(b.id))?.rating||0}));
    // Completed readings are independent of the yearly plan: a book may have been read without being planned.
    const completedIds = [...history.values()].filter(i=>i.status==='lu'&&s(i.finished_at).slice(0,4)===String(y));
    const completed = completedIds.map(i=>{const b=book(i.id);return b&&allowed(b,p)?{...publicBook(b),status:'lu',rating:i.rating||0,finishedAt:i.finished_at,planned:items.some(x=>s(x.id)===s(i.id))}:null;}).filter(Boolean)
      .sort((a,b)=>s(b.finishedAt).localeCompare(s(a.finishedAt))||s(a.title).localeCompare(s(b.title),'fr'));
    res.json({ok:true,year:y,profile:p,items,completedBooks:completed,completedThisYear:completed.length});
  });
  app.post('/api/reading/years', (req,res) => {
    const viewer=s(req.body.profile), target=s(req.body.target||viewer), y=yearOf(req.body.year), id=s(req.body.bookId);
    if (!known(viewer)||!known(target)||!y) return err(res,400,'Profil ou année invalide');
    if (viewer!==target) return err(res,403,'Accès refusé');
    if (!allowed(book(id),target)) return err(res,404,'Ouvrage non accessible');
    if (req.body.remove===true) db.prepare('DELETE FROM charly_year_plan WHERE profile=? AND year=? AND book_id=?').run(target,y,id);
    else db.prepare(`INSERT INTO charly_year_plan(profile,year,book_id,priority,note,added_by) VALUES(?,?,?,?,?,?)
      ON CONFLICT(profile,year,book_id) DO UPDATE SET priority=excluded.priority,note=excluded.note,added_by=excluded.added_by`)
      .run(target,y,id,Math.max(0,Math.min(2,Number(req.body.priority)||0)),s(req.body.note).trim().slice(0,300),viewer);
    res.json({ok:true});
  });
  // V7.11: child-owned completion date; preserve legacy rating and note.
  app.post('/api/reading/completion-date',(req,res)=>{
    const viewer=s(req.body.profile), target=s(req.body.target||viewer), id=s(req.body.bookId), date=s(req.body.date);
    if(!known(viewer)||!known(target)||(viewer!==target))return err(res,403,'Accès refusé');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date+'T12:00:00Z')))return err(res,400,'Date invalide');
    if(!allowed(book(id),target))return err(res,404,'Livre inaccessible');
    const hasRead=db.prepare("SELECT 1 FROM charly_reading WHERE profile=? AND book_id=? AND status='lu'").get(target,id);
    if(!hasRead)return err(res,400,'Livre non marqué comme lu');
    try{ctx.setReading(target,id,{status:'lu',finishedAt:date});}catch(e){return err(res,e.status||500,e.message);}
    res.json({ok:true});
  });
  db.exec(`CREATE TABLE IF NOT EXISTS charly_debate_events(
    id INTEGER PRIMARY KEY AUTOINCREMENT,book_id TEXT NOT NULL,event_date TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_charly_debates_date ON charly_debate_events(event_date);
    CREATE TABLE IF NOT EXISTS charly_family_readaloud(
    book_id TEXT PRIMARY KEY,status TEXT NOT NULL CHECK(status IN ('a_lire','lu')),
    finished_at TEXT,notes TEXT NOT NULL DEFAULT '',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
  db.exec(`CREATE TABLE IF NOT EXISTS charly_debate_ratings(
    event_id INTEGER NOT NULL,profile TEXT NOT NULL,rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(event_id,profile));`);
  app.get('/api/reading/debates',(req,res)=>{
    const viewer=s(req.query.profile);if(!known(viewer))return err(res,403,'Profil inconnu');
    const rows=db.prepare(`SELECT e.id AS debate_event_id,e.book_id,e.event_date,e.notes,e.created_by,e.created_at,${cols},(SELECT rating FROM charly_debate_ratings WHERE event_id=e.id AND profile=?) AS my_rating
      FROM charly_debate_events e LEFT JOIN books b ON b.id=e.book_id ORDER BY e.event_date DESC,e.id DESC`).all(viewer);
    res.json({ok:true,events:rows.filter(e=>e.title&&allowed(e,viewer)).map(e=>({id:e.debate_event_id,bookId:e.book_id,title:e.title,author:e.author,event_date:e.event_date,notes:admin(viewer)?e.notes:undefined,myRating:e.my_rating||0}))});
  });
  app.post('/api/reading/debates/rating',(req,res)=>{
    const viewer=s(req.body.profile),id=Number(req.body.id),rating=Number(req.body.rating);
    if(!known(viewer)||!Number.isInteger(id)||!Number.isInteger(rating)||rating<1||rating>5)return err(res,400,'Profil, soirée ou note invalide');
    const event=db.prepare('SELECT book_id FROM charly_debate_events WHERE id=?').get(id);
    if(!event||!allowed(book(event.book_id),viewer))return err(res,404,'Soirée inaccessible');
    // Compatible with databases created by earlier releases: update first, then insert.
    // Do not depend on a historical UNIQUE index being present for SQLite UPSERT.
    const changed=db.prepare('UPDATE charly_debate_ratings SET rating=?,updated_at=CURRENT_TIMESTAMP WHERE event_id=? AND profile=?').run(rating,id,viewer);
    if(!changed.changes)db.prepare('INSERT INTO charly_debate_ratings(event_id,profile,rating) VALUES(?,?,?)').run(id,viewer,rating);
    res.json({ok:true});
  });
  app.post('/api/reading/debates',(req,res)=>{
    const viewer=s(req.body.profile),id=s(req.body.bookId),date=s(req.body.date),notes=s(req.body.notes).trim();
    if(!admin(viewer))return err(res,403,'Administrateur requis');
    if(req.body.remove===true){const eventId=Number(req.body.id)||0;db.prepare('DELETE FROM charly_debate_ratings WHERE event_id=?').run(eventId);db.prepare('DELETE FROM charly_debate_events WHERE id=?').run(eventId);return res.json({ok:true});}
    if(!book(id)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)||Number.isNaN(Date.parse(date+'T12:00:00Z')))return err(res,400,'Livre ou date invalide');
    if(notes.length>10000)return err(res,400,'Texte trop long');
    db.prepare('INSERT INTO charly_debate_events(book_id,event_date,notes,created_by) VALUES(?,?,?,?)').run(id,date,notes,viewer);
    res.json({ok:true});
  });
  app.get('/api/reading/family-aloud',(req,res)=>{
    const viewer=s(req.query.profile);if(!known(viewer))return err(res,403,'Profil inconnu');
    const rows=db.prepare(`SELECT ${cols},f.status,f.finished_at,f.notes FROM charly_family_readaloud f JOIN books b ON b.id=f.book_id ORDER BY CASE f.status WHEN 'a_lire' THEN 0 ELSE 1 END,f.updated_at DESC`).all();
    res.json({ok:true,items:rows.filter(b=>allowed(b,viewer)).map(b=>({...publicBook(b),status:b.status,finishedAt:b.finished_at,notes:b.notes}))});
  });
  app.post('/api/reading/family-aloud',(req,res)=>{
    const viewer=s(req.body.profile),id=s(req.body.bookId),status=s(req.body.status),date=s(req.body.date),notes=s(req.body.notes);
    if(!admin(viewer))return err(res,403,'Administrateur requis');
    if(req.body.remove===true){db.prepare('DELETE FROM charly_family_readaloud WHERE book_id=?').run(id);return res.json({ok:true});}
    if(!book(id)||!['a_lire','lu'].includes(status))return err(res,400,'Livre ou statut invalide');
    if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date+'T12:00:00Z'))))return err(res,400,'Date invalide');
    if(notes.length>2000)return err(res,400,'Texte trop long');
    db.prepare(`INSERT INTO charly_family_readaloud(book_id,status,finished_at,notes) VALUES(?,?,?,?)
      ON CONFLICT(book_id) DO UPDATE SET status=excluded.status,finished_at=excluded.finished_at,notes=excluded.notes,updated_at=CURRENT_TIMESTAMP`).run(id,status,status==='lu'?(date||new Date().toISOString().slice(0,10)):null,notes);
    res.json({ok:true});
  });
  // Deterministic local recommendation scoring; never requires an external API.
  app.get('/api/reading/recommendations',(req,res)=>{
    const p=s(req.query.profile);
    if(!known(p))return err(res,403,'Profil inconnu');
    const history=getItems(p);
    // Read ratings from both the historical ratings table and the newer reading shelf.
    // A completed book with no star rating still supplies author/series preferences.
    const likedIds=new Map();
    for(const [id,h] of history){
      if(h.status==='lu' && Number(h.rating)>=3)likedIds.set(id,Number(h.rating));
    }
    const rated=[...likedIds].map(([id,rating])=>{const b=book(id);return b&&allowed(b,p)?{...b,rating}:null;}).filter(Boolean);
    const authors=new Map(),styles=new Map(),series=new Map(),categories=new Map();
    const styleOf=b=>s(b.type)==='bd'?s(b.bd_style):s(b.book_style);
    const norm=x=>s(x).trim().toLocaleLowerCase('fr');
    const add=(map,key,weight)=>{key=norm(key);if(key)map.set(key,(map.get(key)||0)+weight);};
    for(const b of rated){
      const weight=Number(b.rating)>=4?2:1;
      add(authors,b.author,weight);
      add(styles,styleOf(b),weight);
      add(series,b.series,weight);
      add(categories,b.category,weight);
    }
    const lovedBy=new Map();
    for(const r of db.prepare(`SELECT r.book_id,a.display_name AS name,r.profile,r.rating FROM ${require('./privacy').shared} WHERE r.profile!=? AND r.rating>=4 AND s.share_rating=1`).all(p)){
      const k=s(r.book_id);const a=lovedBy.get(k)||[];a.push({profile:r.profile,name:r.name,rating:r.rating});lovedBy.set(k,a);
    }
    const picks=new Set(db.prepare('SELECT book_id FROM charly_parent_picks WHERE child_profile=?').all(p).map(x=>s(x.book_id)));
    const rows=db.prepare(`SELECT ${cols} FROM books b WHERE b.hidden=0 ORDER BY b.id`).all();
    const out=[];
    const planned=new Set(db.prepare('SELECT book_id FROM charly_year_plan WHERE profile=?').all(p).map(x=>s(x.book_id)));
    const seenSeries=new Map();
    for(const b of rows){
      if(!allowed(b,p)||history.has(s(b.id))||planned.has(s(b.id)))continue;
      const reasons=[];let score=0;
      if(picks.has(s(b.id))){score+=12;reasons.push('Conseillé par un parent');}
      const sameSeries=series.get(norm(b.series))||0;
      if(b.series&&sameSeries){score+=Math.min(12,sameSeries*4);reasons.push('Suite d’une série appréciée');}
      const sameAuthor=authors.get(norm(b.author))||0;
      if(b.author&&sameAuthor){score+=Math.min(10,sameAuthor*3);reasons.push('Auteur déjà apprécié');}
      const style=styleOf(b),sameStyle=styles.get(norm(style))||0;
      if(style&&sameStyle){score+=Math.min(7,sameStyle*2);reasons.push('Genre apprécié : '+style);}
      const category=categories.get(norm(b.category))||0;
      if(category){score+=Math.min(4,category);reasons.push('Catégorie proche de tes lectures');}
      const family=(lovedBy.get(s(b.id))||[]).filter(x=>known(x.profile));
      if(family.length){score+=Math.min(8,family.length*3);reasons.push('Apprécié par '+family.map(x=>x.name).join(', '));}
      // A fallback ensures recommendations even when imported Calibre metadata is sparse.
      // Never claim a personalized match when it is only a discovery suggestion.
      if(!reasons.length)reasons.push('À découvrir dans la bibliothèque');
      if(!score)score=0.1;
      out.push({...publicBook(b),score,reasons});
    }
    out.sort((a,b)=>b.score-a.score||s(a.title).localeCompare(s(b.title),'fr'));
    // Guarantee both book and comic suggestions when the catalog contains both.
    // Limit repetition of one series; keep different reading interests represented.
    const select=(type,max)=>{
      const selected=[];const bySeries=new Map();
      for(const b of out){
        if((b.type==='bd')!==type)continue;
        const key=norm(b.series)||'id:'+b.id;
        if((bySeries.get(key)||0)>=2)continue;
        selected.push(b);bySeries.set(key,(bySeries.get(key)||0)+1);
        if(selected.length===max)break;
      }
      return selected;
    };
    const recommendations=[...select(false,20),...select(true,20)];
    res.json({ok:true,profile:p,explanation:'Suggestions locales : notes et goûts quand ils sont connus, puis découvertes issues du catalogue lorsque les métadonnées sont insuffisantes.',recommendations});
  });
  app.get('/api/reading/compare',(req,res)=>{
    const viewer=s(req.query.profile);
    const selected=db.prepare('SELECT legacy_key,display_name FROM charly_accounts WHERE (id=? OR legacy_key=?) AND tombstone=0 AND enabled=1')
      .get(s(req.query.other),s(req.query.other));
    const other=selected?.legacy_key;
    if(!known(viewer)||!known(other)||viewer===other)return err(res,400,'Profils invalides');
    const a=getItems(viewer);
    const b=new Map(db.prepare(`SELECT r.book_id id,CASE WHEN s.share_status=1 THEN r.status END status,
      CASE WHEN s.share_rating=1 THEN r.rating END rating FROM ${require('./privacy').shared}
      WHERE r.profile=? AND (s.share_status=1 OR s.share_rating=1)`).all(other).map(row=>[row.id,row]));
    const aRead=new Set([...a].filter(([,v])=>v.status==='lu').map(([id])=>id));
    const bRead=new Set([...b].filter(([,v])=>v.status==='lu').map(([id])=>id));
    const common=[...aRead].filter(id=>bRead.has(id));
    const suggestions=[...b].filter(([id,v])=>v.rating>=4&&!a.has(id)).map(([id,v])=>({b:book(id),rating:v.rating}))
      .filter(x=>allowed(x.b,viewer)&&allowed(x.b,other)).sort((x,y)=>y.rating-x.rating).slice(0,30)
      .map(x=>({...publicBook(x.b),rating:x.rating,reason:`Apprécié par ${selected.display_name}`}));
    const shared=common.map(id=>book(id)).filter(x=>allowed(x,viewer)&&allowed(x,other)).map(publicBook);
    res.json({ok:true,profile:viewer,other:selected.display_name,commonCount:shared.length,common:shared.slice(0,30),suggestions});
  });
};
