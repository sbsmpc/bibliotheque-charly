'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// Linux : chaque fichier ouvert est revérifié par son chemin réel (/proc/self/fd), et les écritures se
// font par le descripteur du dossier, ce qui ferme la fenêtre entre vérification et écriture.
// macOS et Windows n'ont pas /proc : on vérifie que le fichier ouvert est bien celui du chemin contrôlé
// (même volume, même numéro de fichier, pas un lien), avant et après l'écriture.
const PROC = process.platform === 'linux';
const C = fs.constants;
const NOFOLLOW = C.O_NOFOLLOW || 0, NONBLOCK = C.O_NONBLOCK || 0;
function sameFile(fd, file) {
  const a = fs.fstatSync(fd), b = fs.lstatSync(file, { throwIfNoEntry: false });
  return !!b && !b.isSymbolicLink() && a.ino === b.ino && a.dev === b.dev;
}
function checkDirectory(directory) {
  const st = fs.lstatSync(directory);
  if (!st.isDirectory() || st.isSymbolicLink()) throw Error('Destination non autorisée');
}
// Ouvre le dossier (Linux) ; ailleurs, vérifie seulement qu'il s'agit d'un vrai dossier.
function openDirectory(directory) {
  if (!PROC) { checkDirectory(directory); return { fd: undefined, join: name => path.join(directory, name) }; }
  const fd = fs.openSync(directory, C.O_DIRECTORY | C.O_NOFOLLOW);
  if (fs.realpathSync('/proc/self/fd/' + fd) !== directory) { fs.closeSync(fd); throw Error('Destination non autorisée'); }
  return { fd, join: name => path.join('/proc/self/fd/' + fd, name) };
}

// Racine éventuellement atteinte par un lien (ex. /home → /var/home sur Fedora
// Silverblue) : la racine est canonicalisée, la cible est acceptée qu'elle soit
// exprimée depuis la racine donnée ou depuis la racine réelle, et aucun lien
// symbolique n'est toléré sous la racine.
function confined(root, target) {
  const given = path.resolve(root);
  const base = fs.realpathSync(given);
  const escapes = rel => rel === '..' || rel.startsWith('..'+path.sep) || path.isAbsolute(rel);
  const resolved = path.resolve(target);
  let relative = path.relative(given,resolved);
  if (escapes(relative)) relative = path.relative(base,resolved);
  if (escapes(relative)) throw Error('Chemin non autorisé');
  let current = base;
  for (const part of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current,part);
    if (fs.lstatSync(current).isSymbolicLink()) throw Error('Lien symbolique interdit');
  }
  return current;
}

