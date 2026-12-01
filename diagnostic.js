'use strict';
// Moteur de diagnostic de Bibliothèque Charly (lot A3.3 / A3.11).
// Utilisé par scripts/doctor.js (DIAGNOSTIC.sh), l'installateur et l'interface d'administration.
//
// Principes :
// - lecture seule, sauf un fichier d'essai créé puis supprimé pour vérifier qu'un dossier accepte l'écriture ;
// - aucune donnée de lecteur n'est lue (seuls le catalogue SQLite et les métadonnées de fichiers le sont) ;
// - aucune requête réseau sortante ; le test de port n'écoute que sur 127.0.0.1 ;
// - chaque problème est accompagné d'une solution compréhensible.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const OK = 'ok', WARN = 'avertissement', ERROR = 'erreur', SKIP = 'ignoré';
const MIN_FREE_BYTES = 500 * 1024 * 1024;

const check = (id, label, status, detail, solution) => ({ id, label, status, detail, ...(solution ? { solution } : {}) });

function nodeVersion(engines) {
  const range = engines || '>=22.13 <23';
  const min = /(>=\s*)(\d+(?:\.\d+)?)/.exec(range)?.[2] || '22';
  const [major, minor] = process.versions.node.split('.').map(Number);
  const m = />=\s*(\d+)(?:\.(\d+))?/.exec(range), max = Number(/<\s*(\d+)/.exec(range)?.[1] || 99);
  const ok = (major > Number(m?.[1] || 22) || (major === Number(m?.[1] || 22) && minor >= Number(m?.[2] || 0))) && major < max;
  return check('node', 'Version de Node.js', ok ? OK : ERROR, `Node.js ${process.versions.node} (attendu : ${range})`,
    ok ? null : `Installez Node.js ${min} ou plus récent dans la série ${min.split('.')[0]} (version LTS) depuis le gestionnaire de paquets de votre système ou https://nodejs.org, puis relancez l'installation.`);
}

function npmAvailable() {
  // Windows : npm est un script .cmd, que Node ne lance que par l'interpréteur (arguments fixes).
  const r = spawnSync('npm', ['--version'], { encoding: 'utf8', timeout: 15000, shell: process.platform === 'win32' });
  return r.status === 0
    ? check('npm', 'Outil npm', OK, 'npm ' + r.stdout.trim())
    : check('npm', 'Outil npm', WARN, 'npm introuvable', 'npm n\'est nécessaire que pour installer ou mettre à jour Charly. Il est livré avec Node.js : réinstallez Node.js si besoin.');
}

function nativeModules(installDir) {
  const out = [];
  for (const [name, label, required] of [['express', 'Composants de Charly (express)', true], ['sharp', 'Module de traitement d\'images (sharp)', true]]) {
    try {
      const resolved = require.resolve(name, { paths: [installDir] });
      const mod = require(resolved);
      out.push(check('module:' + name, label, OK, 'chargé'));
    } catch (error) {
      out.push(check('module:' + name, label, required ? ERROR : WARN, error.code === 'MODULE_NOT_FOUND' ? 'non installé' : 'chargement impossible : ' + error.message.split('\n')[0],
        'Dans le dossier d\'installation, lancez « npm ci ». Si l\'erreur persiste après une mise à jour de Node.js, lancez « npm rebuild ».'));
    }
  }
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(':memory:');
    const v = db.prepare('SELECT sqlite_version() v').get().v;
    db.close();
    out.push(check('sqlite', 'Moteur SQLite intégré (migrations)', OK, 'SQLite ' + v));
  } catch {
    out.push(check('sqlite', 'Moteur SQLite intégré (migrations)', ERROR, 'node:sqlite indisponible', 'Utilisez Node.js 22.5 ou plus récent.'));
  }
  return out;
}

function writable(dir) {
  const probe = path.join(dir, `.charly-essai-${process.pid}-${Date.now()}`);
  try { fs.writeFileSync(probe, 'essai', { flag: 'wx', mode: 0o600 }); fs.unlinkSync(probe); return true; }
  catch { try { fs.unlinkSync(probe); } catch {} return false; }
}

// Dossier dont Charly a besoin en écriture : il peut ne pas exister encore si son parent est inscriptible.
function writableDir(id, label, dir, { createLater = true } = {}) {
  try {
    const st = fs.statSync(dir);
    if (!st.isDirectory()) return check(id, label, ERROR, `« ${dir} » existe mais n'est pas un dossier.`, 'Choisissez un autre emplacement, ou renommez ce fichier.');
    return writable(dir) ? check(id, label, OK, dir)
      : check(id, label, ERROR, `« ${dir} » n'accepte pas l'écriture.`, 'Donnez à votre compte le droit d\'écrire dans ce dossier, ou choisissez-en un autre.');
  } catch (error) {
    if (error.code !== 'ENOENT') return check(id, label, ERROR, `« ${dir} » est inaccessible (${error.code}).`, 'Vérifiez les droits d\'accès à ce dossier.');
    let parent = path.dirname(dir);
    while (!fs.existsSync(parent) && path.dirname(parent) !== parent) parent = path.dirname(parent);
    if (createLater && writable(parent)) return check(id, label, OK, `${dir} (sera créé)`);
    return check(id, label, ERROR, `« ${dir} » n'existe pas et ne peut pas être créé.`, `Créez ce dossier, ou vérifiez les droits sur « ${parent} ».`);
  }
}

