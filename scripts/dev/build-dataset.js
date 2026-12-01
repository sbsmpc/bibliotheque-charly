#!/usr/bin/env node
'use strict';
// Construit un jeu de données Charly complet et réaliste à partir d'une bibliothèque synthétique,
// en passant par le VRAI parcours de l'application :
//   1. bibliothèque Calibre et vidéothèque générées (generate-library.js) ;
//   2. bases créées par `server.js --init-db` (famille de 5 profils) ;
//   3. passage au schéma 3 par la chaîne de migrations vérifiée ; comptes activés (mots de passe et PIN fictifs) ;
//   4. démarrage du serveur : indexation Calibre par le code de production (durée mesurée) ;
//   5. analyse de la vidéothèque par l'API administrateur ;
//   6. lectures, appréciations, partages, objectifs, suggestions et notes vidéo fictifs, écrits dans les bases.
// Nécessite les dépendances installées (npm ci). Aucune donnée réelle.
//
// Usage : node scripts/dev/build-dataset.js --livres 7000 --videos 2000 --sortie <dossier neuf> [--graine 42]
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { generate } = require('./generate-library');

const REPO = path.join(__dirname, '..', '..');
const FAMILY = [['Admin', 'admin'], ['Papa', 'adult'], ['Maman', 'adult'], ['Léa', 'child'], ['Tom', 'child']];
const PASSWORD = 'mot de passe de démonstration', PIN = '246810';

