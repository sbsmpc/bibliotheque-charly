#!/usr/bin/env node
'use strict';
// Installation guidée de Bibliothèque Charly.
//
// Mode interactif (par défaut) : ./INSTALLER.sh
// Simulation (aucune écriture) : ./INSTALLER.sh --simulation
// Mode non interactif :
//   ./INSTALLER.sh --non-interactif --reponses reponses.json --mot-de-passe-stdin < secret.txt
//   ./INSTALLER.sh --non-interactif --reponses reponses.json --mot-de-passe-fichier secret.txt
// reponses.json : { "installDir", "dataDir", "backupDir", "calibreRoot", "videoRoot" (ou null), "exportRoot",
//                   "port", "adminName", "configFile", "start", "openBrowser" } — toutes facultatives sauf adminName.
// Le mot de passe n'est jamais accepté en argument de commande ni dans reponses.json.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const installer = require('../installer');

const args = process.argv.slice(2);
const flag = n => args.includes(n);
const value = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const expand = p => p && (p === '~' ? os.homedir() : p.replace(/^~(?=[/\\])/, os.homedir()));

function prompter() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  let muted = false;
  rl._writeToOutput = text => { if (!muted || /\r?\n/.test(text)) process.stdout.write(muted ? '\n' : text); };
  const ask = (question, fallback) => new Promise(resolve => rl.question(fallback !== undefined && fallback !== null && fallback !== '' ? `${question} [${fallback}] : ` : `${question} : `,
    answer => resolve(answer.trim() || (fallback ?? ''))));
  const secret = question => new Promise(resolve => { muted = false; process.stdout.write(question + ' : '); muted = true; rl.question('', a => { muted = false; resolve(a); }); });
  const yes = async (question, byDefault) => { const a = (await ask(`${question} ${byDefault ? '[O/n]' : '[o/N]'}`, '')).toLowerCase(); return a ? a.startsWith('o') || a.startsWith('y') : byDefault; };
  return { ask, secret, yes, close: () => rl.close() };
}

async function interactive(d) {
  const p = prompter();
  try {
    console.log('\nBienvenue dans l\'installation de Bibliothèque Charly.');
    console.log('Appuyez sur Entrée pour accepter la valeur proposée entre crochets.\n');
    const choices = {};
    choices.installDir = path.resolve(expand(await p.ask('Dossier d\'installation du programme', d.installDir)));
    for (;;) {
      choices.dataDir = path.resolve(expand(await p.ask('Dossier de vos données (bases, comptes, lectures)', d.dataDir)));
      const existing = installer.detectExisting(choices.dataDir);
      console.log(`  → ${existing.detail}${existing.solution ? '\n    ' + existing.solution : ''}`);
      if (!['partielle', 'endommagee', 'inconnue'].includes(existing.kind)) { choices.existing = existing; break; }
    }
    choices.backupDir = path.resolve(expand(await p.ask('Dossier des sauvegardes (idéalement sur un autre disque)', path.join(path.dirname(choices.dataDir), 'sauvegardes'))));
    if (d.calibreCandidates.length) {
      console.log('Bibliothèques Calibre trouvées :');
      d.calibreCandidates.forEach((c, i) => console.log(`  ${i + 1}. ${c.dir} (${c.source})`));
      const a = await p.ask('Numéro de la bibliothèque à utiliser, ou chemin d\'un autre dossier', '1');
      choices.calibreRoot = /^\d+$/.test(a) && d.calibreCandidates[Number(a) - 1] ? d.calibreCandidates[Number(a) - 1].dir : path.resolve(expand(a));
    } else {
      console.log('Aucune bibliothèque Calibre trouvée automatiquement.');
      choices.calibreRoot = path.resolve(expand(await p.ask('Dossier de la bibliothèque Calibre (celui qui contient metadata.db)', d.calibreRoot)));
    }
    choices.videoRoot = await p.yes('Utiliser aussi la vidéothèque ?', Boolean(d.videoRoot))
      ? path.resolve(expand(await p.ask('Dossier des vidéos', d.videoRoot || path.join(os.homedir(), 'Vidéos')))) : null;
    choices.exportRoot = path.resolve(expand(await p.ask('Dossier des exports', d.exportRoot)));
    choices.port = Number(await p.ask('Port (laissez la valeur proposée sauf conflit)', String(d.port)));
    const existing = choices.existing;
    if (existing.kind === 'migration') console.log(`Profils administrateurs existants : ${existing.admins.join(', ')}`);
    choices.adminName = await p.ask('Nom du compte administrateur', existing.kind === 'migration' ? existing.admins[0] : 'Admin');
    if (existing.kind !== 'compatible' && !(existing.kind === 'migration' && fs.existsSync(path.join(choices.dataDir, 'operator.hash')))) {
      for (;;) {
        const a = await p.secret('Mot de passe de l\'administrateur (12 caractères minimum, non affiché)');
        if (a.length < 12) { console.log('  Trop court : 12 caractères minimum.'); continue; }
        if (a !== await p.secret('Confirmez le mot de passe')) { console.log('  Les deux saisies diffèrent.'); continue; }
        choices.adminPassword = a; break;
      }
    }
    choices.configFile = d.configFile;
    choices.start = !flag('--simulation') && await p.yes('Démarrer Charly et ouvrir le navigateur à la fin ?', true);
    delete choices.existing;
    return { choices, prompt: p };
  } catch (error) { p.close(); throw error; }
}

