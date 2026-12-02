#!/usr/bin/env node
'use strict';
// Mise à jour (ou retour arrière) lancée depuis l'interface de Charly (9.2).
//
//   node <nouvelle version>/scripts/maj-auto.js <installation> --statut <fichier>
//   node <installation>/scripts/maj-auto.js <installation> --statut <fichier> --retour [--restaurer-donnees]
//
// Charly ne peut pas se remplacer lui-même en fonctionnant : l'interface lance ce programme à part
// (hors du service systemd, par systemd-run, pour qu'il survive à l'arrêt du service). Il arrête
// Charly, fait la mise à jour habituelle (sauvegarde, préparation à côté, migration, diagnostic,
// bascule ; voir update.js) ou le retour arrière, puis redémarre Charly. En cas d'échec, l'ancienne
// version reste (ou est remise) en place et redémarre. Chaque étape est écrite dans le fichier
// d'état, que l'interface relit.
const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const installDir = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--statut') || '');
const statusFile = opt('--statut');
const back = args.includes('--retour'), restoreData = args.includes('--restaurer-donnees');

function report(state, extra = {}) {
  const entry = { state, at: new Date().toISOString(), action: back ? 'retour' : 'mise-a-jour', ...extra };
  if (statusFile) {
    const tmp = statusFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(entry), { mode: 0o600 });
    fs.renameSync(tmp, statusFile);
  }
  console.log(`[${entry.at}] ${state}${extra.message ? ' : ' + extra.message : ''}`);
}

async function main() {
  const { loadConfig } = require('../config');
  const { parseEnvFile } = require('../update');
  const envOf = () => ({ ...parseEnvFile(path.join(installDir, '.env')), ...process.env });
  const cfg = () => loadConfig({ env: envOf(), installDir }).values;
  const control = require('../control');
  report('arret', { message: 'Arrêt de Charly…' });
  await control.stop({ installDir, config: cfg() }).catch(e => { throw Object.assign(e, { phase: 'arret' }); });
  // Le service met un instant à libérer le port.
  const { isRunning } = require('../backup');
  for (let i = 0; i < 50 && await isRunning(cfg().port); i++) await new Promise(r => setTimeout(r, 200));
  let result, failure = null;
  try {
    if (back) {
      report('retour', { message: 'Retour à la version précédente…' });
      const r = await require('../update').rollback({ installDir, restoreData });
      result = { message: `Version ${r.version} remise en place.` + (r.restored ? ' Données restaurées depuis la sauvegarde d\'avant la mise à jour.' : ''), version: r.version };
    } else {
      report('mise-a-jour', { message: 'Sauvegarde, préparation et bascule (une à deux minutes)…' });
      const r = await require('../update').update({ installDir, sourceDir: path.join(__dirname, '..') });
      result = { message: r.upToDate ? `La version ${r.to} est déjà installée.` : `Version ${r.to} installée (avant : ${r.from}). Sauvegarde : ${r.backup || 'aucune donnée'}.`, version: r.to, from: r.from };
    }
  } catch (error) { failure = error; }
  report('redemarrage', { message: 'Redémarrage de Charly…' });
  try { await control.start({ installDir, config: cfg(), env: envOf() }); }
  catch (error) {
    report('echec', { message: (failure ? failure.message + ' ' : '') + 'Charly ne redémarre pas : ' + error.message, solution: error.solution || 'Lancez ./DIAGNOSTIC.sh dans le dossier de Charly.' });
    process.exitCode = 1; return;
  }
  if (failure) {
    report('echec', { message: failure.message, solution: failure.solution || '', restarted: true });
    process.exitCode = 1; return;
  }
  report('fini', result);
}

if (!statusFile || !fs.existsSync(installDir)) {
  console.error('Usage : node scripts/maj-auto.js <installation> --statut <fichier> [--retour [--restaurer-donnees]]');
  process.exit(2);
}
main().catch(error => { report('echec', { message: error.message, solution: error.solution || '' }); process.exitCode = 1; });
