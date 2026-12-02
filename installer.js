'use strict';
// Installation guidée (lots A3.2 et A3.4).
// Ce module ne pose aucune question : il analyse, planifie et applique. L'interface est dans scripts/install.js.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { verifyChecksums, packageFiles } = require('./package-integrity');

const PACKAGE_DIR = __dirname;

class InstallError extends Error {
  constructor(message, solution) { super(message); this.name = 'InstallError'; this.solution = solution; }
}

// ---------- recherche des bibliothèques Calibre ----------
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }

function findCalibreLibraries({ home = os.homedir(), user = os.userInfo().username, platform = process.platform } = {}) {
  const found = new Map();
  const add = (dir, source) => {
    if (!dir || typeof dir !== 'string') return;
    const resolved = path.resolve(dir);
    if (!found.has(resolved) && fs.existsSync(path.join(resolved, 'metadata.db'))) found.set(resolved, source);
  };
  // Préférences de Calibre lui-même (installation classique et Flatpak).
  for (const base of [path.join(home, '.config', 'calibre'), path.join(home, '.var', 'app', 'com.calibre_ebook.calibre', 'config', 'calibre'),
    path.join(home, 'Library', 'Preferences', 'calibre'), path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'calibre')]) {
    add(readJson(path.join(base, 'global.py.json'))?.library_path, 'préférences de Calibre');
    for (const dir of Object.keys(readJson(path.join(base, 'gui.json'))?.library_usage_stats || {})) add(dir, 'bibliothèques récentes de Calibre');
  }
  const names = ['Calibre Library', 'Bibliothèque calibre', 'Bibliothèque Calibre', 'Calibre', 'calibre'];
  for (const parent of [home, path.join(home, 'Documents'), path.join(home, 'Livres')]) for (const n of names) add(path.join(parent, n), 'emplacement habituel');
  // Disques externes montés (un niveau).
  const mounts = platform === 'darwin' ? ['/Volumes'] : platform === 'linux' ? [`/run/media/${user}`, `/media/${user}`, '/media', '/mnt'] : [];
  for (const m of mounts) {
    let entries = [];
    try { entries = fs.readdirSync(m, { withFileTypes: true }).filter(e => e.isDirectory()); } catch { continue; }
    for (const e of entries) for (const n of names) add(path.join(m, e.name, n), 'disque externe');
  }
  return [...found].map(([dir, source]) => ({ dir, source }));
}

// ---------- détection des installations existantes ----------
/**
 * @returns {{kind:'vierge'|'compatible'|'migration'|'partielle'|'endommagee'|'inconnue', detail:string, solution?:string, schema?:number, admins?:string[]}}
 */
