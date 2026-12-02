#!/usr/bin/env node
'use strict';
// Construction et vérification de l'archive de distribution (lot 3i, préparation RC 1).
//
//   node scripts/package.js [--sortie dist] [--ref HEAD]   construit dist/Bibliotheque_Charly_v<version>.zip
//   node scripts/package.js --hors-ligne                     archive « hors ligne », composants compris (Linux x64)
//   node scripts/package.js --verifier <archive.zip>         vérifie une archive existante
//
// Construction : fichiers suivis par Git au commit demandé (git archive, donc rien de
// local : ni données, ni réglages, ni node_modules), contrôle des fichiers interdits et des
// secrets évidents, SHA256SUMS de chaque fichier, archive zip (droits d'exécution conservés),
// empreinte SHA-256 de l'archive dans <archive>.sha256. Rien n'est publié.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const { writeChecksums, verifyChecksums } = require('../package-integrity');

const REPO = path.join(__dirname, '..');
const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };

// Fichiers qui doivent être présents et exécutables.
const REQUIRED = ['package.json', 'package-lock.json', 'server.js', 'LICENSE', 'README.md', 'CHANGELOG.md', 'SHA256SUMS', 'THIRD_PARTY_NOTICES.md', 'SECURITY.md', 'DEMO.sh',
  'INSTALLER.sh', 'METTRE_A_JOUR_SANS_EFFACER.sh', 'SAUVEGARDER.sh', 'RESTAURER.sh', 'DIAGNOSTIC.sh', 'CHARLY.sh', 'DESINSTALLER.sh', 'docs/INSTALLATION.md',
  // Aide de Charly (9.2) : servie par l'application.
  'help.js', 'public/aide/aide.css', 'public/aide/aide.js', ...require('../help').PAGES.map(p => p.file)];
const EXECUTABLE = ['DEMO.sh', 'ESSAYER.sh', 'INSTALLER.sh', 'METTRE_A_JOUR_SANS_EFFACER.sh', 'SAUVEGARDER.sh', 'RESTAURER.sh', 'DIAGNOSTIC.sh', 'CHARLY.sh', 'DESINSTALLER.sh'];
// Jamais dans une archive : données, bases, réglages personnels, clés, dépendances.
const FORBIDDEN = [/\.sqlite(-wal|-shm)?$/i, /\.db$/i, /(^|\/)\.env$/, /(^|\/)\.env\.(?!example$)/, /(^|\/)operator\.hash$/, /(^|\/)charly\.env$/, /(^|\/)config\.json$/,
  /\.(pem|key|p12|pfx)$/i, /(^|\/)id_(rsa|ed25519)/, /(^|\/)node_modules\//, /(^|\/)\.git\//, /\.zip$/i, /(^|\/)library\.sql$/i];
// Motifs de secrets évidents (le contenu trouvé n'est jamais affiché, seulement le fichier).
const SECRETS = [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bgh[pousr]_[A-Za-z0-9]{30,}/, /\bAKIA[0-9A-Z]{16}\b/, /\bxox[baprs]-[A-Za-z0-9-]{10,}/, /\bsk-[A-Za-z0-9]{32,}/];

const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// Tous les fichiers, sans les exclusions de package-integrity (qui ignore bases et dépendances) :
// une base ou un dossier node_modules glissé dans l'archive doit être repéré.
function allFiles(root, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) out.push(...allFiles(root, r)); else out.push(r);
  }
  return out;
}

function inspect(root) {
  const problems = [];
  const files = allFiles(root);
  for (const f of files) {
    if (FORBIDDEN.some(re => re.test(f))) problems.push(`fichier interdit : ${f}`);
    const full = path.join(root, f);
    const st = fs.lstatSync(full);
    if (!st.isFile()) { problems.push(`fichier spécial ou lien : ${f}`); continue; }
    if (st.size < 5_000_000) {
      const text = fs.readFileSync(full, 'latin1');
      if (SECRETS.some(re => re.test(text))) problems.push(`secret probable dans : ${f}`);
    }
  }
  for (const f of REQUIRED) if (!fs.existsSync(path.join(root, f))) problems.push(`fichier requis absent : ${f}`);
  for (const f of EXECUTABLE) { try { if (!(fs.statSync(path.join(root, f)).mode & 0o100)) problems.push(`non exécutable : ${f}`); } catch {} }
  return { problems, count: files.length };
}