function mediaDir(id, label, dir, { required, marker, missingHint }) {
  try {
    const st = fs.statSync(dir);
    if (!st.isDirectory()) return check(id, label, ERROR, `« ${dir} » n'est pas un dossier.`, 'Indiquez le dossier lui-même.');
    fs.accessSync(dir, fs.constants.R_OK);
    if (marker && !fs.existsSync(path.join(dir, marker)))
      return check(id, label, ERROR, `« ${dir} » ne contient pas ${marker}.`, missingHint);
    return check(id, label, OK, dir);
  } catch (error) {
    const removable = /^(\/run\/media|\/media|\/mnt|\/Volumes)\//.test(dir) || /^[D-Z]:\\/i.test(dir);
    return check(id, label, required ? ERROR : WARN,
      `« ${dir} » est ${error.code === 'EACCES' ? 'illisible' : 'introuvable'}.`,
      removable ? 'Ce dossier semble se trouver sur un disque externe : branchez-le, puis relancez le diagnostic. Charly ne supprime aucune donnée lorsqu\'un disque est absent.'
        : required ? missingHint : 'Facultatif : indiquez le dossier de vos vidéos si vous souhaitez utiliser la vidéothèque.');
  }
}

function diskSpace(dir) {
  let target = dir;
  while (!fs.existsSync(target) && path.dirname(target) !== target) target = path.dirname(target);
  if (typeof fs.statfsSync !== 'function') return check('disk', 'Espace disque', SKIP, 'mesure indisponible sur cette version de Node.js');
  try {
    const st = fs.statfsSync(target);
    const free = Number(st.bavail) * Number(st.bsize);
    const human = (free / 1024 ** 3).toFixed(1).replace('.', ',') + ' Go';
    return free < MIN_FREE_BYTES
      ? check('disk', 'Espace disque (données)', ERROR, `${human} libres`, 'Libérez au moins 500 Mo sur ce disque avant d\'installer, de mettre à jour ou de sauvegarder.')
      : check('disk', 'Espace disque (données)', OK, `${human} libres`);
  } catch (error) {
    return check('disk', 'Espace disque (données)', WARN, 'mesure impossible (' + error.code + ')');
  }
}

function lastBackup(backupDir) {
  const label = 'Dernière sauvegarde';
  let list;
  try { list = require('./backup').listBackups(backupDir); }
  catch (error) { return check('backup:last', label, WARN, 'lecture impossible (' + (error.code || error.message) + ')'); }
  const valid = list.filter(b => b.valid);
  const broken = list.length - valid.length;
  const suffix = broken ? ` ; ${broken} sauvegarde(s) inutilisable(s)` : '';
  if (!valid.length) return check('backup:last', label, WARN, 'aucune sauvegarde valide' + suffix, 'Lancez ./SAUVEGARDER.sh, puis copiez la sauvegarde sur un autre disque.');
  const latest = valid[0].manifest.createdAt;
  const days = Math.floor((Date.now() - Date.parse(latest)) / 86_400_000);
  return days > 30
    ? check('backup:last', label, WARN, `${latest.slice(0, 10)} (il y a ${days} jours)${suffix}`, 'Faites une nouvelle sauvegarde avec ./SAUVEGARDER.sh.')
    : check('backup:last', label, broken ? WARN : OK, `${latest.slice(0, 10)}${suffix}`, broken ? 'Vérifiez les sauvegardes signalées avec « node scripts/backup.js lister ».' : null);
}

function portAvailable(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', error => resolve(error.code === 'EADDRINUSE'
      ? check('port', 'Port HTTP', WARN, `Le port ${port} est déjà utilisé.`, 'Si Charly est déjà démarré, c\'est normal. Sinon, choisissez un autre port (paramètre « port »).')
      : check('port', 'Port HTTP', ERROR, `Port ${port} inutilisable (${error.code}).`, 'Choisissez un port entre 1024 et 65535.')));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(check('port', 'Port HTTP', OK, `${port} disponible sur 127.0.0.1`))));
  });
}

