'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const express=require('express');
const Database=require('better-sqlite3');
const {schema,insertAccount,hashSecret}=require('../accounts');
const {installGate}=require('../auth-gate');

test('Cycle HTTP avec horloge contrôlée et limitation SQLite',async t=>{
  const db=new Database(':memory:');
  db.exec(schema);
  const id=insertAccount(db,{key:'Jeune',name:'Jeune',role:'child',enabled:1});
  db.prepare("INSERT INTO charly_credentials(account_id,type,hash) VALUES(?,'pin',?)").run(id,await hashSecret('001234','pin'));
  let current=1_800_000_000_000;
  async function open() {
    const app=express(), server=http.createServer(app);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const port=server.address().port, base='http://127.0.0.1:'+port;
    installGate(app,db,port,()=>current);
    app.get('/api/demo',(req,res)=>res.json({id:req.actor.id}));
    return {base,close:async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
  }
  let server=await open();
  t.after(async()=>{await server.close();db.close();});
  const request=(url,options)=>fetch(server.base+url,{redirect:'manual',...options});
  const login=secret=>request('/auth/login',{method:'POST',headers:{Origin:server.base},body:new URLSearchParams({id,secret})});
  const get=cookie=>request('/api/demo',{headers:{Cookie:cookie}});
  assert.equal((await request('/')).status,303);
  assert.equal((await get('charly_session='+'0'.repeat(64))).status,401);
  assert.equal((await request('/auth/login')).status,200);
  assert.equal((await request('/auth/login',{method:'POST',headers:{Origin:'http://localhost:1111'}})).status,403);
  for(let i=0;i<5;i++) assert.equal((await login('000000')).status,401);
  assert.equal((await login('001234')).status,429);
  await server.close();
  server=await open();
  assert.equal((await login('001234')).status,429);
  current+=60001;
  const cookie=(await login('001234')).headers.get('set-cookie').split(';')[0];
  assert.equal((await get(cookie)).status,200);
  current+=30*60_000;
  assert.equal((await get(cookie)).status,401);
  const absolute=(await login('001234')).headers.get('set-cookie').split(';')[0];
  for (let i=0;i<16;i++) {
    current+=29*60_000;
    assert.equal((await get(absolute)).status,200);
  }
  current+=16*60_000;
  assert.equal((await get(absolute)).status,401);
  const active=(await login('001234')).headers.get('set-cookie').split(';')[0];
  db.prepare('UPDATE charly_accounts SET enabled=0 WHERE id=?').run(id);
  assert.equal((await get(active)).status,401);
  assert.equal((await login('001234')).status,401);
});

test('Plafond de sessions : un compte ne peut pas déconnecter les autres',async t=>{
  const {MAX_PER_ACCOUNT}=require('../auth-gate');
  const db=new Database(':memory:');
  db.exec(schema);
  const child=insertAccount(db,{key:'Jeune',name:'Jeune',role:'child',enabled:1});
  const adult=insertAccount(db,{key:'Adulte',name:'Adulte',role:'adult',enabled:1});
  db.prepare("INSERT INTO charly_credentials(account_id,type,hash) VALUES(?,'pin',?)").run(child,await hashSecret('001234','pin'));
  db.prepare("INSERT INTO charly_credentials(account_id,type,hash) VALUES(?,'password',?)").run(adult,await hashSecret('mot de passe adulte','password'));
  const app=express(), server=http.createServer(app);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  installGate(app,db,server.address().port);
  app.get('/api/demo',(req,res)=>res.json({id:req.actor.id}));
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));db.close();});
  const login=async(id,secret)=>{
    const r=await fetch(base+'/auth/login',{method:'POST',redirect:'manual',headers:{Origin:base},body:new URLSearchParams({id,secret})});
    assert.equal(r.status,303);
    return r.headers.get('set-cookie').split(';')[0];
  };
  const status=async cookie=>(await fetch(base+'/api/demo',{headers:{Cookie:cookie}})).status;
  const adultCookie=await login(adult,'mot de passe adulte');
  const childCookies=[];
  for (let i=0;i<MAX_PER_ACCOUNT+2;i++) childCookies.push(await login(child,'001234'));
  assert.equal(await status(adultCookie),200,'la session adulte survit');
  assert.equal(await status(childCookies[0]),401,'la plus ancienne session enfant est remplacée');
  assert.equal(await status(childCookies[1]),401);
  for (const cookie of childCookies.slice(2)) assert.equal(await status(cookie),200);
});
