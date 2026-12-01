'use strict';
// Préférences des enfants : l'administrateur règle celles de chaque enfant (l'ancien outil réglait
// les siennes), dans les limites du compte de l'enfant ; un adulte ou un enfant ne peut pas.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Préférences des enfants réglées par l\'administrateur', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly prefs enfants '));
  const ds = await build({ livres: 40, videos: 2, sortie: root, graine: 17 });
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), papa = await s.as('Papa'), tom = await s.as('Tom');
  assert.equal((await papa.get('/api/admin/child-preferences?profile=Papa')).status, 403);
  assert.equal((await tom.post('/api/admin/child-preferences', { profile: 'Tom', child: 'Tom' })).status, 403);

  const d = (await admin.get('/api/admin/child-preferences?profile=Admin')).data;
  assert.deepEqual(d.children.map(c => c.profile).sort(), ['Léa', 'Tom']);
  const tomPrefs = d.children.find(c => c.profile === 'Tom');
  const category = tomPrefs.allowedCategories[0], style = tomPrefs.allowedStyles[0], serie = d.series[0];
  const r = await admin.post('/api/admin/child-preferences', { profile: 'Admin', child: 'Tom', preferredCategory: category, preferredStyle: style, recommendedSeries: [serie, serie, 'Série qui n’existe pas'] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.child.recommendedSeries, [serie]);
  // Les réglages sont bien ceux de Tom, vus par Tom ; ceux de l'administrateur ne bougent pas.
  const own = (await tom.get('/api/profile-settings')).data.profiles[0];
  assert.equal(own.preferredCategory, category);
  assert.deepEqual(own.recommendedSeries, [serie]);
  assert.equal((await admin.get('/api/profile-settings')).data.profiles[0].preferredCategory, '');

  assert.equal((await admin.post('/api/admin/child-preferences', { profile: 'Admin', child: 'Papa' })).status, 404, 'adulte : pas un compte enfant');
  assert.equal((await admin.post('/api/admin/child-preferences', { profile: 'Admin', child: 'Tom', preferredCategory: 'catégorie inventée' })).status, 400);
});
