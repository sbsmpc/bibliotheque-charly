'use strict';
// Mise à jour sans effacement (lot A3.7).
//
// Ce module appartient à la NOUVELLE version : on l'exécute depuis le paquet extrait, en désignant
// l'installation existante. Il fonctionne donc même pour une installation qui n'a ni sauvegarde ni migrations.
//
// Déroulement :
//   1. versions installée et cible ; refus d'une rétrogradation ;
//   2. compatibilité : Node.js, schéma des données ;
//   3. espace disque ;
//   4. intégrité du paquet (SHA256SUMS) ;
//   — fin du mode simulation —
//   5. Charly arrêté (contrôle du port) ;
//   6. sauvegarde vérifiée des données (« avant-mise-a-jour ») ;
//   7. préparation de la nouvelle version dans un dossier distinct, à côté de l'installation ;
//   8. installation des dépendances verrouillées (npm ci) dans ce dossier ;
//   9. migrations des données si nécessaire (en cas d'échec : restauration automatique, données d'avant conservées) ;
//  10. diagnostic de la nouvelle version ;
//  11. bascule par renommages, avec journal de reprise ; l'ancienne version est conservée à côté ;
//  12. enregistrement permettant le retour arrière.
// Aucune donnée n'est jamais supprimée ; la configuration (.env, config.json) n'est jamais écrasée.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadConfig } = require('./config');
const { verifyChecksums, packageFiles } = require('./package-integrity');

const RECORD = '.charly-mise-a-jour.json';
const MIN_EXTRA_BYTES = 200 * 1024 * 1024;

class UpdateError extends Error {
  constructor(message, solution) { super(message); this.name = 'UpdateError'; this.solution = solution; }
}

// ---------- utilitaires ----------
function compareVersions(a, b) {
  const parse = v => { const [core, pre] = String(v).split('-'); return { nums: core.split('.').map(Number), pre: pre ? pre.split('.').map(x => /^\d+$/.test(x) ? Number(x) : x) : null }; };
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) if ((x.nums[i] || 0) !== (y.nums[i] || 0)) return (x.nums[i] || 0) - (y.nums[i] || 0);
  if (!x.pre && !y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i], q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    if (typeof p === 'number' && typeof q === 'number') return p - q;
    return String(p) < String(q) ? -1 : 1;
  }
  return 0;
}

function readPackage(dir) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    if (pkg.name !== 'bibliotheque-charly') return null;
    return pkg;
  } catch { return null; }
}

// Lecture simple d'un fichier .env (CLE=valeur, CLE="valeur"), sans exécution.
function parseEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

// Chemins résolus (liens compris) : sous macOS, /var est un lien vers /private/var. Sans cela, des données
// rangées dans le dossier du programme pourraient ne pas être reprises par la nouvelle version.
const real = p => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const inside = (child, parent) => {
  let c = real(child), p = real(parent);
  if (process.platform === 'win32') { c = c.toLowerCase(); p = p.toLowerCase(); }
  return c.startsWith(p + path.sep);
};
const stamp = () => new Date().toISOString().replace(/\.\d+Z$/, '').replace(/[-:]/g, '').replace('T', '-');

function freeBytes(dir) {
  let target = dir;
  while (!fs.existsSync(target) && path.dirname(target) !== target) target = path.dirname(target);
  try { const s = fs.statfsSync(target); return Number(s.bavail) * Number(s.bsize); } catch { return null; }
}
function sizeOf(root, files) { return files.reduce((n, f) => n + fs.statSync(path.join(root, ...f.split('/'))).size, 0); }

// « >=22.13 <23 » : version minimale (majeure.mineure) comprise, majeure maximale exclue.
function nodeSatisfies(range, version = process.versions.node) {
  const [major, minor] = version.split('.').map(Number);
  const m = />=\s*(\d+)(?:\.(\d+))?/.exec(range || ''), max = Number(/<\s*(\d+)/.exec(range || '')?.[1] || 999);
  const minMajor = Number(m?.[1] || 0), minMinor = Number(m?.[2] || 0);
  return (major > minMajor || (major === minMajor && minor >= minMinor)) && major < max;
}

