#!/usr/bin/env node
'use strict';
// Sauvegarde et restauration de Charly.
//   node scripts/backup.js sauvegarder              sauvegarde manuelle (Charly peut rester démarré)
//   node scripts/backup.js lister                   liste les sauvegardes et leur état
//   node scripts/backup.js verifier <sauvegarde>    vérifie une sauvegarde
//   node scripts/backup.js restaurer <sauvegarde> --vers <dossier neuf>
//   node scripts/backup.js restaurer <sauvegarde> --installation   (Charly arrêté ; l'ancien dossier est conservé)
const fs = require('node:fs');
const path = require('node:path');

function configFiles() {
  const { describeCurrent } = require('../config');
  const cfg = describeCurrent();
  return [cfg.configFileFound ? cfg.configFile : null, path.join(cfg.installDir, '.env')].filter(f => f && fs.existsSync(f));
}
module.exports = { configFiles };

if (require.main === module) (async () => {
  const { createBackup, verifyBackup, restoreBackup, listBackups } = require('../backup');
  const [command, arg] = process.argv.slice(2);
  const option = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  const config = require('../config').current();
  if (command === 'sauvegarder') {
    const r = await createBackup({ dataDir: config.dataDir, backupDir: config.backupDir, label: 'manuelle', port: config.port, configFiles: configFiles() });
    console.log(`Sauvegarde vérifiée : ${r.path}`);
    console.log(`Mode : ${r.manifest.mode}. Schéma : bibliothèque ${r.manifest.schema.library}, vidéothèque ${r.manifest.schema.videos}. Fichiers : ${Object.keys(r.manifest.files).length}.`);
    console.log('Cette sauvegarde contient vos données personnelles : conservez-la en lieu sûr, idéalement aussi sur un autre disque.');
  } else if (command === 'lister') {
    const list = listBackups(config.backupDir);
    if (!list.length) console.log(`Aucune sauvegarde dans « ${config.backupDir} ».`);
    for (const b of list) console.log(b.valid ? `✓ ${b.name} — ${b.manifest.label}, ${b.manifest.mode}, Charly ${b.manifest.software}` : `✗ ${b.name} — ${b.error}`);
  } else if (command === 'verifier' && arg) {
    const m = verifyBackup(arg);
    console.log(`Sauvegarde valide : ${Object.keys(m.files).length} fichiers, créée le ${m.createdAt} par Charly ${m.software}.`);
  } else if (command === 'restaurer' && arg) {
    const installation = process.argv.includes('--installation');
    const target = installation ? config.dataDir : option('--vers');
    if (!target) throw Object.assign(new Error('Indiquez --vers <dossier neuf> ou --installation.'), { solution: 'Exemple : ./RESTAURER.sh <sauvegarde> --vers "~/Charly restauré"' });
    const r = await restoreBackup(arg, path.resolve(target), { mode: installation ? 'installation' : 'nouveau', port: config.port });
    console.log(`Restauration terminée dans « ${r.target} ».`);
    if (r.previous) console.log(`Les données précédentes sont conservées dans « ${r.previous} ».`);
    if (!installation) console.log('Pour utiliser ce dossier, indiquez-le comme dossier des données (paramètre dataDir, voir docs/CONFIGURATION.md).');
    if (r.configCopy) console.log(`La configuration sauvegardée est consultable dans « ${r.configCopy} » ; elle n'a pas été réinstallée.`);
  } else {
    console.log('Usage : sauvegarder | lister | verifier <sauvegarde> | restaurer <sauvegarde> (--vers <dossier> | --installation)');
    process.exitCode = 2;
  }
})().catch(error => {
  console.error(error.message);
  if (error.solution) console.error('Que faire : ' + error.solution);
  process.exitCode = 1;
});
