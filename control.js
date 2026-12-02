'use strict';
// Démarrage, arrêt et état de Charly (lot A3.8). Fonctionne avec un compte utilisateur standard, sans root.
//
// Deux modes :
//   - arrière-plan : processus détaché, journal dans <cacheDir>/charly.log ;
//   - service systemd utilisateur (Linux, facultatif) : ~/.config/systemd/user/bibliotheque-charly.service.
// Le serveur écrit <cacheDir>/charly.json ({pid, port, installDir}) quand il écoute, et le retire à l'arrêt propre.
// Avant d'envoyer un signal, on vérifie que le processus est bien ce Charly-là (même dossier d'installation).
// Les fonctions propres à un système (systemd, /proc, ouverture du navigateur) sont isolées ici.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const SERVICE = 'bibliotheque-charly.service';
const RUNTIME = 'charly.json';

class ControlError extends Error {
  constructor(message, solution) { super(message); this.name = 'ControlError'; this.solution = solution; }
}

// ---------- fichier d'exécution ----------
function writeRuntime({ pid, port, installDir, cacheDir, stopToken }) {
  try {
    fs.mkdirSync(cacheDir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(cacheDir, RUNTIME), JSON.stringify({ pid, port, installDir, stopToken, startedAt: new Date().toISOString() }), { mode: 0o600 });
  } catch { /* information de confort : son absence n'empêche pas Charly de fonctionner */ }
}
function readRuntime(cacheDir) { try { return JSON.parse(fs.readFileSync(path.join(cacheDir, RUNTIME), 'utf8')); } catch { return null; } }
function clearRuntime({ pid, cacheDir }) {
  const r = readRuntime(cacheDir);
  if (r && r.pid === pid) try { fs.unlinkSync(path.join(cacheDir, RUNTIME)); } catch {}
}

// Un processus terminé mais pas encore récupéré par son parent (« zombie ») ne tourne plus : cas des
// conteneurs sans init, où un Charly détaché n'est jamais récupéré.
const zombie = pid => { try { return / Z /.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^\d+ \(.*\)/, '')); } catch { return false; } };
const alive = pid => { try { process.kill(pid, 0); return !zombie(pid); } catch (e) { return e.code === 'EPERM'; } };

// Chemins comparés une fois résolus (macOS : /var est un lien vers /private/var).
const real = p => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const samePath = (a, b) => process.platform === 'win32' ? real(a).toLowerCase() === real(b).toLowerCase() : real(a) === real(b);

// Le processus est-il bien Charly, lancé depuis ce dossier d'installation ? Dans le doute : non
// (on n'envoie alors aucun signal).
//   Linux   : dossier courant et ligne de commande (/proc) ;
//   macOS   : ligne de commande (ps) et dossier courant (lsof) ;
//   Windows : ligne de commande (PowerShell), qui contient le chemin complet de server.js.
function isOurProcess(pid, installDir, run = spawnSync) {
  if (!alive(pid)) return false;
  const script = path.join(real(installDir), 'server.js');
  try {
    if (process.platform === 'linux')
      return samePath(`/proc/${pid}/cwd`, installDir) && /server\.js/.test(fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8'));
    if (process.platform === 'darwin') {
      const cmd = run('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).stdout || '';
      if (!/server\.js/.test(cmd)) return false;
      if (cmd.includes(script)) return true;
      const cwd = /^n(.+)$/m.exec(run('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], { encoding: 'utf8' }).stdout || '');
      return !!cwd && samePath(cwd[1], installDir);
    }
    if (process.platform === 'win32') {
      // Sortie en UTF-8 : sinon un chemin accentué (C:\\Users\\Amélie…) arrive mal décodé et le processus
      // n'est pas reconnu.
      const r = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding = [Text.Encoding]::UTF8; (Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: 'utf8', timeout: 15000 });
      return (r.stdout || '').toLowerCase().includes(script.toLowerCase());
    }
  } catch { return false; }
  return false;
}

/** Demande l'arrêt propre (code d'arrêt du fichier d'exécution). Rend true si Charly l'a accepté. */
async function requestStop(runtime, port) {
  if (!runtime?.stopToken) return false;
  const base = `http://127.0.0.1:${port}`;
  try { return (await fetch(base + '/auth/arret', { method: 'POST', headers: { Origin: base, 'X-Charly-Arret': runtime.stopToken }, signal: AbortSignal.timeout(3000) })).status === 202; }
  catch { return false; }
}

// Deux essais : une connexion gardée ouverte par un appel précédent peut avoir été fermée par Charly
// entre-temps (au bout de 5 s d'inactivité) ; le premier essai échoue alors sans que Charly soit arrêté.
// C'est ce qui arrivait sous Windows, où la vérification du processus (PowerShell) prend quelques secondes.
async function responds(port) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try { return (await fetch(`http://127.0.0.1:${port}/auth/avatars`, { signal: AbortSignal.timeout(4000) })).ok; }
    catch (e) { if (e.name === 'TimeoutError') return false; }
  }
  return false;
}

// ---------- systemd utilisateur ----------
const systemdAvailable = () => process.platform === 'linux' && spawnSync('systemctl', ['--user', 'show-environment'], { encoding: 'utf8' }).status === 0;
const unitPath = (home = os.homedir()) => path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'systemd', 'user', SERVICE);

