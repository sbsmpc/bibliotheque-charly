'use strict';
// Mise à jour depuis l'interface (9.2) : dépôt et vérification de l'archive, simulation, lancement
// du programme de mise à jour à part, suivi de l'état ; droits. Le programme réel est essayé par
// tests/maj-auto.test.js ; ici, une archive factice vérifie le circuit du serveur.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

const hasTool = n => require('node:child_process').spawnSync(n, ['-v'], { stdio: 'ignore' }).error === undefined;
test('Mise à jour depuis l’interface : archive vérifiée, simulation, lancement, état', { skip: !(hasTool('zip') && hasTool('unzip')) && 'zip et unzip requis', timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly maj ui '));
  const ds = await build({ livres: 10, videos: 2, sortie: path.join(root, 'ds'), graine: 59 });
  const s = await startDataset(ds, { waitFor: 'http' });
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), papa = await s.as('Papa');
  const upload = (buf, qs = '', who = 'Admin') => s.raw(who, `/api/admin/maj/archive?profile=${who}${qs}`, { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: buf });

  // Archive factice : une « version 99 » dont les programmes ne font que répondre.
  const pkg = path.join(root, 'zip', 'Bibliotheque_Charly_v99.0.0');
  fs.mkdirSync(path.join(pkg, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ name: 'bibliotheque-charly', version: '99.0.0' }));
  fs.writeFileSync(path.join(pkg, 'scripts', 'update.js'), "console.log('Simulation de la 99.0.0 : ' + process.argv.slice(2).join(' '));");
  fs.writeFileSync(path.join(pkg, 'scripts', 'maj-auto.js'), "const f=process.argv[process.argv.indexOf('--statut')+1];require('fs').writeFileSync(f,JSON.stringify({state:'fini',message:'Version 99.0.0 installée (essai).'}));");
  fs.writeFileSync(path.join(pkg, 'remplissage.bin'), crypto.randomBytes(5000));
  const zip = path.join(root, 'v99.zip');
  execFileSync('zip', ['-qr', zip, 'Bibliotheque_Charly_v99.0.0'], { cwd: path.join(root, 'zip') });
  const buf = fs.readFileSync(zip), sha = crypto.createHash('sha256').update(buf).digest('hex');

  assert.equal((await upload(buf, '', 'Papa')).status, 403);
  assert.equal((await papa.get('/api/admin/maj?profile=Papa')).status, 403);
  assert.equal((await upload(Buffer.from('court'))).status, 400);
  assert.match(await (await upload(buf, '&sha256=' + '0'.repeat(64))).text(), /empreinte ne correspond pas/);
  const notCharly = path.join(root, 'autre.zip');
  fs.writeFileSync(path.join(root, 'lisez-moi.txt'), crypto.randomBytes(5000));
  execFileSync('zip', ['-q', notCharly, 'lisez-moi.txt'], { cwd: root });
  assert.match(await (await upload(fs.readFileSync(notCharly))).text(), /pas une archive de Bibliothèque Charly/);
  assert.equal((await admin.post('/api/admin/maj/lancer', { profile: 'Admin' })).status, 409, 'rien à installer');

  const r = await upload(buf, '&sha256=' + sha);
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal(j.version, '99.0.0');
  assert.equal(j.verifiedSha, true);
  assert.equal(j.simulationOk, true);
  assert.match(j.output, /Simulation de la 99\.0\.0 : --simulation/);
  const info = (await admin.get('/api/admin/maj?profile=Admin')).data;
  assert.equal(info.pending.version, '99.0.0');
  assert.equal(info.previous, null);
  assert.equal((await admin.post('/api/admin/maj/retour', { profile: 'Admin' })).status, 409, 'aucune version précédente');

  assert.equal((await admin.post('/api/admin/maj/lancer', { profile: 'Admin' })).status, 202);
  let st = null;
  for (let i = 0; i < 50 && st?.state !== 'fini'; i++) { await new Promise(res => setTimeout(res, 100)); st = (await admin.get('/api/admin/maj?profile=Admin')).data.status; }
  assert.equal(st.state, 'fini');
  assert.match(st.message, /99\.0\.0 installée/);
});
