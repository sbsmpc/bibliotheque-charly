'use strict';
// 9.1.1 : Charly installé sous un dossier caché (~/.local/share/…, emplacement de l'installateur).
// Express 5 refuse par défaut d'envoyer un fichier dont le chemin traverse un dossier caché : la page
// de connexion répondait « Not Found » après la mise à jour 9.1.0. Tous les envois de fichiers passent
// désormais par { root }.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

const ROOT = path.join(__dirname, '..');

test('Aucun envoi de fichier sans { root } (chemins cachés refusés par Express 5)', () => {
  const offenders = [];
  for (const f of fs.readdirSync(ROOT).filter(n => n.endsWith('.js'))) {
    for (const [i, line] of fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').entries())
      if (/\.sendFile\(/.test(line) && !/root\s*:/.test(line)) offenders.push(`${f}:${i + 1}`);
  }
  assert.deepEqual(offenders, []);
});

test('Installé sous un dossier caché : connexion, script de connexion, aide et images servis', { skip: process.platform === 'win32' && 'liens symboliques : Linux et macOS', timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly cache '));
  let s = null;
  t.after(async () => { if (s) await s.stop(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  const hidden = path.join(root, '.local', 'share', 'bibliotheque-charly');
  fs.mkdirSync(hidden, { recursive: true });
  const install = path.join(hidden, 'application');
  fs.symlinkSync(ROOT, install, 'dir');
  const ds = await build({ livres: 3, videos: 0, sortie: path.join(root, 'donnees'), graine: 9 });
  s = await startDataset(ds, { waitFor: 'http', installDir: install });
  for (const url of ['/auth/login', '/auth/login.js', '/aide', '/aide/images/accueil.png']) {
    const r = await fetch(s.base + url);
    assert.equal(r.status, 200, url);
  }
  assert.match(await (await fetch(s.base + '/auth/login')).text(), /Mot de passe ou PIN/);
  const admin = await s.raw('Admin', '/');
  assert.equal(admin.status, 200, 'page principale (fichiers statiques) servie elle aussi');
});
