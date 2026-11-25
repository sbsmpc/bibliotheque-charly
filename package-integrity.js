'use strict';
// Intégrité d'un paquet de distribution : fichier SHA256SUMS (format « empreinte  chemin », un fichier par ligne).
// Tout fichier du paquet doit y figurer avec la bonne empreinte, et tout fichier listé doit exister.
// Comme pour les sauvegardes, cela détecte un paquet incomplet ou altéré, pas un paquet forgé avec sa propre liste :
// l'empreinte de l'archive publiée doit être comparée à celle annoncée sur la page de publication.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SUMS = 'SHA256SUMS';
// Jamais distribués : dépendances installées, historique Git, données, réglages personnels, caches.
const EXCLUDED_DIRS = new Set(['node_modules', '.git', 'data', 'sauvegardes', 'coverage', '.cache', 'test-results', 'playwright-report']);
const EXCLUDED_FILES = new Set([SUMS, '.env', 'operator.hash', '.charly-mise-a-jour.json']);

function packageFiles(root, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isSymbolicLink()) throw Error(`Lien symbolique interdit dans le paquet : ${r}`);
    if (e.isDirectory()) { if (!EXCLUDED_DIRS.has(e.name)) out.push(...packageFiles(root, r)); }
    else if (e.isFile()) { if (!(rel === '' && EXCLUDED_FILES.has(e.name)) && !/\.sqlite(-wal|-shm)?$/.test(e.name)) out.push(r); }
    else throw Error(`Fichier spécial interdit dans le paquet : ${r}`);
  }
  return out.sort();
}

const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function writeChecksums(root) {
  const lines = packageFiles(root).map(f => `${digest(path.join(root, ...f.split('/')))}  ${f}`);
  fs.writeFileSync(path.join(root, SUMS), lines.join('\n') + '\n');
  return lines.length;
}

/** @returns {{ok:boolean, problems:string[], files:string[]}} */
function verifyChecksums(root) {
  const file = path.join(root, SUMS);
  if (!fs.existsSync(file)) return { ok: false, problems: [`${SUMS} absent : le paquet ne peut pas être vérifié`], files: [] };
  const listed = new Map();
  const problems = [];
  for (const [i, line] of fs.readFileSync(file, 'utf8').split('\n').entries()) {
    if (!line.trim()) continue;
    const m = /^([a-f0-9]{64}) {2}(.+)$/.exec(line);
    if (!m || m[2].split('/').some(p => p === '..' || p === '') || path.isAbsolute(m[2])) { problems.push(`ligne ${i + 1} de ${SUMS} invalide`); continue; }
    listed.set(m[2], m[1]);
  }
  let present;
  try { present = packageFiles(root); } catch (error) { return { ok: false, problems: [error.message], files: [] }; }
  for (const f of present) if (!listed.has(f)) problems.push(`fichier non prévu : ${f}`);
  for (const [f, sum] of listed) {
    const full = path.join(root, ...f.split('/'));
    if (!fs.existsSync(full)) problems.push(`fichier manquant : ${f}`);
    else if (digest(full) !== sum) problems.push(`fichier modifié : ${f}`);
  }
  return { ok: !problems.length, problems, files: [...listed.keys()] };
}

module.exports = { writeChecksums, verifyChecksums, packageFiles, SUMS };
if (require.main === module) {
  const root = process.argv[2] || '.';
  console.log(`${writeChecksums(root)} fichiers listés dans ${path.join(root, SUMS)}`);
}
