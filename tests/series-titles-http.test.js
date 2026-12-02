'use strict';
// Uniformiser les titres de séries : aperçu par série sans plafond, application par série,
// annulation depuis le journal de la Gestion, réservé à l'administrateur.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Titres de séries : aperçu, application, annulation', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly series titles '));
  const ds = await build({ livres: 120, videos: 2, sortie: root, graine: 5 });
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), papa = await s.as('Papa');

  assert.equal((await papa.get('/api/admin/quality/series-titles?profile=Papa')).status, 403);
  const preview = (await admin.get('/api/admin/quality/series-titles?profile=Admin')).data;
  assert.ok(preview.series.length >= 2, 'au moins deux séries à traiter');
  assert.equal(preview.total, preview.series.reduce((n, g) => n + g.count, 0));
  for (const g of preview.series) for (const x of g.examples) assert.match(x.to, new RegExp('^' + g.series.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' - \\d{2}'));

  // Une seule série : les autres restent à traiter.
  const first = preview.series[0];
  const one = (await admin.post('/api/admin/quality/series-titles/apply', { profile: 'Admin', series: [first.series] })).data;
  assert.equal(one.changed, first.count);
  const after = (await admin.get('/api/admin/quality/series-titles?profile=Admin')).data;
  assert.equal(after.total, preview.total - first.count);
  assert.ok(!after.series.some(g => g.series === first.series));

  // Annulation depuis le journal : l'aperçu revient à l'identique.
  const journal = (await admin.get('/api/admin/journal?profile=Admin')).data;
  assert.equal(journal.batches[0].batchId, one.batchId);
  const undo = (await admin.post('/api/admin/undo', { profile: 'Admin', batchId: one.batchId })).data;
  assert.equal(undo.restored, first.count);
  assert.equal((await admin.get('/api/admin/quality/series-titles?profile=Admin')).data.total, preview.total);

  // Tout, puis plus rien à faire ; sélection invalide refusée.
  const all = (await admin.post('/api/admin/quality/series-titles/apply', { profile: 'Admin', series: preview.series.map(g => g.series) })).data;
  assert.equal(all.changed, preview.total);
  assert.equal((await admin.get('/api/admin/quality/series-titles?profile=Admin')).data.total, 0);
  assert.equal((await admin.post('/api/admin/quality/series-titles/apply', { profile: 'Admin', series: [] })).status, 400);
});
