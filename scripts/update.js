#!/usr/bin/env node
'use strict';
// Mise à jour sans effacement, lancée depuis le dossier de la NOUVELLE version.
//   node scripts/update.js [--simulation] [--admin NOM] [--paquet-non-verifie] <installation>
//   node scripts/update.js --retour-arriere [--restaurer-donnees] <installation>
//   node scripts/update.js --reprendre <installation>
const path = require('node:path');
const { update, rollback, recover, UpdateError } = require('../update');

const args = process.argv.slice(2);
const flag = name => args.includes(name);
const value = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const target = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--admin').at(-1);

(async () => {
  if (!target) {
    console.log('Usage : ./METTRE_A_JOUR_SANS_EFFACER.sh [--simulation] [--admin NOM] [--utiliser-variables] <dossier de l\'installation existante>');
    console.log('        ./METTRE_A_JOUR_SANS_EFFACER.sh --retour-arriere [--restaurer-donnees] <installation>');
    console.log('        ./METTRE_A_JOUR_SANS_EFFACER.sh --reprendre <installation>');
    process.exitCode = 2; return;
  }
  const installDir = path.resolve(target);
  if (flag('--reprendre')) { console.log(recover(installDir).message); return; }
  if (flag('--retour-arriere')) {
    const r = await rollback({ installDir, restoreData: flag('--restaurer-donnees') });
    console.log(`Version ${r.version} remise en place. La version annulée est conservée dans « ${r.cancelled} ».`);
    if (r.restored) console.log(`Données restaurées depuis « ${r.restored.from} » ; les données d'après la mise à jour sont conservées dans « ${r.restored.keptAside} ».`);
    return;
  }
  const r = await update({ installDir, admin: value('--admin'), simulation: flag('--simulation'), allowUnverified: flag('--paquet-non-verifie'), allowEnv: flag('--utiliser-variables') });
  console.log(`Installation : ${installDir}`);
  console.log(`Version installée : ${r.from} → version proposée : ${r.to}`);
  console.log(`Paquet : ${r.verified ? 'intégrité vérifiée (SHA256SUMS)' : 'NON VÉRIFIÉ (option --paquet-non-verifie)'}`);
  console.log(`Données : ${r.dataDir}${r.carried.length ? ` (conservées avec l'installation : ${r.carried.join(', ')})` : ''}`);
  console.log(`Sauvegardes : ${r.backupDir}`);
  console.log(r.migration.length ? 'Migration des données :\n' + r.migration.map(m => '  • ' + m).join('\n') : 'Aucune migration des données nécessaire.');
  if (r.warnings?.length) { console.log('\nÀ savoir :'); for (const w of r.warnings) console.log('  ! ' + w); }
  if (r.simulation) {
    if (r.problems.length) { console.log('\nÀ corriger avant la mise à jour :'); for (const p of r.problems) console.log('  ✗ ' + p); process.exitCode = 1; }
    else if (r.same) console.log('\nCette version est déjà installée.');
    else console.log('\nMode simulation : rien n\'a été modifié. Arrêtez Charly, puis relancez sans --simulation.');
    return;
  }
  if (r.upToDate) { console.log('\nCette version est déjà installée : rien à faire.'); return; }
  console.log(`\nMise à jour terminée.\nSauvegarde préalable : ${r.backup || 'aucune donnée à sauvegarder'}\nAncienne version conservée : ${r.previous}`);
  console.log('Retour arrière possible : ./METTRE_A_JOUR_SANS_EFFACER.sh --retour-arriere ' + JSON.stringify(installDir));
})().catch(error => {
  console.error((error instanceof UpdateError ? '' : 'Erreur : ') + error.message);
  if (error.solution) console.error('Que faire : ' + error.solution);
  process.exitCode = 1;
});
