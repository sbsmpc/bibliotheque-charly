'use strict';
// Lot 2a — configuration centralisée.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadConfig, ConfigError, platformDirs } = require('../config');

function sandbox(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "charly config l'été "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'Maison de Zoé'), install = path.join(root, 'installation');
  fs.mkdirSync(home); fs.mkdirSync(install);
  return { root, home, install, base: { home, installDir: install, platform: 'linux', env: {} } };
}

test('valeurs par défaut Linux : dossiers XDG et séparation des emplacements', t => {
  const { home, base } = sandbox(t);
  const { values, sources, configFileFound } = loadConfig(base);
  assert.equal(configFileFound, false);
  assert.equal(values.dataDir, path.join(home, '.local', 'share', 'bibliotheque-charly', 'data'));
  assert.equal(values.backupDir, path.join(home, '.local', 'share', 'bibliotheque-charly', 'sauvegardes'));
  assert.equal(values.cacheDir, path.join(home, '.cache', 'bibliotheque-charly'));
  assert.equal(values.calibreRoot, path.join(home, 'Calibre Library'));
  assert.equal(values.port, 3030);
  assert.equal(values.coversDir, path.join(values.dataDir, 'custom-covers'));
  assert.equal(values.postersDir, path.join(values.dataDir, 'video-posters'));
  assert.equal(sources.port, 'défaut');
  assert.deepEqual(values.kindleMountPrefixes, ['/run/media/', '/media/']);
  assert.ok(Object.isFrozen(values));
});

test('compatibilité : une installation existante garde ses données dans <installation>/data', t => {
  const { install, base } = sandbox(t);
  fs.mkdirSync(path.join(install, 'data'));
  fs.writeFileSync(path.join(install, 'data', 'library.sqlite'), '');
  const { values } = loadConfig(base);
  assert.equal(values.dataDir, path.join(install, 'data'));
  assert.equal(values.backupDir, path.join(install, 'sauvegardes'));
});

test('priorité : défaut < fichier < variable d\'environnement', t => {
  const { root, home, base } = sandbox(t);
  const file = path.join(root, 'conf', 'config.json');
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify({ port: 4040, calibreRoot: '~/Livres de l’été', videoRoot: '../Vidéos d\'Élodie', logLevel: 'debug' }));
  const fromFile = loadConfig({ ...base, configFile: file });
  assert.equal(fromFile.values.port, 4040);
  assert.equal(fromFile.sources.port, 'fichier');
  assert.equal(fromFile.values.calibreRoot, path.join(home, 'Livres de l’été'));
  assert.equal(fromFile.values.videoRoot, path.join(root, "Vidéos d'Élodie"), 'chemin relatif au fichier');
  const withEnv = loadConfig({ ...base, configFile: file, env: { PORT: '5050', CALIBRE_ROOT: '/srv/Bibliothèque familiale/Calibre' } });
  assert.equal(withEnv.values.port, 5050);
  assert.equal(withEnv.sources.port, 'variable PORT');
  assert.equal(withEnv.values.calibreRoot, path.resolve(base.installDir, '/srv/Bibliothèque familiale/Calibre'));
  assert.equal(withEnv.values.logLevel, 'debug');
});

test('fichier désigné par CHARLY_CONFIG ; BOM toléré', t => {
  const { root, base } = sandbox(t);
  const file = path.join(root, 'mon réglage.json');
  fs.writeFileSync(file, '\uFEFF' + JSON.stringify({ port: 4444 }));
  const r = loadConfig({ ...base, env: { CHARLY_CONFIG: file } });
  assert.equal(r.configFile, file);
  assert.equal(r.values.port, 4444);
});

test('le dossier des sauvegardes suit un dossier de données déplacé', t => {
  const { base } = sandbox(t);
  const r = loadConfig({ ...base, env: { CHARLY_DATA_DIR: '/données/charly/data' } });
  assert.equal(r.values.backupDir, path.join(path.resolve(base.installDir, '/données/charly'), 'sauvegardes'));
});

test('erreurs compréhensibles avec solution', t => {
  const { root, base } = sandbox(t);
  const file = path.join(root, 'config.json');
  const fails = (content, pattern, extra = {}) => {
    if (content !== null) fs.writeFileSync(file, content);
    assert.throws(() => loadConfig({ ...base, configFile: file, ...extra }), e => e instanceof ConfigError && pattern.test(e.message) && Boolean(e.solution));
  };
  fails('{ pas du json', /JSON valide/);
  fails('[1,2]', /objet JSON/);
  fails(JSON.stringify({ calibreroot: '/x' }), /inconnu.*calibreroot/);
  fails(JSON.stringify({ port: 80 }), /Port invalide/);
  fails(JSON.stringify({ port: '30a' }), /Port invalide/);
  fails(JSON.stringify({ logLevel: 'bavard' }), /Niveau de journal/);
  fails(JSON.stringify({ dataDir: '' }), /Chemin vide/);
  fails(JSON.stringify({ dataDir: '/a/data', backupDir: '/a/data/sauvegardes' }), /sauvegardes ne peut pas/);
  fails(JSON.stringify({ calibreRoot: '/b/Calibre', dataDir: '/b/Calibre/charly' }), /bibliothèque Calibre/);
  fails('{}', /Port invalide/, { env: { PORT: 'abc' } });
});

test('variables d\'environnement : listes et booléens', t => {
  const { base } = sandbox(t);
  const r = loadConfig({ ...base, env: { KINDLE_MOUNT_PREFIXES: '/media/usb, /mnt/kindle/', CHARLY_EXTERNAL_METADATA: 'non' } });
  // Points de montage des liseuses : Linux et macOS (la liseuse n'est pas prise en charge sous Windows).
  if (process.platform !== 'win32') assert.deepEqual(r.values.kindleMountPrefixes, ['/media/usb/', '/mnt/kindle/']);
  assert.equal(r.values.externalMetadata, false);
});

test('emplacements Windows et macOS', () => {
  assert.equal(platformDirs({ platform: 'win32', home: 'C:\\Users\\Zoé', env: { APPDATA: 'C:\\Users\\Zoé\\AppData\\Roaming' } }).config,
    path.join('C:\\Users\\Zoé\\AppData\\Roaming', 'bibliotheque-charly'));
  assert.equal(platformDirs({ platform: 'darwin', home: '/Users/zoe', env: {} }).data, path.join('/Users/zoe', 'Library', 'Application Support', 'bibliotheque-charly'));
});
