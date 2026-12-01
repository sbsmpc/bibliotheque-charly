'use strict';
// Lot 2g — démarrage, arrêt, état, service systemd utilisateur, lanceur de bureau.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const control = require('../control');

async function freePort() {
  const s = net.createServer().listen(0, '127.0.0.1'); await new Promise(r => s.once('listening', r));
  const { port } = s.address(); await new Promise(r => s.close(r)); return port;
}
// Faux Charly : même contrat que server.js (fichier d'exécution, arrêt propre sur SIGTERM).
async function fakeInstall(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "charly démarrage l'été "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const installDir = path.join(root, 'programme'), cacheDir = path.join(root, 'cache');
  fs.mkdirSync(installDir);
  const port = await freePort();
  fs.writeFileSync(path.join(installDir, 'server.js'), `
const control = require(${JSON.stringify(path.join(__dirname, '..', 'control.js'))});
const server = require('node:http').createServer((q, r) => { r.writeHead(q.url === '/auth/avatars' ? 200 : 404); r.end('{}'); })
  .listen(${port}, '127.0.0.1', () => control.writeRuntime({ pid: process.pid, port: ${port}, installDir: __dirname, cacheDir: ${JSON.stringify(cacheDir)} }));
process.on('SIGTERM', () => server.close(() => { control.clearRuntime({ pid: process.pid, cacheDir: ${JSON.stringify(cacheDir)} }); process.exit(0); }));`);
  const ctx = { installDir, config: { port, cacheDir } };
  t.after(async () => { try { await control.stop(ctx); } catch {} });
  return { root, installDir, cacheDir, port, ctx };
}

test('démarrer, état, arrêter : processus vérifié, arrêt propre, idempotence', async t => {
  const { ctx, cacheDir, port } = await fakeInstall(t);
  process.env.XDG_CONFIG_HOME = path.join(cacheDir, '..', 'config-vide');
  assert.equal((await control.status(ctx)).running, false);
  const started = await control.start(ctx);
  assert.equal(started.already, false);
  assert.equal(started.running, true);
  assert.ok(started.pid > 0);
  assert.equal(control.readRuntime(cacheDir).pid, started.pid);
  assert.equal((await control.start(ctx)).already, true, 'pas de second démarrage');
  const stopped = await control.stop(ctx);
  assert.deepEqual([stopped.stopped, stopped.via], [true, 'signal']);
  assert.equal(control.readRuntime(cacheDir), null, 'fichier d\'exécution retiré par l\'arrêt propre');
  assert.equal((await control.status(ctx)).running, false);
  assert.equal((await control.stop(ctx)).stopped, false);
  assert.match(control.logs({ config: ctx.config }), /^/);
  const busy = net.createServer().listen(port, '127.0.0.1'); await new Promise(r => busy.once('listening', r));
  t.after(() => busy.close());
});

