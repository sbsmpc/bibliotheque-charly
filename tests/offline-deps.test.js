'use strict';
// Installation hors ligne (9.2) : composants préparés, vérifiés, installés sans npm ; refus sûrs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const offline = require('../offline-deps');

// Un « paquet » minimal : package-lock.json, un faux express et un faux module natif qui se charge (ou non).
function fakePackage(t, { nativeWorks = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'charly hors ligne '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3}\n');
  for (const [name, code] of [['express', 'module.exports = () => ({});'], ['sharp', nativeWorks ? 'module.exports = {};' : 'throw new Error("invalid ELF header");']]) {
    const mod = path.join(dir, 'node_modules', name);
    fs.mkdirSync(mod, { recursive: true });
    fs.writeFileSync(path.join(mod, 'index.js'), code);
    fs.writeFileSync(path.join(mod, 'package.json'), JSON.stringify({ name, main: 'index.js' }));
  }
  fs.mkdirSync(path.join(dir, 'node_modules', '.bin'));
  fs.symlinkSync('../sharp/index.js', path.join(dir, 'node_modules', '.bin', 'lien'));
  return dir;
}
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const copyBundle = (from, t) => {
  const to = fs.mkdtempSync(path.join(os.tmpdir(), 'charly installation '));
  t.after(() => fs.rmSync(to, { recursive: true, force: true }));
  fs.cpSync(path.join(from, 'hors-ligne'), path.join(to, 'hors-ligne'), { recursive: true });
  fs.copyFileSync(path.join(from, 'package-lock.json'), path.join(to, 'package-lock.json'));
  return to;
};

test('Préparation : un seul fichier stable, sans liens, node_modules retiré', { skip: process.platform !== 'linux' && 'Linux uniquement' }, t => {
  const a = fakePackage(t), b = fakePackage(t);
  const m = offline.pack(a), m2 = offline.pack(b);
  assert.equal(fs.existsSync(path.join(a, 'node_modules')), false);
  assert.equal(m.platform, process.platform);
  assert.equal(m.modules, process.versions.modules);
  assert.equal(m.sha256, sha(path.join(a, 'hors-ligne', m.archive)));
  assert.equal(m.sha256, m2.sha256, 'deux préparations identiques donnent le même fichier');
  const list = execFileSync('tar', ['-tzf', path.join(a, 'hors-ligne', m.archive)], { encoding: 'utf8' });
  assert.doesNotMatch(list, /\.bin/);
  assert.deepEqual(offline.bundled(a), m);
});

test('Installation : composants extraits et chargés, sans npm', { skip: process.platform !== 'linux' && 'Linux uniquement' }, t => {
  const src = fakePackage(t);
  offline.pack(src);
  const dir = copyBundle(src, t);
  assert.equal(offline.incompatibility(dir), null);
  assert.deepEqual(offline.install(dir), { ok: true });
  assert.ok(fs.existsSync(path.join(dir, 'node_modules', 'sharp', 'index.js')));
});

test('Refus : autre plateforme, autre Node.js, fichier modifié, autre version de Charly', { skip: process.platform !== 'linux' && 'Linux uniquement' }, t => {
  const src = fakePackage(t);
  offline.pack(src);
  const dir = copyBundle(src, t);
  const rt = (o = {}) => ({ platform: process.platform, arch: process.arch, versions: { ...process.versions, ...o.versions }, ...o.top });
  assert.match(offline.incompatibility(dir, undefined, rt({ top: { platform: 'win32' } })), /prévus pour linux|prévus pour/);
  assert.match(offline.incompatibility(dir, undefined, rt({ versions: { modules: '999', node: '99.0.0' } })), /Node\.js/);
  assert.equal(offline.install(dir, rt({ top: { arch: 'arm64' } })).ok, false);
  assert.equal(fs.existsSync(path.join(dir, 'node_modules')), false, 'rien n’est écrit');
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"autre":1}');
  assert.match(offline.incompatibility(dir), /autre version/);
  fs.copyFileSync(path.join(src, 'package-lock.json'), path.join(dir, 'package-lock.json'));
  fs.appendFileSync(path.join(dir, 'hors-ligne', offline.bundled(dir).archive), 'x');
  assert.match(offline.incompatibility(dir), /modifié/);
  fs.writeFileSync(path.join(dir, 'hors-ligne', 'composants.json'), '{');
  assert.match(offline.incompatibility(dir), /illisible/);
  assert.equal(offline.incompatibility(fs.mkdtempSync(path.join(os.tmpdir(), 'vide '))), 'aucun composant fourni');
});

test('Refus : chemins hors de node_modules ou liens dans l’archive', { skip: process.platform !== 'linux' && 'Linux uniquement' }, t => {
  for (const evil of ['remontee', 'lien']) {
    const dir = fakePackage(t);
    fs.rmSync(path.join(dir, 'node_modules', '.bin'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'hors-ligne'));
    const archive = path.join(dir, 'hors-ligne', 'composants.tar.gz');
    if (evil === 'remontee') { fs.writeFileSync(path.join(dir, 'server.js'), 'x'); execFileSync('tar', ['-czf', archive, '-C', dir, 'node_modules', 'server.js']); }
    else { fs.symlinkSync('/etc/passwd', path.join(dir, 'node_modules', 'piege')); execFileSync('tar', ['-czf', archive, '-C', dir, 'node_modules']); }
    fs.writeFileSync(path.join(dir, 'hors-ligne', 'composants.json'), JSON.stringify({ platform: process.platform, arch: process.arch, node: process.versions.node, modules: process.versions.modules,
      archive: 'composants.tar.gz', sha256: sha(archive), lock: sha(path.join(dir, 'package-lock.json')) }));
    fs.rmSync(path.join(dir, 'node_modules'), { recursive: true });
    const r = offline.install(dir);
    assert.equal(r.ok, false, evil);
    assert.match(r.reason, evil === 'lien' ? /lien/ : /chemin inattendu/);
    assert.equal(fs.existsSync(path.join(dir, 'node_modules')), false);
  }
});

test('Module natif inutilisable : composants retirés, raison donnée (repli sur npm ci)', { skip: process.platform !== 'linux' && 'Linux uniquement' }, t => {
  const src = fakePackage(t, { nativeWorks: false });
  offline.pack(src);
  const dir = copyBundle(src, t);
  const r = offline.install(dir);
  assert.equal(r.ok, false);
  assert.match(r.reason, /ne se chargent pas.*invalid ELF header/);
  assert.equal(fs.existsSync(path.join(dir, 'node_modules')), false);
});
