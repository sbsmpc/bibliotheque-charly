'use strict';
// Lot 2f — mise à jour réelle de bout en bout : paquet tiré du commit courant (git archive), SHA256SUMS,
// npm ci, migration v7.22 → v9, diagnostic réel de la nouvelle version, bascule, démarrage du serveur.
// Nécessite le réseau (npm) : exécuté seulement si CHARLY_TEST_RESEAU=1 (CI).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { writeChecksums } = require('../package-integrity');
const { hashPassword } = require('../auth-gate');

const repo = path.join(__dirname, '..');
const fixture = n => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');

test('mise à jour réelle depuis le paquet du commit courant', { skip: process.env.CHARLY_TEST_RESEAU !== '1' && 'réseau requis (CHARLY_TEST_RESEAU=1)', timeout: 15 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "charly maj réelle l'été "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const install = path.join(root, 'bibliotheque-charly'), source = path.join(root, 'nouvelle version');
  if (process.env.CHARLY_TEST_ARCHIVE) {
    // Mise à jour avec l'archive de distribution elle-même (CI, RC 1).
    const unpack = path.join(root, 'archive');
    execFileSync('unzip', ['-q', process.env.CHARLY_TEST_ARCHIVE, '-d', unpack]);
    fs.renameSync(path.join(unpack, fs.readdirSync(unpack)[0]), source);
  } else {
    fs.mkdirSync(source);
    execFileSync('bash', ['-c', 'git archive HEAD | tar -x -C "$1"', '_', source], { cwd: repo });
    writeChecksums(source);
  }
  const s = net.createServer().listen(0, '127.0.0.1'); await new Promise(r => s.once('listening', r));
  const port = s.address().port; await new Promise(r => s.close(r));
  fs.mkdirSync(path.join(install, 'data'), { recursive: true });
  fs.writeFileSync(path.join(install, 'package.json'), JSON.stringify({ name: 'bibliotheque-charly', version: '8.4.0' }));
  fs.writeFileSync(path.join(install, 'server.js'), '// v8.4');
  fs.writeFileSync(path.join(install, '.env'), `PORT=${port}\nCALIBRE_ROOT="${path.join(root, 'Calibre Library')}"\nVIDEO_ROOT="${path.join(root, 'Vidéos')}"\nEXPORT_ROOT="${path.join(root, 'Exports')}"\nCHARLY_CONFIG="${path.join(root, 'absent.json')}"\n`);
  fs.mkdirSync(path.join(root, 'Calibre Library')); fs.writeFileSync(path.join(root, 'Calibre Library', 'metadata.db'), '');
  const l = new DatabaseSync(path.join(install, 'data', 'library.sqlite'));
  l.exec(fixture('library-v7.22.sql'));
  l.exec("INSERT INTO charly_profiles(name,birth_date,is_admin) VALUES('Admin','1980-01-01',1),('Zoé','2015-01-01',0); INSERT INTO ratings(profile,book_id,read,rating) VALUES('Zoé','b1',1,4)");
  l.close();
  const v = new DatabaseSync(path.join(install, 'data', 'videos.sqlite')); v.exec(fixture('videos-alpha1.sql')); v.close();
  fs.writeFileSync(path.join(install, 'data', 'operator.hash'), hashPassword('mot de passe opérateur e2e'));
  const out = execFileSync(process.execPath, [path.join(source, 'scripts', 'update.js'), '--admin', 'Admin', install],
    { encoding: 'utf8', env: { ...process.env, CHARLY_CONFIG: path.join(root, 'absent.json') } });
  assert.match(out, /intégrité vérifiée/);
  assert.match(out, /Mise à jour terminée/);
  assert.ok(fs.existsSync(path.join(install, 'node_modules', 'better-sqlite3')), 'dépendances installées');
  // La nouvelle version démarre réellement sur les données migrées (barrière ouverte par la vérification).
  const server = spawn(process.execPath, ['--env-file-if-exists=.env', 'server.js'], { cwd: install, env: { ...process.env, CHARLY_ALPHA2_TEST_COPY: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; server.stdout.on('data', d => { log += d; }); server.stderr.on('data', d => { log += d; });
  t.after(() => server.kill());
  let ok = false;
  for (let i = 0; i < 100 && !ok; i++) {
    if (server.exitCode !== null) break;
    try { ok = (await fetch(`http://127.0.0.1:${port}/auth/avatars`)).ok; } catch {}
    if (!ok) await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(ok, 'le serveur mis à jour répond : ' + log.slice(-500));
  const accounts = (await (await fetch(`http://127.0.0.1:${port}/auth/avatars`)).json()).accounts;
  assert.deepEqual(accounts.map(a => a.name), ['Admin'], 'seul l\'administrateur est actif après migration');
});
