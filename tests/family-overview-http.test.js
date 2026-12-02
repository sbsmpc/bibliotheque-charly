'use strict';
// Suivi de la famille (choix du 28/11/2026) : l'administrateur voit les lectures des enfants
// (statut et dates), pas leurs avis sauf partage ; jamais les lectures des adultes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Suivi de la famille : lectures des enfants visibles, avis privés sauf partage', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly suivi famille '));
  const ds = await build({ livres: 60, videos: 2, sortie: root, graine: 19 });
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), papa = await s.as('Papa'), tom = await s.as('Tom');
  assert.equal((await papa.get('/api/admin/family-overview?profile=Papa')).status, 403);
  assert.equal((await tom.get('/api/admin/family-overview?profile=Tom')).status, 403);

  const count0 = (await admin.get('/api/admin/family-overview?profile=Admin')).data.children.find(x => x.profile === 'Tom').counts;
  const shelf = (await tom.get('/api/family/shelf?profile=Tom')).data;
  const already = new Set([...shelf.aLire, ...shelf.enCours, ...shelf.lus].map(b => b.id));
  // Trois livres que Tom a le droit de voir et n'a pas encore dans ses lectures.
  const ids = (await admin.get('/api/admin/books?profile=Admin&limit=500')).data.items.map(b => b.id);
  const mine = [];
  for (const id of ids) {
    if (mine.length === 3) break;
    if (already.has(id)) continue;
    const r = await tom.post('/api/me/reading', { profile: 'Tom', bookId: id, status: 'envie' });
    if (r.status === 200) mine.push(id);
  }
  assert.equal(mine.length, 3);
  await tom.post('/api/me/reading', { profile: 'Tom', bookId: mine[0], status: 'en_cours' });
  await tom.post('/api/me/reading', { profile: 'Tom', bookId: mine[1], status: 'lu', appreciation: 'adore', comment: 'mon secret' });
  await papa.post('/api/me/reading', { profile: 'Papa', bookId: ids[0], status: 'lu', comment: 'adulte' });

  let d = (await admin.get('/api/admin/family-overview?profile=Admin')).data;
  assert.deepEqual(d.children.map(c => c.profile).sort(), ['Léa', 'Tom'], 'adultes jamais suivis');
  let c = d.children.find(x => x.profile === 'Tom');
  assert.deepEqual({ e: c.counts.enCours - count0.enCours, l: c.counts.lus - count0.lus, v: c.counts.envies - count0.envies }, { e: 1, l: 1, v: 1 });
  const started = c.enCours.find(b => b.id === mine[0]);
  assert.ok(started?.startedAt, 'livre en cours et date de début visibles');
  const read = () => c.recents.find(b => b.id === mine[1]);
  assert.ok(read(), 'livre terminé visible');
  assert.equal(read().appreciation, null, 'appréciation privée sans partage');
  assert.equal(read().comment, null, 'commentaire privé sans partage');

  // Tom partage son appréciation, pas son commentaire.
  assert.equal((await tom.put('/api/me/shares/' + encodeURIComponent(mine[1]), { status: true, rating: true, comment: false })).status, 200);
  c = (await admin.get('/api/admin/family-overview?profile=Admin')).data.children.find(x => x.profile === 'Tom');
  assert.equal(read().appreciation, 'adore');
  assert.equal(read().comment, null);
  assert.ok(!JSON.stringify(d).includes('mon secret') && !JSON.stringify(c).includes('mon secret'));
});
