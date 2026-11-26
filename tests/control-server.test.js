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
