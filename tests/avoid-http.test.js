'use strict';
// « À éviter » (9.1) : proposition qui ne cache rien de ce qui était visible, application, effet
// réel sur le catalogue d'un enfant (genre et thème évités), réglage par enfant, annulation.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('À éviter : proposition, application, catalogue de l’enfant, annulation', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly eviter '));
  const ds = await build({ livres: 80, videos: 2, sortie: root, graine: 41 });
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), papa = await s.as('Papa'), tom = await s.as('Tom');
  assert.equal((await papa.get('/api/admin/avoid?profile=Papa')).status, 403);
  assert.equal((await admin.get('/api/admin/avoid?profile=Admin')).data.ready, false, 'prérequis : genre unique');
  assert.equal((await admin.post('/api/admin/avoid/apply', { profile: 'Admin' })).status, 409);

  // Un livre « tout public » visible de Tom reçoit le thème Vampires.
  const tomIds = async () => (await tom.get('/api/books?profile=Tom&limit=1000')).data.items.map(b => b.id);
  const visible0 = await tomIds();
  assert.ok(visible0.length > 2);
  assert.equal((await admin.post('/api/admin/genres/apply', { profile: 'Admin' })).status, 200);
  const target = visible0[0];
  await admin.post(`/api/admin/books/${encodeURIComponent(target)}/themes`, { profile: 'Admin', themes: ['Vampires'] });

  const plan = (await admin.get('/api/admin/avoid?profile=Admin')).data;
  assert.equal(plan.ready, true);
  for (const c of plan.children) assert.ok(c.after.visible >= c.before.visible, `${c.profile} : la proposition ne cache rien de visible`);
  const tomPlan = plan.children.find(c => c.profile === 'Tom');

  // Tom évite « Vampires » en plus de la proposition.
  const mine = { genres: tomPlan.avoid.genres, themes: [...tomPlan.avoid.themes, 'Vampires'] };
  const preview = (await admin.post('/api/admin/avoid/preview', { profile: 'Admin', children: { Tom: mine } })).data;
  assert.deepEqual(preview.children.find(c => c.profile === 'Tom').avoid.themes.includes('Vampires'), true);
  assert.deepEqual(await tomIds(), visible0, 'aperçu : rien ne change pour Tom');

  assert.equal((await admin.post('/api/admin/avoid/apply', { profile: 'Admin', children: { Tom: mine } })).data.applied, true);
  const visible1 = await tomIds();
  assert.ok(!visible1.includes(target), 'livre au thème évité caché');
  assert.equal((await tom.get(`/api/books/${encodeURIComponent(target)}/themes?profile=Tom`)).status, 404, 'fiche cachée aussi');
  // Réglage d'un enfant : on retire Vampires, le livre revient.
  await admin.post('/api/admin/avoid/child', { profile: 'Admin', child: 'Tom', genres: mine.genres, themes: mine.themes.filter(x => x !== 'Vampires') });
  assert.ok((await tomIds()).includes(target));
  // Évite un genre entier.
  const g = (await admin.get('/api/admin/books?profile=Admin&limit=500')).data.items.find(b => b.id === target);
  const genre = g.type === 'bd' ? g.bd_style : g.book_style;
  await admin.post('/api/admin/avoid/child', { profile: 'Admin', child: 'Tom', genres: [genre === 'autre' ? '' : genre], themes: [] });
  assert.ok(!(await tomIds()).includes(target), 'genre évité');

  assert.equal((await admin.post('/api/admin/genres/undo', { profile: 'Admin' })).status, 409, 'annuler d’abord « à éviter »');
  assert.equal((await admin.post('/api/admin/avoid/undo', { profile: 'Admin' })).data.applied, false);
  assert.equal((await admin.post('/api/admin/genres/undo', { profile: 'Admin' })).status, 200);
  assert.deepEqual((await tomIds()).sort(), visible0.sort(), 'tout annulé : Tom voit exactement la même chose qu’au départ');
});
