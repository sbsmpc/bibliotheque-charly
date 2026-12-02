'use strict';
// K-11 (9.1) : une session reste valable après un redémarrage de Charly ; le fichier des sessions ne
// contient ni jeton ni empreinte de mot de passe ; déconnexion et changement de mot de passe restent
// effectifs après redémarrage.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Sessions conservées au redémarrage', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly sessions '));
  const servers = [];
  // Serveurs arrêtés avant d'effacer leurs fichiers (Windows refuse d'effacer un fichier ouvert).
  t.after(async () => { for (const x of servers) await x.stop(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  const ds = await build({ livres: 10, videos: 2, sortie: root, graine: 47 });
  let s = await startDataset(ds, { waitFor: 'http' });
  servers.push(s);
  const admin = await s.as('Admin'), papa = await s.as('Papa');
  assert.equal((await admin.get('/api/auth/me')).status, 200);
  assert.equal((await papa.get('/api/auth/me')).status, 200);
  await s.stop();

  const file = path.join(ds.env.CHARLY_CACHE_DIR, 'sessions.json');
  assert.ok(fs.existsSync(file), 'fichier des sessions écrit à l’arrêt');
  // Windows : pas de droits Unix (les fichiers du profil sont déjà réservés au compte).
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const content = fs.readFileSync(file, 'utf8');
  assert.doesNotMatch(content, /scrypt|charly_session/, 'aucune empreinte de mot de passe');

  // Même port, même cache : les clients gardent leur cookie.
  const s2 = await startDataset(ds, { waitFor: 'http' });
  servers.push(s2);
  assert.equal((await admin.get('/api/auth/me')).status, 200, 'session de l’administrateur conservée');
  assert.equal((await papa.get('/api/auth/me')).status, 200, 'session de Papa conservée');
  // Révocation (modification du compte de Papa) : effective, et le reste après un nouveau redémarrage.
  const papaId = (await admin.get('/api/charly/profiles')).data.profiles.find(p => p.key === 'Papa').id;
  assert.equal((await admin.patch('/api/admin/accounts/' + encodeURIComponent(papaId), { name: 'Papa' })).status, 200);
  assert.equal((await papa.get('/api/auth/me')).status, 401);
  await s2.stop();
  const s3 = await startDataset(ds, { waitFor: 'http' });
  servers.push(s3);
  assert.equal((await papa.get('/api/auth/me')).status, 401, 'session révoquée : toujours refusée');
  assert.equal((await admin.get('/api/auth/me')).status, 200);
});