function detectExisting(dataDir) {
  if (!fs.existsSync(dataDir)) return { kind: 'vierge', detail: 'dossier des données inexistant : il sera créé' };
  if (!fs.statSync(dataDir).isDirectory()) return { kind: 'inconnue', detail: `« ${dataDir} » n'est pas un dossier`, solution: 'Choisissez un autre emplacement.' };
  const entries = fs.readdirSync(dataDir);
  if (!entries.length) return { kind: 'vierge', detail: 'dossier des données vide' };
  const library = path.join(dataDir, 'library.sqlite'), videos = path.join(dataDir, 'videos.sqlite');
  if (!entries.includes('library.sqlite')) return { kind: 'inconnue', detail: `le dossier contient des fichiers qui ne viennent pas de Charly (${entries.slice(0, 3).join(', ')}${entries.length > 3 ? '…' : ''})`,
    solution: 'Choisissez un dossier vide pour les données. Charly ne mélange jamais ses données avec d\'autres fichiers.' };
  const marker = readJson(path.join(dataDir, 'A2.1-MIGRATION.json'));
  if (marker && marker.state !== 'complete') return { kind: 'endommagee', detail: 'une migration a été interrompue', solution: 'Restaurez la dernière sauvegarde (./RESTAURER.sh) avant toute autre opération.' };
  if (!entries.includes('videos.sqlite')) return { kind: 'partielle', detail: 'la base de la vidéothèque est absente', solution: 'Démarrez une fois votre version actuelle de Charly pour la créer, ou restaurez une sauvegarde complète.' };
  const { DatabaseSync } = require('node:sqlite');
  const { detectPair, describe } = require('./migrations/schema-detect');
  let l, v;
  try {
    l = new DatabaseSync(library, { readOnly: true }); v = new DatabaseSync(videos, { readOnly: true });
    for (const db of [l, v]) {
      const r = db.prepare('PRAGMA quick_check').all().map(x => Object.values(x)[0]);
      if (r.length !== 1 || r[0] !== 'ok') return { kind: 'endommagee', detail: 'une base est corrompue', solution: 'Restaurez la dernière sauvegarde (./RESTAURER.sh). Conservez une copie des bases endommagées.' };
    }
    const found = detectPair(l, v);
    if (!found.compatible) return { kind: found.library.status === 'unknown' || found.videos?.status === 'unknown' ? 'inconnue' : 'endommagee', detail: found.problems.join(' '),
      solution: 'Ces bases ne peuvent pas être utilisées telles quelles. Elles n\'ont pas été modifiées.' };
    const schema = found.library.schema;
    if (schema >= 3) {   // 3 = Charly 9.0 ; 4 = 9.1 avec la table des thèmes
      const verified = l.prepare("SELECT value FROM charly_meta WHERE key='v9_upgrade_verified'").get()?.value;
      if (!verified || verified !== marker?.pair) return { kind: 'partielle', schema, detail: 'bases Charly 9 issues d\'une copie de test, non validées pour la production',
        solution: 'Utilisez ./METTRE_A_JOUR_SANS_EFFACER.sh depuis une installation, ou restaurez une sauvegarde de production.' };
      return { kind: 'compatible', schema, detail: describe(found.library) + ' Les comptes existants sont conservés.' };
    }
    const admins = l.prepare('SELECT name FROM charly_profiles WHERE is_admin=1 ORDER BY name').all().map(r => r.name);
    return { kind: 'migration', schema, admins, detail: describe(found.library) + ' Une migration vers Charly 9 sera faite après une sauvegarde.' };
  } catch (error) {
    return { kind: 'endommagee', detail: 'lecture impossible : ' + (error.code || error.message), solution: 'Arrêtez tout programme qui utilise ces bases, puis relancez. Sinon, restaurez une sauvegarde.' };
  } finally { l?.close(); v?.close(); }
}

function detectInstallDir(installDir) {
  if (path.resolve(installDir) === PACKAGE_DIR) return { kind: 'sur-place', detail: 'installation dans le dossier du paquet' };
  if (!fs.existsSync(installDir)) return { kind: 'vierge', detail: 'dossier d\'installation inexistant : il sera créé' };
  const entries = fs.readdirSync(installDir);
  if (!entries.length) return { kind: 'vierge', detail: 'dossier d\'installation vide' };
  if (entries.includes('server.js') && entries.includes('package.json'))
    return { kind: 'existante', detail: 'une installation de Charly existe déjà à cet endroit', solution: 'Pour la mettre à jour sans rien effacer : ./METTRE_A_JOUR_SANS_EFFACER.sh --simulation "' + installDir + '"' };
  return { kind: 'inconnue', detail: 'le dossier contient déjà d\'autres fichiers', solution: 'Choisissez un dossier vide ou inexistant.' };
}

// ---------- plan ----------
function defaultsFor({ env = process.env, home = os.homedir() } = {}) {
  const { platformDirs } = require('./config');
  const dirs = platformDirs({ env, home });
  const calibre = findCalibreLibraries({ home });
  return {
    installDir: path.join(dirs.data, 'application'),
    dataDir: path.join(dirs.data, 'data'),
    backupDir: path.join(dirs.data, 'sauvegardes'),
    calibreRoot: calibre[0]?.dir || path.join(home, 'Calibre Library'),
    calibreCandidates: calibre,
    videoRoot: fs.existsSync(path.join(home, 'Vidéos')) ? path.join(home, 'Vidéos') : null,
    exportRoot: path.join(home, 'Documents', 'Charly', 'Exports'),
    port: 3030,
    configFile: env.CHARLY_CONFIG || path.join(dirs.config, 'config.json')
  };
}

