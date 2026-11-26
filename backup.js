'use strict';
// Sauvegarde et restauration de Bibliothèque Charly (lot A3.6).
//
// Contenu d'une sauvegarde :
//   library.sqlite, videos.sqlite   instantané commun des deux bases (comptes, secrets dérivés, lectures, réglages)
//   operator.hash, A2.1-MIGRATION.json   s'ils existent
//   custom-covers/, video-posters/        couvertures et affiches personnalisées
//   config/                               config.json et .env, conservés pour référence (jamais réinstallés automatiquement)
//   manifest.json                         format, version du logiciel, niveaux de schéma, date, empreintes SHA-256
// Les livres et vidéos originaux ne sont jamais copiés.
//
// Cohérence globale : une seule connexion ouvre la bibliothèque, y attache la vidéothèque, ouvre une
// transaction de lecture et lit les deux bases dans une même requête. Les deux instantanés sont figés à cet
// instant ; l'API de sauvegarde SQLite copie ensuite chaque base depuis cette transaction. Les écritures
// concurrentes de Charly n'y entrent pas. Charly écrivant chaque base séparément, la paire sauvegardée est
// aussi cohérente que l'application elle-même. Une sauvegarde faite Charly arrêté est notée « à froid ».
//
// Intégrité : le manifeste détecte une altération accidentelle (disque, copie incomplète). Il ne protège pas
// contre quelqu'un capable de modifier aussi le manifeste.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync, backup: sqliteBackup } = require('node:sqlite');
const { detectPair } = require('./migrations/schema-detect');

const FORMAT = 'charly-sauvegarde';
const FORMAT_VERSION = 1;
const DATABASES = ['library.sqlite', 'videos.sqlite'];
const SINGLE_FILES = ['operator.hash', 'A2.1-MIGRATION.json'];
const DIRECTORIES = ['custom-covers', 'video-posters'];
const LABELS = ['manuelle', 'avant-migration', 'avant-mise-a-jour', 'automatique'];

class BackupError extends Error {
  constructor(message, solution) { super(message); this.name = 'BackupError'; this.solution = solution; }
}

const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const stamp = (d = new Date()) => d.toISOString().replace(/\.\d+Z$/, '').replace(/[-:]/g, '').replace('T', '-');

function walk(root, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = path.join(rel, e.name);
    if (e.isSymbolicLink()) throw new BackupError(`Lien symbolique refusé : ${r}.`, 'Les sauvegardes ne suivent jamais les liens symboliques. Remplacez-le par le fichier lui-même.');
    if (e.isDirectory()) out.push(...walk(root, r));
    else if (e.isFile()) out.push(r);
    else throw new BackupError(`Fichier spécial refusé : ${r}.`);
  }
  return out.sort();
}

function copyPrivate(src, dst) {
  if (!fs.lstatSync(src).isFile()) throw new BackupError(`Fichier non régulier : ${src}.`);
  fs.mkdirSync(path.dirname(dst), { recursive: true, mode: 0o700 });
  fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
  fs.chmodSync(dst, 0o600);
}

function integrity(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = db.prepare('PRAGMA integrity_check').all().map(r => Object.values(r)[0]);
    return rows.length === 1 && rows[0] === 'ok';
  } finally { db.close(); }
}

function schemaOf(dir) {
  const l = new DatabaseSync(path.join(dir, 'library.sqlite'), { readOnly: true });
  const v = new DatabaseSync(path.join(dir, 'videos.sqlite'), { readOnly: true });
  try {
    const found = detectPair(l, v);
    return { library: found.library.schema, videos: found.videos.schema, compatible: found.compatible, problems: found.problems };
  } finally { l.close(); v.close(); }
}

