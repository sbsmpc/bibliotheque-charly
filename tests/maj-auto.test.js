'use strict';
// Programme de mise à jour lancé par l'interface (scripts/maj-auto.js) : arrêt, mise à jour (ici :
// version déjà installée), redémarrage, état écrit ; un retour arrière impossible laisse Charly
// redémarré avec un message d'échec clair.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { build } = require('../scripts/dev/build-dataset');
const { writeChecksums } = require('../package-integrity');

const repo = path.join(__dirname, '..');
const up = async port => { try { return (await fetch(`http://127.0.0.1:${port}/auth/avatars`)).ok; } catch { return false; } };

test('maj-auto : arrêt, mise à jour, redémarrage, état ; échec propre', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly maj auto '));
  const ds = await build({ livres: 10, videos: 2, sortie: path.join(root, 'ds'), graine: 61 });
  const install = path.join(root, 'installation');
  fs.mkdirSync(install);
  execFileSync('bash', ['-c', 'git archive HEAD | tar -x -C "$1"', '_', install], { cwd: repo });
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(install, 'node_modules'));
  // Le paquet « nouvelle version » : même commit, avec son SHA256SUMS, comme une archive publiée.
  const source = path.join(root, 'paquet');
  fs.mkdirSync(source);
  execFileSync('bash', ['-c', 'git archive HEAD | tar -x -C "$1"', '_', source], { cwd: repo });
  writeChecksums(source);
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(source, 'node_modules'));
  const env = { ...process.env, ...ds.env };
  const port = Number(ds.env.PORT);
  const runtime = path.join(ds.env.CHARLY_CACHE_DIR, 'charly.json');
  t.after(() => {
    try { const pid = JSON.parse(fs.readFileSync(runtime, 'utf8')).pid; process.kill(pid, 'SIGTERM'); } catch {}
    setTimeout(() => fs.rmSync(root, { recursive: true, force: true }), 500);
  });
  const status = path.join(root, 'etat.json');
  // La mise à jour part du paquet de la nouvelle version (même version ici) ; le retour
  // arrière, de l'installation elle-même.
  const run = (...extra) => spawnSync(process.execPath, [path.join(extra.includes('--retour') ? install : source, 'scripts', 'maj-auto.js'), install, '--statut', status, ...extra], { encoding: 'utf8', env, timeout: 120000 });

  let r = run();
  let st = JSON.parse(fs.readFileSync(status, 'utf8'));
  assert.equal(st.state, 'fini', r.stdout + r.stderr);
  assert.match(st.message, /déjà installée/);
  assert.ok(await up(port), 'Charly démarré par le programme de mise à jour');

  // Retour arrière sans version précédente : échec expliqué, Charly redémarré.
  r = run('--retour');
  st = JSON.parse(fs.readFileSync(status, 'utf8'));
  assert.equal(st.state, 'echec');
  assert.match(st.message, /Aucune mise à jour à annuler/);
  assert.equal(st.restarted, true);
  assert.ok(await up(port), 'Charly toujours disponible après l’échec');
  assert.match(r.stdout, /arret[\s\S]*retour[\s\S]*redemarrage[\s\S]*echec/);
});