const freePort = () => new Promise(resolve => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

async function build({ livres, videos, sortie, graine = 42, log = () => {} }) {
  const timings = {};
  let t = Date.now();
  const expected = generate({ livres, videos, sortie, graine });
  timings.generationMs = Date.now() - t;
  const data = path.join(sortie, 'données'), backups = path.join(sortie, 'sauvegardes'), cache = path.join(sortie, 'cache');
  const port = await freePort();
  // Environnement hermétique : aucune variable Charly du terminal (niveau de journal, dossiers, port…)
  // ne doit changer le jeu de données ni la façon dont on attend le serveur.
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CHARLY_|CALIBRE_|VIDEO_|EXPORT_|KINDLE_|PORT$|NODE_ENV$|FORCE_COLOR$)/.test(k)));
  const env = { ...clean, NO_COLOR: '1', CHARLY_LOG_LEVEL: 'info', CHARLY_DATA_DIR: data, CHARLY_BACKUP_DIR: backups, CHARLY_CACHE_DIR: cache, CALIBRE_ROOT: expected.calibreRoot, VIDEO_ROOT: expected.videoRoot,
    EXPORT_ROOT: path.join(sortie, 'exports'), PORT: String(port), CHARLY_CONFIG: path.join(sortie, 'absent.json'),
    CHARLY_ADMIN: 'Admin', CHARLY_PROFILES: FAMILY.map(f => f[0]).join(','), CHARLY_ALPHA2_TEST_COPY: '' };
  fs.mkdirSync(data, { recursive: true });
  execFileSync(process.execPath, ['server.js', '--init-db'], { cwd: REPO, env, stdio: 'ignore' });
  fs.writeFileSync(path.join(data, 'operator.hash'), require('../../auth-gate').hashPassword(PASSWORD), { mode: 0o600 });
  await require('../../migrations').upgrade(data, { admin: 'Admin', backupDir: backups });
  const accounts = require('../../accounts');
  {
    const db = new DatabaseSync(path.join(data, 'library.sqlite'));
    const ids = Object.fromEntries(db.prepare('SELECT legacy_key,id FROM charly_accounts').all().map(a => [a.legacy_key, a.id]));
    for (const [name, role] of FAMILY.slice(1)) await accounts.configureAccount(db, ids.Admin, ids[name], role === 'child' ? PIN : PASSWORD, role);
    // Dates de naissance fictives : Léa 14 ans, Tom 8 ans (l'âge conditionne les vidéos 12+ et 16+, en plus de la permission).
    const year = new Date().getUTCFullYear();
    for (const [name, age] of [['Papa', 45], ['Maman', 43], ['Léa', 14], ['Tom', 8]]) db.prepare('UPDATE charly_profiles SET birth_date=? WHERE name=?').run(`${year - age}-01-01`, name);
    // Enfants : catégorie « tout public », tous styles ; 12+ pour Léa.
    db.prepare(`UPDATE charly_profiles SET categories='["tout public"]', styles=? WHERE name IN ('Léa','Tom')`).run(JSON.stringify(['', 'autre', 'aventure', 'humour', 'fantastique', 'policier', 'manga']));
    db.prepare("INSERT INTO charly_account_permissions(account_id,permission,value) VALUES(?, 'video_12', 1)").run(ids['Léa']);
    db.close();
  }
  log('Bases créées et migrées ; démarrage du serveur pour l\'indexation…');
  t = Date.now();
  const server = spawn(process.execPath, ['server.js'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  const indexed = new Promise((resolve, reject) => {
    const onData = d => { out += d; const m = /Synchronisation Calibre : (?:\x1b\[[0-9;]*m)*(\d+)/.exec(out); if (m) resolve(Number(m[1])); if (/reportée/.test(out)) reject(Error(out)); };
    server.stdout.on('data', onData); server.stderr.on('data', onData);
    server.once('exit', code => reject(Error('Serveur arrêté (' + code + ') : ' + out.slice(-800))));
    // Jamais d'attente sans fin : au bout de 2 minutes, on dit ce que le serveur a affiché.
    setTimeout(() => reject(Error('Indexation non terminée après 2 minutes. Sortie du serveur :\n' + out.slice(-1500))), 120000).unref();
  });
  try {
    timings.indexedBooks = await indexed;
    timings.indexationMs = Date.now() - t;
    const base = `http://127.0.0.1:${port}`;
    const adminId = (await (await fetch(base + '/auth/avatars')).json()).accounts.find(a => a.name === 'Admin').id;
    const login = await fetch(base + '/auth/login', { method: 'POST', redirect: 'manual', headers: { Origin: base }, body: new URLSearchParams({ id: adminId, secret: PASSWORD }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    t = Date.now();
    const scan = await (await fetch(base + '/api/videos/scan', { method: 'POST', headers: { Cookie: cookie, Origin: base, 'Content-Type': 'application/json' }, body: '{}' })).json();
    timings.videoScanMs = Date.now() - t;
    timings.scannedVideos = scan.scanned;
  } finally {
    server.kill('SIGTERM');
    await new Promise(r => server.exitCode !== null ? r() : server.once('exit', r));
  }
  // Activité fictive de la famille, écrite directement (schéma 3).
  t = Date.now();
  const r = rng(graine + 1);
  const db = new DatabaseSync(path.join(data, 'library.sqlite'));
  const books = db.prepare('SELECT id FROM books WHERE hidden=0').all().map(b => b.id);
  const accountsByKey = Object.fromEntries(db.prepare('SELECT legacy_key,id FROM charly_accounts').all().map(a => [a.legacy_key, a.id]));
  const insReading = db.prepare(`INSERT OR IGNORE INTO charly_reading(profile,book_id,status,appreciation,comment,started_at,finished_at,added_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)`);
  const insLog = db.prepare('INSERT INTO charly_reading_log(profile,book_id,finished_at,approx) VALUES(?,?,?,0)');
  const insShare = db.prepare('INSERT OR IGNORE INTO charly_reading_shares(account_id,book_id,share_status,share_rating,share_comment) VALUES(?,?,?,?,?)');
  const insPlan = db.prepare('INSERT OR IGNORE INTO charly_year_plan(profile,year,book_id,priority,note,added_by) VALUES(?,2026,?,?,?,?)');
  const insPick = db.prepare('INSERT OR IGNORE INTO charly_parent_picks(child_profile,book_id,parent_profile,message) VALUES(?,?,?,?)');
  const day = () => new Date(Date.UTC(2018, 0, 1) + Math.floor(r() * 3200) * 86_400_000).toISOString().slice(0, 10);
  const counts = { readings: 0, logs: 0, shares: 0 };
  db.exec('BEGIN');
  for (const [name] of FAMILY) {
    const share = Math.floor(books.length * (0.08 + r() * 0.12));
    for (let i = 0; i < share; i++) {
      const book = books[Math.floor(r() * books.length)];
      const k = r(), status = k < 0.6 ? 'lu' : k < 0.7 ? 'en_cours' : k < 0.95 ? 'envie' : 'abandonne';
      const finished = status === 'lu' ? day() : null;
      const appreciation = status === 'lu' ? [null, 'adore', 'bien', 'moyen', 'pas_aime'][Math.floor(r() * 5)] : null;
      const comment = status === 'lu' && r() < 0.2 ? `Commentaire fictif de ${name} n°${i}` : '';
      if (!insReading.run(name, book, status, appreciation, comment, status === 'en_cours' ? day() : null, finished, day() + ' 10:00:00', day() + ' 10:00:00').changes) continue;
      counts.readings++;
      if (finished) { insLog.run(name, book, finished); counts.logs++; if (r() < 0.1) { insLog.run(name, book, day()); counts.logs++; } }
      if (status === 'lu' && r() < 0.1) { insShare.run(accountsByKey[name], book, 1, Number(r() < 0.7), Number(r() < 0.3)); counts.shares++; }
    }
    for (let i = 0; i < 10; i++) insPlan.run(name, books[Math.floor(r() * books.length)], Math.floor(r() * 3), '', name);
  }
  for (const child of ['Léa', 'Tom']) for (let i = 0; i < 20; i++) insPick.run(child, books[Math.floor(r() * books.length)], 'Maman', 'Suggestion fictive');
  db.exec('COMMIT');
  db.close();
  const v = new DatabaseSync(path.join(data, 'videos.sqlite'));
  const vids = v.prepare('SELECT id FROM videos').all().map(x => x.id);
  const insRating = v.prepare('INSERT OR IGNORE INTO video_ratings(profile,video_id,rating,watched) VALUES(?,?,?,?)');
  v.exec('BEGIN');
  for (const [name] of FAMILY) for (let i = 0; i < Math.floor(vids.length * 0.1); i++) insRating.run(name, vids[Math.floor(r() * vids.length)], 1 + Math.floor(r() * 5), Number(r() < 0.6));
  // Classification de la moitié des vidéos (le reste « non classifié »).
  const setClass = v.prepare('UPDATE videos SET classification=? WHERE id=?');
  for (const id of vids) if (r() < 0.5) setClass.run(['tout_public', '12+', '16+', '18+'][Math.floor(r() * 4)], id);
  v.exec('COMMIT');
  v.close();
  timings.seedMs = Date.now() - t;
  const result = { expected, timings, counts, family: FAMILY.map(([name, role]) => ({ name, role, secret: role === 'child' ? PIN : PASSWORD })), dataDir: data, env: { ...Object.fromEntries(Object.entries(env).filter(([k]) => /^(CHARLY_|CALIBRE_|VIDEO_|EXPORT_|PORT)/.test(k))) } };
  fs.writeFileSync(path.join(sortie, 'jeu-de-donnees.json'), JSON.stringify(result, null, 2));
  return result;
}

module.exports = { build, FAMILY, PASSWORD, PIN };
if (require.main === module) {
  const v = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  if (!v('--sortie')) { console.error('Usage : build-dataset.js --livres N --videos M --sortie <dossier neuf> [--graine 42]'); process.exit(2); }
  build({ livres: Number(v('--livres') || 1000), videos: Number(v('--videos') || 200), sortie: path.resolve(v('--sortie')), graine: Number(v('--graine') || 42), log: m => console.error(m) })
    .then(r => console.log(JSON.stringify({ timings: r.timings, counts: r.counts, livres: r.expected.books, videos: r.expected.videos.total }, null, 1)))
    .catch(e => { console.error(e.message); process.exitCode = 1; });
}
