'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const net=require('node:net');
const {execFileSync,spawn}=require('node:child_process');
const Database=require('../../sqlite');
const {migrate}=require('../../migrations/v9-alpha2');
const {configureAccount}=require('../../accounts');
const {hashPassword}=require('../../auth-gate');
const repo=path.resolve(__dirname,'../..');
const secret='test fixture password';
const pin='001234';

async function makeFixture() {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'charly-alpha2-'));
  const env={...process.env,CHARLY_DATA_DIR:root,CHARLY_ADMIN:'Admin',CHARLY_PROFILES:'Admin,Adulte,Jeune',
    CALIBRE_ROOT:path.join(root,'calibre'),VIDEO_ROOT:path.join(root,'videos'),EXPORT_ROOT:path.join(root,'export'),
    CHARLY_CACHE_DIR:path.join(root,'cache'),CHARLY_CONFIG:path.join(root,'absent.json')};
  try {
    for (const dir of [env.CALIBRE_ROOT,env.VIDEO_ROOT,env.EXPORT_ROOT]) fs.mkdirSync(dir);
    execFileSync(process.execPath,['server.js','--init-db'],{cwd:repo,env});
    fs.writeFileSync(path.join(root,'operator.hash'),hashPassword(secret),{mode:0o600});
    const pre=new Database(path.join(root,'library.sqlite'));
    pre.prepare("UPDATE charly_profiles SET birth_date='2010-01-01',categories='[\"ado\"]',styles='[\"aventure\"]' WHERE name='Jeune'").run();
    for (const [id,title,category,style,hidden] of [
      ['visible','Aventure visible','ado','aventure',0],['categorie','Roman adultes','adultes','aventure',0],
      ['style','Roman policier','ado','policier',0],['masque','Roman masqué','ado','aventure',1]
    ]) pre.prepare(`INSERT INTO books(id,title,author,series,type,category,book_style,files,folder_path,search_key,hidden)
      VALUES(?,?,'Auteur','Saga','livre',?,?,'["livre.pdf"]',?,?,?)`).run(id,title,category,style,env.CALIBRE_ROOT,title.toLowerCase(),hidden);
    fs.writeFileSync(path.join(env.CALIBRE_ROOT,'livre.pdf'),'%PDF-1.4 fixture');
    fs.writeFileSync(path.join(env.CALIBRE_ROOT,'metadata.opf'),'<package><metadata><description>Résumé de la fixture</description></metadata></package>');
    pre.prepare("INSERT INTO charly_reading(profile,book_id,status,appreciation,comment) VALUES('Adulte','visible','lu','adore','secret historique')").run();
    pre.close();
    migrate(root,'Admin');
    fs.writeFileSync(path.join(root,'.alpha2-copie-de-test'),fs.realpathSync(root)+'\n',{mode:0o600});
    const db=new Database(path.join(root,'library.sqlite'));
    const ids=Object.fromEntries(db.prepare('SELECT legacy_key,id FROM charly_accounts').all().map(a=>[a.legacy_key,a.id]));
    await configureAccount(db,ids.Admin,ids.Adulte,secret,'adult');
    await configureAccount(db,ids.Admin,ids.Jeune,pin,'child');
    db.prepare("INSERT INTO charly_account_permissions VALUES(?, 'export',1)").run(ids.Jeune);
    db.close();
    const videos=new Database(path.join(root,'videos.sqlite'));
    for (const classification of ['tout_public','12+','16+','18+','non_classifie','masque']) {
      const id=classification, value=id==='masque'?'tout_public':id;
      videos.prepare("INSERT INTO videos(id,title,type,category,relative_path,filename,extension,classification) VALUES(?,?,'film',?,'Films/privé.mp4','film.mp4','MP4',?)").run(id,id,id,value);
      if (id==='masque') videos.prepare("INSERT INTO video_visibility VALUES(?,1)").run(id);
    }
    videos.close();
    return {root,env,ids,cleanup:()=>fs.rmSync(root,{recursive:true,force:true})};
  } catch (error) { fs.rmSync(root,{recursive:true,force:true}); throw error; }
}
async function start(fixture) {
  const listener=net.createServer().listen(0,'127.0.0.1');
  await new Promise(resolve=>listener.once('listening',resolve));
  const {port}=listener.address();
  await new Promise(resolve=>listener.close(resolve));
  const origin='http://127.0.0.1:'+port;
  const processHandle=spawn(process.execPath,require('../../control').nodeArgs(repo),{cwd:repo,env:{...fixture.env,PORT:String(port),CHARLY_ALPHA2_TEST_COPY:'1'},stdio:['ignore','pipe','pipe']});
  let output='';
  processHandle.stdout.on('data',data=>{output+=data;});
  processHandle.stderr.on('data',data=>{output+=data;});
  const exit=new Promise(resolve=>processHandle.once('exit',resolve));
  for (let n=0;n<100;n++) {
    if (processHandle.exitCode!==null) throw Error(output);
    try { if ((await fetch(origin+'/auth/avatars')).ok) return {origin,stop:()=>require('./stop-server').stopServer(processHandle,{cacheDir:fixture.env.CHARLY_CACHE_DIR,port})}; } catch {}
    await new Promise(resolve=>setTimeout(resolve,30));
  }
  processHandle.kill();
  await exit;
  throw Error(output || 'Démarrage expiré');
}
module.exports={makeFixture,start,secret,pin};
