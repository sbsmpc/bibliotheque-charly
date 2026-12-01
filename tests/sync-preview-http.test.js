'use strict';
// Synchroniser avec Calibre : l'aperçu annonce ce qui va changer sans rien écrire, la
// synchronisation fait exactement cela et rend le même bilan.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

// Windows : le processus de test s'arrête net, sans message (problème connu K-18, à comprendre).
test('Synchronisation : aperçu sans écriture, puis bilan identique', { skip: process.platform === 'win32' && 'K-18', timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly synchro '));
  const ds = await build({ livres: 30, videos: 2, sortie: root, graine: 21 });
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), papa = await s.as('Papa');
  const calibre = ds.env.CALIBRE_ROOT;
  // La synchronisation du démarrage a déjà eu lieu.
  for (let i = 0; i < 50 && !(await admin.get('/api/charly/sync-status')).data.last; i++) await new Promise(r => setTimeout(r, 100));
  const status0 = (await admin.get('/api/charly/sync-status')).data;
  assert.equal(status0.last.source, 'automatique');
  assert.equal((await papa.post('/api/scan', { preview: true })).status, 403);

  const quiet = (await admin.post('/api/scan', { preview: true })).data;
  assert.equal(quiet.dryRun, true);
  assert.equal(quiet.added.n + quiet.reappeared.n + quiet.updated.n + quiet.hidden.n, 0, 'rien à faire juste après le démarrage');

  // Un livre ajouté dans Calibre, un autre disparu.
  const authors = fs.readdirSync(calibre, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
  const works = a => fs.readdirSync(path.join(calibre, a), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
  const [a1, a2] = authors.filter(a => works(a).length);
  const src = path.join(calibre, a1, works(a1)[0]);
  fs.cpSync(src, path.join(calibre, a1, 'Livre ajouté pour le test (99999)'), { recursive: true });
  fs.rmSync(path.join(calibre, a2, works(a2)[0]), { recursive: true });

  const preview = (await admin.post('/api/scan', { preview: true })).data;
  assert.equal(preview.added.n, 1);
  assert.equal(preview.hidden.n, 1);
  assert.equal((await admin.get('/api/charly/sync-status')).data.total, status0.total, 'aperçu : rien écrit');
  const again = (await admin.post('/api/scan', { preview: true })).data;
  assert.deepEqual({ a: again.added.n, h: again.hidden.n }, { a: 1, h: 1 }, 'aperçu répétable');

  const done = (await admin.post('/api/scan', {})).data;
  assert.equal(done.dryRun, false);
  assert.deepEqual({ a: done.added.n, h: done.hidden.n, u: done.unchanged }, { a: preview.added.n, h: preview.hidden.n, u: preview.unchanged });
  const status1 = (await admin.get('/api/charly/sync-status')).data;
  assert.equal(status1.total, status0.total + 1);
  assert.equal(status1.last.source, 'manuelle');
  const after = (await admin.post('/api/scan', { preview: true })).data;
  assert.equal(after.added.n + after.hidden.n, 0, 'plus rien à faire');
});