// Échappement systemd : % doublé ; argument entre guillemets, \ et " protégés.
const unitArg = v => '"' + String(v).replace(/%/g, '%%').replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const unitPathValue = v => { if (/[\n\r]/.test(v)) throw new ControlError('Chemin invalide pour un service.'); return String(v).replace(/%/g, '%%'); };

// Arguments de lancement du serveur : .env seulement s'il existe, sans avertissement expérimental.
// Chemin complet de server.js : il figure ainsi dans la ligne de commande (reconnaissance sous Windows et macOS).
function nodeArgs(installDir) {
  return ['--disable-warning=ExperimentalWarning', ...(fs.existsSync(path.join(installDir, '.env')) ? ['--env-file=.env'] : []), path.join(real(installDir), 'server.js')];
}

function serviceUnit({ installDir, node = process.execPath }) {
  return `[Unit]
Description=Bibliothèque Charly (bibliothèque numérique familiale, locale)
# Documentation : docs/DEMARRAGE.md dans le dossier d'installation (pas de lien : systemd refuse certains chemins).

[Service]
Type=simple
WorkingDirectory=${unitPathValue(installDir)}
# Fichier .env historique facultatif (le « - » : pas d'erreur ni de message s'il est absent).
EnvironmentFile=-${unitPathValue(path.join(installDir, '.env'))}
ExecStart=${unitArg(node)} --disable-warning=ExperimentalWarning ${unitArg(path.join(installDir, 'server.js'))}
Restart=on-failure
RestartSec=5
# Arrêt propre : le serveur ferme sa base à la réception de SIGTERM.
KillSignal=SIGTERM
TimeoutStopSec=15
NoNewPrivileges=yes
UMask=0077

[Install]
WantedBy=default.target
`;
}

function systemctl(args, run = spawnSync) {
  const r = run('systemctl', ['--user', ...args], { encoding: 'utf8' });
  if (r.status !== 0 && !['is-active', 'is-enabled'].includes(args[0])) throw new ControlError(`systemctl --user ${args.join(' ')} a échoué : ${(r.stderr || '').trim()}`, 'Vérifiez que votre session dispose de systemd (./CHARLY.sh etat).');
  return (r.stdout || '').trim();
}

function serviceInstalled() { return fs.existsSync(unitPath()); }
// Le service est-il celui de CETTE installation ? (dossier de travail du service = installDir). Sans
// cette vérification, une seconde copie de Charly (essai, tests) piloterait le service de la première :
// « arrêter » l'essai arrêterait le Charly de la famille.
function serviceFor(installDir) {
  if (!serviceInstalled()) return false;
  try {
    const m = /^WorkingDirectory=(.*)$/m.exec(fs.readFileSync(unitPath(), 'utf8'));
    return !!m && samePath(m[1].replace(/%%/g, '%'), installDir);
  } catch { return false; }
}