function validateAdmin(name, password, { existing } = {}) {
  const problems = [];
  if (typeof name !== 'string' || !name.trim() || name.length > 60 || /[,\n\r]/.test(name)) problems.push('nom de l\'administrateur : 1 à 60 caractères, sans virgule');
  if (existing?.kind === 'migration' && !existing.admins.includes(name)) problems.push(`l'administrateur doit être un profil administrateur existant (${existing.admins.join(', ') || 'aucun'})`);
  if (existing?.kind !== 'compatible' && (typeof password !== 'string' || password.length < 12 || password.length > 1024)) problems.push('mot de passe de l\'administrateur : 12 à 1024 caractères');
  return problems;
}

/** Analyse complète, sans aucune écriture. */
async function plan(choices) {
  const c = { ...choices };
  const problems = [], warnings = [];
  const { loadConfig, ConfigError } = require('./config');
  const target = detectInstallDir(c.installDir);
  if (['existante', 'inconnue'].includes(target.kind)) problems.push(`${target.detail}. ${target.solution}`);
  const data = detectExisting(c.dataDir);
  if (['partielle', 'endommagee', 'inconnue'].includes(data.kind)) problems.push(`Données : ${data.detail}. ${data.solution || ''}`.trim());
  const existingOperator = data.kind === 'migration' && fs.existsSync(path.join(c.dataDir, 'operator.hash'));
  if (existingOperator) warnings.push('un mot de passe d\'opérateur est déjà enregistré (operator.hash) : il deviendra celui de l\'administrateur ; le mot de passe saisi est ignoré');
  problems.push(...validateAdmin(c.adminName, existingOperator ? 'x'.repeat(12) : c.adminPassword, { existing: data }));
  const values = { dataDir: c.dataDir, backupDir: c.backupDir, calibreRoot: c.calibreRoot, exportRoot: c.exportRoot, port: Number(c.port), ...(c.videoRoot ? { videoRoot: c.videoRoot } : {}) };
  // La configuration écrite doit être valide pour config.js (mêmes règles qu'au démarrage).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-plan-'));
  let effective = null;
  try {
    fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify(values));
    effective = loadConfig({ configFile: path.join(tmp, 'config.json'), env: {}, installDir: c.installDir });
  } catch (error) { problems.push(error instanceof ConfigError ? `${error.message} ${error.solution || ''}`.trim() : error.message); }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  if (fs.existsSync(c.configFile)) {
    const current = readJson(c.configFile);
    const same = current && Object.entries(values).every(([k, v]) => JSON.stringify(current[k]) === JSON.stringify(v)) && Object.keys(current).every(k => k in values);
    if (!same) problems.push(`Un fichier de configuration existe déjà (« ${c.configFile} ») avec d'autres réglages. Il n'est jamais écrasé : réutilisez ses réglages, ou renommez-le.`);
  }
  if (!fs.existsSync(path.join(c.calibreRoot, 'metadata.db'))) warnings.push(`aucune bibliothèque Calibre (metadata.db) dans « ${c.calibreRoot} » : vous pourrez la configurer plus tard`);
  if (c.videoRoot && !fs.existsSync(c.videoRoot)) warnings.push(`dossier des vidéos « ${c.videoRoot} » introuvable (disque débranché ?)`);
  const { isRunning } = require('./backup');
  if (await isRunning(values.port)) problems.push(`le port ${values.port} est déjà utilisé : choisissez-en un autre ou arrêtez le programme qui l'occupe`);
  const integrity = verifyChecksums(PACKAGE_DIR);
  if (!integrity.ok && !c.allowUnverified) problems.push('paquet non vérifié : ' + integrity.problems.slice(0, 3).join(' ; '));
  // Archive « hors ligne » : composants fournis, utilisables seulement s'ils conviennent à cet ordinateur.
  const offline = require('./offline-deps');
  const offlineReason = offline.bundled(PACKAGE_DIR) ? offline.incompatibility(PACKAGE_DIR) : undefined;
  if (offlineReason) warnings.push(`composants hors ligne inutilisables (${offlineReason}) : ils seront téléchargés, une connexion Internet est nécessaire`);
  const { runDiagnostic } = require('./diagnostic');
  const pre = effective ? await runDiagnostic({ config: { ...effective, configFile: c.configFile }, port: false }) : { results: [] };
  for (const r of pre.results.filter(r => r.status === 'erreur' && ['node', 'sqlite', 'disk', 'dir:data', 'dir:backup', 'dir:export', 'db:create'].includes(r.id)))
    problems.push(`${r.label} : ${r.detail}${r.solution ? ' — ' + r.solution : ''}`);
  const actions = [
    target.kind === 'sur-place' ? 'utiliser le dossier du paquet comme dossier d\'installation' : `copier Charly dans « ${c.installDir} »`,
    offlineReason === null ? 'installer les composants fournis dans l\'archive (sans Internet)' : 'installer les dépendances verrouillées (npm ci, connexion Internet nécessaire)',
    fs.existsSync(c.configFile) ? `réutiliser la configuration « ${c.configFile} »` : `écrire la configuration « ${c.configFile} »`,
    ...(data.kind === 'vierge' ? ['créer les bases', `créer le compte administrateur « ${c.adminName} »`] : []),
    ...(data.kind === 'migration' ? ['sauvegarder les données existantes', `migrer les données vers Charly 9 (administrateur : « ${c.adminName} »)`] : []),
    ...(data.kind === 'compatible' ? ['réutiliser les données et comptes existants'] : []),
    'vérifier l\'installation (diagnostic)',
    ...(c.start ? ['démarrer Charly et ouvrir le navigateur'] : [])
  ];
  return { choices: c, values, target, data, problems, warnings, actions, verified: integrity.ok };
}

