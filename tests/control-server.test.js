'use strict';
// Lot 2g — arrêt propre du vrai serveur : fichier d'exécution, signal vérifié, base refermée.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makeFixture, start } = require('./fixtures/alpha2-server');
const control = require('../control');

test('Serveur réel : état, arrêt propre par la commande, base refermée', async t => {
  const fixture = await makeFixture();
  let server;
  t.after(async () => { if (server) await server.stop(); fixture.cleanup(); });
  server = await start(fixture);
  const port = Number(new URL(server.origin).port);
  const ctx = { installDir: path.join(__dirname, '..'), config: { port, cacheDir: fixture.env.CHARLY_CACHE_DIR } };
  const s = await control.status(ctx);
  assert.equal(s.running, true);
  assert.ok(s.pid > 0, 'processus identifié par son fichier d\'exécution et son dossier');
  const r = await control.stop(ctx);
  assert.deepEqual([r.stopped, r.via], [true, 'signal']);
  assert.equal(control.readRuntime(fixture.env.CHARLY_CACHE_DIR), null);
  const wal = path.join(fixture.root, 'library.sqlite-wal');
  assert.ok(!fs.existsSync(wal) || fs.statSync(wal).size === 0, 'journal WAL vidé : base refermée proprement');
  assert.equal((await control.status(ctx)).running, false);
});

test('Arrêt demandé localement (Windows) : code du fichier d’exécution exigé, arrêt propre', async t => {
  const fixture = await makeFixture();
  let server;
  t.after(async () => { if (server) await server.stop(); fixture.cleanup(); });
  server = await start(fixture);
  const runtime = control.readRuntime(fixture.env.CHARLY_CACHE_DIR);
  assert.match(runtime.stopToken, /^[0-9a-f]{64}$/);
  const ask = (headers) => fetch(server.origin + '/auth/arret', { method: 'POST', headers });
  assert.equal((await ask({ Origin: server.origin })).status, 403, 'sans code');
  assert.equal((await ask({ Origin: server.origin, 'X-Charly-Arret': 'f'.repeat(64) })).status, 403, 'mauvais code');
  assert.equal((await ask({ 'X-Charly-Arret': runtime.stopToken })).status, 403, 'sans origine');
  assert.equal((await ask({ Origin: 'http://exemple.test', 'X-Charly-Arret': runtime.stopToken })).status, 403, 'autre origine');
  assert.equal(await control.requestStop(runtime, Number(new URL(server.origin).port)), true);
  for (let i = 0; i < 100 && control.readRuntime(fixture.env.CHARLY_CACHE_DIR); i++) await new Promise(r => setTimeout(r, 100));
  assert.equal(control.readRuntime(fixture.env.CHARLY_CACHE_DIR), null, 'arrêt propre : fichier d’exécution retiré');
  for (let i = 0; i < 50 && await control.responds(Number(new URL(server.origin).port)); i++) await new Promise(r => setTimeout(r, 100));
  assert.equal(await control.responds(Number(new URL(server.origin).port)), false);
});
