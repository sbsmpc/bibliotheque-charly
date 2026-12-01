#!/usr/bin/env node
'use strict';
// Lanceur de l'AppImage (9.2), appelé par AppRun avec le Node.js embarqué.
//   Bibliotheque_Charly.AppImage            ouvre Charly (premier démarrage la première fois)
//   Bibliotheque_Charly.AppImage --arreter  arrête le Charly lancé par l'AppImage
//   Bibliotheque_Charly.AppImage --version
// Charly tourne tant que ce lanceur tourne ; Ctrl+C ou --arreter l'arrêtent proprement.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
const appimage = require('../appimage');
const control = require('../control');

const args = process.argv.slice(2);
const noBrowser = args.includes('--sans-navigateur') || process.env.CHARLY_SANS_NAVIGATEUR === '1';
const say = (...l) => console.log(...l);
const open = url => { if (noBrowser || !control.openBrowser(url)) say(`Ouvrez cette adresse dans votre navigateur : ${url}`); };

async function run(config, configFile, { openAfter = true } = {}) {
  // Données d'une version plus ancienne : sauvegarde vérifiée, puis mise à niveau (rien si inutile).
  const { upgrade } = require('../migrations');
  const up = await upgrade(config.dataDir, { backupDir: config.backupDir, port: config.port, configFiles: [configFile] });
  if (up.applied?.length) say(`Données mises à niveau (sauvegarde : ${up.backup}).`);
  fs.mkdirSync(config.cacheDir, { recursive: true, mode: 0o700 });
  const logFile = path.join(config.cacheDir, 'charly.log');
  const log = fs.openSync(logFile, 'a', 0o600);
  const child = spawn(process.execPath, control.nodeArgs(ROOT), { cwd: ROOT, stdio: ['ignore', log, log],
    env: { ...process.env, CHARLY_CONFIG: configFile, CHARLY_APPIMAGE: '1' } });
  fs.closeSync(log);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => child.kill('SIGTERM'));
  const exited = new Promise(r => child.once('exit', code => r(code ?? 1)));
  for (let i = 0; i < 200 && child.exitCode === null; i++) {
    if (await control.responds(config.port)) break;
    await new Promise(r => setTimeout(r, 150));
  }
  if (child.exitCode !== null) {
    const tail = fs.readFileSync(logFile, 'utf8').trim().split('\n').slice(-5).join('\n');
    throw new appimage.AppImageError('Charly s\'est arrêté au démarrage :\n' + tail, `Journal complet : ${logFile}`);
  }
  const url = `http://127.0.0.1:${config.port}/`;
  say(`Bibliothèque Charly est démarrée : ${url}\nPour l'arrêter : Ctrl+C dans cette fenêtre, ou « ${process.env.APPIMAGE || 'AppImage'} --arreter ».`);
  if (openAfter) open(url);
  process.exitCode = await exited;
}

(async () => {
  if (args.includes('--version')) return say(require('../package.json').version);
  const where = appimage.paths();
  if (args.includes('--arreter')) {
    const { loadConfig } = require('../config');
    const r = await appimage.stopRunning(loadConfig({ configFile: where.configFile, installDir: ROOT }).values);
    return say(r.stopped ? `Charly est arrêté (processus ${r.pid}).` : r.message);
  }
  const s = await appimage.situation();
  if (s.action === 'ouvrir') { say(`Charly est déjà démarré : http://127.0.0.1:${s.config.port}/`); return open(`http://127.0.0.1:${s.config.port}/`); }
  if (s.action === 'demarrer') return run(s.config, s.configFile);
  // Premier démarrage.
  const port = await appimage.freePort();
  const first = await appimage.firstRunServer({ port: await appimage.freePort({ except: [port] }), target: port, defaults: s.defaults,
    create: choice => appimage.createLibrary({ defaults: s.defaults, port, choice, paths: s }) });
  say(`Premier démarrage de Bibliothèque Charly.\nPage de création de la bibliothèque : ${first.url}\n(cette adresse contient un code à usage unique : ne la partagez pas)`);
  if (noBrowser || !control.openBrowser(first.url)) say('Ouvrez l\'adresse ci-dessus dans votre navigateur.');
  for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => { first.close().then(() => process.exit(130)); });
  await first.done;
  await first.close();
  const { loadConfig } = require('../config');
  // La page du premier démarrage attend Charly et y conduit d'elle-même.
  await run(loadConfig({ configFile: s.configFile, installDir: ROOT }).values, s.configFile, { openAfter: false });
})().catch(error => {
  console.error('\n' + error.message + (error.solution ? '\nQue faire : ' + error.solution : ''));
  process.exit(1);
});
