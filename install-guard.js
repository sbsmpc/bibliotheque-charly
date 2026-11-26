'use strict';
// Garde-fous de la mise à jour, issus de la première migration réelle (8.3.1 → 9.0.0-rc.1, 26/11/2026) :
//  1. reconnaître les installations historiques dont le paquet porte un autre nom ;
//  2. signaler les réglages venus de variables d'environnement du terminal (ils peuvent viser
//     une copie de test au lieu des vraies données) ;
//  3. dire qui occupe le port de Charly, et repérer les services systemd qui lancent Charly ;
// Lecture seule : ce module n'arrête ni ne modifie rien.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Nom actuel du paquet. Les installations plus anciennes portant un autre nom sont reconnues
// d'après leur description (« Bibliothèque Charly … »).
const KNOWN_NAMES = new Set(['bibliotheque-charly']);

function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }

/** Installation de Charly reconnue ? { pkg, legacyName } ou null. */
function recognizeInstall(dir) {
  const pkg = readJson(path.join(dir, 'package.json'));
  if (!pkg || typeof pkg.version !== 'string' || !fs.existsSync(path.join(dir, 'server.js'))) return null;
  if (pkg.name === 'bibliotheque-charly') return { pkg, legacyName: false };
  // Ancien nom connu, ou paquet qui se présente comme Charly (description) : installation historique.
  if (KNOWN_NAMES.has(pkg.name) || /charly/i.test(String(pkg.description || ''))) return { pkg, legacyName: true };
  return null;
}

// Réglages dont l'origine importe : où sont les données, où lire la bibliothèque, quel port.
const WATCHED = { dataDir: 'dossier des données', backupDir: 'dossier des sauvegardes', calibreRoot: 'bibliothèque Calibre', videoRoot: 'vidéothèque', exportRoot: 'dossier des exports', port: 'port' };
// Ceux qui décident où la mise à jour écrit : une variable oubliée y est dangereuse.
const CRITICAL = new Set(['dataDir', 'backupDir']);

/** Réglages venus de variables d'environnement : [{ key, label, variable, value, critical }]. */
function envOverrides(cfg) {
  return Object.keys(WATCHED).filter(k => String(cfg.sources?.[k] || '').startsWith('variable '))
    .map(k => ({ key: k, label: WATCHED[k], variable: cfg.sources[k].slice('variable '.length), value: cfg.values[k], critical: CRITICAL.has(k) }));
}

