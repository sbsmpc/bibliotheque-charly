'use strict';
// Lot 3h — robustesse du vrai serveur : requête mal formée, base verrouillée,
// arrêt brutal, niveau de journal.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Robustesse : JSON invalide, base verrouillée, arrêt brutal, journal', { timeout: 6 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly robustesse '));
  const ds = await build({ livres: 30, videos: 5, sortie: root, graine: 13 });
  const libPath = path.join(ds.dataDir, 'library.sqlite');
  let s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const papa = await s.as('Papa');

  // 0. En-têtes de sécurité sur la page, l'API et la page de connexion (RC 1).
  for (const url of ['/', '/api/books?limit=1', '/videos.html']) {
    const r = await s.raw('Papa', url);
    assert.match(r.headers.get('content-security-policy') || '', /script-src 'self'(;|$)/, url);
    assert.equal(r.headers.get('x-frame-options'), 'DENY', url);
    assert.equal(r.headers.get('x-powered-by'), null, url);
  }
  const loginPage = await fetch(s.base + '/auth/login');
  assert.match(loginPage.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);

  // Clés héritées (constructor, __proto__) dans les paramètres de tri et de filtre : refusées sans erreur SQL.
  for (const url of ['/api/books?limit=5&sort=constructor', '/api/books?limit=5&sort=__proto__', '/api/books?limit=5&sort=toString'])
    assert.equal((await papa.get(url)).status, 200, url);
  const admin = await s.as('Admin');
  for (const url of ['/api/admin/books?sort=constructor', '/api/admin/books?issue=constructor', '/api/admin/books?issue=__proto__&sort=hasOwnProperty'])
    assert.equal((await admin.get(url)).status, 200, url);

  // 1. Corps JSON invalide : 400 en JSON, sans trace ni nom d'exception.
  for (const body of ['{"preferences":', 'pas du json', '{"a":' + '['.repeat(5000)]) {
    const r = await s.raw('Papa', '/api/ui-preferences', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    assert.equal(r.status, 400);
    assert.match(r.headers.get('content-type'), /json/);
    const text = await r.text();
    assert.doesNotMatch(text, /SyntaxError|at |node_modules|\/home|<pre>/);
  }
  // Corps trop volumineux (> 2 Mo) : 413 propre.
  const big = await s.raw('Papa', '/api/ui-preferences', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ x: 'a'.repeat(3 * 1024 * 1024) }) });
  assert.equal(big.status, 413);
  assert.doesNotMatch(await big.text(), /PayloadTooLargeError|at /);

  // 2. Base verrouillée par un autre programme : erreur générique avec référence, lecture
  //    toujours possible, le serveur reste disponible et l'écriture réussit après.
  const lock = new DatabaseSync(libPath);
  lock.exec('BEGIN EXCLUSIVE');
  try {
    const started = Date.now();
    const blocked = await papa.post('/api/ui-preferences', { preferences: { theme: 'sombre', density: 'compact', textSize: 'grand' } });
    assert.equal(blocked.status, 500, JSON.stringify(blocked.data));
    assert.match(blocked.data.error, /^Erreur interne du serveur \(référence [0-9a-f]{6}\)/);
    assert.doesNotMatch(JSON.stringify(blocked.data), /SQLITE|locked|library\.sqlite|\/tmp/);
    assert.ok(Date.now() - started >= 1000, 'le serveur attend avant d\'abandonner');
    assert.ok(s.log().includes(blocked.data.reference), 'référence consignée dans le journal');
    assert.equal((await papa.get('/api/books?limit=5')).status, 200, 'lecture possible pendant le verrou');
  } finally { lock.exec('ROLLBACK'); lock.close(); }
  assert.equal((await papa.post('/api/ui-preferences', { preferences: { theme: 'sombre', density: 'compact', textSize: 'grand' } })).status, 200);

  // 3. Journal horodaté (niveau info par défaut).
  assert.match(s.log(), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z Bibliothèque locale disponible/m);

  // 4. Arrêt brutal (coupure de courant simulée) juste après une écriture : rien de perdu,
  //    base intègre au redémarrage.
  assert.equal((await papa.post('/api/ui-preferences', { preferences: { theme: 'sepia', density: 'confort', textSize: 'normal' } })).status, 200);
  await s.kill();
  const check = new DatabaseSync(libPath);
  assert.equal(check.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  check.close();
  s = await startDataset(ds);
  const again = await s.as('Papa');
  assert.equal((await again.get('/api/ui-preferences')).data.preferences.theme, 'sepia');
  await s.stop();

  // 5. Niveau « avertissement » : les messages d'information disparaissent du journal.
  s = await startDataset({ ...ds, env: { ...ds.env, CHARLY_LOG_LEVEL: 'avertissement' } }, { waitFor: 'http' });
  await new Promise(r => setTimeout(r, 1500));
  assert.doesNotMatch(s.log(), /Bibliothèque locale disponible|Synchronisation Calibre :/);
  assert.equal((await (await s.as('Papa')).get('/api/books?limit=1')).status, 200);
});
