'use strict';
// Configuration centralisée de Bibliothèque Charly.
//
// Priorité (la dernière l'emporte) :
//   1. valeurs par défaut ;
//   2. fichier de configuration JSON ;
//   3. variables d'environnement (y compris celles d'un fichier .env chargé par `npm start`).
//
// Emplacement du fichier de configuration : variable CHARLY_CONFIG, sinon
//   Linux   : $XDG_CONFIG_HOME/bibliotheque-charly/config.json (défaut ~/.config/…)
//   macOS   : ~/Library/Application Support/bibliotheque-charly/config.json
//   Windows : %APPDATA%\bibliotheque-charly\config.json
// Un fichier absent n'est pas une erreur : les valeurs par défaut s'appliquent.
//
// Séparation des emplacements :
//   code applicatif  → répertoire d'installation (jamais modifié à l'exécution)
//   données          → dataDir (bases SQLite, secrets dérivés, couvertures et affiches personnalisées)
//   médias originaux → calibreRoot, videoRoot (lecture seule pour Charly, hors fonctions d'export)
//   fichiers générés → exportRoot
//   sauvegardes      → backupDir (hors de dataDir, pour ne pas sauvegarder les sauvegardes)
//   caches           → cacheDir
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const APP = 'bibliotheque-charly';
const INSTALL_DIR = __dirname;

// Clé de configuration → variable d'environnement.
const ENV = {
  dataDir: 'CHARLY_DATA_DIR',
  calibreRoot: 'CALIBRE_ROOT',
  videoRoot: 'VIDEO_ROOT',
  exportRoot: 'EXPORT_ROOT',
  backupDir: 'CHARLY_BACKUP_DIR',
  cacheDir: 'CHARLY_CACHE_DIR',
  port: 'PORT',
  logLevel: 'CHARLY_LOG_LEVEL',
  kindleMountPrefixes: 'KINDLE_MOUNT_PREFIXES',
  externalMetadata: 'CHARLY_EXTERNAL_METADATA',
  autoBackup: 'CHARLY_AUTO_BACKUP'
};
const PATH_KEYS = ['dataDir', 'calibreRoot', 'videoRoot', 'exportRoot', 'backupDir', 'cacheDir'];
const LOG_LEVELS = ['erreur', 'avertissement', 'info', 'debug'];

class ConfigError extends Error {
  constructor(message, solution) { super(message); this.name = 'ConfigError'; this.solution = solution; }
}

function platformDirs({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  if (platform === 'win32') {
    const roaming = env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return { config: path.join(roaming, APP), data: path.join(local, APP), cache: path.join(local, APP, 'cache') };
  }
  if (platform === 'darwin') {
    const support = path.join(home, 'Library', 'Application Support', APP);
    return { config: support, data: support, cache: path.join(home, 'Library', 'Caches', APP) };
  }
  return {
    config: path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), APP),
    data: path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), APP),
    cache: path.join(env.XDG_CACHE_HOME || path.join(home, '.cache'), APP)
  };
}

function defaults({ env, platform, home, installDir }) {
  const dirs = platformDirs({ env, platform, home });
  // Compatibilité : les installations antérieures gardaient leurs données dans <installation>/data.
  const legacyData = path.join(installDir, 'data');
  const legacy = fs.existsSync(path.join(legacyData, 'library.sqlite'));
  const dataDir = legacy ? legacyData : path.join(dirs.data, 'data');
  return {
    dataDir,
    calibreRoot: path.join(home, 'Calibre Library'),
    videoRoot: path.join(home, 'Vidéos'),
    exportRoot: path.join(home, 'Documents', 'Charly', 'Exports'),
    backupDir: path.join(path.dirname(dataDir), 'sauvegardes'),
    cacheDir: dirs.cache,
    port: 3030,
    logLevel: 'info',
    kindleMountPrefixes: platform === 'linux' ? ['/run/media/', '/media/'] : platform === 'darwin' ? ['/Volumes/'] : [],
    externalMetadata: true,
    autoBackup: true
  };
}

function expandHome(value, home) {
  if (value === '~') return home;
  if (value.startsWith('~/') || value.startsWith('~\\')) return path.join(home, value.slice(2));
  return value;
}

function parseValue(key, raw, origin) {
  const where = `${key} (${origin})`;
  if (PATH_KEYS.includes(key)) {
    if (typeof raw !== 'string' || !raw.trim()) throw new ConfigError(`Chemin vide ou invalide pour ${where}.`, 'Indiquez un dossier existant, par exemple « /home/vous/Calibre Library ».');
    if (raw.includes('\0')) throw new ConfigError(`Chemin invalide pour ${where}.`, 'Le chemin contient un caractère interdit.');
    return raw;
  }
  if (key === 'port') {
    const n = typeof raw === 'number' ? raw : /^\d+$/.test(String(raw).trim()) ? Number(raw) : NaN;
    if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new ConfigError(`Port invalide pour ${where} : « ${raw} ».`, 'Choisissez un nombre entre 1024 et 65535, par exemple 3030.');
    return n;
  }
  if (key === 'logLevel') {
    if (!LOG_LEVELS.includes(raw)) throw new ConfigError(`Niveau de journal invalide pour ${where} : « ${raw} ».`, `Valeurs possibles : ${LOG_LEVELS.join(', ')}.`);
    return raw;
  }
  if (key === 'kindleMountPrefixes') {
    const list = Array.isArray(raw) ? raw : String(raw).split(',').map(s => s.trim()).filter(Boolean);
    if (!list.every(p => typeof p === 'string' && p)) throw new ConfigError(`Liste invalide pour ${where}.`, 'Indiquez une liste de dossiers de montage, par exemple ["/run/media/"].');
    return list.map(p => /[\\/]$/.test(p) ? p : p + path.sep);
  }
  if (key === 'externalMetadata' || key === 'autoBackup') {
    if (typeof raw === 'boolean') return raw;
    const v = String(raw).trim().toLowerCase();
    if (['1', 'true', 'oui', 'on'].includes(v)) return true;
    if (['0', 'false', 'non', 'off'].includes(v)) return false;
    throw new ConfigError(`Valeur invalide pour ${where} : « ${raw} ».`, 'Indiquez true (oui) ou false (non).');
  }
  throw new ConfigError(`Paramètre inconnu : ${key}.`);
}

