#!/usr/bin/env node
'use strict';
// Essai d'une version en cours de développement sur une COPIE de vos vraies données.
//
//   ./ESSAYER.sh <installation de production> [--port 3031] [--garder]
//
// - Une sauvegarde à chaud de vos données est prise (lecture seule, comme la sauvegarde automatique),
//   puis restaurée dans un dossier d'essai neuf, sous ~/.cache/bibliotheque-charly/.
// - Cette version démarre sur la copie, sur un autre port, sans sauvegarde automatique, sans liseuse,
//   exports dans le dossier d'essai. Votre Charly habituel continue de tourner, intact.
// - Calibre et les vidéos sont seulement lus. Ctrl+C arrête l'essai et supprime la copie (--garder la conserve).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

async function main() {
  const args = process.argv.slice(2);
  const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const prod = args.find((a, i) => !a.startsWith('--') && !['--port'].includes(args[i - 1]));
  if (!prod || !fs.existsSync(prod)) {
    console.error('Usage : ./ESSAYER.sh <installation de production> [--port 3031] [--garder]\nExemple : ./ESSAYER.sh ~/.local/share/bibliotheque-charly/application');
    process.exit(2);
  }
  const asked = opt('--port');
  let port = Number(asked || 3031);
  const keep = args.includes('--garder');
  const repo = path.join(__dirname, '..');
  if (fs.realpathSync(prod) === fs.realpathSync(repo)) throw Error('Lancez l\'essai depuis une copie de travail distincte de votre installation.');

  const { loadConfig } = require('../config');
  const cfg = loadConfig({ installDir: fs.realpathSync(prod), env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CHARLY_|CALIBRE_|VIDEO_|EXPORT_|KINDLE_|PORT$)/.test(k))) }).values;
  if (port === cfg.port) throw Error(`Le port ${port} est celui de votre Charly habituel : choisissez-en un autre (--port).`);
  // Port déjà pris par un autre programme : sans --port, on prend le suivant libre.
  const free = p => new Promise(res => { const srv = require('node:net').createServer().once('error', () => res(false)).once('listening', () => srv.close(() => res(true))).listen(p, '127.0.0.1'); });
  if (!(await free(port))) {
    if (asked) throw Error(`Le port ${port} est déjà utilisé par un autre programme (voir : ss -ltnp 'sport = :${port}'). Choisissez-en un autre avec --port.`);
    let next = port;
    while (next < port + 50 && (next === cfg.port || !(await free(next)))) next++;
    if (next >= port + 50) throw Error('Aucun port libre trouvé entre ' + port + ' et ' + (port + 49) + ' : indiquez-en un avec --port.');
    console.log(`Le port ${port} est déjà utilisé par un autre programme : l'essai utilisera le port ${next}.`);
    port = next;
  }

  const base = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'bibliotheque-charly');
  fs.mkdirSync(base, { recursive: true, mode: 0o700 });
  const root = fs.mkdtempSync(path.join(base, 'essai-'));
  const data = path.join(root, 'donnees');
  console.log(`Copie de vos données depuis « ${cfg.dataDir} » (lecture seule)…`);
  const { createBackup, restoreBackup } = require('../backup');
  const snap = await createBackup({ dataDir: cfg.dataDir, backupDir: path.join(root, 'instantane'), label: 'manuelle', port: cfg.port });
  await restoreBackup(snap.path, data);
  fs.rmSync(path.join(root, 'instantane'), { recursive: true, force: true });

  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CHARLY_|CALIBRE_|VIDEO_|EXPORT_|KINDLE_|PORT$)/.test(k))),
    CHARLY_CONFIG: path.join(root, 'aucune-configuration.json'),
    CHARLY_DATA_DIR: data, CHARLY_BACKUP_DIR: path.join(root, 'sauvegardes'), CHARLY_CACHE_DIR: path.join(root, 'cache'),
    CALIBRE_ROOT: cfg.calibreRoot, VIDEO_ROOT: cfg.videoRoot, EXPORT_ROOT: path.join(root, 'exports'),
    KINDLE_MOUNT_PREFIXES: path.join(root, 'aucune-liseuse') + path.sep,
    CHARLY_EXTERNAL_METADATA: cfg.externalMetadata ? 'oui' : 'non', CHARLY_AUTO_BACKUP: 'non', CHARLY_ESSAI: '1', PORT: String(port) };
  const version = require('../package.json').version;
  const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let ready = false, out = '';
  const onData = d => {
    const text = String(d);
    out = (out + text).slice(-3000);
    if (!ready && /Bibliothèque locale disponible/.test(text)) {
      ready = true;
      console.log(`\nEssai prêt : Charly ${version} sur une copie de vos données.`);
      console.log(`  → ouvrez http://127.0.0.1:${port}/  (127.0.0.1, pas « localhost » : votre session habituelle reste séparée)`);
      console.log('  Mêmes comptes et mots de passe que d\'habitude. Ce que vous changez ici ne touche pas vos vraies données.');
      console.log(`  Dossier d'essai : ${root}`);
      console.log('  Ctrl+C pour arrêter' + (keep ? ' (la copie est gardée).' : ' (la copie est supprimée).'));
    }
    if (/erreur|error/i.test(text) && !/Synchronisation/.test(text)) process.stderr.write(text);
  };
  server.stdout.on('data', onData); server.stderr.on('data', onData);
  const stop = () => { server.kill('SIGTERM'); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  server.on('exit', code => {
    if (!keep) fs.rmSync(root, { recursive: true, force: true });
    console.log(ready ? '\nEssai arrêté.' + (keep ? ` Copie gardée : ${root}` : ' Copie supprimée.') : `\nL'essai n'a pas démarré (code ${code}) :\n${out}`);
    process.exit(ready ? 0 : 1);
  });
}

main().catch(error => { console.error('Essai impossible : ' + error.message + (error.hint ? '\n' + error.hint : '')); process.exit(1); });
