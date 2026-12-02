'use strict';
// Vérifier les métadonnées : analyse, correction journalisée, valeur modifiée entre-temps
// protégée, annulation, droits.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Métadonnées : analyse, correction, conflit, annulation', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly metadonnees '));
  const ds = await build({ livres: 30, videos: 2, sortie: root, graine: 13 });
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), papa = await s.as('Papa');
  assert.equal((await papa.get('/api/admin/metadata/check?profile=Papa')).status, 403);
  assert.equal((await papa.post('/api/admin/metadata/apply', { profile: 'Papa', fixes: [] })).status, 403);

  // Deux fiches mal écrites, via la Gestion.
  const items = (await admin.get('/api/admin/books?profile=Admin&limit=500')).data.items;
  const [b1, b2] = items;
  await admin.post('/api/admin/books/bulk', { profile: 'Admin', ids: [b1.id], changes: { author: 'Hugo, Victor' } });
  await admin.post('/api/admin/books/bulk', { profile: 'Admin', ids: [b2.id], changes: { author: 'Verne, Jules' } });

  const check = (await admin.get('/api/admin/metadata/check?profile=Admin')).data;
  const order = check.groups.find(g => g.key === 'author-order');
  const fixes = order.items.filter(i => [b1.id, b2.id].includes(i.id)).map(i => ({ id: i.id, changes: i.changes }));
  assert.equal(fixes.length, 2);
  assert.deepEqual(fixes.map(f => f.changes[0].to).sort(), ['Jules Verne', 'Victor Hugo']);

  // b2 est modifié entre l'analyse et la correction : il n'est pas écrasé.
  await admin.post('/api/admin/books/bulk', { profile: 'Admin', ids: [b2.id], changes: { author: 'Jules Gabriel Verne' } });
  const r = (await admin.post('/api/admin/metadata/apply', { profile: 'Admin', fixes, label: 'Auteur au format « Nom, Prénom »' })).data;
  assert.deepEqual({ books: r.books, conflicts: r.conflicts }, { books: 1, conflicts: 1 });
  const now = id => admin.get('/api/admin/books?profile=Admin&limit=500').then(x => x.data.items.find(b => b.id === id).author);
  assert.equal(await now(b1.id), 'Victor Hugo');
  assert.equal(await now(b2.id), 'Jules Gabriel Verne');
  const journal = (await admin.get('/api/admin/journal?profile=Admin')).data.batches[0];
  assert.equal(journal.batchId, r.batchId);
  assert.match(journal.label, /Nom, Prénom/);
  assert.equal((await admin.post('/api/admin/undo', { profile: 'Admin', batchId: r.batchId })).data.restored, 1);
  assert.equal(await now(b1.id), 'Hugo, Victor');
  assert.equal((await admin.post('/api/admin/metadata/apply', { profile: 'Admin', fixes: [{ id: b1.id, changes: [{ field: 'hidden', from: '0', to: '1' }] }] })).status, 400);
});
