'use strict';
// ./ESSAYER.sh : copie des données d'une installation, démarrage sur un autre port, rien d'écrit
// dans les données d'origine, copie supprimée à l'arrêt.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { build } = require('../scripts/dev/build-dataset');

const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

test('Essai sur une copie des données : installation d’origine intacte', { skip: process.platform !== 'linux' && 'outil de développement, Linux', timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly essai '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ds = await build({ livres: 20, videos: 2, sortie: path.join(root, 'prod'), graine: 31 });
  // Une « installation de production » : son config.json désigne les données construites.
  const home = path.join(root, 'home'), prod = path.join(root, 'installation');
  fs.mkdirSync(path.join(home, '.config', 'bibliotheque-charly'), { recursive: true });
  fs.mkdirSync(prod);
  fs.writeFileSync(path.join(home, '.config', 'bibliotheque-charly', 'config.json'), JSON.stringify({
    dataDir: ds.env.CHARLY_DATA_DIR, calibreRoot: ds.env.CALIBRE_ROOT, videoRoot: ds.env.VIDEO_ROOT, port: 3998 }));
  const before = sha(path.join(ds.env.CHARLY_DATA_DIR, 'library.sqlite'));
  const port = 3990 + Math.floor(Math.random() * 7);
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CHARLY_|CALIBRE_|VIDEO_|EXPORT_|PORT$)/.test(k))), HOME: home, XDG_CACHE_HOME: path.join(home, '.cache'), XDG_CONFIG_HOME: path.join(home, '.config') };
  const child = spawn(path.join(__dirname, '..', 'ESSAYER.sh'), [prod, '--port', String(port)], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
  for (let i = 0; i < 600 && !/Essai prêt/.test(out); i++) { if (child.exitCode !== null) break; await new Promise(r => setTimeout(r, 100)); }
  assert.match(out, /Essai prêt/, out);
  const r = await fetch(`http://127.0.0.1:${port}/auth/avatars`);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Admin/);
  const copy = out.match(/Dossier d'essai : (.+)/)[1].trim();
  assert.ok(fs.existsSync(path.join(copy, 'donnees', 'library.sqlite')));
  child.kill('SIGINT');
  await new Promise(r => child.on('exit', r));
  assert.equal(fs.existsSync(copy), false, 'copie supprimée à l’arrêt');
  assert.equal(sha(path.join(ds.env.CHARLY_DATA_DIR, 'library.sqlite')), before, 'données d’origine intactes');
});