// ---------- étapes injectables (tests) ----------
const defaultSteps = {
  portHolder(port) { return require('./install-guard').portHolder(port); },
  installDependencies(dir) {
    // Archive hors ligne (9.2) : composants fournis d'abord ; sinon npm ci.
    const offline = require('./offline-deps');
    const local = offline.bundled(dir) ? offline.install(dir) : null;
    if (local?.ok) return;
    // Windows : npm est un script .cmd, que Node ne lance que par l'interpréteur (arguments fixes).
    const r = spawnSync('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], { cwd: dir, encoding: 'utf8', timeout: 15 * 60 * 1000, shell: process.platform === 'win32' });
    if (r.status !== 0) throw new UpdateError('Installation des dépendances impossible : ' + (r.stderr || r.error?.message || '').trim().split('\n').slice(-3).join(' ')
      + (local ? ` (composants hors ligne inutilisables : ${local.reason})` : ''),
      'Vérifiez la connexion Internet (npm télécharge les dépendances une seule fois), puis relancez. Votre installation actuelle n\'a pas été modifiée.');
  },
  diagnose(dir, env) {
    const r = spawnSync(process.execPath, [path.join(dir, 'scripts', 'doctor.js'), '--json', '--sans-port'], { cwd: dir, encoding: 'utf8', env, timeout: 120000 });
    let report;
    try { report = JSON.parse(r.stdout); } catch { throw new UpdateError('Le diagnostic de la nouvelle version a échoué : ' + (r.stderr || '').trim().slice(0, 300)); }
    // Un disque externe débranché (Calibre, vidéos) n'empêche pas la mise à jour.
    const blocking = report.results.filter(x => x.status === 'erreur' && !['dir:calibre', 'dir:videos', 'dir:export'].includes(x.id));
    if (blocking.length) throw new UpdateError('La nouvelle version ne passe pas le diagnostic : ' + blocking.map(b => `${b.label} (${b.detail})`).join(' ; '), blocking[0].solution);
  }
};

// ---------- analyse ----------
function analyse({ installDir, sourceDir, admin, allowUnverified = false, allowEnv = false, env = process.env }) {
  installDir = fs.realpathSync(installDir);
  sourceDir = fs.realpathSync(sourceDir);
  if (installDir === sourceDir) throw new UpdateError('Le paquet de la nouvelle version et l\'installation sont le même dossier.', 'Extrayez la nouvelle version dans un autre dossier, puis lancez la mise à jour depuis celui-ci.');
  if (inside(installDir, sourceDir) || inside(sourceDir, installDir)) throw new UpdateError('Le paquet et l\'installation ne doivent pas être l\'un dans l\'autre.');
  const journal = journalPath(installDir);
  if (fs.existsSync(journal)) throw new UpdateError('Une mise à jour précédente a été interrompue.', 'Lancez d\'abord la reprise : ./METTRE_A_JOUR_SANS_EFFACER.sh --reprendre <installation>. Elle remet l\'installation dans son état d\'avant.');
  const guard = require('./install-guard');
  // Installation historique dont le paquet porte un ancien nom : reconnue d'après sa description.
  const recognized = guard.recognizeInstall(installDir);
  const current = recognized?.pkg, next = readPackage(sourceDir);
  if (!current) throw new UpdateError(`« ${installDir} » n'est pas une installation de Bibliothèque Charly.`, 'Indiquez le dossier qui contient server.js et package.json de votre installation.');
  if (!next) throw new UpdateError('Le paquet de la nouvelle version est incomplet (package.json absent ou invalide).');
  const cmp = compareVersions(next.version, current.version);
  if (cmp < 0) throw new UpdateError(`La version installée (${current.version}) est plus récente que ${next.version}.`, 'Une rétrogradation se fait en restaurant une sauvegarde, jamais par une mise à jour.');
  if (!nodeSatisfies(next.engines?.node)) throw new UpdateError(`Charly ${next.version} demande Node.js ${next.engines.node} ; Node.js ${process.versions.node} est installé.`, 'Installez la version de Node.js demandée, puis relancez.');
  // Configuration de l'installation existante : son .env, puis l'environnement courant.
  const envFile = path.join(installDir, '.env');
  const cfg = loadConfig({ env: { ...parseEnvFile(envFile), ...env }, installDir });
  const { dataDir, backupDir, port } = cfg.values;
  // Réglages imposés par une variable de CE terminal (pas par le .env de l'installation) : souvent un
  // reste d'une session de test, qui ferait migrer une copie au lieu des vraies données.
  const fromTerminal = guard.envOverrides(cfg).filter(o => Object.hasOwn(env, o.variable) && env[o.variable] !== undefined);
  const integrity = verifyChecksums(sourceDir);
  if (!integrity.ok && !allowUnverified) throw new UpdateError('Paquet non vérifié : ' + integrity.problems.slice(0, 5).join(' ; ') + (integrity.problems.length > 5 ? '…' : '') + '.',
    'Téléchargez de nouveau la version depuis la page officielle et comparez l\'empreinte de l\'archive. N\'utilisez pas un paquet modifié.');
  const files = integrity.ok ? integrity.files : packageFiles(sourceDir);
  // Données à déplacer avec le code : dossiers configurés à l'intérieur de l'installation (disposition v7/v8).
  const carried = [...new Set(['dataDir', 'backupDir', 'cacheDir', 'exportRoot'].map(k => cfg.values[k]).filter(p => inside(p, installDir) && fs.existsSync(p))
    .map(p => path.relative(real(installDir), real(p)).split(path.sep)[0]))];
  if (carried.some(rel => files.some(f => f === rel || f.startsWith(rel + '/')))) throw new UpdateError('Un dossier de données porte le même nom qu\'un dossier du paquet.', 'Déplacez vos données hors du dossier d\'installation (paramètre dataDir), puis relancez.');
  const { plan: migrationPlan } = require('./migrations');
  const migration = migrationPlan(dataDir, { admin });
  const need = sizeOf(sourceDir, files) * 3 + (fs.existsSync(path.join(dataDir, 'library.sqlite')) ? fs.statSync(path.join(dataDir, 'library.sqlite')).size * 2 : 0) + MIN_EXTRA_BYTES;
  const free = freeBytes(path.dirname(installDir));
  const problems = [...migration.blockers];
  const critical = fromTerminal.filter(o => o.critical);
  if (critical.length && !allowEnv) problems.push(...critical.map(o => `le ${o.label} est imposé par la variable ${o.variable} de ce terminal (« ${o.value} ») : ouvrez un nouveau terminal, ou confirmez avec --utiliser-variables si c'est voulu`));
  const services = guard.charlyServices(installDir);
  const warnings = [
    ...(recognized.legacyName ? [`installation reconnue d'après sa description (paquet « ${current.name} ») ; le nom sera « bibliotheque-charly » après la mise à jour`] : []),
    ...fromTerminal.filter(o => !o.critical).map(o => `${o.label} pris dans la variable ${o.variable} de ce terminal : « ${o.value} »`),
    ...guard.serviceWarnings(installDir, services, port)
  ];
  if (free !== null && free < need) problems.push(`espace disque insuffisant (${Math.ceil(need / 1048576)} Mo nécessaires, ${Math.floor(free / 1048576)} Mo libres)`);
  return { installDir, sourceDir, from: current.version, to: next.version, same: cmp === 0, files, verified: integrity.ok, integrityProblems: integrity.problems,
    config: cfg.values, envFile: fs.existsSync(envFile) ? envFile : null, configFile: cfg.configFileFound ? cfg.configFile : null, dataDir, backupDir, port, carried,
    migration, problems, warnings, services };
}

// ---------- journal de bascule ----------
const journalPath = installDir => path.join(path.dirname(installDir), '.' + path.basename(installDir) + '.maj-en-cours.json');
function writeJournal(j) { fs.writeFileSync(journalPath(j.installDir), JSON.stringify(j, null, 2), { mode: 0o600 }); }

/** Remet l'installation dans l'état d'avant une bascule interrompue. Ne supprime rien. */
function recover(installDir) {
  installDir = path.resolve(installDir);
  const file = journalPath(installDir);
  if (!fs.existsSync(file)) return { recovered: false, message: 'Aucune mise à jour interrompue.' };
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (j.state === 'retour') {
    // Retour arrière interrompu : on le termine (données vers l'ancienne version, puis échange des dossiers).
    for (const rel of j.toMove || []) {
      const from = path.join(installDir, rel), to = path.join(j.previous, rel);
      if (fs.existsSync(from) && fs.existsSync(j.previous) && !fs.existsSync(to)) fs.renameSync(from, to);
    }
    if (fs.existsSync(installDir) && fs.existsSync(j.previous) && !fs.existsSync(j.staged)) fs.renameSync(installDir, j.staged);
    if (fs.existsSync(j.previous) && !fs.existsSync(installDir)) fs.renameSync(j.previous, installDir);
    fs.unlinkSync(file);
    return { recovered: true, message: `Retour à la version ${j.to} terminé. La version annulée est conservée dans « ${j.staged} ».` };
  }
  // Étape 4 faite : l'installation est la nouvelle version → la remettre à sa place de préparation.
  if (j.state === 'nouvelle-en-place' && fs.existsSync(installDir) && !fs.existsSync(j.staged)) fs.renameSync(installDir, j.staged);
  // Étape 3 faite : l'ancienne version est à côté → la remettre en place.
  if (fs.existsSync(j.previous) && !fs.existsSync(installDir)) fs.renameSync(j.previous, installDir);
  // Données déplacées vers la nouvelle version → les ramener.
  for (const rel of j.moved || []) {
    const from = path.join(j.staged, rel), to = path.join(installDir, rel);
    if (fs.existsSync(from) && !fs.existsSync(to)) fs.renameSync(from, to);
  }
  fs.unlinkSync(file);
  return { recovered: true, message: `Installation remise dans son état d'avant (${j.from}). Le dossier préparé « ${j.staged} » peut être supprimé après vérification.` };
}

function switchVersions(a, staged, previous, record, fault) {
  const j = { installDir: a.installDir, staged, previous, from: a.from, to: a.to, moved: [], state: 'début' };
  writeJournal(j);
  for (const rel of a.carried) {
    fault?.('avant-deplacement');
    fs.renameSync(path.join(a.installDir, rel), path.join(staged, rel));
    j.moved.push(rel); writeJournal(j);
  }
  fault?.('avant-ancienne');
  fs.renameSync(a.installDir, previous);
  j.state = 'ancienne-a-cote'; writeJournal(j);
  fault?.('avant-nouvelle');
  fs.renameSync(staged, a.installDir);
  j.state = 'nouvelle-en-place'; writeJournal(j);
  fault?.('avant-enregistrement');
  fs.writeFileSync(path.join(a.installDir, RECORD), JSON.stringify(record, null, 2) + '\n', { mode: 0o600 });
  fs.unlinkSync(journalPath(a.installDir));
}

// ---------- mise à jour ----------
async function update({ installDir, sourceDir = __dirname, admin, simulation = false, allowUnverified = false, allowEnv = false, reinstall = false, steps = {}, env = process.env, _fault } = {}) {
  const s = { ...defaultSteps, ...steps };
  const a = analyse({ installDir, sourceDir, admin, allowUnverified, allowEnv, env });
  const plan = { from: a.from, to: a.to, verified: a.verified, dataDir: a.dataDir, backupDir: a.backupDir, carried: a.carried,
    migration: a.migration.steps.map(x => x.title), problems: a.problems, warnings: a.warnings, same: a.same };
  if (simulation) return { simulation: true, ...plan };
  if (a.same && !reinstall) return { simulation: false, upToDate: true, ...plan };
  if (a.problems.length) throw new UpdateError('Mise à jour impossible pour l\'instant : ' + a.problems.join(' ; ') + '.', 'Corrigez ces points (voir ./METTRE_A_JOUR_SANS_EFFACER.sh --simulation), puis relancez. Rien n\'a été modifié.');
  const { isRunning, createBackup, restoreBackup } = require('./backup');
  if (await isRunning(a.port)) {
    // Dire qui occupe le port : un service systemd relance Charly après un simple « kill ».
    const d = require('./install-guard').describeHolder(a.port, s.portHolder(a.port));
    throw new UpdateError('Charly est en cours d\'exécution. ' + d.message, d.solution);
  }
  const hasData = fs.existsSync(path.join(a.dataDir, 'library.sqlite'));
  const backup = hasData ? (await createBackup({ dataDir: a.dataDir, backupDir: a.backupDir, label: 'avant-mise-a-jour', port: a.port, requireStopped: true,
    configFiles: [a.envFile, a.configFile].filter(Boolean) })).path : null;
  const when = stamp();
  const staged = `${a.installDir}.nouvelle-${a.to}-${when}`;
  const previous = `${a.installDir}.precedente-${a.from}-${when}`;
  fs.mkdirSync(staged, { mode: 0o755 });
  const schemaBefore = a.migration.from;
  let migrated = false;
  try {
    for (const f of a.files) {
      const dst = path.join(staged, ...f.split('/'));
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(a.sourceDir, ...f.split('/')), dst, fs.constants.COPYFILE_EXCL);
      fs.chmodSync(dst, fs.statSync(path.join(a.sourceDir, ...f.split('/'))).mode & 0o777);
    }
    if (a.verified) fs.copyFileSync(path.join(a.sourceDir, 'SHA256SUMS'), path.join(staged, 'SHA256SUMS'));
    if (a.envFile) { fs.copyFileSync(a.envFile, path.join(staged, '.env'), fs.constants.COPYFILE_EXCL); fs.chmodSync(path.join(staged, '.env'), 0o600); }
    await s.installDependencies(staged);
    if (a.migration.steps.length) {
      const { upgrade } = require('./migrations');
      try { await upgrade(a.dataDir, { admin, backupDir: a.backupDir, port: a.port, configFiles: [a.envFile, a.configFile].filter(Boolean) }); migrated = true; }
      catch (error) {
        // Données remises dans leur état d'avant ; les bases partiellement migrées sont conservées à côté.
        const r = await restoreBackup(backup, a.dataDir, { mode: 'installation', port: a.port });
        throw new UpdateError(`Migration des données impossible : ${error.message}`, `Vos données ont été restaurées depuis « ${backup} » ; les bases partiellement migrées sont dans « ${r.previous} ». Votre installation actuelle n'a pas été modifiée.`);
      }
    }
    // Diagnostic de la nouvelle version sur les vraies données (avant la bascule, elles sont encore à l'ancien emplacement).
    await s.diagnose(staged, { ...env, ...parseEnvFile(path.join(staged, '.env')), CHARLY_DATA_DIR: a.dataDir, CHARLY_BACKUP_DIR: a.backupDir });
  } catch (error) {
    fs.rmSync(staged, { recursive: true, force: true });
    if (migrated && backup) {
      const r = await restoreBackup(backup, a.dataDir, { mode: 'installation', port: a.port });
      error.solution = (error.solution ? error.solution + ' ' : '') + `Les données ont été remises dans leur état d'avant la mise à jour ; les bases migrées sont conservées dans « ${r.previous} ».`;
    }
    throw error;
  }
  const record = { from: a.from, to: a.to, date: new Date().toISOString(), previous, backup, moved: a.carried, schemaBefore, schemaAfter: a.migration.steps.length ? a.migration.steps.at(-1).to : schemaBefore, dataDir: a.dataDir };
  try { switchVersions(a, staged, previous, record, _fault); }
  catch (error) {
    const r = recover(a.installDir);
    throw new UpdateError('Bascule vers la nouvelle version interrompue : ' + error.message + '. ' + r.message, 'Votre installation précédente est en place. Relancez la mise à jour après avoir corrigé la cause.');
  }
  return { simulation: false, ...plan, backup, previous, installDir: a.installDir };
}