/** Processus qui écoute sur ce port (Linux) : { pid, command, cwd, unit } ou null. */
function portHolder(port, { run = spawnSync, proc = '/proc' } = {}) {
  if (process.platform !== 'linux') return null;
  const r = run('ss', ['-ltnpH', `sport = :${Number(port)}`], { encoding: 'utf8' });
  const pid = Number(/pid=(\d+)/.exec(r.stdout || '')?.[1]);
  if (!pid) return null;
  const read = (f, fn) => { try { return fn(path.join(proc, String(pid), f)); } catch { return null; } };
  const command = (read('cmdline', f => fs.readFileSync(f, 'utf8')) || '').split('\0').filter(Boolean).join(' ') || null;
  const cwd = read('cwd', f => fs.readlinkSync(f));
  const cgroup = read('cgroup', f => fs.readFileSync(f, 'utf8')) || '';
  // Le service le plus profond de la hiérarchie (user@1000.service n'est que la session).
  const line = cgroup.split('\n').find(l => /\.service/.test(l)) || '';
  const unit = [...line.matchAll(/([^/]+\.service)(?=\/|$)/g)].map(m => m[1]).filter(u => !/^user@\d+\.service$/.test(u)).at(-1) || null;
  const scope = unit ? (/\/user@\d+\.service\//.test(cgroup) ? 'user' : 'system') : null;
  return { pid, command, cwd, unit, scope };
}

/** Message « qui occupe le port » et quoi faire. */
function describeHolder(port, holder) {
  if (!holder) return { message: `Le port ${port} est occupé.`, solution: 'Arrêtez Charly (./CHARLY.sh arreter, ou fermez sa fenêtre), puis relancez la mise à jour.' };
  const what = `processus ${holder.pid}${holder.command ? ` (${holder.command})` : ''}${holder.cwd ? `, lancé depuis « ${holder.cwd} »` : ''}`;
  if (holder.unit) {
    const ctl = holder.scope === 'user' ? 'systemctl --user' : 'sudo systemctl';
    return { message: `Le port ${port} est occupé par le ${what}, géré par le service ${holder.unit}.`,
      solution: `Arrêtez le service (${ctl} stop ${holder.unit}) : un simple « kill » ne suffit pas, le service relancerait Charly. Puis relancez la mise à jour.` };
  }
  return { message: `Le port ${port} est occupé par le ${what}.`, solution: `Arrêtez ce programme (fermez sa fenêtre, ou « kill ${holder.pid} »), puis relancez la mise à jour.` };
}

// Dossiers de services systemd lus (utilisateur, puis système).
function unitDirs(home = os.homedir()) {
  return [{ dir: path.join(home, '.config', 'systemd', 'user'), scope: 'user' }, { dir: '/etc/systemd/system', scope: 'system' }];
}

/** Services systemd qui lancent une installation de Charly : [{ unit, scope, file, workingDirectory, enabled, restart, port, sameInstall }]. */
function charlyServices(installDir, { dirs = unitDirs() } = {}) {
  const real = p => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  const target = real(installDir);
  const found = [];
  for (const { dir, scope } of dirs) {
    let names = [];
    try { names = fs.readdirSync(dir).filter(n => n.endsWith('.service')); } catch { continue; }
    for (const unit of names) {
      const file = path.join(dir, unit);
      let text;
      try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
      const wd = /^WorkingDirectory=(.+)$/m.exec(text)?.[1]?.trim().replace(/^"|"$/g, '').replace(/%%/g, '%');
      if (!wd || !recognizeInstall(wd)) continue;
      const enabled = fs.readdirSync(dir).some(d => d.endsWith('.wants') && fs.existsSync(path.join(dir, d, unit)));
      const restart = /^Restart=(.+)$/m.exec(text)?.[1]?.trim() || 'no';
      const port = /^Environment=.*\bPORT=(\d+)/m.exec(text)?.[1] || null;
      found.push({ unit, scope, file, workingDirectory: wd, enabled, restart, port: port && Number(port), sameInstall: real(wd) === target });
    }
  }
  return found;
}

/** Avertissements à afficher pour les services trouvés. */
function serviceWarnings(installDir, services, port) {
  const out = [];
  for (const s of services) {
    const ctl = s.scope === 'user' ? 'systemctl --user' : 'sudo systemctl';
    if (!s.sameInstall && s.enabled && (!s.port || s.port === Number(port)))
      out.push(`Le service ${s.unit} lance une autre installation de Charly (« ${s.workingDirectory} ») au démarrage de l'ordinateur, sur le même port. Après la mise à jour, désactivez-le (${ctl} disable --now ${s.unit}), puis installez le service de la nouvelle version (./CHARLY.sh service-installer --au-demarrage) ; sinon l'ancienne version reprendra la place au prochain démarrage.`);
    else if (s.sameInstall && s.unit !== 'bibliotheque-charly.service' && s.enabled)
      out.push(`Le service ${s.unit} lance cette installation. Il continuera de fonctionner après la mise à jour ; vous pourrez le remplacer par celui de Charly 9 (${ctl} disable --now ${s.unit}, puis ./CHARLY.sh service-installer --au-demarrage).`);
  }
  return out;
}

module.exports = { KNOWN_NAMES, recognizeInstall, envOverrides, portHolder, describeHolder, charlyServices, serviceWarnings, unitDirs };
