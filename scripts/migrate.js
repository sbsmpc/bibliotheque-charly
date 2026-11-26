#!/usr/bin/env node
'use strict';
// Met à niveau les bases de Charly vers la version installée. Charly doit être arrêté.
//
// Usage :
//   node scripts/migrate.js --simulation                 affiche le plan, ne modifie rien
//   node scripts/migrate.js --admin "Nom"                sauvegarde, puis migre
// Options :
//   --dossier <chemin>      dossier des données (défaut : configuration)
//   --sauvegardes <chemin>  dossier des sauvegardes (défaut : configuration)
//   --admin <nom>           profil historique qui devient l'administrateur principal (passage au schéma 3)
//   --cible <n>             niveau de schéma visé (défaut : le plus récent)
const { upgrade, MigrationError, CURRENT_SCHEMA } = require('../migrations');

function option(name) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

(async () => {
  let config;
  try { config = require('../config').current(); }
  catch (error) { console.error('Configuration invalide : ' + error.message); process.exitCode = 2; return; }
  const dir = option('--dossier') || config.dataDir;
  const simulation = process.argv.includes('--simulation');
  const result = await upgrade(dir, {
    simulation,
    admin: option('--admin'),
    backupDir: option('--sauvegardes') || config.backupDir,
    port: config.port,
    configFiles: require('./backup').configFiles(),
    target: option('--cible') ? Number(option('--cible')) : CURRENT_SCHEMA
  });
  console.log(result.message);
  if (!result.steps.length) { console.log('Rien à faire : les bases sont à jour.'); return; }
  console.log(simulation ? '\nMode simulation — opérations prévues :' : '\nOpérations effectuées :');
  for (const s of result.steps) console.log(`  • schéma ${s.from} → ${s.to} : ${s.title}`);
  if (simulation) {
    if (result.blockers.length) { console.log('\nAvant de migrer, il manque :'); for (const b of result.blockers) console.log('  ✗ ' + b); process.exitCode = 1; }
    else console.log('\nUne sauvegarde vérifiée sera faite avant toute modification. Relancez sans --simulation pour migrer.');
    return;
  }
  console.log(`\nSauvegarde préalable : ${result.backup}`);
  console.log('Migration terminée et vérifiée.');
})().catch(error => {
  console.error((error instanceof MigrationError ? '' : 'Erreur inattendue : ') + error.message);
  if (error.solution) console.error('Que faire : ' + error.solution);
  process.exitCode = 1;
});
