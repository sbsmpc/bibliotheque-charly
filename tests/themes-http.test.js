'use strict';
// Thèmes (9.1) : filtre et recherche dans le catalogue, modification sur la fiche (admin),
// genre unique dans le filtre, libellés envoyés au catalogue.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Thèmes : catalogue, recherche, fiche', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly themes '));
  const ds = await build({ livres: 60, videos: 2, sortie: root, graine: 37 });
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), papa = await s.as('Papa');
  const items = (await admin.get('/api/admin/books?profile=Admin&limit=500')).data.items;
  const livre = items.find(b => b.type === 'livre'), bd = items.find(b => b.type === 'bd');
  await admin.post('/api/admin/books/bulk', { profile: 'Admin', ids: [livre.id], changes: { book_style: 'dragons' } });

  let cfg = (await admin.get('/api/config?profile=Admin')).data;
  assert.equal(cfg.genres.applied, false);
  assert.deepEqual(cfg.themes, [], 'aucun thème avant le genre unique');
  assert.equal((await admin.post('/api/admin/genres/apply', { profile: 'Admin' })).status, 200);
  cfg = (await admin.get('/api/config?profile=Admin')).data;
  assert.equal(cfg.genres.applied, true);
  assert.ok(cfg.genres.list.some(g => g.key === 'documentaire' && g.label === 'Documentaire'));
  assert.ok(cfg.themes.some(x => x.theme === 'Dragons'));

  const list = async qs => (await admin.get('/api/books?profile=Admin&limit=1000&' + qs)).data.items.map(b => b.id);
  assert.deepEqual(await list('theme=Dragons'), [livre.id], 'filtre par thème');
  assert.ok((await list('q=dragons')).includes(livre.id), 'recherche par thème');
  // Genre unique : une valeur filtre les livres et les BD ensemble.
  await admin.post('/api/admin/books/bulk', { profile: 'Admin', ids: [bd.id], changes: { bd_style: 'fantastique' } });
  const fant = await list('bdStyle=fantastique');
  assert.ok(fant.includes(livre.id) && fant.includes(bd.id));

  // Fiche : thèmes lus par tous ceux qui voient le livre, modifiés par l'administrateur seul.
  assert.deepEqual((await papa.get(`/api/books/${encodeURIComponent(livre.id)}/themes?profile=Papa`)).data.themes, ['Dragons']);
  assert.equal((await papa.post(`/api/admin/books/${encodeURIComponent(livre.id)}/themes`, { profile: 'Papa', themes: ['X'] })).status, 403);
  const r = (await admin.post(`/api/admin/books/${encodeURIComponent(livre.id)}/themes`, { profile: 'Admin', themes: ['Dragons', ' Amitié ', 'dragons', ''] })).data;
  assert.deepEqual(r.themes, ['Amitié', 'Dragons'], 'espaces retirés, doublons (même sans majuscule) et vides ignorés');
  assert.ok((await list('q=amitie')).includes(livre.id), 'nouveau thème trouvé par la recherche');
  assert.equal((await admin.post(`/api/admin/books/${encodeURIComponent(livre.id)}/themes`, { profile: 'Admin', themes: Array(21).fill('x') })).status, 400);
});