/** Revient à la version précédente conservée lors de la dernière mise à jour. */
async function rollback({ installDir, restoreData = false } = {}) {
  installDir = fs.realpathSync(installDir);
  const file = path.join(installDir, RECORD);
  if (!fs.existsSync(file)) throw new UpdateError('Aucune mise à jour à annuler pour cette installation.');
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!fs.existsSync(r.previous)) throw new UpdateError(`La version précédente « ${r.previous} » n'existe plus.`, 'Réinstallez l\'ancienne version et restaurez la sauvegarde « ' + r.backup + ' ».');
  const cfg = loadConfig({ env: { ...parseEnvFile(path.join(installDir, '.env')), ...process.env }, installDir });
  const { isRunning, restoreBackup } = require('./backup');
  if (await isRunning(cfg.values.port)) throw new UpdateError('Charly est en cours d\'exécution.', 'Arrêtez Charly, puis relancez le retour arrière.');
  const schemaChanged = r.schemaBefore != null && r.schemaAfter !== r.schemaBefore;
  if (schemaChanged && !restoreData) throw new UpdateError(`Les données ont été migrées (schéma ${r.schemaBefore} → ${r.schemaAfter}) : la version ${r.from} ne peut pas les lire.`,
    `Relancez avec --restaurer-donnees pour restaurer aussi la sauvegarde « ${r.backup} ». Attention : les lectures et modifications faites depuis la mise à jour ne seront pas dans les données restaurées (les données actuelles sont conservées à côté).`);
  const cancelled = `${installDir}.annulee-${r.to}-${stamp()}`;
  const j = { installDir, staged: cancelled, previous: r.previous, from: r.to, to: r.from, toMove: r.moved || [], moved: [], state: 'retour' };
  writeJournal(j);
  for (const rel of r.moved || []) { fs.renameSync(path.join(installDir, rel), path.join(r.previous, rel)); j.moved.push(rel); writeJournal(j); }
  fs.renameSync(installDir, cancelled);
  fs.renameSync(r.previous, installDir);
  fs.unlinkSync(journalPath(installDir));
  let restored = null;
  if (restoreData && r.backup) restored = await restoreBackup(r.backup, r.dataDir, { mode: 'installation', port: cfg.values.port });
  return { version: r.from, cancelled, restored: restored ? { from: r.backup, keptAside: restored.previous } : null };
}

module.exports = { update, rollback, recover, analyse, compareVersions, parseEnvFile, nodeSatisfies, UpdateError, RECORD };
