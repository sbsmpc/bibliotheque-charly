'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const {makeFixture,start,secret,pin}=require('./fixtures/alpha2-server');
const rules=require('../route-policy.json');

test('Serveur réel : comptes, politique des routes, confidentialité et fichiers',async t=>{
  const fixture=await makeFixture();
  let server;
  t.after(async()=>{if(server)await server.stop();fixture.cleanup();});
  server=await start(fixture);
  const request=(pathname,{method='GET',cookie,body,origin=server.origin,host}={})=>fetch(server.origin+pathname,{
    method,redirect:'manual',headers:{...(cookie?{Cookie:cookie}:{}),...(method==='GET'||origin===null?{}:{Origin:origin}),
      ...(host?{Host:host}:{}),...(body instanceof URLSearchParams?{}:body?{'Content-Type':'application/json'}:{})},
    body:body instanceof URLSearchParams?body:body?JSON.stringify(body):undefined
  });
  async function login(key,value,old) {
    const response=await request('/auth/login',{method:'POST',cookie:old,body:new URLSearchParams({id:fixture.ids[key],secret:value})});
    assert.equal(response.status,303);
    const cookie=response.headers.get('set-cookie');
    assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);
    return cookie.split(';')[0];
  }
  const avatars=await request('/auth/avatars');
  assert.equal(avatars.headers.get('cache-control'),'no-store');
  assert.deepEqual(Object.keys((await avatars.json()).accounts[0]).sort(),['id','name']);
  for (const route of Object.keys(rules)) {
    const [method,pattern]=route.split(' ');
    const pathname=pattern.replace(/:[^/]+/g,'fixture');
    assert.equal((await request(pathname,{method})).status,401,route);
  }
  assert.equal((await request('/charly-auth.js')).status,303);
  const wrongHost=await new Promise((resolve,reject)=>http.get(server.origin+'/auth/avatars',{headers:{Host:'example.org'}},res=>{res.resume();resolve(res.statusCode);}).on('error',reject));
  assert.equal(wrongHost,403);
  assert.equal((await request('/auth/login',{method:'POST',origin:null,body:new URLSearchParams()})).status,403);
  const child=await login('Jeune',pin);
  const adult=await login('Adulte',secret);
  const admin=await login('Admin',secret);
  const get=(url,cookie)=>request(url,{cookie});
  const records=async(url,cookie)=>(await get(url,cookie)).json();
  const post=(url,cookie,body,method='POST')=>request(url,{method,cookie,body});
  for (const [route,rule] of Object.entries(rules)) {
    if (rule!=='admin') continue;
    const [method,pattern]=route.split(' ');
    assert.equal((await request(pattern.replace(/:[^/]+/g,'fixture'),{method,cookie:child})).status,403,route);
  }
  const own=await records('/api/auth/me',child);assert.equal(own.role,'child');
  assert.equal((await get('/api/books?profile=Admin',child)).status,403);
  assert.deepEqual((await records('/api/profile-settings',admin)).profiles.map(row=>row.profile),['Admin']);
  assert.equal((await post('/api/profile-settings',admin,{targetProfile:'Adulte'})).status,403);
  const summary=await records('/api/books/visible/summary',child);
  assert.equal(summary.summary,'Résumé de la fixture');
  assert.ok(!JSON.stringify(summary).includes(fixture.root));
  assert.equal((await post('/api/me/reading',child,{profile:'Admin',bookId:'visible',status:'lu'})).status,403);
  assert.equal((await get('/api/me/readings?target=Adulte',admin)).status,403);
  const catalogue=await records('/api/books?limit=1',child);
  assert.equal(catalogue.total,1);assert.deepEqual(catalogue.items.map(b=>b.id),['visible']);
  assert.equal((await request('/cover/categorie',{method:'HEAD',cookie:child})).status,404);
  assert.equal((await get('/api/books/categorie/summary',child)).status,404);
  assert.deepEqual((await records('/api/videos',child)).items.map(f=>f.id),['tout_public']);
  assert.equal((await records('/api/videos',adult)).items.length,5);
  assert.equal((await get('/api/videos/poster/18%2B',child)).status,404);
  assert.equal((await post('/api/videos/rating',child,{id:'18+',rating:5})).status,404);
  assert.equal((await records('/api/books/visible/detail',admin)).family.length,0);
  const share=(data)=>post('/api/me/shares/visible',adult,data,'PUT');
  assert.equal((await share({status:false,rating:false,comment:true})).status,200);
  const family=(await records('/api/books/visible/detail',admin)).family;
  assert.equal(family[0].comment,'secret historique');
  assert.equal(family[0].appreciation,null);
  assert.equal(family[0].status,null);
  assert.equal((await share({status:false,rating:false,comment:false})).status,200);
  assert.equal((await records('/api/books/visible/detail',admin)).family.length,0);
  assert.equal((await post('/api/export',child,{bookIds:['visible','categorie']})).status,404);
  assert.deepEqual(fs.readdirSync(fixture.env.EXPORT_ROOT),[]);
  assert.equal((await post('/api/export',child,{bookIds:['visible']})).status,200);
  assert.equal((await post('/api/kindle/send',child,{bookIds:['visible']})).status,403);
  assert.equal((await post('/api/me/import-legacy-list',child,{key:'Adulte',bookIds:['visible']})).status,403);
  for (let i=0;i<2;i++) assert.equal((await post('/api/me/import-legacy-list',child,{key:'Jeune',bookIds:['visible','visible']})).status,200);
  assert.equal((await post('/api/family/picks',admin,{child:'Adulte',bookId:'visible'})).status,400);
  assert.equal((await post('/api/family/guided',admin,{child:'Jeune',bookId:'visible',year:2026,note:'Lecture guidée'})).status,200);
  assert.equal((await records('/api/reading/years?year=2026',child)).items.length,0);
  assert.equal((await post('/api/admin/accounts/'+fixture.ids.Admin,admin,{enabled:false},'PATCH')).status,403);
  assert.equal((await post('/api/admin/accounts/'+fixture.ids.Jeune,admin,{permissions:{video_12:true}},'PATCH')).status,200);
  assert.equal((await get('/api/auth/me',child)).status,401);
  const switched=await login('Jeune',pin,adult);
  assert.deepEqual((await records('/api/videos',switched)).items.map(f=>f.id).sort(),['12+','tout_public']);
  assert.equal((await records('/api/videos/categories',switched)).items.length,2);
  assert.equal((await get('/api/auth/me',adult)).status,401);
  assert.equal((await request('/auth/logout',{cookie:switched,method:'POST'})).status,303);
  assert.equal((await get('/api/auth/me',switched)).status,401);
  assert.equal((await get('/api/inconnue',admin)).status,404);
  assert.equal((await request('/api/books',{method:'OPTIONS'})).status,204);
  assert.equal((await request('/api/books',{method:'HEAD',cookie:admin})).status,200);
  const next=await post('/api/auth/change-secret',admin,{currentSecret:secret,secret:'nouveau secret fixture'});
  assert.equal(next.status,200);
  const rotated=next.headers.get('set-cookie').split(';')[0];
  assert.equal((await get('/api/auth/me',admin)).status,401);
  assert.equal((await get('/api/auth/me',rotated)).status,200);
});
