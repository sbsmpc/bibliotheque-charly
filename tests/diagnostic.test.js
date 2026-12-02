'use strict';
// Lot 2b — diagnostic : messages actionnables, lecture seule, chemins complexes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { runDiagnostic, format, OK, WARN, ERROR } = require('../diagnostic');
const { loadConfig } = require('../config');

function install(t, { calibre = true, library = null } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "charly diag d'Élodie "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = { CHARLY_DATA_DIR: path.join(root, 'données'), CALIBRE_ROOT: path.join(root, 'Calibre Library'),
    VIDEO_ROOT: path.join(root, 'Vidéos'), EXPORT_ROOT: path.join(root, 'Exports'), PORT: '3999' };
  fs.mkdirSync(env.CHARLY_DATA_DIR);
  fs.mkdirSync(env.CALIBRE_ROOT);
  if (calibre) fs.writeFileSync(path.join(env.CALIBRE_ROOT, 'metadata.db'), '');
  if (library) { const db = new DatabaseSync(path.join(env.CHARLY_DATA_DIR, 'library.sqlite')); db.exec(library); db.close(); }
  const config = loadConfig({ env, home: root, installDir: root, platform: 'linux', configFile: path.join(root, 'absent.json') });
  return { root, env, config };
}
const byId = (report, id) => report.results.find(r => r.id === id);
const listing = dir => fs.readdirSync(dir).sort();

test('installation vierge : aucun problème de dossier, aucun fichier laissé', async t => {
  const { env, config } = install(t);
  const before = listing(env.CHARLY_DATA_DIR);
  const report = await runDiagnostic({ config, npm: false, port: false });
  for (const id of ['config', 'dir:data', 'dir:backup', 'dir:export', 'dir:calibre', 'disk', 'db:create', 'db'])
    assert.equal(byId(report, id).status, OK, id + ' : ' + byId(report, id).detail);
  assert.equal(byId(report, 'dir:videos').status, WARN);
  assert.equal(byId(report, 'backup:last').status, WARN);
  assert.match(byId(report, 'backup:last').solution, /SAUVEGARDER/);
  assert.match(byId(report, 'dir:backup').detail, /sera créé/);
  assert.deepEqual(listing(env.CHARLY_DATA_DIR), before, 'les fichiers d\'essai sont supprimés');
});

test('bibliothèque Calibre sans metadata.db : erreur avec solution', async t => {
  const { config } = install(t, { calibre: false });
  const report = await runDiagnostic({ config, npm: false, port: false });
  const calibre = byId(report, 'dir:calibre');
  assert.equal(calibre.status, ERROR);
  assert.match(calibre.solution, /metadata\.db/);
  assert.equal(report.ok, false);
  assert.match(format(report), /Que faire : Indiquez le dossier qui contient le fichier metadata\.db/);
});

test('disque externe absent : avertissement rassurant, pas de suppression', async t => {
  const { config } = install(t);
  const report = await runDiagnostic({ config: { ...config, values: { ...config.values, videoRoot: '/run/media/zoe/Disque Vidéos' } }, npm: false, port: false });
  const videos = byId(report, 'dir:videos');
  assert.equal(videos.status, WARN);
  assert.match(videos.solution, /disque externe/);
});

test('bases : schéma reconnu, schéma inconnu, base corrompue', async t => {
  const fixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'library-v7.22.sql'), 'utf8');
  const known = install(t, { library: fixture });
  let report = await runDiagnostic({ config: known.config, npm: false, port: false });
  assert.equal(byId(report, 'db:schema').status, OK);
  assert.match(byId(report, 'db:schema').detail, /schéma 1 \(Charly 7\.22\.0\)/);
  assert.equal(byId(report, 'db:integrity:bibliothèque').status, OK);

  const unknown = install(t, { library: fixture + '\nCREATE TABLE extension_maison(x);' });
  report = await runDiagnostic({ config: unknown.config, npm: false, port: false });
  assert.equal(byId(report, 'db:schema').status, ERROR);
  assert.match(byId(report, 'db:schema').solution, /n'ont pas été modifiées/);

  const broken = install(t);
  const file = path.join(broken.env.CHARLY_DATA_DIR, 'library.sqlite');
  const db = new DatabaseSync(file); db.exec(fixture + "\nINSERT INTO books(id,title,author,folder_path,search_key) VALUES('a','t','a','f','s');"); db.close();
  const bytes = fs.readFileSync(file);
  const sum = crypto.createHash('sha256').update(bytes).digest('hex');
  bytes.fill(0x41, 4096, 4096 + 64); // altère l'en-tête de la page 2 (structure b-tree)
  fs.writeFileSync(file, bytes);
  report = await runDiagnostic({ config: broken.config, npm: false, port: false });
  const problems = report.results.filter(r => r.id.startsWith('db') && r.status === ERROR);
  assert.ok(problems.length > 0, 'corruption signalée');
  assert.notEqual(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), sum);
});

test('port occupé : avertissement explicite', async t => {
  const { config } = install(t);
  const server = net.createServer().listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  t.after(() => server.close());
  const report = await runDiagnostic({ config: { ...config, values: { ...config.values, port: server.address().port } }, npm: false });
  assert.equal(byId(report, 'port').status, WARN);
  assert.match(byId(report, 'port').solution, /autre port/);
});

test('dossier de données non inscriptible : erreur', { skip: (process.getuid?.() === 0 && 'exécuté en root') || (process.platform === 'win32' && 'chmod sans effet sous Windows') }, async t => {
  const { env, config } = install(t);
  fs.chmodSync(env.CHARLY_DATA_DIR, 0o500);
  let report;
  try { report = await runDiagnostic({ config, npm: false, port: false }); }
  finally { fs.chmodSync(env.CHARLY_DATA_DIR, 0o700); }
  assert.equal(byId(report, 'dir:data').status, ERROR);
  assert.match(byId(report, 'dir:data').solution, /droit d'écrire/);
});

test('commande : sortie JSON et configuration invalide signalée', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-doctor-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, '{"port": 22}');
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'doctor.js'), '--json', '--sans-port'],
    { encoding: 'utf8', env: { ...process.env, CHARLY_CONFIG: file, PORT: '' } });
  const report = JSON.parse(r.stdout);
  assert.equal(r.status, 1);
  const cfg = report.results.find(x => x.id === 'config');
  assert.equal(cfg.status, ERROR);
  assert.match(cfg.solution, /1024 et 65535/);
});