function databases(dataDir) {
  const out = [];
  const library = path.join(dataDir, 'library.sqlite'), videos = path.join(dataDir, 'videos.sqlite');
  if (!fs.existsSync(library)) {
    out.push(check('db', 'Bases de données', OK, 'aucune base : installation vierge'));
    return out;
  }
  let DatabaseSync, detectPair, describe;
  try { ({ DatabaseSync } = require('node:sqlite')); ({ detectPair, describe } = require('./migrations/schema-detect')); }
  catch { return [check('db', 'Bases de données', SKIP, 'node:sqlite indisponible')]; }
  const open = f => fs.existsSync(f) ? new DatabaseSync(f, { readOnly: true }) : null;
  let l, v;
  try {
    l = open(library); v = open(videos);
    for (const [db, label] of [[l, 'bibliothèque'], [v, 'vidéothèque']]) if (db) {
      const r = db.prepare('PRAGMA quick_check').all().map(x => Object.values(x)[0]);
      out.push(r.length === 1 && r[0] === 'ok'
        ? check('db:integrity:' + label, `Intégrité de la base ${label}`, OK, 'aucune corruption détectée')
        : check('db:integrity:' + label, `Intégrité de la base ${label}`, ERROR, 'corruption détectée', 'N\'utilisez plus cette base : arrêtez Charly et restaurez votre dernière sauvegarde. Conservez une copie de la base endommagée.'));
    }
    const found = detectPair(l, v);
    out.push(check('db:schema', 'Version des bases', found.compatible ? OK : ERROR,
      [describe(found.library), found.videos ? describe(found.videos) : 'Aucune base de vidéothèque.'].join(' '),
      found.compatible ? null : found.problems.join(' ') + ' Vos bases n\'ont pas été modifiées.'));
  } catch (error) {
    out.push(check('db', 'Bases de données', ERROR, 'lecture impossible : ' + (error.code || error.message), 'La base est peut-être verrouillée par un autre programme ou endommagée. Arrêtez Charly et relancez le diagnostic.'));
  } finally { l?.close(); v?.close(); }
  return out;
}

function canCreateDatabase(dataDir) {
  let dir = dataDir;
  while (!fs.existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  const file = path.join(dir, `.charly-essai-${process.pid}-${Date.now()}.sqlite`);
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(file);
    db.exec('PRAGMA journal_mode=WAL; CREATE TABLE essai(x); INSERT INTO essai VALUES(1)');
    db.close();
    return check('db:create', 'Création d\'une base SQLite', OK, 'possible (mode WAL)');
  } catch (error) {
    return check('db:create', 'Création d\'une base SQLite', ERROR, 'impossible : ' + (error.code || error.message),
      'Le système de fichiers du dossier de données ne permet peut-être pas SQLite (partage réseau, FAT). Choisissez un dossier sur un disque local.');
  } finally { for (const f of [file, file + '-wal', file + '-shm']) try { fs.unlinkSync(f); } catch {} }
}

/**
 * Exécute l'ensemble des vérifications.
 * @param {{config?: object, port?: boolean, npm?: boolean}} options
 */
async function runDiagnostic({ config, port = true, npm = true } = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
  const results = [check('version', 'Version de Charly', OK, pkg.version)];
  results.push(nodeVersion(pkg.engines?.node));
  if (npm) results.push(npmAvailable());
  results.push(...nativeModules(__dirname));
  let cfg;
  try {
    cfg = config || require('./config').describeCurrent();
    results.push(check('config', 'Configuration', OK, cfg.configFileFound ? `fichier ${cfg.configFile}` : 'valeurs par défaut et variables d\'environnement'));
  } catch (error) {
    results.push(check('config', 'Configuration', ERROR, error.message, error.solution));
    return summarize(results, null);
  }
  const c = cfg.values;
  results.push(writableDir('dir:data', 'Dossier des données', c.dataDir));
  results.push(writableDir('dir:backup', 'Dossier des sauvegardes', c.backupDir));
  results.push(writableDir('dir:export', 'Dossier des exports', c.exportRoot));
  results.push(mediaDir('dir:calibre', 'Bibliothèque Calibre', c.calibreRoot, { required: true, marker: 'metadata.db',
    missingHint: 'Indiquez le dossier qui contient le fichier metadata.db de Calibre (souvent « Calibre Library » dans votre dossier personnel).' }));
  results.push(mediaDir('dir:videos', 'Vidéothèque', c.videoRoot, { required: false }));
  results.push(lastBackup(c.backupDir));
  results.push(diskSpace(c.dataDir));
  results.push(canCreateDatabase(c.dataDir));
  results.push(...databases(c.dataDir));
  if (port) results.push(await portAvailable(c.port));
  return summarize(results, cfg);
}

function summarize(results, cfg) {
  const count = s => results.filter(r => r.status === s).length;
  return { ok: count(ERROR) === 0, errors: count(ERROR), warnings: count(WARN), results,
    config: cfg ? { file: cfg.configFile, found: cfg.configFileFound, values: cfg.values, sources: cfg.sources } : null };
}

function format(report) {
  const icon = { [OK]: '✓', [WARN]: '!', [ERROR]: '✗', [SKIP]: '–' };
  const lines = ['Diagnostic de Bibliothèque Charly', ''];
  for (const r of report.results) {
    lines.push(`${icon[r.status]} ${r.label} : ${r.detail}`);
    if (r.solution && r.status !== OK) lines.push(`    Que faire : ${r.solution}`);
  }
  lines.push('', report.ok
    ? (report.warnings ? `Aucun problème bloquant, ${report.warnings} point(s) à vérifier.` : 'Tout est en ordre.')
    : `${report.errors} problème(s) bloquant(s) à corriger.`);
  return lines.join('\n');
}

module.exports = { runDiagnostic, format, OK, WARN, ERROR, SKIP, _internal: { lastBackup, writableDir, mediaDir, diskSpace, portAvailable, databases, canCreateDatabase, nodeVersion } };