// Service écrit par Charly lui-même (n'importe quelle version), sans modification à la main.
function isOwnUnit(text) {
  const comments = text.split('\n').filter(l => l.startsWith('#'));
  return /^Description=Bibliothèque Charly \(bibliothèque numérique familiale, locale\)$/m.test(text) &&
    comments.every(l => /^# (Documentation|Arrêt propre|Fichier \.env)/.test(l));
}

function installService({ installDir, autostart = false, run = spawnSync }) {
  if (process.platform !== 'linux') throw new ControlError('Le service systemd n\'existe que sous Linux.', 'Utilisez ./CHARLY.sh demarrer.');
  const file = unitPath();
  const content = serviceUnit({ installDir: fs.realpathSync(installDir) });
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') !== content) {
    const old = fs.readFileSync(file, 'utf8');
    // Service créé par une version précédente de Charly : remplacé, l'ancien gardé à côté.
    // Un service modifié ou écrit à la main n'est jamais écrasé.
    if (!isOwnUnit(old)) throw new ControlError(`Un service existe déjà avec un autre contenu (« ${file} »).`, 'Retirez-le d\'abord (./CHARLY.sh service-retirer) : il n\'est jamais écrasé.');
    fs.copyFileSync(file, file + '.precedent');
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, { mode: 0o644 });
  systemctl(['daemon-reload'], run);
  if (autostart) systemctl(['enable', SERVICE], run);
  return { file, autostart };
}

function removeService({ run = spawnSync } = {}) {
  const file = unitPath();
  if (!fs.existsSync(file)) return { removed: false };
  systemctl(['disable', '--now', SERVICE], run);
  fs.unlinkSync(file);
  systemctl(['daemon-reload'], run);
  return { removed: true, file };
}

// ---------- commandes ----------
async function status({ installDir, config }) {
  const runtime = readRuntime(config.cacheDir);
  const service = serviceFor(installDir) ? { installed: true, active: systemctl(['is-active', SERVICE]) === 'active', enabled: systemctl(['is-enabled', SERVICE]) === 'enabled' } : { installed: false };
  const pid = runtime && runtime.installDir && samePath(runtime.installDir, installDir) && isOurProcess(runtime.pid, installDir) ? runtime.pid : null;
  const up = await responds(config.port);
  return { running: up, pid, port: config.port, url: `http://127.0.0.1:${config.port}/`, service, logFile: path.join(config.cacheDir, 'charly.log'), version: require('./package.json').version };
}

async function start({ installDir, config, wait = true, env = process.env }) {
  const s = await status({ installDir, config });
  if (s.running) return { already: true, ...s };
  if (s.service.installed) { systemctl(['start', SERVICE]); }
  else {
    fs.mkdirSync(config.cacheDir, { recursive: true, mode: 0o700 });
    const log = fs.openSync(path.join(config.cacheDir, 'charly.log'), 'a', 0o600);
    const child = spawn(process.execPath, nodeArgs(installDir), { cwd: installDir, env, detached: true, stdio: ['ignore', log, log] });
    child.unref();
    fs.closeSync(log);
  }
  if (!wait) return { already: false, ...s };
  for (let i = 0; i < 100; i++) {
    if (await responds(config.port)) return { already: false, ...(await status({ installDir, config })) };
    await new Promise(r => setTimeout(r, 150));
  }
  throw new ControlError('Charly ne répond pas après le démarrage.', `Consultez le journal : ./CHARLY.sh journal (ou « ${path.join(config.cacheDir, 'charly.log')} »), puis ./DIAGNOSTIC.sh.`);
}