test('jamais de signal à un processus qui n\'est pas ce Charly', async t => {
  const { ctx, cacheDir, installDir } = await fakeInstall(t);
  process.env.XDG_CONFIG_HOME = path.join(cacheDir, '..', 'config-vide');
  // Un autre programme occupe le port.
  const other = require('node:http').createServer((q, r) => { r.writeHead(200); r.end(); }).listen(ctx.config.port, '127.0.0.1');
  await new Promise(r => other.once('listening', r));
  t.after(() => other.close());
  // Fichier d'exécution qui désigne un processus vivant mais étranger (ce processus de test).
  control.writeRuntime({ pid: process.pid, port: ctx.config.port, installDir, cacheDir });
  assert.equal(control.isOurProcess(process.pid, installDir), false);
  const s = await control.status(ctx);
  assert.deepEqual([s.running, s.pid], [true, null]);
  await assert.rejects(control.stop(ctx), /ce n'est pas le Charly installé/);
});

test('service systemd utilisateur : fichier valide, chemins complexes, jamais écrasé', { skip: process.platform !== 'linux' && 'Linux uniquement' }, t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "charly service 100% l'été "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const installDir = path.join(root, 'Programme "Charly"');
  fs.mkdirSync(installDir);
  fs.writeFileSync(path.join(installDir, 'server.js'), '');
  const unit = control.serviceUnit({ installDir });
  assert.match(unit, /WorkingDirectory=.*100%% l'été/);
  assert.match(unit, /ExecStart=".*node.*" --disable-warning=ExperimentalWarning ".*Programme \\"Charly\\"\/server\.js"/);
  assert.match(unit, /^EnvironmentFile=-.*Programme "Charly"\/\.env$/m);
  assert.ok(control.isOwnUnit(unit), 'service reconnu comme celui de Charly');
  assert.ok(!control.isOwnUnit(unit + '# ajout manuel\n'), 'service modifié à la main : pas le nôtre');
  assert.ok(!control.isOwnUnit('[Unit]\nDescription=Bibliothèque Charly\n[Service]\nExecStart=/usr/bin/node server.js\n'), 'ancien service écrit à la main');
  assert.deepEqual(control.nodeArgs(root), ['--disable-warning=ExperimentalWarning', path.join(fs.realpathSync(root), 'server.js')]);
  assert.match(unit, /NoNewPrivileges=yes/);
  assert.match(unit, /WantedBy=default\.target/);
  if (spawnSync('systemd-analyze', ['--version']).status === 0) {
    const file = path.join(root, control.SERVICE);
    fs.writeFileSync(file, unit);
    const r = spawnSync('systemd-analyze', ['verify', file], { encoding: 'utf8' });
    assert.ok(!/error|Failed|Unknown|Invalid/i.test(r.stderr.split('\n').filter(l => l.includes(control.SERVICE) || l.includes('Programme')).join('\n')), r.stderr);
  }
  process.env.XDG_CONFIG_HOME = path.join(root, 'config');
  const calls = [];
  const run = (cmd, args) => { calls.push([cmd, ...args].join(' ')); return { status: 0, stdout: '' }; };
  const r = control.installService({ installDir, autostart: true, run });
  assert.equal(r.file, path.join(root, 'config', 'systemd', 'user', control.SERVICE));
  assert.deepEqual(calls, ['systemctl --user daemon-reload', 'systemctl --user enable bibliotheque-charly.service']);
  assert.doesNotThrow(() => control.installService({ installDir, run }), 'même contenu : accepté');
  fs.appendFileSync(r.file, '# modifié à la main\n');
  assert.throws(() => control.installService({ installDir, run }), e => /existe déjà/.test(e.message) && /jamais écrasé/.test(e.solution));
  calls.length = 0;
  assert.equal(control.removeService({ run }).removed, true);
  assert.deepEqual(calls, ['systemctl --user disable --now bibliotheque-charly.service', 'systemctl --user daemon-reload']);
  assert.ok(!fs.existsSync(r.file));
});

test('lanceur de bureau : échappement des chemins, jamais écrasé', { skip: process.platform !== 'linux' && 'Linux uniquement' }, t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-lanceur-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const installDir = path.join(root, 'Mes $programmes 50% "Charly"');
  fs.mkdirSync(installDir);
  const entry = control.desktopEntry({ installDir });
  assert.match(entry, /^Exec=".*Mes \\\$programmes 50%% \\"Charly\\"\/CHARLY\.sh" ouvrir$/m);
  assert.match(entry, /^Terminal=false$/m);
  process.env.XDG_DATA_HOME = path.join(root, 'share');
  const r = control.installLauncher({ installDir });
  assert.equal(r.file, path.join(root, 'share', 'applications', 'bibliotheque-charly.desktop'));
  fs.appendFileSync(r.file, 'X-Perso=1\n');
  assert.throws(() => control.installLauncher({ installDir }), /existe déjà/);
  assert.equal(control.removeLauncher().removed, true);
});

test('commande : aide et état d\'un Charly arrêté', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-cmd-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, PORT: '39877', CHARLY_CACHE_DIR: path.join(root, 'cache'), CHARLY_CONFIG: path.join(root, 'absent.json'), XDG_CONFIG_HOME: path.join(root, 'cfg') };
  const run = (...a) => spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'charly.js'), ...a], { encoding: 'utf8', env });
  assert.match(run().stdout, /service-installer/);
  assert.equal(run('inconnue').status, 2);
  const s = run('etat');
  assert.equal(s.status, 3);
  assert.match(s.stdout, /arrêté/);
  assert.match(s.stdout, /non installé/);
});
