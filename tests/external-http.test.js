'use strict';
// Lot 3d — externalMetadata=false appliqué par le vrai serveur : aucune recherche
// sur Internet, messages explicites, fonctions locales intactes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('externalMetadata=false : recherches Internet refusées sans requête, local intact', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly hors ligne '));
  const ds = await build({ livres: 40, videos: 20, sortie: root, graine: 5 });
  const lib = new DatabaseSync(path.join(ds.dataDir, 'library.sqlite'));
  const book = lib.prepare("SELECT id FROM books WHERE type='livre' LIMIT 1").get().id;
  lib.close();
  const vdb = new DatabaseSync(path.join(ds.dataDir, 'videos.sqlite'));
  const video = vdb.prepare('SELECT id FROM videos LIMIT 1').get().id;
  vdb.close();
  ds.env.CHARLY_EXTERNAL_METADATA = 'non';
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), tom = await s.as('Tom');
  const disabled = r => { assert.equal(r.status, 503, JSON.stringify(r.data)); assert.match(r.data.error, /désactivées/); };

  // Couvertures de livres.
  disabled(await admin.get(`/api/books/${encodeURIComponent(book)}/cover-search?profile=Admin`));
  disabled(await admin.post(`/api/books/${encodeURIComponent(book)}/cover-auto`, { profile: 'Admin' }));
  disabled(await admin.post(`/api/book/${encodeURIComponent(book)}/cover-auto`, { profile: 'Admin' }));
  disabled(await admin.post('/api/book', { profile: 'Admin', bookId: book }));
  disabled(await admin.post('/api/admin/covers-auto', { profile: 'Admin', limit: 5 }));

  // Vérification des métadonnées : l'analyse locale reste proposée.
  const verify = await admin.get(`/api/books/${encodeURIComponent(book)}/metadata-verify?profile=Admin`);
  assert.equal(verify.status, 200);
  assert.equal(verify.data.externalDisabled, true);
  assert.ok(verify.data.diagnostics.some(d => d.disabled));
  assert.ok(!verify.data.diagnostics.some(d => d.status));

  // Affiches de vidéos.
  const config = await admin.get('/api/videos/posters/config?profile=Admin');
  assert.equal(config.status, 200);
  assert.equal(config.data.enabled, false);
  disabled(await admin.post('/api/videos/posters/preview', { profile: 'Admin', ids: [video] }));
  disabled(await admin.post('/api/videos/posters/fetch', { profile: 'Admin', limit: 5 }));
  disabled(await admin.get(`/api/videos/posters/search/${encodeURIComponent(video)}?profile=Admin`));
  disabled(await admin.post('/api/videos/posters/assign', { profile: 'Admin', id: video, url: 'https://static.tvmaze.com/a.jpg' }));
  // Aucune vidéo marquée « affiche cherchée » : la recherche pourra se faire plus tard.
  const after = new DatabaseSync(path.join(ds.dataDir, 'videos.sqlite'), { readOnly: true });
  assert.equal(after.prepare('SELECT count(*) n FROM videos WHERE poster_checked_at IS NOT NULL').get().n, 0);
  after.close();

  // Les droits passent avant le réglage : un enfant reste refusé.
  assert.equal((await tom.get(`/api/books/${encodeURIComponent(book)}/cover-search?profile=Tom`)).status, 403);
  assert.equal((await tom.post('/api/videos/posters/fetch', { profile: 'Tom' })).status, 403);

  // Fonctions locales inchangées.
  assert.equal((await tom.get('/api/videos')).status, 200);
  assert.equal((await admin.get('/api/admin/diagnostic')).status, 200);
  assert.doesNotMatch(s.log(), /Cover search:/);
});
