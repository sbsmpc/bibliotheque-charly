'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}
function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > 1024 || !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)) return false;
  const [salt, digest] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(digest,'hex'), Buffer.from(hashPassword(password,salt).split(':')[1],'hex'));
}
function installGate(app, dataDir, port) {
  const file = path.join(dataDir, 'operator.hash');
  const stored = fs.readFileSync(file,'utf8').trim();
  if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)) throw Error('Identifiant opérateur invalide');
  const sessions = new Map(); let nextAttempt = 0;
  const cookie = req => /(?:^|;\s*)charly_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  const page = '<!doctype html><html lang="fr"><meta charset="utf-8"><title>Connexion Charly</title><h1>Bibliothèque Charly</h1><form method="post" action="/auth/login"><label>Mot de passe opérateur <input type="password" name="password" required autocomplete="current-password"></label><button>Connexion</button></form></html>';
  app.use((req,res,next)=>{
    if (!['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host)) return res.sendStatus(403);
    res.set('Cache-Control','no-store');
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && !['http://localhost:'+port,'http://127.0.0.1:'+port].includes(req.headers.origin)) return res.sendStatus(403);
    next();
  });
  app.get('/auth/login', (req,res)=>res.type('html').send(page));
  app.post('/auth/login', require('express').urlencoded({extended:false,limit:'4kb'}), (req,res)=>{
    if (Date.now()<nextAttempt) return res.status(429).send('Réessayer dans quelques secondes');
    nextAttempt=Date.now()+2000;
    if (!verifyPassword(req.body?.password,stored)) return res.status(401).send('Connexion refusée');
    for (const [id,expiry] of sessions) if (expiry<Date.now()) sessions.delete(id);
    if (sessions.size>=100) sessions.delete(sessions.keys().next().value);
    sessions.delete(cookie(req)); const id=crypto.randomBytes(32).toString('hex'); sessions.set(id,Date.now()+8*3600000);
    res.cookie('charly_session',id,{httpOnly:true,sameSite:'strict',path:'/',maxAge:8*3600000}); res.redirect(303,'/');
  });
  app.post('/auth/logout',(req,res)=>{sessions.delete(cookie(req));res.clearCookie('charly_session',{path:'/'});res.redirect(303,'/auth/login');});
  app.use((req,res,next)=>{const id=cookie(req); if ((sessions.get(id)||0)>Date.now()) return next(); sessions.delete(id); if (req.path.startsWith('/api/')) return res.sendStatus(401); return res.redirect(303,'/auth/login');});
}
module.exports={hashPassword,verifyPassword,installGate};
