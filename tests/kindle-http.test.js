'use strict';
// Lot 3e — export et Kindle par le vrai serveur, avec une liseuse simulée
// (dossier + fichier de montage fictif, lu seulement avec NODE_ENV=test).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Export et Kindle simulé : droits, copie sans écrasement, inventaire, appareil absent', { skip: process.platform === 'win32' && 'liseuse : Linux et macOS', timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'charly export ')));
  const ds = await build({ livres: 60, videos: 5, sortie: path.join(root, 'jeu'), graine: 9 });

  // Livres choisis : un livre (EPUB) qui reçoit un MOBI, un livre « adultes » avec MOBI,
  // un livre sans MOBI, un PDF/CBZ exportable.
  const lib = new DatabaseSync(path.join(ds.dataDir, 'library.sqlite'));
  const epubs = lib.prepare("SELECT id,title,author,folder_path,files FROM books WHERE files LIKE '%.epub%' ORDER BY id LIMIT 3").all().map(r => ({ ...r }));
  const exportable = { ...lib.prepare("SELECT id,title,author,folder_path,files FROM books WHERE files LIKE '%.cbz%' OR files LIKE '%.pdf%' ORDER BY id LIMIT 1").get() };
  const [visible, adult, noMobi] = epubs;
  lib.prepare("UPDATE books SET category='adultes' WHERE id=?").run(adult.id);
  lib.close();
  const mobiName = book => JSON.parse(book.files)[0].replace(/\.epub$/, ' : édition.mobi');
  for (const book of [visible, adult]) fs.writeFileSync(path.join(book.folder_path, mobiName(book)), 'MOBI ' + book.id);

  // Liseuse simulée, déjà porteuse du livre « adultes » et de notes de lecture.
  const media = path.join(root, 'media') + path.sep;
  const device = path.join(media, 'Kindle');
  const docs = path.join(device, 'documents');
  fs.mkdirSync(path.join(docs, 'Ancien.sdr'), { recursive: true });
  fs.writeFileSync(path.join(docs, 'Ancien.sdr', 'notes.mbp'), 'notes');
  fs.writeFileSync(path.join(docs, mobiName(adult)), 'déjà sur la liseuse');
  const mounts = path.join(root, 'mounts');
  const mount = (opts = 'rw') => fs.writeFileSync(mounts, `/dev/sdz1 ${device.replace(/ /g, '\\040')} vfat ${opts},nosuid 0 0\n`);
  mount();
  const exportRoot = path.join(root, 'exports');
  Object.assign(ds.env, { NODE_ENV: 'test', CHARLY_TEST_MOUNTS: mounts, KINDLE_MOUNT_PREFIXES: media, EXPORT_ROOT: exportRoot });
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), papa = await s.as('Papa');
  let tom = await s.as('Tom');
  assert.equal((await admin.post('/api/scan', {})).status, 200); // prise en compte des MOBI ajoutés

  // Enfant sans permission : 403 partout.
  assert.equal((await tom.get('/api/kindle/status')).status, 403);
  assert.equal((await tom.post('/api/kindle/send', { profile: 'Tom', bookId: visible.id })).status, 403);
  assert.equal((await tom.get('/api/kindle/books?profile=Tom')).status, 403);
  assert.equal((await tom.post('/api/export', { profile: 'Tom', bookIds: [exportable.id] })).status, 403);

  // État de la liseuse.
  const status = await papa.get('/api/kindle/status');
  assert.equal(status.status, 200);
  assert.equal(status.data.connected, true);
  assert.equal(status.data.writable, true);
  assert.equal(status.data.name, 'Kindle');

  // Envoi : copié sous documents/<auteur>/<nom FAT>, sans « : » ; second envoi sans écrasement.
  const sent = await papa.post('/api/kindle/send', { profile: 'Papa', bookIds: [visible.id, noMobi.id] });
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  const [r1, r2] = sent.data.results;
  assert.equal(r1.status, 'sent', JSON.stringify(r1));
  assert.equal(r2.status, 'unsupported');
  const authorDirs = fs.readdirSync(docs).filter(n => n !== 'Ancien.sdr' && !n.endsWith('.mobi'));
  assert.equal(authorDirs.length, 1);
  const copied = path.join(docs, authorDirs[0], r1.file);
  assert.equal(fs.readFileSync(copied, 'utf8'), 'MOBI ' + visible.id);
  assert.doesNotMatch(r1.file, /[:*?"<>|]/);
  fs.writeFileSync(copied, 'annotations conservées');
  const again = await papa.post('/api/kindle/send', { profile: 'Papa', bookId: visible.id });
  assert.equal(again.data.results[0].status, 'exists');
  assert.equal(again.data.results[0].message, 'Déjà présent');
  assert.equal(fs.readFileSync(copied, 'utf8'), 'annotations conservées');
  assert.equal(fs.readFileSync(path.join(docs, 'Ancien.sdr', 'notes.mbp'), 'utf8'), 'notes');

  // Sélections invalides.
  assert.equal((await papa.post('/api/kindle/send', { profile: 'Papa', bookIds: [] })).status, 400);
  assert.equal((await papa.post('/api/kindle/send', { profile: 'Papa', bookIds: Array.from({ length: 101 }, (_, i) => 'x' + i) })).status, 400);
  assert.equal((await papa.post('/api/kindle/send', { profile: 'Papa', bookIds: [42] })).status, 400);
  assert.equal((await papa.post('/api/kindle/send', { profile: 'Papa', bookIds: ['inexistant'] })).status, 404);

  // Inventaire : le livre « adultes » présent sur la liseuse est vu par Papa…
  const papaInv = await papa.get('/api/kindle/books?profile=Papa');
  assert.equal(papaInv.status, 200);
  assert.ok(papaInv.data.items.some(i => i.bookId === adult.id));
  assert.ok(papaInv.data.items.some(i => i.bookId === visible.id));
  assert.ok(!papaInv.data.items.some(i => /\.mbp$/.test(i.name)));

  // …mais pas par Tom, même avec les permissions Kindle ; l'envoi de ce livre lui est refusé.
  const tomId = (await admin.get('/api/charly/profiles')).data.profiles.find(p => p.name === 'Tom').id;
  assert.equal((await admin.patch('/api/admin/accounts/' + tomId, { permissions: { kindle: true, kindle_inventory: true, export: true } })).status, 200);
  tom = await s.relogin('Tom');
  const tomInv = await tom.get('/api/kindle/books?profile=Tom');
  assert.equal(tomInv.status, 200);
  assert.ok(!tomInv.data.items.some(i => i.bookId === adult.id), 'livre adultes caché à Tom');
  const before = fs.readdirSync(docs, { recursive: true }).sort();
  assert.equal((await tom.post('/api/kindle/send', { profile: 'Tom', bookIds: [adult.id] })).status, 404);
  assert.equal((await tom.post('/api/export', { profile: 'Tom', bookIds: [adult.id] })).status, 404);
  assert.deepEqual(fs.readdirSync(docs, { recursive: true }).sort(), before);

  // Export : copie, puis second export sans écrasement.
  const exp = await papa.post('/api/export', { profile: 'Papa', bookIds: [exportable.id] });
  assert.equal(exp.status, 200, JSON.stringify(exp.data));
  assert.equal(exp.data.copiedCount, 1);
  const exportedFile = path.join(exportRoot, fs.readdirSync(exportRoot)[0]);
  assert.ok(fs.statSync(exportedFile).isDirectory());
  const exp2 = await papa.post('/api/export', { profile: 'Papa', bookIds: [exportable.id] });
  assert.equal(exp2.data.copiedCount, 0);
  assert.equal(exp2.data.skippedCount, 1);
  assert.equal((await papa.post('/api/export', { profile: 'Papa', bookIds: [] })).status, 400);

  // Liseuse en lecture seule, puis débranchée.
  mount('ro');
  assert.equal((await papa.get('/api/kindle/status')).data.writable, false);
  const ro = await papa.post('/api/kindle/send', { profile: 'Papa', bookId: visible.id });
  assert.equal(ro.status, 409);
  assert.match(ro.data.error, /lecture seule/);
  fs.writeFileSync(mounts, '');
  assert.deepEqual((await papa.get('/api/kindle/status')).data, { connected: false, message: 'Aucun Kindle USB monté' });
  assert.equal((await papa.post('/api/kindle/send', { profile: 'Papa', bookId: visible.id })).status, 409);
  assert.deepEqual((await papa.get('/api/kindle/books?profile=Papa')).data, { connected: false, items: [], count: 0 });
  assert.doesNotMatch(s.log(), /Kindle detection/);
});
