#!/usr/bin/env node
'use strict';
// ./DESINSTALLER.sh [--simulation] [--confirmer]
const path = require('node:path');
const readline = require('node:readline');
const { uninstall, plan } = require('../uninstall');

(async () => {
  const installDir = path.join(__dirname, '..');
  const cfg = require('../config').describeCurrent();
  const config = cfg.values, configFile = cfg.configFileFound ? cfg.configFile : null;
  const p = plan({ installDir, config, configFile });
  console.log(`Désinstallation de Bibliothèque Charly ${p.version}\n`);
  console.log('Sera retiré :');
  if (p.service) console.log(`  • le service systemd utilisateur (${p.service})`);
  if (p.launcher) console.log(`  • le lanceur du menu des applications (${p.launcher})`);
  if (p.removeProgram) console.log(`  • le programme (${p.installDir})`);
  else console.log(`  • rien dans « ${p.installDir} » : ce dossier contient vos ${p.blocking.map(b => b[0]).join(', ')}.\n    Le programme n'est pas supprimé. Pour le retirer, déplacez d'abord ces dossiers (docs/DESINSTALLATION.md).`);
  console.log('\nSera conservé (jamais supprimé) :');
  for (const [label, where] of p.kept) console.log(`  • ${label} : ${where}`);
  if (process.argv.includes('--simulation')) { console.log('\nMode simulation : rien n\'a été modifié.'); return; }
  if (!process.argv.includes('--confirmer')) {
    if (!process.stdin.isTTY) { console.log('\nAjoutez --confirmer pour désinstaller sans question.'); process.exitCode = 1; return; }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise(r => rl.question('\nTapez « désinstaller » pour confirmer : ', r));
    rl.close();
    if (answer.trim().toLowerCase() !== 'désinstaller') { console.log('Annulé : rien n\'a été modifié.'); return; }
  }
  await uninstall({ installDir, config, configFile });
  console.log('\nDésinstallation terminée. Vos données, sauvegardes et réglages sont conservés aux emplacements ci-dessus.');
  console.log('Pour réinstaller plus tard, ./INSTALLER.sh les reconnaîtra et les réutilisera.');
})().catch(error => {
  console.error(error.message);
  if (error.solution) console.error('Que faire : ' + error.solution);
  process.exitCode = 1;
});
