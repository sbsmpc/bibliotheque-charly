'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
// Format historique « sel:empreinte » de operator.hash, fichier d'entrée de la migration Alpha 2
// (scripts/operator.js). Les secrets des comptes utilisent hashSecret/verifySecret (accounts.js).
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}
function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > 1024 || !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)) return false;
  const [salt, digest] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(digest,'hex'), Buffer.from(hashPassword(password,salt).split(':')[1],'hex'));
}
const { verifySecret, hashSecret } = require('./accounts');
const HOUR = 3_600_000;
const MAX_PER_ACCOUNT = 5;
const MAX_TOTAL = 200;
const cookieOptions = { httpOnly: true, sameSite: 'strict', path: '/' };

// (v9.1, K-11) Sessions gardées au redémarrage : un fichier (options.sessionFile, dans le dossier de
// cache) contient l'empreinte SHA-256 de chaque jeton, jamais le jeton lui-même, ni l'empreinte du
// mot de passe (seulement une empreinte de celle-ci, pour invalider la session s'il change).
// Les règles d'expiration ne changent pas : 8 h au plus, 30 min d'inactivité.
const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
function installGate(app, db, port, now = Date.now, options = {}) {
  const sessions = new Map();
  const file = options.sessionFile || null;
  let saveTimer = null;
  const persist = (immediate = false) => {
    if (!file) return;
    clearTimeout(saveTimer);
    const write = () => {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
        const tmp = file + '.' + process.pid + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify([...sessions].map(([k, v]) => [sha(k), v])), { mode: 0o600 });
        fs.renameSync(tmp, file);
      } catch (error) { console.warn('Sessions non enregistrées : ' + error.message); }
    };
    if (immediate) write(); else { saveTimer = setTimeout(write, 5000); saveTimer.unref?.(); }
  };
  const stored = new Map();   // empreinte du jeton → session, relue au démarrage
  if (file) {
    try {
      const time = now();
      for (const [h, v] of JSON.parse(fs.readFileSync(file, 'utf8')))
        if (/^[a-f0-9]{64}$/.test(h) && v && time - v.started < 8 * HOUR && time - v.last < HOUR / 2) stored.set(h, v);
    } catch {}
  }
  // Un jeton présenté après redémarrage retrouve sa session par son empreinte.
  const lookup = key => {
    if (!key) return undefined;
    let s = sessions.get(key);
    if (!s && stored.size) { const h = sha(key); s = stored.get(h); if (s) { stored.delete(h); sessions.set(key, s); } }
    return s;
  };
  const attempts = new Set();
  let busy = 0;
  let windowStart = now();
  let used = 0;
  const token = req => /(?:^|;\s*)charly_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  const account = db.prepare('SELECT a.*, c.hash,c.type FROM charly_accounts a JOIN charly_credentials c ON a.id=c.account_id WHERE a.id=? AND enabled=1 AND tombstone=0');
  const failures = db.prepare('SELECT failures,blocked_until FROM charly_login_attempts WHERE account_id=?');
  const clear = db.prepare('DELETE FROM charly_login_attempts WHERE account_id=?');
  const record = db.prepare(`INSERT INTO charly_login_attempts(account_id,failures,blocked_until) VALUES(?,?,?)
    ON CONFLICT(account_id) DO UPDATE SET failures=excluded.failures,blocked_until=excluded.blocked_until,updated_at=CURRENT_TIMESTAMP`);
  const revoke = id => {
    for (const [key, session] of sessions) if (session.id === id) sessions.delete(key);
    for (const [h, session] of stored) if (session.id === id) stored.delete(h);
    persist(true);
  };
  const current = (session, time) => session && time - session.started < 8 * HOUR && time - session.last < HOUR / 2;
  // Plafonds : au plus MAX_PER_ACCOUNT sessions par compte (la plus ancienne du même compte est
  // remplacée) et MAX_TOTAL au total. Une connexion ne peut jamais évincer la session d'un autre compte :
  // au-delà du plafond global, la nouvelle connexion est refusée.
  const issue = (req,res,row) => {
    const time=now();
    for (const [key,session] of sessions) if (!current(session,time)) sessions.delete(key);
    sessions.delete(token(req));
    const mine=[...sessions].filter(([,session])=>session.id===row.id);
    if (mine.length>=MAX_PER_ACCOUNT) sessions.delete(mine[0][0]);
    if (sessions.size>=MAX_TOTAL) return false;
    const key=crypto.randomBytes(32).toString('hex');
    sessions.set(key,{id:row.id,started:time,last:time,hash:sha(row.hash),role:row.role});
    persist();
    res.cookie('charly_session',key,{...cookieOptions,maxAge:8*HOUR});
    return true;
  };
  const limited = () => {
    if (now() - windowStart >= 60_000) { windowStart = now(); used = 0; }
    return busy >= 2 || used >= 30;
  };
  app.disable('x-powered-by');
  // En-têtes de sécurité (RC 1) : calculés au démarrage, d'après le réglage externalMetadata.
  let externalImages = true;
  try { externalImages = require('./config').current().externalMetadata !== false; } catch {}
  const securityHeaders = require('./security-headers').headers({ externalImages });
  app.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', ...securityHeaders });
    if (![ 'localhost:' + port, '127.0.0.1:' + port ].includes(req.headers.host)) return res.sendStatus(403);
    const origin = 'http://' + req.headers.host;
    if ((req.headers.origin && req.headers.origin !== origin) ||
        (!['GET','HEAD','OPTIONS'].includes(req.method) && req.headers.origin !== origin)) return res.sendStatus(403);
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });
  // (9.1.1) Toujours avec { root } : sans lui, Express 5 refuse (404) tout chemin qui traverse un dossier
  // caché, comme ~/.local/share/… où l'installateur range Charly.
  const PUBLIC = path.join(__dirname, 'public');
  app.get('/auth/login', (req,res) => res.sendFile('login.html', { root: PUBLIC }));
  app.get('/auth/login.js', (req,res) => res.sendFile('login.js', { root: PUBLIC }));
  // Aide (9.2) : lisible sans connexion, pour qui ne parvient justement pas à se connecter.
  require('./help').install(app);
  // (9.2) Arrêt propre demandé localement (Windows n'a pas de signal d'arrêt entre processus) : le code
  // est dans charly.json, fichier du dossier cache lisible seulement par le compte qui a lancé Charly.
  if (options.stopToken && options.onStop) app.post('/auth/arret', (req, res) => {
    const given = Buffer.from(String(req.get('x-charly-arret') || '')), expected = Buffer.from(options.stopToken);
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return res.sendStatus(403);
    res.status(202).end();
    setImmediate(options.onStop);
  });
  app.get('/auth/avatars', (req,res) => res.json({ accounts: db.prepare('SELECT id,display_name AS name FROM charly_accounts WHERE enabled=1 AND tombstone=0 ORDER BY display_name COLLATE NOCASE').all() }));
  app.post('/auth/login', require('express').urlencoded({extended:false,limit:'4kb'}), async (req,res,next) => {
    const { id, secret } = req.body || {};
    const fail = status => res.status(status).send('Connexion refusée');
    if (typeof id !== 'string') return fail(401);
    if (limited() || attempts.has(id)) return fail(429);
    const row = account.get(id);
    const state = row && failures.get(row.id);
    if (state?.blocked_until > now()) return fail(429);
    if (!row) return fail(401);
    busy++; used++; attempts.add(id);
    try {
      const valid = await verifySecret(secret,row.hash);
      if (account.get(id)?.hash !== row.hash) return fail(401);
      if (!valid) {
        const count = (state?.failures || 0) + 1;
        record.run(id,count,count < 5 ? 0 : now() + 60_000 * 2 ** Math.min(count - 5, 5));
        return fail(401);
      }
      clear.run(id);
      if (!issue(req,res,row)) return fail(503);
      return res.redirect(303,'/');
    } catch (error) { return next(error); }
    finally { busy--; attempts.delete(id); }
  });
  app.use((req,res,next) => {
    const key = token(req), session = lookup(key), time = now();
    const row = current(session,time) && account.get(session.id);
    if (!row || sha(row.hash) !== session.hash || row.role !== session.role) {
      if (sessions.delete(key)) persist();
      return req.path.startsWith('/api/') || req.path.startsWith('/cover/') || req.method !== 'GET'
        ? res.sendStatus(401) : res.redirect(303,'/auth/login');
    }
    if (!(req.path==='/api/auth/me' && req.headers['x-charly-passive']==='1')) { session.last = time; persist(); }
    const {hash,type,...actor} = row;
    req.actor = actor;
    next();
  });
  app.post('/auth/logout',(req,res) => {
    sessions.delete(token(req));
    persist(true);
    res.clearCookie('charly_session',cookieOptions);
    res.redirect(303,'/auth/login');
  });
  return { revoke, flush: () => persist(true), changeSecret: async (req,res,next) => {
    const id = req.actor.id;
    if (limited() || attempts.has(id)) return res.sendStatus(429);
    busy++; used++; attempts.add(id);
    try {
      const row = account.get(id);
      if (!row || !await verifySecret(req.body.currentSecret,row.hash)) return res.sendStatus(403);
      let hash;
      try { hash = await hashSecret(req.body.secret,row.type); }
      catch { return res.status(400).json({error:'Secret invalide'}); }
      const key = token(req);
      if (!current(lookup(key),now()) || account.get(id)?.hash !== row.hash) return res.sendStatus(401);
      db.prepare('UPDATE charly_credentials SET hash=?,must_change=0,changed_at=CURRENT_TIMESTAMP WHERE account_id=?').run(hash,id);
      revoke(id);
      if (!issue(req,res,{...row,hash})) return res.sendStatus(503);
      clear.run(id);
      res.json({ok:true});
    } catch (error) { next(error); }
    finally { busy--; attempts.delete(id); }
  }};
}
module.exports = { hashPassword, verifyPassword, installGate, MAX_PER_ACCOUNT, MAX_TOTAL };