function readPassword() {
  if (flag('--mot-de-passe-stdin')) return fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  const file = value('--mot-de-passe-fichier');
  if (file) {
    const st = fs.statSync(file);
    if (process.platform !== 'win32' && (st.mode & 0o077)) throw new installer.InstallError(`Le fichier « ${file} » est lisible par d'autres comptes.`, `Restreignez-le : chmod 600 "${file}".`);
    return fs.readFileSync(file, 'utf8').replace(/\r?\n$/, '');
  }
  return undefined;
}

function printPlan(p) {
  console.log('\nOpérations prévues :');
  for (const a of p.actions) console.log('  • ' + a);
  for (const w of p.warnings) console.log('  ! ' + w);
  if (!p.verified) console.log('  ! paquet non vérifié (pas de SHA256SUMS)');
  if (p.problems.length) { console.log('\nÀ corriger avant d\'installer :'); for (const x of p.problems) console.log('  ✗ ' + x); }
}

(async () => {
  const d = installer.defaultsFor();
  let choices, prompt = null;
  if (flag('--non-interactif')) {
    const answers = value('--reponses') ? JSON.parse(fs.readFileSync(value('--reponses'), 'utf8')) : {};
    if ('adminPassword' in answers || 'password' in answers) throw new installer.InstallError('Le mot de passe ne doit pas figurer dans le fichier de réponses.', 'Utilisez --mot-de-passe-stdin ou --mot-de-passe-fichier.');
    const pick = k => answers[k] === undefined ? d[k] : answers[k];
    choices = { installDir: pick('installDir'), dataDir: pick('dataDir'), backupDir: pick('backupDir'), calibreRoot: pick('calibreRoot'),
      videoRoot: answers.videoRoot === undefined ? null : answers.videoRoot, exportRoot: pick('exportRoot'), port: pick('port'),
      adminName: answers.adminName, configFile: pick('configFile'), start: Boolean(answers.start), openBrowser: answers.openBrowser !== false, adminPassword: readPassword() };
    for (const k of ['installDir', 'dataDir', 'backupDir', 'calibreRoot', 'videoRoot', 'exportRoot', 'configFile']) if (choices[k]) choices[k] = path.resolve(expand(choices[k]));
  } else {
    if (!process.stdin.isTTY) throw new installer.InstallError('Aucun terminal interactif.', 'Utilisez --non-interactif avec --reponses (voir docs/INSTALLATION.md).');
    ({ choices, prompt } = await interactive(d));
  }
  choices.allowUnverified = flag('--paquet-non-verifie');
  const p = await installer.plan(choices);
  printPlan(p);
  if (flag('--simulation')) { console.log('\nMode simulation : rien n\'a été modifié.'); prompt?.close(); process.exitCode = p.problems.length ? 1 : 0; return; }
  if (p.problems.length) { prompt?.close(); process.exitCode = 1; return; }
  if (prompt && !await prompt.yes('\nLancer l\'installation ?', false)) { prompt.close(); console.log('Installation annulée : rien n\'a été modifié.'); return; }
  prompt?.close();
  console.log('\nInstallation en cours (le téléchargement des dépendances peut prendre quelques minutes)…');
  const r = await installer.apply(p);
  let started = null;
  if (choices.start) {
    const cache = require('../config').loadConfig({ configFile: r.configFile, installDir: r.installDir }).values.cacheDir;
    started = await installer.startAndOpen({ installDir: r.installDir, port: r.values.port, logFile: path.join(cache, 'charly.log'), openBrowser: choices.openBrowser !== false });
  }
  console.log('\nBibliothèque Charly est installée.\n');
  console.log(`  Programme       : ${r.installDir}`);
  console.log(`  Données         : ${r.values.dataDir}`);
  console.log(`  Sauvegardes     : ${r.values.backupDir}`);
  console.log(`  Bibliothèque    : ${r.values.calibreRoot}`);
  console.log(`  Vidéothèque     : ${r.values.videoRoot || 'non utilisée'}`);
  console.log(`  Configuration   : ${r.configFile}`);
  console.log(`  Adresse         : http://127.0.0.1:${r.values.port}/ (accessible depuis cet ordinateur uniquement)`);
  if (started) console.log(`\nCharly est démarré (processus ${started.pid}). Journal : ${started.logFile}${started.opened ? '' : `\nOuvrez ${started.url} dans votre navigateur.`}`);
  else console.log(`\nPour démarrer Charly : "${path.join(r.installDir, 'CHARLY.sh')}" demarrer`);
  console.log('\nEnsuite : connectez-vous avec le compte administrateur, puis créez les comptes de la famille.');
  console.log('Dans le dossier du programme : ./CHARLY.sh (démarrer, arrêter, état, journal), ./SAUVEGARDER.sh, ./DIAGNOSTIC.sh.');
  console.log('Démarrage automatique à l\'ouverture de session (Linux) : ./CHARLY.sh service-installer --au-demarrage');
})().catch(error => {
  console.error('\n' + error.message);
  if (error.solution) console.error('Que faire : ' + error.solution);
  process.exitCode = 1;
});