function openRegular(root, target) {
  const filename = confined(root,target);
  const fd = fs.openSync(filename,C.O_RDONLY | NOFOLLOW | NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || !(PROC ? fs.realpathSync('/proc/self/fd/'+fd) === filename : sameFile(fd,filename))) throw Error('Fichier non autorisé');
    return {fd,stat};
  } catch (error) {
    fs.closeSync(fd);
    throw error;
  }
}
function copyExclusive(sourceRoot,source,targetRoot,targetDir,name) {
  const input=openRegular(sourceRoot,source);
  let parent, output;
  try {
    let directory=confined(targetRoot,targetRoot);
    for (const component of targetDir) {
      if (path.basename(component)!==component || ['','.','..'].includes(component)) throw Error('Destination invalide');
      const next=path.join(directory,component);
      try { fs.mkdirSync(next,{mode:0o700}); } catch (error) { if (error.code!=='EEXIST') throw error; }
      directory=confined(targetRoot,next);
    }
    const dir=openDirectory(directory);
    parent=dir.fd;
    if (path.basename(name)!==name || ['','.','..'].includes(name)) throw Error('Fichier invalide');
    const destination=dir.join(name);
    output=fs.openSync(destination,'wx',0o600);
    try {
      if (!PROC && !sameFile(output,destination)) throw Error('Destination non autorisée');
      const buffer=Buffer.alloc(64*1024);
      let bytes;
      while ((bytes=fs.readSync(input.fd,buffer,0,buffer.length,null))>0) {
        for (let offset=0;offset<bytes;) offset+=fs.writeSync(output,buffer,offset,bytes-offset);
      }
      fs.fsyncSync(output);
      if (fs.fstatSync(output).size!==input.stat.size) throw Error('Copie incomplète');
    } catch (error) {
      const written=fs.fstatSync(output);
      const entry=fs.lstatSync(destination,{throwIfNoEntry:false});
      if (entry?.ino===written.ino && entry.dev===written.dev) fs.unlinkSync(destination);
      throw error;
    }
    return input.stat.size;
  } finally {
    if (output!==undefined) fs.closeSync(output);
    if (parent!==undefined) fs.closeSync(parent);
    fs.closeSync(input.fd);
  }
}
function serveImage(res,root,file) {
  try {
    if (!['.jpg','.jpeg','.png','.webp'].includes(path.extname(file).toLowerCase())) return res.sendStatus(404);
    const {fd,stat}=openRegular(root,file);
    res.type(path.extname(file)).set('Content-Length',String(stat.size));
    if (res.req.method==='HEAD') { fs.closeSync(fd); return res.end(); }
    const stream = fs.createReadStream(null,{fd});
    stream.once('error',() => res.destroy());
    res.once('close',() => stream.destroy());
    stream.pipe(res);
  } catch { res.sendStatus(404); }
}
function imageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length<24) throw Error('Image invalide');
  if (buffer[0]===255 && buffer[1]===216 && buffer[2]===255 && buffer.at(-2)===255 && buffer.at(-1)===217) return '.jpg';
  if (buffer.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) && buffer.toString('ascii',12,16)==='IHDR' &&
      buffer.readUInt32BE(16)>0 && buffer.readUInt32BE(20)>0 &&
      buffer.subarray(-12).equals(Buffer.from('0000000049454e44ae426082','hex'))) return '.png';
  if (buffer.toString('ascii',0,4)==='RIFF' && buffer.toString('ascii',8,12)==='WEBP' &&
      buffer.readUInt32LE(4)===buffer.length-8 && ['VP8 ','VP8L','VP8X'].includes(buffer.toString('ascii',12,16))) return '.webp';
  throw Error('Image invalide');
}
async function saveImage(dir,buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length>8_000_000) throw Error('Image trop volumineuse');
  const ext=imageType(buffer);
  const format={'.jpg':'jpeg','.png':'png','.webp':'webp'}[ext];
  const sharp=require('sharp');
  const image=await sharp(buffer,{failOn:'warning',limitInputPixels:20_000_000})
    .resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).toFormat(format).toBuffer();
  fs.mkdirSync(dir,{mode:0o700,recursive:true});
  const base=confined(dir,dir);
  const target=openDirectory(base);
  try {
    const name=randomUUID()+ext;
    fs.writeFileSync(target.join(name),image,{flag:'wx',mode:0o600});
    if (!PROC) checkDirectory(base);
    return path.join(base,name);
  } finally { if (target.fd!==undefined) fs.closeSync(target.fd); }
}
async function fetchImage(url,allowedHost,maxBytes=3_000_000,fetcher=fetch) {
  const parsed = new URL(url);
  if (parsed.protocol!=='https:' || parsed.username || parsed.password || parsed.port || !allowedHost(parsed.hostname)) throw Error('Source image non autorisée');
  const response = await fetcher(parsed,{redirect:'error',signal:AbortSignal.timeout(12000)});
  try {
    if (!response.ok || !response.body || Number(response.headers.get('content-length'))>maxBytes) throw Error('Téléchargement image refusé');
    const chunks=[]; let size=0;
    for await (const chunk of response.body) {
      size+=chunk.length;
      if (size>maxBytes) throw Error('Image trop volumineuse');
      chunks.push(chunk);
    }
    const buffer=Buffer.concat(chunks);
    const mime={'.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp'}[imageType(buffer)];
    if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!==mime) throw Error('Type image invalide');
    return buffer;
  } finally {
    if (response.body && !response.body.locked) await response.body.cancel().catch(()=>{});
  }
}
module.exports = { confined,openRegular,copyExclusive,serveImage,saveImage,fetchImage };
