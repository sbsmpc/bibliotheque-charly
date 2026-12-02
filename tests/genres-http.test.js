'use strict';
// Genre unique et thèmes (9.1) : aperçu modifiable, application, rien ne disparaît pour un enfant,
// annulation complète.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Genre unique : aperçu, application, annulation', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly genres '));
  const ds = await build({ livres: 80, videos: 2, sortie: root, graine: 29 });
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), papa = await s.as('Papa');
  for (const u of ['/api/admin/genres/preview', '/api/admin/genres/apply', '/api/admin/genres/undo']) assert.equal((await papa.post(u, { profile: 'Papa' })).status, 403);

  // Deux livres reçoivent d'anciennes valeurs à ranger.
  const items = (await admin.get('/api/admin/books?profile=Admin&limit=500')).data.items;
  const livres = items.filter(b => b.type === 'livre');
  await admin.post('/api/admin/books/bulk', { profile: 'Admin', ids: [livres[0].id], changes: { book_style: 'dragons' } });
  await admin.post('/api/admin/books/bulk', { profile: 'Admin', ids: [livres[1].id], changes: { book_style: 'enseignement' } });
  const snapshot = async () => (await admin.get('/api/admin/books?profile=Admin&limit=500')).data.items.map(b => [b.id, b.book_style, b.bd_style]).sort();
  const before = await snapshot();

  const plan = (await admin.get('/api/admin/genres?profile=Admin')).data;
  assert.equal(plan.applied, false);
  const row = v => plan.rows.find(r => r.old === v);
  assert.deepEqual([row('dragons').genre, row('dragons').theme], ['fantastique', 'Dragons']);
  assert.equal(row('enseignement').genre, 'documentaire');
  assert.equal((await admin.post('/api/admin/genres/preview', { profile: 'Admin', mapping: { dragons: { genre: 'inventé' } } })).status, 400);
  const preview = (await admin.post('/api/admin/genres/preview', { profile: 'Admin', mapping: { enseignement: { genre: 'classiques', theme: 'École' } } })).data;
  assert.equal(preview.rows.find(r => r.old === 'enseignement').genre, 'classiques');
  for (const c of preview.children) assert.ok(c.after.visible >= c.before.visible, `${c.profile} : aucun livre ne disparaît`);
  assert.deepEqual(await snapshot(), before, 'aperçu : rien écrit');

  const applied = (await admin.post('/api/admin/genres/apply', { profile: 'Admin', mapping: { enseignement: { genre: 'classiques', theme: 'École' } } })).data;
  assert.equal(applied.applied, true);
  assert.match(applied.backup, /^charly-avant-mise-a-jour-/, 'sauvegarde faite avant');
  const now = Object.fromEntries((await admin.get('/api/admin/books?profile=Admin&limit=500')).data.items.map(b => [b.id, b]));
  assert.equal(now[livres[0].id].book_style, 'fantastique');
  assert.equal(now[livres[1].id].book_style, 'classiques');
  assert.deepEqual(applied.themes.map(x => x.theme).sort(), ['Dragons', 'École']);
  assert.equal((await admin.post('/api/admin/genres/apply', { profile: 'Admin' })).status, 409);
  // La liste des styles BD est désormais celle des genres.
  const opts = (await admin.get('/api/admin/books?profile=Admin&limit=1&withCounts=1')).data.options;
  assert.ok(opts.bdStyles.includes('documentaire') && opts.bdStyles.includes('romance'));

  const undone = (await admin.post('/api/admin/genres/undo', { profile: 'Admin' })).data;
  assert.equal(undone.applied, false);
  assert.deepEqual(undone.themes, []);
  assert.deepEqual(await snapshot(), before, 'annulation : valeurs d’origine');
});