/** Charly écoute-t-il sur ce port ? (connexion TCP locale uniquement, aucune donnée échangée) */
function isRunning(port, timeout = 800) {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const done = value => { socket.destroy(); resolve(value); };
    socket.setTimeout(timeout, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

async function snapshotPair(dataDir, target, hook) {
  const library = path.join(dataDir, 'library.sqlite'), videos = path.join(dataDir, 'videos.sqlite');
  for (const f of [library, videos]) if (!fs.existsSync(f) || !fs.lstatSync(f).isFile())
    throw new BackupError(`Base introuvable ou non régulière : ${path.basename(f)}.`, 'Vérifiez le dossier des données dans la configuration (./DIAGNOSTIC.sh).');
  const db = new DatabaseSync(library, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=10000');
    db.prepare('ATTACH DATABASE ? AS videos').run(videos);
    db.exec('BEGIN');
    // Une seule requête lit les deux bases : leurs instantanés sont fixés au même instant.
    db.prepare('SELECT (SELECT count(*) FROM main.sqlite_master) + (SELECT count(*) FROM videos.sqlite_master) AS n').get();
    if (hook) await hook();
    await sqliteBackup(db, path.join(target, 'library.sqlite'), { source: 'main' });
    await sqliteBackup(db, path.join(target, 'videos.sqlite'), { source: 'videos' });
    db.exec('COMMIT');
  } finally { db.close(); }
  for (const name of DATABASES) {
    const file = path.join(target, name);
    fs.chmodSync(file, 0o600);
    // Copie autonome : un seul fichier, sans journal WAL à côté.
    const c = new DatabaseSync(file);
    try { c.exec('PRAGMA journal_mode=DELETE'); } finally { c.close(); }
    if (!integrity(file)) throw new BackupError(`La copie de ${name} est corrompue.`, 'La base d\'origine est peut-être endommagée : lancez ./DIAGNOSTIC.sh.');
  }
}

/**
 * Crée une sauvegarde vérifiée.
 * @param {{dataDir:string, backupDir:string, label?:string, configFiles?:string[], port?:number, requireStopped?:boolean}} o
 */
async function createBackup({ dataDir, backupDir, label = 'manuelle', configFiles = [], port, requireStopped = false, _hook } = {}) {
  if (!LABELS.includes(label)) throw new BackupError('Étiquette de sauvegarde inconnue : ' + label);
  dataDir = fs.realpathSync(dataDir);
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  backupDir = fs.realpathSync(backupDir);
  if (backupDir === dataDir || backupDir.startsWith(dataDir + path.sep)) throw new BackupError('Le dossier des sauvegardes ne peut pas se trouver dans le dossier des données.');
  const running = port ? await isRunning(port) : false;
  if (running && requireStopped) throw new BackupError('Charly est en cours d\'exécution.', 'Arrêtez Charly avant cette opération (fermez sa fenêtre ou arrêtez son service), puis relancez-la.');
  const name = `charly-${label}-${stamp()}`;
  const work = path.join(backupDir, `.en-cours-${name}-${process.pid}`);
  const final = path.join(backupDir, name);
  if (fs.existsSync(final)) throw new BackupError(`Une sauvegarde porte déjà ce nom : ${name}.`, 'Patientez une seconde et relancez.');
  fs.mkdirSync(work, { mode: 0o700 });
  try {
    await snapshotPair(dataDir, work, _hook);
    for (const n of SINGLE_FILES) if (fs.existsSync(path.join(dataDir, n))) copyPrivate(path.join(dataDir, n), path.join(work, n));
    for (const d of DIRECTORIES) {
      const src = path.join(dataDir, d);
      if (!fs.existsSync(src)) continue;
      if (!fs.lstatSync(src).isDirectory()) throw new BackupError(`« ${d} » n'est pas un dossier.`);
      for (const f of walk(src)) copyPrivate(path.join(src, f), path.join(work, d, f));
    }
    for (const f of configFiles.filter(f => f && fs.existsSync(f))) copyPrivate(f, path.join(work, 'config', path.basename(f)));
    const schema = schemaOf(work);
    if (!schema.compatible) throw new BackupError('Les bases sauvegardées ne forment pas une paire cohérente : ' + schema.problems.join(' '));
    const files = Object.fromEntries(walk(work).map(f => [f.split(path.sep).join('/'), { size: fs.statSync(path.join(work, f)).size, sha256: sha256(path.join(work, f)) }]));
    const manifest = {
      format: FORMAT, formatVersion: FORMAT_VERSION, label,
      createdAt: new Date().toISOString(),
      software: require('./package.json').version,
      schema: { library: schema.library, videos: schema.videos },
      mode: running ? 'à chaud' : 'à froid',
      consistency: 'instantané commun des deux bases (une transaction de lecture)',
      platform: process.platform,
      files
    };
    fs.writeFileSync(path.join(work, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    fs.renameSync(work, final);
    verifyBackup(final);
    return { path: final, manifest };
  } catch (error) {
    fs.rmSync(work, { recursive: true, force: true });
    throw error;
  }
}

/** Vérifie une sauvegarde ; lève une BackupError compréhensible si elle est incomplète ou altérée. */
function verifyBackup(dir) {
  const corrupt = detail => new BackupError(`Sauvegarde inutilisable (${path.basename(dir)}) : ${detail}.`,
    'Utilisez une autre sauvegarde. Ne supprimez pas celle-ci tant que vous n\'avez pas vérifié les autres.');
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); }
  catch (error) { throw corrupt(error.code === 'ENOENT' ? 'manifeste absent' : 'manifeste illisible'); }
  if (manifest.format !== FORMAT) throw corrupt('format inconnu');
  if (manifest.formatVersion > FORMAT_VERSION) throw new BackupError(`Cette sauvegarde (format ${manifest.formatVersion}) vient d'une version plus récente de Charly.`, 'Restaurez-la avec une version de Charly au moins aussi récente.');
  let present;
  try { present = walk(dir).map(f => f.split(path.sep).join('/')).filter(f => f !== 'manifest.json'); }
  catch (error) { throw corrupt(error.message); }
  const listed = Object.keys(manifest.files || {}).sort();
  const missing = listed.filter(f => !present.includes(f)), extra = present.filter(f => !listed.includes(f));
  if (missing.length) throw corrupt('fichier(s) manquant(s) : ' + missing.join(', '));
  if (extra.length) throw corrupt('fichier(s) inattendu(s) : ' + extra.join(', '));
  for (const f of listed) {
    const file = path.join(dir, ...f.split('/'));
    const st = fs.statSync(file);
    if (st.size !== manifest.files[f].size || sha256(file) !== manifest.files[f].sha256) throw corrupt(`« ${f} » a été modifié ou endommagé`);
  }
  for (const n of DATABASES) if (!integrity(path.join(dir, n))) throw corrupt(`${n} est corrompue`);
  const schema = schemaOf(dir);
  if (!schema.compatible || schema.library !== manifest.schema.library || schema.videos !== manifest.schema.videos) throw corrupt('schéma incohérent avec le manifeste');
  return manifest;
}

function listBackups(backupDir) {
  if (!fs.existsSync(backupDir)) return [];
  return fs.readdirSync(backupDir, { withFileTypes: true })
    .filter(e => e.isDirectory() && !e.name.startsWith('.'))
    .map(e => {
      const dir = path.join(backupDir, e.name);
      try { return { path: dir, name: e.name, valid: true, manifest: verifyBackup(dir) }; }
      catch (error) { return { path: dir, name: e.name, valid: false, error: error.message }; }
    })
    .sort((a, b) => (b.manifest?.createdAt || '').localeCompare(a.manifest?.createdAt || ''));
}

function copyBackupInto(backup, target) {
  const manifest = verifyBackup(backup);
  for (const f of Object.keys(manifest.files)) {
    if (f.startsWith('config/')) continue; // la configuration n'est jamais réinstallée automatiquement
    copyPrivate(path.join(backup, ...f.split('/')), path.join(target, ...f.split('/')));
  }
  const schema = schemaOf(target);
  if (!schema.compatible) throw new BackupError('Les bases restaurées sont incohérentes : ' + schema.problems.join(' '));
  return manifest;
}

/**
 * Restaure une sauvegarde.
 *   mode « nouveau »       : vers un dossier neuf (inexistant ou vide) ; rien d'autre n'est touché.
 *   mode « installation »  : Charly arrêté ; le dossier des données actuel est renommé (jamais supprimé),
 *                            puis la sauvegarde est restaurée à son emplacement.
 */
async function restoreBackup(backup, target, { mode = 'nouveau', port } = {}) {
  backup = fs.realpathSync(backup);
  const manifest = verifyBackup(backup);
  const config = Object.keys(manifest.files).some(f => f.startsWith('config/')) ? path.join(backup, 'config') : null;
  if (mode === 'nouveau') {
    if (fs.existsSync(target) && fs.readdirSync(target).length) throw new BackupError(`Le dossier « ${target} » n'est pas vide.`, 'Choisissez un dossier neuf : une restauration n\'écrase jamais des données.');
    fs.mkdirSync(target, { recursive: true, mode: 0o700 });
    if (fs.realpathSync(target).startsWith(backup + path.sep)) throw new BackupError('Le dossier de restauration ne peut pas se trouver dans la sauvegarde.');
    try { copyBackupInto(backup, target); }
    catch (error) { fs.rmSync(target, { recursive: true, force: true }); throw error; }
    return { mode, target, manifest, configCopy: config };
  }
  if (mode !== 'installation') throw new BackupError('Mode de restauration inconnu : ' + mode);
  if (port && await isRunning(port)) throw new BackupError('Charly est en cours d\'exécution.', 'Arrêtez Charly, puis relancez la restauration.');
  const aside = fs.existsSync(target) ? `${target}.avant-restauration-${stamp()}` : null;
  if (aside) fs.renameSync(target, aside);
  try {
    fs.mkdirSync(target, { mode: 0o700 });
    copyBackupInto(backup, target);
  } catch (error) {
    fs.rmSync(target, { recursive: true, force: true });
    if (aside) fs.renameSync(aside, target);
    throw error;
  }
  return { mode, target, previous: aside, manifest, configCopy: config };
}

module.exports = { createBackup, verifyBackup, restoreBackup, listBackups, isRunning, BackupError, FORMAT_VERSION, LABELS };