// ---------- application ----------
const defaultSteps = {
  installDependencies(dir) {
    // Composants fournis par l'archive hors ligne d'abord ; sinon npm ci.
    const offline = require('./offline-deps');
    const local = offline.bundled(dir) ? offline.install(dir) : null;
    if (local?.ok) return;
    // Windows : npm est un script .cmd, que Node ne lance que par l'interpréteur (arguments fixes).
    const r = spawnSync('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], { cwd: dir, encoding: 'utf8', timeout: 15 * 60 * 1000, shell: process.platform === 'win32' });
    if (r.status !== 0) throw new InstallError('Installation des dépendances impossible : ' + (r.stderr || r.error?.message || '').trim().split('\n').slice(-2).join(' ')
      + (local ? ` (composants hors ligne inutilisables : ${local.reason})` : ''),
      'Vérifiez la connexion Internet et la présence des outils de compilation (voir ./DIAGNOSTIC.sh), puis relancez.');
  },
  initDatabases(dir, env) {
    const r = spawnSync(process.execPath, ['server.js', '--init-db'], { cwd: dir, env, encoding: 'utf8', timeout: 120000 });
    if (r.status !== 0) throw new InstallError('Création des bases impossible : ' + (r.stderr || '').trim().split('\n').slice(-2).join(' '));
  },
  diagnose(dir, env) {
    const r = spawnSync(process.execPath, ['scripts/doctor.js', '--json'], { cwd: dir, env, encoding: 'utf8', timeout: 120000 });
    const report = JSON.parse(r.stdout);
    const blocking = report.results.filter(x => x.status === 'erreur' && !['dir:calibre', 'port'].includes(x.id));
    if (blocking.length) throw new InstallError('Le diagnostic signale un problème : ' + blocking.map(b => `${b.label} (${b.detail})`).join(' ; '), blocking[0].solution);
    return report;
  }
};

async function apply(p, { steps = {}, env = process.env } = {}) {
  if (p.problems.length) throw new InstallError('Installation impossible : ' + p.problems.join(' ; '));
  const s = { ...defaultSteps, ...steps };
  const c = p.choices;
  const created = [];
  const runEnv = { ...env, CHARLY_CONFIG: c.configFile, CHARLY_ADMIN: c.adminName, CHARLY_PROFILES: c.adminName, PORT: String(p.values.port) };
  for (const k of ['CHARLY_DATA_DIR', 'CALIBRE_ROOT', 'VIDEO_ROOT', 'EXPORT_ROOT', 'CHARLY_BACKUP_DIR']) delete runEnv[k];
  try {
    if (p.target.kind !== 'sur-place') {
      const integrity = verifyChecksums(PACKAGE_DIR);
      const files = integrity.ok ? [...integrity.files, 'SHA256SUMS'] : packageFiles(PACKAGE_DIR);
      if (!fs.existsSync(c.installDir)) created.push(c.installDir);
      fs.mkdirSync(c.installDir, { recursive: true, mode: 0o755 });
      for (const f of files) {
        const src = path.join(PACKAGE_DIR, ...f.split('/')), dst = path.join(c.installDir, ...f.split('/'));
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
        fs.chmodSync(dst, fs.statSync(src).mode & 0o777);
      }
    }
    await s.installDependencies(c.installDir);
    for (const dir of [c.dataDir, c.backupDir]) if (!fs.existsSync(dir)) { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); created.push(dir); }
    if (!fs.existsSync(c.exportRoot)) fs.mkdirSync(c.exportRoot, { recursive: true });
    if (!fs.existsSync(c.configFile)) {
      fs.mkdirSync(path.dirname(c.configFile), { recursive: true, mode: 0o700 });
      fs.writeFileSync(c.configFile, JSON.stringify(p.values, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
      created.push(c.configFile);
    }
    // Un fichier de configuration hors de l'emplacement standard est désigné par le .env de l'installation.
    const { platformDirs } = require('./config');
    if (path.resolve(c.configFile) !== path.join(platformDirs({ env }).config, 'config.json')) {
      const envFile = path.join(c.installDir, '.env');
      if (!fs.existsSync(envFile)) fs.writeFileSync(envFile, `CHARLY_CONFIG="${c.configFile.replaceAll('"', '')}"\n`, { mode: 0o600, flag: 'wx' });
    }
    if (p.data.kind === 'vierge') await s.initDatabases(c.installDir, runEnv);
    if (p.data.kind !== 'compatible') {
      const { hashPassword } = require('./auth-gate');
      const op = path.join(c.dataDir, 'operator.hash');
      if (!fs.existsSync(op)) fs.writeFileSync(op, hashPassword(c.adminPassword) + '\n', { mode: 0o600, flag: 'wx' });
      const { upgrade } = require('./migrations');
      await upgrade(c.dataDir, { admin: c.adminName, backupDir: c.backupDir, port: p.values.port });
    }
    const report = await s.diagnose(c.installDir, runEnv);
    return { installDir: c.installDir, configFile: c.configFile, values: p.values, report };
  } catch (error) {
    // On ne retire que ce que l'installation vient de créer, et seulement pour une installation neuve.
    if (p.data.kind === 'vierge') for (const dir of created.reverse()) fs.rmSync(dir, { recursive: true, force: true });
    else for (const f of created.filter(f => f === c.configFile || f === c.installDir)) fs.rmSync(f, { recursive: true, force: true });
    throw error;
  }
}

/** Démarre Charly en arrière-plan, attend qu'il réponde, puis ouvre le navigateur (facultatif). */
async function startAndOpen({ installDir, port, logFile, openBrowser = true, env = process.env }) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const out = fs.openSync(logFile, 'a', 0o600);
  const child = spawn(process.execPath, require('./control').nodeArgs(installDir), { cwd: installDir, env, detached: true, stdio: ['ignore', out, out] });
  child.unref();
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(url + 'auth/avatars')).ok) break; } catch {}
    if (child.exitCode !== null) throw new InstallError('Charly s\'est arrêté au démarrage.', `Consultez le journal « ${logFile} ».`);
    await new Promise(r => setTimeout(r, 150));
  }
  let opened = false;
  // Sans bureau graphique (serveur, session distante), on n'essaie pas d'ouvrir de navigateur.
  if (openBrowser && (process.platform !== 'linux' || env.DISPLAY || env.WAYLAND_DISPLAY)) {
    const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
    try {
      const b = spawn(cmd, args, { detached: true, stdio: 'ignore' });
      b.on('error', () => {}); // commande absente : on indique simplement l'adresse
      b.unref();
      opened = true;
    } catch {}
  }
  return { url, pid: child.pid, logFile, opened };
}

module.exports = { findCalibreLibraries, detectExisting, detectInstallDir, defaultsFor, validateAdmin, plan, apply, startAndOpen, InstallError, PACKAGE_DIR };
