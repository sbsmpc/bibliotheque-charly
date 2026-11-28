#!/usr/bin/env node
'use strict';
// Démonstration isolée (RC 1) : une famille et une bibliothèque entièrement fictives, dans un
// dossier temporaire, sur un port libre. Rien n'est lu ni écrit dans votre installation :
// ni configuration, ni données, ni bibliothèque Calibre, ni vidéothèque, ni liseuse.
// Les recherches sur Internet sont coupées, sauf avec --internet. Tout est effacé à l'arrêt.
//
// Usage : ./DEMO.sh [--livres 300] [--videos 60] [--internet] [--garder]
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

// Réglages hérités du terminal qui pourraient désigner de vraies données : retirés.
const INHERITED = /^(CHARLY_|CALIBRE_|VIDEO_|EXPORT_|KINDLE_|PORT$|NODE_ENV$)/;

async function start({ livres = 300, videos = 60, internet = false, log = () => {} } = {}) {
  for (const key of Object.keys(process.env)) if (INHERITED.test(key)) delete process.env[key];
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-demo-'));
  const { build } = require('./dev/build-dataset');
  log('Préparation d\'une bibliothèque fictive…');
  const ds = await build({ livres, videos, sortie: root, graine: 2026 });
  const env = { ...process.env, ...ds.env,
    CHARLY_EXTERNAL_METADATA: internet ? 'oui' : 'non',
    CHARLY_AUTO_BACKUP: 'non',   // démonstration jetable : pas de sauvegarde automatique
    KINDLE_MOUNT_PREFIXES: path.join(root, 'aucune-liseuse') + path.sep };
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  server.stdout.on('data', d => { out += d; }); server.stderr.on('data', d => { out += d; });
  const url = `http://localhost:${ds.env.PORT}/`;
  for (let i = 0; i < 300 && !/Synchronisation Calibre/.test(out); i++) {
    if (server.exitCode !== null) throw Error('La démonstration n\'a pas démarré :\n' + out.slice(-1500));
    await new Promise(r => setTimeout(r, 100));
  }
  let stopped = false;
  const stop = async ({ keep = false } = {}) => {
    if (stopped) return; stopped = true;
    if (server.exitCode === null) { server.kill('SIGTERM'); await new Promise(r => server.once('exit', r)); }
    if (!keep) fs.rmSync(root, { recursive: true, force: true });
  };
  return { url, root, family: ds.family, stop, log: () => out };
}

module.exports = { start, INHERITED };

if (require.main === module) {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? Number(process.argv[i + 1]) : d; };
  const keep = process.argv.includes('--garder');
  start({ livres: arg('livres', 300), videos: arg('videos', 60), internet: process.argv.includes('--internet'), log: m => console.log(m) })
    .then(demo => {
      console.log(`\nDémonstration prête : ${demo.url}\n`);
      console.log('Comptes fictifs (choisir l\'avatar, puis saisir le secret) :');
      for (const m of demo.family) console.log(`  ${m.name.padEnd(6)} ${m.role === 'admin' ? 'administrateur' : m.role === 'child' ? 'enfant       ' : 'adulte       '}  ${m.secret}`);
      console.log(`\nTout est dans ${demo.root}${keep ? ' (conservé à l\'arrêt)' : ', effacé à l\'arrêt'}. Ctrl+C pour arrêter.`);
      const quit = () => demo.stop({ keep }).then(() => { console.log('\nDémonstration arrêtée.'); process.exit(0); });
      process.on('SIGINT', quit); process.on('SIGTERM', quit);
    })
    .catch(error => { console.error(error.message); process.exit(1); });
}