function readConfigFile(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new ConfigError(`Impossible de lire le fichier de configuration « ${file} » (${error.code}).`, 'Vérifiez que ce fichier est lisible par votre compte.');
  }
  let data;
  try { data = JSON.parse(text.replace(/^﻿/, '')); }
  catch (error) {
    throw new ConfigError(`Le fichier de configuration « ${file} » n'est pas un JSON valide : ${error.message}.`, 'Corrigez le fichier, ou renommez-le pour repartir des valeurs par défaut.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ConfigError(`Le fichier de configuration « ${file} » doit contenir un objet JSON.`, 'Exemple : { "calibreRoot": "/home/vous/Calibre Library" }');
  const unknown = Object.keys(data).filter(k => !(k in ENV) && k !== '$schema' && k !== 'version');
  if (unknown.length) throw new ConfigError(`Paramètre(s) inconnu(s) dans « ${file} » : ${unknown.join(', ')}.`, `Paramètres acceptés : ${Object.keys(ENV).join(', ')}.`);
  return data;
}

/**
 * Calcule la configuration effective. Fonction pure vis-à-vis de process : tout est injectable pour les tests.
 * @returns {{values:object, sources:object, configFile:string, configFileFound:boolean, installDir:string}}
 */
function loadConfig({ env = process.env, platform = process.platform, home = os.homedir(), installDir = INSTALL_DIR, configFile } = {}) {
  const file = configFile || env.CHARLY_CONFIG || path.join(platformDirs({ env, platform, home }).config, 'config.json');
  const values = defaults({ env, platform, home, installDir });
  const sources = Object.fromEntries(Object.keys(values).map(k => [k, 'défaut']));
  const fromFile = readConfigFile(file);
  const fileDir = path.dirname(path.resolve(file));
  if (fromFile) for (const key of Object.keys(ENV)) if (fromFile[key] !== undefined) {
    let v = parseValue(key, fromFile[key], 'fichier');
    // Un chemin relatif dans le fichier est relatif au dossier du fichier.
    if (PATH_KEYS.includes(key)) v = path.resolve(fileDir, expandHome(v, home));
    values[key] = v; sources[key] = 'fichier';
  }
  for (const [key, name] of Object.entries(ENV)) if (env[name] !== undefined && env[name] !== '') {
    let v = parseValue(key, env[name], 'variable ' + name);
    if (PATH_KEYS.includes(key)) v = path.resolve(installDir, expandHome(v, home));
    values[key] = v; sources[key] = 'variable ' + name;
  }
  // Une sauvegarde par défaut suit le dossier de données s'il a été déplacé.
  if (sources.backupDir === 'défaut' && sources.dataDir !== 'défaut') values.backupDir = path.join(path.dirname(values.dataDir), 'sauvegardes');
  if (path.resolve(values.backupDir).startsWith(path.resolve(values.dataDir) + path.sep) || path.resolve(values.backupDir) === path.resolve(values.dataDir))
    throw new ConfigError('Le dossier des sauvegardes ne peut pas se trouver dans le dossier des données.', 'Choisissez un dossier de sauvegarde distinct, idéalement sur un autre disque.');
  for (const media of ['calibreRoot', 'videoRoot']) {
    const m = path.resolve(values[media]), d = path.resolve(values.dataDir);
    if (d === m || d.startsWith(m + path.sep)) throw new ConfigError(`Le dossier des données ne doit pas se trouver dans ${media === 'calibreRoot' ? 'la bibliothèque Calibre' : 'la vidéothèque'}.`, 'Les médias originaux et les données de Charly doivent rester séparés.');
  }
  values.coversDir = path.join(values.dataDir, 'custom-covers');
  values.postersDir = path.join(values.dataDir, 'video-posters');
  sources.coversDir = sources.postersDir = 'dérivé de dataDir';
  return { values: Object.freeze(values), sources: Object.freeze(sources), configFile: file, configFileFound: Boolean(fromFile), installDir };
}

let cached;
function current() {
  if (!cached) cached = loadConfig();
  return cached.values;
}
function describeCurrent() {
  if (!cached) cached = loadConfig();
  return cached;
}

module.exports = { loadConfig, current, describeCurrent, platformDirs, ConfigError, ENV, PATH_KEYS, LOG_LEVELS };
