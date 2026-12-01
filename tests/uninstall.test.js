'use strict';
// Lot 2i — désinstallation : programme retiré, données, sauvegardes et configuration toujours conservées.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { plan, uninstall } = require('../uninstall');
const control = require('../control');

function setup(t, { legacy = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "charly désinstallation l'été "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  process.env.XDG_CONFIG_HOME = path.join(root, 'config'); process.env.XDG_DATA_HOME = path.join(root, 'share');
  const installDir = path.join(root, 'programme');
  fs.mkdirSync(path.join(installDir, 'public'), { recursive: true });
  fs.writeFileSync(path.join(installDir, 'package.json'), JSON.stringify({ name: 'bibliotheque-charly', version: '9.0.0-alpha.3' }));
  const dataDir = legacy ? path.join(installDir, 'data') : path.join(root, 'données');
  fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(path.join(dataDir, 'library.sqlite'), 'DONNÉES');
  const backupDir = path.join(root, 'sauvegardes'); fs.mkdirSync(backupDir); fs.writeFileSync(path.join(backupDir, 'b'), 'x');
  const configFile = path.join(root, 'config', 'bibliotheque-charly', 'config.json');
  fs.mkdirSync(path.dirname(configFile), { recursive: true }); fs.writeFileSync(configFile, '{}');
  const config = { dataDir, backupDir, exportRoot: path.join(root, 'Exports'), port: 39911, cacheDir: path.join(root, 'cache') };
  return { root, installDir, dataDir, backupDir, configFile, config };
}

test('simulation puis désinstallation : programme, lanceur et service retirés, le reste conservé', { skip: process.platform !== 'linux' && 'lanceur et service : Linux uniquement' }, async t => {
  const s = setup(t);
  control.installLauncher({ installDir: s.installDir });
  const calls = [];
  control.installService({ installDir: s.installDir, run: (c, a) => { calls.push(a.join(' ')); return { status: 0, stdout: '' }; } });
  const p = plan(s);
  assert.equal(p.removeProgram, true);
  assert.ok(p.service && p.launcher);
  assert.deepEqual(p.kept.map(k => k[0]), ['données', 'sauvegardes', 'configuration']);
  await uninstall({ ...s, simulation: true });
  assert.ok(fs.existsSync(s.installDir), 'simulation : rien de retiré');
  const run = (c, a) => { calls.push(a.join(' ')); return { status: 0, stdout: '' }; };
  await uninstall({ ...s, run });
  assert.ok(!fs.existsSync(s.installDir));
  assert.ok(!fs.existsSync(control.desktopPath()) && !fs.existsSync(control.unitPath()));
  assert.ok(calls.some(c => c.includes('disable --now')));
  assert.equal(fs.readFileSync(path.join(s.dataDir, 'library.sqlite'), 'utf8'), 'DONNÉES');
  assert.ok(fs.existsSync(path.join(s.backupDir, 'b')) && fs.existsSync(s.configFile));
});

test('données dans le dossier du programme : le programme n\'est pas supprimé', async t => {
  const s = setup(t, { legacy: true });
  const p = plan(s);
  assert.equal(p.removeProgram, false);
  assert.deepEqual(p.blocking.map(b => b[0]), ['données']);
  await uninstall(s);
  assert.equal(fs.readFileSync(path.join(s.dataDir, 'library.sqlite'), 'utf8'), 'DONNÉES');
});

test('dossier qui n\'est pas Charly : refus', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-pas-charly-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.throws(() => plan({ installDir: root, config: { dataDir: '/x', backupDir: '/y' } }), /n'est pas une installation/);
});
