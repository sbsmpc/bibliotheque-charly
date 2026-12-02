'use strict';
// Sauvegardes depuis la Gestion : état, « Sauvegarder maintenant », réservé à l'administrateur.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');
const { verifyBackup } = require('../backup');

test('Sauvegardes : état, sauvegarde immédiate vérifiée, droits', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly sauvegardes http '));
  const ds = await build({ livres: 20, videos: 2, sortie: root, graine: 3 });
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), papa = await s.as('Papa'), tom = await s.as('Tom');

  for (const c of [papa, tom]) {
    assert.equal((await c.get('/api/admin/backups')).status, 403);
    assert.equal((await c.post('/api/admin/backups/now', {})).status, 403);
  }
  const before = (await admin.get('/api/admin/backups')).data;
  assert.equal(before.enabled, true);
  assert.equal(before.stale, before.count === 0, 'rappel seulement sans sauvegarde récente');
  assert.equal(before.backupDir, ds.env.CHARLY_BACKUP_DIR);

  const r = await admin.post('/api/admin/backups/now', {});
  assert.equal(r.status, 200);
  assert.match(r.data.name, /^charly-automatique-/);
  assert.equal(r.data.status.count, before.count + 1);
  assert.equal(r.data.status.stale, false);
  assert.equal(r.data.status.last.mode, 'à chaud');
  const manifest = verifyBackup(r.data.path);
  assert.equal(manifest.label, 'automatique');
  assert.ok(fs.realpathSync(r.data.path).startsWith(fs.realpathSync(ds.env.CHARLY_BACKUP_DIR) + path.sep));
});
