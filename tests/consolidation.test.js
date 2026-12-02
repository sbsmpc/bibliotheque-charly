'use strict';
// Lot 3c — consolidation par domaine, avec tests négatifs, sur un jeu de données réaliste.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Consolidation : découverte, préférences, recommandations, dates, vidéos', { timeout: 10 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "charly consolidation l'été "));
  const ds = await build({ livres: 400, videos: 120, sortie: root, graine: 3 });
  // Une série entière et un livre isolé passent en catégorie « adultes » : invisibles pour les enfants.
  const lib = new DatabaseSync(path.join(ds.dataDir, 'library.sqlite'));
  const adultSeries = lib.prepare("SELECT series FROM books WHERE series!='' GROUP BY series HAVING count(*)>=2 LIMIT 1").get().series;
  lib.prepare("UPDATE books SET category='adultes' WHERE series=?").run(adultSeries);
  const lone = lib.prepare("SELECT id,author FROM books WHERE series='' LIMIT 1").get();
  lib.prepare("UPDATE books SET category='adultes' WHERE id=?").run(lone.id);
  const loneAuthorTotal = lib.prepare('SELECT count(*) n FROM books WHERE author=?').get(lone.author).n;
  const visibleBook = lib.prepare("SELECT id FROM books WHERE category='tout public' AND type='livre' AND id NOT IN (SELECT book_id FROM charly_reading WHERE profile='Papa') LIMIT 1").get().id;
  const adultBook = lib.prepare("SELECT id FROM books WHERE series=? LIMIT 1").get(adultSeries).id;
  lib.close();
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const tom = await s.as('Tom'), lea = await s.as('Léa'), papa = await s.as('Papa'), admin = await s.as('Admin');

  // Découverte : agrégats calculés après filtrage.
  const seriesOf = async who => (await who.get('/api/discovery?mode=series')).data.items.map(i => i.name);
  assert.ok((await seriesOf(papa)).includes(adultSeries));
  assert.ok(!(await seriesOf(tom)).includes(adultSeries), 'série « adultes » absente pour un enfant');
  const countFor = async (who, author) => (await who.get('/api/discovery?mode=authors')).data.items.find(i => i.name === author)?.count || 0;
  assert.equal(await countFor(papa, lone.author), loneAuthorTotal);
  assert.equal(await countFor(tom, lone.author), loneAuthorTotal - 1, 'compteur sans le livre interdit');
  assert.equal((await tom.get('/api/discovery?mode=inconnu')).status, 400);

  // Préférences d'interface : propres au lecteur, valeurs contrôlées.
  assert.deepEqual((await tom.get('/api/ui-preferences')).data.preferences, { theme: 'clair', density: 'confort', textSize: 'normal' });
  assert.equal((await tom.post('/api/ui-preferences', { preferences: { theme: 'sombre', density: 'compact', textSize: 'grand' } })).status, 200);
  assert.equal((await tom.get('/api/ui-preferences')).data.preferences.theme, 'sombre');
  assert.equal((await papa.get('/api/ui-preferences')).data.preferences.theme, 'clair', 'préférences non partagées');
  assert.equal((await tom.post('/api/ui-preferences', { preferences: { theme: 'fluo', density: 'compact', textSize: 'grand' } })).status, 400);
  assert.equal((await tom.post('/api/ui-preferences', { profile: 'Papa', preferences: { theme: 'sombre', density: 'compact', textSize: 'grand' } })).status, 403);

  // Recommandations par livre : livre interdit invisible, résultats filtrés.
  assert.equal((await tom.get(`/api/books/${encodeURIComponent(adultBook)}/recommendations`)).status, 404);
  const recs = (await tom.get(`/api/books/${encodeURIComponent(visibleBook)}/recommendations`)).data;
  const recIds = JSON.stringify(recs);
  assert.ok(!recIds.includes(adultBook), 'aucune recommandation interdite');

  // Dates de lecture : contrôlées, propres au lecteur.
  const future = new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10);
  assert.equal((await papa.post('/api/me/reading', { bookId: visibleBook, status: 'lu', finishedAt: future })).status, 400);
  assert.equal((await papa.post('/api/me/reading', { bookId: visibleBook, status: 'lu', finishedAt: '2024-02-30' })).status, 400);
  assert.equal((await papa.post('/api/me/reading', { bookId: visibleBook, status: 'lu', finishedAt: '2024-02-28' })).status, 200);
  const db2 = new DatabaseSync(path.join(ds.dataDir, 'library.sqlite'), { readOnly: true });
  const papaLog = db2.prepare("SELECT id FROM charly_reading_log WHERE profile='Papa' AND book_id=? ORDER BY id DESC").get(visibleBook).id;
  db2.close();
  assert.equal((await tom.post('/api/me/reading/log', { id: papaLog, finishedAt: '2024-03-01' })).status, 404, 'lecture d\'autrui introuvable');
  assert.equal((await papa.post('/api/me/reading/log', { id: papaLog, finishedAt: '2024-03-01' })).status, 200);
  assert.equal((await papa.get(`/api/me/reading/${encodeURIComponent(visibleBook)}`)).data.reading.finishedAt, '2024-03-01');

  // Vidéos : éditions réservées à l'admin, conservées par une nouvelle analyse ; classifications et restrictions.
  const all = (await admin.get('/api/videos')).data.items;
  const [film, other, third] = all.filter(v => v.type === 'film');
  assert.equal((await papa.post('/api/videos/edit', { id: film.id, title: 'x', type: 'film' })).status, 403);
  assert.equal((await admin.post('/api/videos/edit', { id: film.id, title: 'Titre corrigé à la main', type: 'film', category: 'Ma catégorie', classification: '12+' })).status, 200);
  assert.equal((await admin.post('/api/videos/edit', { id: film.id, title: '', type: 'film' })).status, 400);
  assert.equal((await admin.post('/api/videos/edit', { id: film.id, title: 'x', type: 'inconnu' })).status, 400);
  assert.equal((await admin.post('/api/videos/bulk-edit', { ids: [other.id], changes: { category: 'Groupe manuel' } })).status, 200);
  assert.equal((await admin.post('/api/videos/edit', { id: third.id, title: third.title, type: 'film', classification: '16+' })).status, 200);
  assert.equal((await admin.post('/api/videos/scan', {})).status, 200);
  const after = Object.fromEntries((await admin.get('/api/videos')).data.items.map(v => [v.id, v]));
  assert.deepEqual([after[film.id].title, after[film.id].category, after[film.id].classification], ['Titre corrigé à la main', 'Ma catégorie', '12+'], 'modification manuelle conservée');
  assert.equal(after[other.id].category, 'Groupe manuel');
  const ids = async who => new Set((await who.get('/api/videos')).data.items.map(v => v.id));
  const tomSees = await ids(tom), leaSees = await ids(lea);
  assert.ok(!tomSees.has(film.id) && leaSees.has(film.id), '12+ : Léa (permission) oui, Tom non');
  assert.ok(!leaSees.has(third.id), '16+ interdit sans permission');
  // Permission 12+ accordée à Tom (8 ans) : toujours refusée, l'âge compte aussi.
  const tomId = (await admin.get('/api/charly/profiles')).data.profiles.find(p => p.name === 'Tom').id;
  assert.equal((await admin.patch('/api/admin/accounts/' + tomId, { permissions: { video_12: true } })).status, 200);
  const tomAgain = await s.relogin('Tom');
  assert.ok(!(await ids(tomAgain)).has(film.id), 'permission sans l\'âge requis : refus');
  const vdb = new DatabaseSync(path.join(ds.dataDir, 'videos.sqlite'), { readOnly: true });
  const unclassified = new Set(vdb.prepare("SELECT id FROM videos WHERE classification='non_classifie'").all().map(r => r.id));
  vdb.close();
  assert.ok(unclassified.size > 0);
  for (const id of unclassified) assert.ok(!tomSees.has(id) && !leaSees.has(id), 'non classifié interdit aux enfants');
  assert.ok([...unclassified].every(id => after[id]), 'non classifié visible pour l\'admin');
});
