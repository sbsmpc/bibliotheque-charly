'use strict';
// Désinstallation de Bibliothèque Charly (A3.12) : retire le programme, le service et le lanceur.
// Les données, les sauvegardes et la configuration ne sont JAMAIS supprimées.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const control = require('./control');

class UninstallError extends Error {
  constructor(message, solution) { super(message); this.name = 'UninstallError'; this.solution = solution; }
}
// Chemins résolus (liens compris) des deux côtés : sous macOS, /var est un lien vers /private/var ; sans
// cela, des données rangées dans le dossier du programme pourraient ne pas être vues… et être supprimées.
const real = p => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const inside = (child, parent) => {
  let c = real(child), p = real(parent);
  if (process.platform === 'win32') { c = c.toLowerCase(); p = p.toLowerCase(); }
  return c === p || c.startsWith(p + path.sep);
};

function plan({ installDir, config, configFile }) {
  installDir = fs.realpathSync(installDir);
  let pkg = null;
  try { pkg = JSON.parse(fs.readFileSync(path.join(installDir, 'package.json'), 'utf8')); } catch {}
  if (pkg?.name !== 'bibliotheque-charly') throw new UninstallError(`« ${installDir} » n'est pas une installation de Bibliothèque Charly.`);
  if ([os.homedir(), path.parse(installDir).root].includes(installDir)) throw new UninstallError('Dossier d\'installation refusé (dossier personnel ou racine).');
  const kept = [['données', config.dataDir], ['sauvegardes', config.backupDir], ['configuration', configFile], ['exports', config.exportRoot]].filter(([, p]) => p);
  const blocking = kept.filter(([, p]) => fs.existsSync(p) && inside(p, installDir));
  const service = control.serviceInstalled() && fs.readFileSync(control.unitPath(), 'utf8').includes(installDir) ? control.unitPath() : null;
  const launcher = fs.existsSync(control.desktopPath()) && fs.readFileSync(control.desktopPath(), 'utf8').includes(installDir) ? control.desktopPath() : null;
  return { installDir, version: pkg.version, removeProgram: !blocking.length, blocking, service, launcher, kept: kept.filter(([, p]) => fs.existsSync(p)) };
}

async function uninstall({ installDir, config, configFile, simulation = false, run = spawnSync }) {
  const p = plan({ installDir, config, configFile });
  if (simulation) return { simulation: true, ...p };
  const s = await control.status({ installDir: p.installDir, config });
  if (s.running) {
    if (!s.pid && !s.service.installed) throw new UninstallError(`Un programme répond sur le port ${config.port} mais n'est pas ce Charly.`, 'Arrêtez-le, puis relancez la désinstallation.');
    await control.stop({ installDir: p.installDir, config });
  }
  if (p.service) control.removeService({ run });
  if (p.launcher) control.removeLauncher();
  if (p.removeProgram) fs.rmSync(p.installDir, { recursive: true, force: true });
  return { simulation: false, ...p };
}

module.exports = { plan, uninstall, UninstallError };
