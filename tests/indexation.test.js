'use strict';
// Lots 3b/3c — indexation Calibre et vidéo réelles sur une bibliothèque synthétique de 1 000 livres.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { build, PASSWORD } = require('../scripts/dev/build-dataset');

test('Indexation réelle : comptes exacts, réindexation, déplacement, suppression, disque absent', { timeout: 10 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "charly indexation l'été "));
  let server = null;
  // Serveur arrêté avant d'effacer ses fichiers (Windows refuse d'effacer un fichier ouvert).
  t.after(async () => { if (server) await require('./fixtures/stop-server').stopServer(server, { cacheDir: r.env.CHARLY_CACHE_DIR, port: r.env.PORT }); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  const r = await build({ livres: 1000, videos: 300, sortie: root });
  const e = r.expected;
  const q = (sql, ...a) => { const db = new DatabaseSync(path.join(r.dataDir, 'library.sqlite'), { readOnly: true }); try { return db.prepare(sql).all(...a).map(row => ({ ...row })); } finally { db.close(); } };
  const one = (sql, ...a) => Object.values(q(sql, ...a)[0])[0];
  // Comptes exacts après la première indexation.
  assert.equal(r.timings.indexedBooks, e.books);
  assert.equal(one('SELECT count(*) FROM books'), e.books, 'aucun doublon');
  assert.equal(one("SELECT count(*) FROM books WHERE type='bd'"), e.bd);
  assert.equal(one("SELECT count(DISTINCT series) FROM books WHERE series!=''"), e.series);
  assert.equal(one("SELECT count(*) FROM books WHERE series_index LIKE '%.5'"), e.decimalVolumes, 'tomes décimaux conservés');
  assert.equal(one("SELECT count(*) FROM books WHERE isbn!=''"), e.isbn);
  assert.equal(one("SELECT count(*) FROM books WHERE cover_path!=''"), e.covers);
  assert.equal(one('SELECT count(*) FROM books WHERE calibre_id IS NOT NULL'), e.books, 'identifiants Calibre reliés');
  assert.equal(one("SELECT count(*) FROM books WHERE author LIKE '% & %'"), e.multiAuthor);
  assert.equal(r.timings.scannedVideos, e.videos.total);
  const v = new DatabaseSync(path.join(r.dataDir, 'videos.sqlite'), { readOnly: true });
  assert.equal(v.prepare("SELECT count(*) n FROM videos WHERE type='serie' AND season IS NOT NULL AND episode IS NOT NULL").get().n, e.videos.serie);
  v.close();
  const readings = one('SELECT count(*) FROM charly_reading');
  assert.ok(readings > 0);

  // Serveur redémarré : réindexations successives.
  const env = { ...process.env, ...r.env };
  server = spawn(process.execPath, require('../control').nodeArgs(path.join(__dirname, '..')), { cwd: path.join(__dirname, '..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; server.stdout.on('data', d => { out += d; }); server.stderr.on('data', d => { out += d; });
  const base = `http://127.0.0.1:${r.env.PORT}`;
  for (let i = 0; i < 200 && !/Synchronisation Calibre/.test(out); i++) await new Promise(res => setTimeout(res, 100));
  const adminId = (await (await fetch(base + '/auth/avatars')).json()).accounts.find(a => a.name === 'Admin').id;
  const cookie = (await fetch(base + '/auth/login', { method: 'POST', redirect: 'manual', headers: { Origin: base }, body: new URLSearchParams({ id: adminId, secret: PASSWORD }) })).headers.get('set-cookie').split(';')[0];
  const scan = async () => fetch(base + '/api/scan', { method: 'POST', headers: { Cookie: cookie, Origin: base, 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal((await scan()).status, 200);
  assert.equal(one('SELECT count(*) FROM books'), e.books, 'réindexation idempotente');

  // Livre déplacé par Calibre (dossier renommé, metadata.db mis à jour) : même identifiant, lectures conservées.
  const [moved] = q("SELECT b.id,b.folder_path,b.calibre_id,count(r.book_id) n FROM books b JOIN charly_reading r ON r.book_id=b.id GROUP BY b.id LIMIT 1");
  const newFolder = moved.folder_path + ' (déplacé)';
  fs.renameSync(moved.folder_path, newFolder);
  const meta = new DatabaseSync(path.join(e.calibreRoot, 'metadata.db'));
  meta.prepare('UPDATE books SET path=? WHERE id=?').run(path.relative(e.calibreRoot, newFolder).split(path.sep).join('/'), moved.calibre_id);
  meta.close();
  assert.equal((await scan()).status, 200);
  assert.deepEqual(q('SELECT id,folder_path FROM books WHERE calibre_id=?', moved.calibre_id), [{ id: moved.id, folder_path: newFolder }]);
  assert.equal(one('SELECT count(*) FROM charly_reading WHERE book_id=?', moved.id), moved.n);
  assert.equal(one('SELECT count(*) FROM books'), e.books);

  // Livre supprimé : masqué (pas effacé), lectures conservées.
  const [gone] = q("SELECT b.id,b.folder_path FROM books b JOIN charly_reading r ON r.book_id=b.id WHERE b.id!=? LIMIT 1", moved.id);
  const keep = one('SELECT count(*) FROM charly_reading WHERE book_id=?', gone.id);
  fs.renameSync(gone.folder_path, path.join(root, 'livre-retiré'));
  assert.equal((await scan()).status, 200);
  assert.deepEqual(q('SELECT hidden,stale_calibre FROM books WHERE id=?', gone.id), [{ hidden: 1, stale_calibre: 1 }]);
  assert.equal(one('SELECT count(*) FROM charly_reading WHERE book_id=?', gone.id), keep);
  fs.renameSync(path.join(root, 'livre-retiré'), gone.folder_path);
  assert.equal((await scan()).status, 200);
  assert.deepEqual(q('SELECT hidden,stale_calibre FROM books WHERE id=?', gone.id), [{ hidden: 0, stale_calibre: 0 }], 'réapparition');

  // Disque démonté (point de montage vide) : refus, catalogue intact.
  const away = path.join(root, 'disque-débranché');
  fs.renameSync(e.calibreRoot, away);
  fs.mkdirSync(e.calibreRoot);
  const refused = await scan();
  assert.equal(refused.status, 409, 'disque absent : conflit d\'état, message conservé');
  assert.match((await refused.json()).error, /disque absent/);
  assert.equal(one('SELECT count(*) FROM books WHERE hidden=0'), e.books);
  // Disparition massive (dossier partiellement présent) : rien n'est masqué.
  fs.rmdirSync(e.calibreRoot);
  fs.renameSync(away, e.calibreRoot);
  const authors = fs.readdirSync(e.calibreRoot).filter(n => n !== 'metadata.db' && !n.startsWith('metadata.db'));
  const parked = path.join(root, 'auteurs-absents');
  fs.mkdirSync(parked);
  for (const a of authors.slice(0, Math.ceil(authors.length * 0.8))) fs.renameSync(path.join(e.calibreRoot, a), path.join(parked, a));
  assert.equal((await scan()).status, 200);
  assert.equal(one('SELECT count(*) FROM books WHERE hidden=0'), e.books, 'disparition massive ignorée');
  assert.match(out, /disparition massive ignorée/);
});
