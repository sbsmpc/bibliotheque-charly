'use strict';
// Lot 3g — la liste des vidéos se pagine (offset, limit) au lieu d'être coupée à 5 000.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Vidéos : pagination complète, sans doublon ni perte, filtres conservés', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly videos '));
  const ds = await build({ livres: 20, videos: 40, sortie: root, graine: 11 });
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const papa = await s.as('Papa'), tom = await s.as('Tom');
  const all = (await papa.get('/api/videos')).data;
  assert.equal(all.items.length, all.total);
  assert.equal(all.hasMore, false);
  const seen = [];
  for (let offset = 0; ; offset += 7) {
    const page = (await papa.get(`/api/videos?limit=7&offset=${offset}`)).data;
    assert.equal(page.total, all.total);
    assert.ok(page.items.length <= 7);
    seen.push(...page.items.map(v => v.id));
    if (!page.hasMore) break;
  }
  assert.deepEqual(seen, all.items.map(v => v.id));
  assert.equal(new Set(seen).size, seen.length);
  // Bornes : limite plafonnée à 5 000, valeurs invalides ramenées aux défauts.
  assert.equal((await papa.get('/api/videos?limit=999999')).data.limit, 5000);
  assert.equal((await papa.get('/api/videos?limit=abc&offset=-3')).data.offset, 0);
  assert.deepEqual((await papa.get(`/api/videos?offset=${all.total + 10}`)).data.items, []);
  // Un enfant ne pagine que ce qu'il a le droit de voir.
  const child = (await tom.get('/api/videos?limit=5')).data;
  assert.ok(child.total < all.total);
  const childAll = [];
  for (let offset = 0; offset < child.total; offset += 5) childAll.push(...(await tom.get(`/api/videos?limit=5&offset=${offset}`)).data.items);
  assert.equal(childAll.length, child.total);
  assert.ok(childAll.every(v => v.classification === 'tout_public'), 'Tom (8 ans) : vidéos tout public seulement');
});
