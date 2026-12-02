#!/usr/bin/env node
'use strict';
// Commandes de démarrage de Charly : ./CHARLY.sh <commande>
const path = require('node:path');
const control = require('../control');

const HELP = `Utilisation : ./CHARLY.sh <commande>
  demarrer            démarre Charly en arrière-plan
  arreter             arrête Charly proprement
  redemarrer          arrête puis redémarre
  etat                indique si Charly fonctionne, et comment
  journal [lignes]    affiche les dernières lignes du journal
  ouvrir              ouvre Charly dans le navigateur (le démarre si besoin)
  service-installer [--au-demarrage]   crée un service systemd utilisateur (Linux)
  service-retirer     retire ce service
  lanceur-installer   ajoute « Bibliothèque Charly » au menu des applications (Linux)
  lanceur-retirer     retire ce lanceur`;

(async () => {
  const [command, arg] = process.argv.slice(2);
  const installDir = path.join(__dirname, '..');
  const config = require('../config').current();
  const ctx = { installDir, config };
  switch (command) {
    case 'demarrer': {
      const r = await control.start(ctx);
      console.log(r.already ? `Charly fonctionne déjà : ${r.url}` : `Charly est démarré : ${r.url}`);
      break;
    }
    case 'arreter': {
      const r = await control.stop(ctx);
      console.log(r.stopped ? 'Charly est arrêté.' : r.message);
      break;
    }
    case 'redemarrer': {
      await control.stop(ctx);
      const r = await control.start(ctx);
      console.log(`Charly est redémarré : ${r.url}`);
      break;
    }
    case 'etat': {
      const s = await control.status(ctx);
      console.log(`Charly ${s.version} : ${s.running ? 'en fonctionnement' : 'arrêté'}${s.running ? ` — ${s.url}` : ''}`);
      if (s.pid) console.log(`Processus : ${s.pid}`);
      if (s.service.installed) console.log(`Service systemd utilisateur : ${s.service.active ? 'actif' : 'inactif'}, démarrage automatique ${s.service.enabled ? 'activé' : 'désactivé'}`);
      else console.log('Service systemd : non installé (facultatif, voir ./CHARLY.sh service-installer)');
      console.log(`Journal : ${s.service.installed ? 'journalctl --user -u ' + control.SERVICE : s.logFile}`);
      process.exitCode = s.running ? 0 : 3;
      break;
    }
    case 'journal':
      console.log(control.logs({ config, installDir, lines: Number(arg) || 100 }));
      break;
    case 'ouvrir': {
      const r = await control.start(ctx);
      if (!control.openBrowser(r.url)) console.log(`Ouvrez ${r.url} dans votre navigateur.`);
      break;
    }
    case 'service-installer': {
      const r = control.installService({ installDir, autostart: process.argv.includes('--au-demarrage') });
      console.log(`Service créé : ${r.file}`);
      console.log(r.autostart ? 'Charly démarrera automatiquement à l\'ouverture de votre session.' : 'Démarrage automatique non activé (option --au-demarrage).');
      console.log('Les commandes demarrer, arreter et etat passent désormais par ce service.');
      break;
    }
    case 'service-retirer': {
      const r = control.removeService();
      console.log(r.removed ? `Service retiré (${r.file}).` : 'Aucun service à retirer.');
      break;
    }
    case 'lanceur-installer': {
      const r = control.installLauncher({ installDir });
      console.log(`Lanceur ajouté : ${r.file}`);
      break;
    }
    case 'lanceur-retirer': {
      const r = control.removeLauncher();
      console.log(r.removed ? `Lanceur retiré (${r.file}).` : 'Aucun lanceur à retirer.');
      break;
    }
    default:
      console.log(HELP);
      process.exitCode = command ? 2 : 0;
  }
})().catch(error => {
  console.error(error.message);
  if (error.solution) console.error('Que faire : ' + error.solution);
  process.exitCode = 1;
});