// horsLigne : archive « hors ligne » qui embarque les composants (node_modules) préparés sur cette
// machine, dans hors-ligne/ (voir offline-deps.js). Il faut Linux x64, Node.js 22 et Internet ici.
function build({ out = path.join(REPO, 'dist'), ref = 'HEAD', horsLigne = false } = {}) {
  const version = JSON.parse(execFileSync('git', ['show', `${ref}:package.json`], { cwd: REPO, encoding: 'utf8' })).version;
  const name = `Bibliotheque_Charly_v${version}`;
  const zipName = horsLigne ? `${name}_${process.platform}-${process.arch}_hors-ligne` : name;
  if (horsLigne && (process.platform !== 'linux' || process.arch !== 'x64' || process.versions.node.split('.')[0] !== '22'))
    throw Error(`Archive hors ligne : à construire sous Linux x64 avec Node.js 22 (ici ${process.platform}-${process.arch}, Node.js ${process.versions.node}).`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-paquet-'));
  try {
    const stage = path.join(tmp, name);
    fs.mkdirSync(stage);
    execFileSync('bash', ['-c', 'set -o pipefail; git archive "$1" | tar -x -C "$2"', '_', ref, stage], { cwd: REPO });
    const before = inspect(stage);
    const blocking = before.problems.filter(p => !p.startsWith('fichier requis absent : SHA256SUMS'));
    if (blocking.length) throw Error('Archive refusée :\n- ' + blocking.join('\n- '));
    const commitTime = execFileSync('git', ['log', '-1', '--format=%cI', ref], { cwd: REPO, encoding: 'utf8' }).trim();
    let composants = null;
    if (horsLigne) {
      const npm = spawnSync('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], { cwd: stage, encoding: 'utf8', timeout: 15 * 60 * 1000 });
      if (npm.status !== 0) throw Error('npm ci impossible pour l’archive hors ligne : ' + (npm.stderr || '').trim().split('\n').slice(-3).join(' '));
      composants = require('../offline-deps').pack(stage, { mtime: commitTime });
      const after = inspect(stage).problems.filter(p => !p.startsWith('fichier requis absent : SHA256SUMS'));
      if (after.length) throw Error('Archive hors ligne refusée :\n- ' + after.join('\n- '));
    }
    const listed = writeChecksums(stage);
    fs.mkdirSync(out, { recursive: true });
    const zip = path.join(out, zipName + '.zip');
    fs.rmSync(zip, { force: true });
    // Dates fixées : deux constructions du même commit donnent la même archive.
    // Droits normalisés (644, ou 755 pour les exécutables et les dossiers) : le masque de
    // l'utilisateur qui construit l'archive (umask, root ou non) ne change pas l'empreinte.
    execFileSync('bash', ['-c', 'find "$1" -type d -exec chmod 755 {} + && find "$1" -type f -perm /111 -exec chmod 755 {} + && find "$1" -type f ! -perm /111 -exec chmod 644 {} + && find "$1" -exec touch -h -d "$2" {} + && cd "$3" && find "$4" -print | LC_ALL=C sort | TZ=UTC zip -X -q -@ "$5"', '_', stage, commitTime, tmp, name, zip]);
    const digest = sha256(zip);
    fs.writeFileSync(zip + '.sha256', `${digest}  ${path.basename(zip)}\n`);
    return { zip, digest, version, files: listed, composants, commit: execFileSync('git', ['rev-parse', ref], { cwd: REPO, encoding: 'utf8' }).trim() };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

function verify(zip) {
  const problems = [];
  const side = zip + '.sha256';
  const digest = sha256(zip);
  if (fs.existsSync(side)) { if (fs.readFileSync(side, 'utf8').split(/\s+/)[0] !== digest) problems.push('empreinte de l\'archive différente de ' + path.basename(side)); }
  else problems.push(path.basename(side) + ' absent');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-verif-'));
  try {
    execFileSync('unzip', ['-q', zip, '-d', tmp]);
    const top = fs.readdirSync(tmp);
    if (top.length !== 1) problems.push('l\'archive doit contenir un seul dossier racine');
    const root = path.join(tmp, top[0]);
    const sums = verifyChecksums(root);
    problems.push(...sums.problems);
    problems.push(...inspect(root).problems);
    // Archive hors ligne : composants intacts et préparés pour cette version (la plateforme est
    // contrôlée à l'installation, sur l'ordinateur qui l'utilise).
    const offline = require('../offline-deps');
    const m = offline.bundled(path.join(tmp, top[0]));
    if (m) {
      const why = offline.incompatibility(path.join(tmp, top[0]), m, { platform: m.platform, arch: m.arch, versions: { modules: m.modules, node: m.node } });
      if (why) problems.push('composants hors ligne : ' + why);
    }
    return { ok: !problems.length, problems, digest, files: sums.files.length, root: top[0] };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

module.exports = { build, verify, inspect };

if (require.main === module) {
  try {
    const target = arg('verifier');
    if (target) {
      const r = verify(path.resolve(target));
      console.log(r.ok ? `Archive vérifiée : ${r.files} fichiers, SHA-256 ${r.digest}` : 'Archive NON conforme :\n- ' + r.problems.join('\n- '));
      process.exit(r.ok ? 0 : 1);
    }
    const r = build({ out: path.resolve(arg('sortie', path.join(REPO, 'dist'))), ref: arg('ref', 'HEAD'), horsLigne: process.argv.includes('--hors-ligne') });
    console.log(`Archive : ${r.zip}\nVersion : ${r.version} (commit ${r.commit.slice(0, 12)})\nFichiers : ${r.files}\nSHA-256 : ${r.digest}`);
  } catch (error) { console.error(error.message); process.exit(1); }
}
