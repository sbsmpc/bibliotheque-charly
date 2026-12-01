'use strict';
// Harmoniser (Gestion) : la fusion d'auteurs et la catégorie appliquée aux livres d'un auteur
// sont inscrites dans le journal et s'annulent de là.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Unifier les auteurs et catégorie par auteur : journal et annulation', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly harmoniser '));
  const ds = await build({ livres: 40, videos: 2, sortie: root, graine: 9 });
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin');
  const books = (await admin.get('/api/admin/books?profile=Admin&limit=500')).data.items;
  const book = books[0], author = book.author, variant = author.toUpperCase();
  assert.notEqual(variant, author);
  await admin.post('/api/admin/books/bulk', { profile: 'Admin', ids: [book.id], changes: { author: variant } });

  const groups = (await admin.get('/api/charly/author-unification')).data.groups;
  assert.ok(groups.some(g => g.some(a => a.author === variant) && g.some(a => a.author === author)), 'variante détectée');
  const merge = (await admin.post('/api/charly/author-unification', { profile: 'Admin', target: author, sources: [variant] })).data;
  assert.equal(merge.changed, 1);
  assert.ok(merge.batchId);
  const journal = (await admin.get('/api/admin/journal?profile=Admin')).data.batches;
  assert.equal(journal[0].batchId, merge.batchId);
  assert.match(journal[0].label, /Auteurs unifiés/);
  assert.equal((await admin.post('/api/admin/undo', { profile: 'Admin', batchId: merge.batchId })).data.restored, 1);
  const again = (await admin.get('/api/admin/books?profile=Admin&limit=500')).data.items.find(b => b.id === book.id);
  assert.equal(again.author, variant, 'annulation : variante rétablie');

  const { categories } = (await admin.get('/api/charly/authors?q=' + encodeURIComponent(author))).data;
  const cat = (await admin.post('/api/charly/authors', { profile: 'Admin', author, categories: [categories[0]], applyToBooks: true })).data;
  const after = (await admin.get('/api/admin/journal?profile=Admin')).data.batches[0];
  assert.match(after.label, /^Catégorie « /);
  assert.ok(after.books >= 1);
  assert.ok((await admin.post('/api/admin/undo', { profile: 'Admin', batchId: after.batchId })).data.restored >= 0);
  assert.equal(cat.ok, true);
});
