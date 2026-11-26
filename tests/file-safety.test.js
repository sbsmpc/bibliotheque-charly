'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const sharp=require('sharp');
const {openRegular,copyExclusive,fetchImage,saveImage}=require('../file-safety');

test('Médias : confinement, liens symboliques et copie sans écrasement',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'charly-files-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const source=path.join(root,'source'), target=path.join(root,'target'), file=path.join(source,'livre.pdf');
  fs.mkdirSync(source);fs.mkdirSync(target);fs.writeFileSync(file,'contenu');
  fs.symlinkSync(file,path.join(source,'lien.pdf'));
  assert.throws(()=>openRegular(source,path.join(source,'lien.pdf')),/Lien symbolique/);
  assert.throws(()=>openRegular(target,file),/Chemin non autorisé/);
  fs.symlinkSync(source,path.join(target,'lien'));
  assert.throws(()=>copyExclusive(source,file,target,['lien'],'copie.pdf'),/Lien symbolique/);
  assert.equal(copyExclusive(source,file,target,['auteur'],'copie.pdf'),7);
  assert.throws(()=>copyExclusive(source,file,target,['auteur'],'copie.pdf'),{code:'EEXIST'});
  assert.equal(fs.readFileSync(path.join(target,'auteur','copie.pdf'),'utf8'),'contenu');
});
test('Images : source, redirection, flux borné, MIME et décodage',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'charly-images-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const url='https://images.example.test/file.png', allow=host=>host==='images.example.test';
  const image=await sharp({create:{width:2,height:2,channels:3,background:'white'}}).png().toBuffer();
  const response=(data,mime='image/png')=>new Response(data,{headers:{'Content-Type':mime}});
  await assert.rejects(fetchImage('http://images.example.test/file.png',allow,3000,()=>assert.fail()),/non autorisée/);
  await assert.rejects(fetchImage('https://other.example.test/img.png',allow,3000,()=>assert.fail()),/non autorisée/);
  await assert.rejects(fetchImage(url,allow,10,()=>response(image)),/trop volumineuse/);
  await assert.rejects(fetchImage(url,allow,3000,()=>response(image,'image/jpeg')),/Type image/);
  const fetched=await fetchImage(url,allow,3000,(target,options)=>{
    assert.equal(options.redirect,'error');
    assert.ok(options.signal instanceof AbortSignal);
    return response(image);
  });
  assert.equal((await sharp(await saveImage(root,fetched)).metadata()).width,2);
  const fake=Buffer.alloc(30);fake.set([255,216,255]);fake.set([255,217],28);
  await assert.rejects(saveImage(root,fake));
});