async function stop({ installDir, config, timeout = 15000 }) {
  const s = await status({ installDir, config });
  if (s.service.installed && s.service.active) { systemctl(['stop', SERVICE]); return { stopped: true, via: 'service' }; }
  if (!s.pid) {
    if (s.running) throw new ControlError(`Un programme répond sur le port ${config.port}, mais ce n'est pas le Charly installé dans « ${installDir} ».`, 'Arrêtez-le depuis là où il a été lancé (fenêtre, autre installation).');
    return { stopped: false, message: 'Charly n\'est pas démarré.' };
  }
  // Windows : pas de signal d'arrêt entre processus ; on demande l'arrêt propre à Charly lui-même.
  const asked = process.platform === 'win32' && await requestStop(readRuntime(config.cacheDir), config.port);
  if (!asked) process.kill(s.pid, 'SIGTERM');
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (!alive(s.pid)) { clearRuntime({ pid: s.pid, cacheDir: config.cacheDir }); return { stopped: true, via: 'signal', pid: s.pid }; }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new ControlError(`Charly (processus ${s.pid}) ne s'est pas arrêté dans les ${timeout / 1000} secondes.`, `Patientez encore, ou forcez l'arrêt : kill ${s.pid}. Les données enregistrées restent intactes.`);
}

function logs({ config, installDir, lines = 100, run = spawnSync }) {
  if (installDir ? serviceFor(installDir) : serviceInstalled()) {
    const r = run('journalctl', ['--user', '-u', SERVICE, '-n', String(lines), '--no-pager'], { encoding: 'utf8' });
    if (r.status === 0) return r.stdout;
  }
  const file = path.join(config.cacheDir, 'charly.log');
  if (!fs.existsSync(file)) return 'Aucun journal pour l\'instant.';
  return fs.readFileSync(file, 'utf8').split('\n').slice(-lines - 1).join('\n');
}

function openBrowser(url, env = process.env) {
  if (process.platform === 'linux' && !env.DISPLAY && !env.WAYLAND_DISPLAY) return false;
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try { const b = spawn(cmd, args, { detached: true, stdio: 'ignore' }); b.on('error', () => {}); b.unref(); return true; } catch { return false; }
}

// ---------- lanceur de bureau (Linux, freedesktop) ----------
// Échappement des champs Exec : guillemets doubles, \ " ` $ protégés, % doublé.
const desktopArg = v => '"' + String(v).replace(/[\\"`$]/g, m => '\\' + m).replace(/%/g, '%%') + '"';
function desktopEntry({ installDir }) {
  return `[Desktop Entry]
Type=Application
Version=1.0
Name=Bibliothèque Charly
GenericName=Bibliothèque numérique familiale
Comment=Ouvre Bibliothèque Charly dans le navigateur (la démarre si besoin)
Exec=${desktopArg(path.join(installDir, 'CHARLY.sh'))} ouvrir
Icon=${path.join(installDir, 'public', 'charly-icon.svg')}
Terminal=false
Categories=Education;Office;
`;
}
function desktopPath(home = os.homedir()) { return path.join(process.env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'applications', 'bibliotheque-charly.desktop'); }
function installLauncher({ installDir }) {
  if (process.platform !== 'linux') throw new ControlError('Le lanceur de bureau n\'est proposé que sous Linux.');
  const file = desktopPath();
  const content = desktopEntry({ installDir: fs.realpathSync(installDir) });
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') !== content) throw new ControlError(`Un lanceur existe déjà (« ${file} »).`, 'Retirez-le d\'abord (./CHARLY.sh lanceur-retirer).');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, { mode: 0o644 });
  return { file };
}
function removeLauncher() { const f = desktopPath(); if (!fs.existsSync(f)) return { removed: false }; fs.unlinkSync(f); return { removed: true, file: f }; }

module.exports = { nodeArgs, isOwnUnit, writeRuntime, readRuntime, clearRuntime, isOurProcess, serviceUnit, installService, removeService, serviceInstalled, systemdAvailable, unitPath,
  status, start, stop, logs, serviceFor, openBrowser, responds, requestStop, desktopEntry, desktopPath, installLauncher, removeLauncher, ControlError, SERVICE };
