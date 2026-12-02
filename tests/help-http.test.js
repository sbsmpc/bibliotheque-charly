'use strict';
// Aide de Charly (9.2) : lisible sans connexion, en-têtes de sécurité, pages inconnues refusées.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Aide : sans connexion, sûre, liée depuis Charly', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly aide http '));
  const ds = await build({ livres: 5, videos: 0, sortie: root, graine: 5 });
  const s = await startDataset(ds, { waitFor: 'http' });
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

  for (const url of ['/aide', '/aide/guide', '/aide/gestion', '/aide/depannage']) {
    const r = await fetch(s.base + url, { redirect: 'manual' });
    assert.equal(r.status, 200, url);
    assert.match(r.headers.get('content-type'), /text\/html/);
    assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
    assert.match(await r.text(), /Aide de Charly/);
  }
  const json = await fetch(s.base + '/aide/recherche.json');
  assert.equal(json.status, 200);
  assert.ok((await json.json()).length > 20);
  assert.equal((await fetch(s.base + '/aide/aide.css')).status, 200);
  assert.equal((await fetch(s.base + '/aide/images/accueil.png')).status, 200);

  const missing = await fetch(s.base + '/aide/inconnue');
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /Page introuvable/);
  for (const url of ['/aide/images/..%2Fserver.js', '/aide/images/x.js', '/aide/images/absente.png']) assert.equal((await fetch(s.base + url)).status, 404, url);
  // Le contrôle de l'hôte s'applique aussi à l'aide (rebinding DNS).
  // (fetch ignore l'en-tête Host : on passe par http.get.)
  const wrongHost = await new Promise((resolve, reject) => require('node:http').get(s.base + '/aide', { headers: { Host: 'exemple.test' } }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject));
  assert.equal(wrongHost, 403);
  // Le reste de Charly demande toujours une session.
  assert.equal((await fetch(s.base + '/', { redirect: 'manual' })).status, 303);
  assert.equal((await fetch(s.base + '/api/config')).status, 401);

  // Liens vers l'aide : écran de connexion et barre du haut.
  assert.match(await (await fetch(s.base + '/auth/login')).text(), /href="\/aide\/guide#se-connecter"/);
  const admin = await s.raw('Admin', '/');
  assert.match(await admin.text(), /id="cuHelpBtn" href="\/aide"/);
});
