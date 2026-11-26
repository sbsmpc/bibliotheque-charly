'use strict';
// Liseuse Kindle branchée en USB (stockage de masse) : détection, inventaire en
// lecture seule et noms de fichiers compatibles FAT. Aucune écriture ici : la copie
// passe par file-safety.copyExclusive (jamais d'écrasement).
const fs = require('node:fs');
const path = require('node:path');

const FILESYSTEMS = ['vfat', 'exfat', 'fuseblk', 'msdos'];
const BOOK_FILES = /\.(mobi|azw3?|pdf|kfx)$/i;

// Les tests remplacent /proc/mounts par un fichier fictif ; jamais hors NODE_ENV=test.
function mountsText(env = process.env) {
  const file = env.NODE_ENV === 'test' && env.CHARLY_TEST_MOUNTS ? env.CHARLY_TEST_MOUNTS : '/proc/mounts';
  return fs.readFileSync(file, 'utf8');
}

const unescapeMount = value => value.replace(/\\([0-7]{3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));

// Points de montage plausibles : système de fichiers FAT/exFAT, sous un préfixe
// autorisé, nom contenant « kindle », dossier documents présent.
function detect(prefixes, text = mountsText()) {
  const devices = [];
  for (const line of String(text).split('\n')) {
    const parts = line.split(' ');
    if (parts.length < 4) continue;
    const mount = unescapeMount(parts[1]);
    const prefix = prefixes.find(p => mount.startsWith(p));
    if (!prefix || !FILESYSTEMS.includes(parts[2])) continue;
    const name = path.basename(mount);
    if (!/kindle/i.test(name)) continue;
    try {
      const real = fs.realpathSync(mount);
      const realPrefix = fs.realpathSync(prefix);
      if (real !== realPrefix && !real.startsWith(realPrefix.endsWith(path.sep) ? realPrefix : realPrefix + path.sep)) continue;
      const documents = path.join(real, 'documents');
      if (!fs.lstatSync(documents).isDirectory()) continue; // ni lien, ni fichier
      devices.push({ mount: real, name, destination: documents, readOnly: /(^|,)ro(,|$)/.test(parts[3] || '') });
    } catch { /* absent ou démonté entre-temps */ }
  }
  return devices;
}

function normalize(value) {
  return String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/_[0-9a-f]{8}-[0-9a-f-]{27,}$/i, '')
    .replace(/\s*\(\d+\)\s*$/, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

// Inventaire en lecture seule : ignore fichiers cachés, liens, dossiers .sdr (notes
// et positions de lecture du Kindle) ; profondeur et nombre de fichiers bornés.
function inventory(device, { confined, maxFiles = 15000, maxDepth = 5 } = {}) {
  const docs = confined(device.mount, device.destination);
  const stack = [{ dir: docs, depth: 0 }];
  const files = [];
  while (stack.length && files.length < maxFiles) {
    const { dir, depth } = stack.pop();
    confined(docs, dir);
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || ent.isSymbolicLink()) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) { if (depth < maxDepth && !/\.sdr$/i.test(ent.name)) stack.push({ dir: full, depth: depth + 1 }); continue; }
      if (!ent.isFile() || !BOOK_FILES.test(ent.name)) continue;
      if (files.length >= maxFiles) break;
      const st = fs.statSync(full);
      files.push({ name: ent.name, format: path.extname(ent.name).slice(1).toUpperCase(), bytes: st.size,
        title: ent.name.replace(/\.[^.]+$/, '').replace(/_[0-9a-f]{8}-[0-9a-f-]{27,}$/i, '') });
    }
  }
  return files;
}

// Nom accepté par FAT32/exFAT : caractères interdits remplacés, pas de point ni
// d'espace final, noms réservés évités, 200 octets UTF-8 au plus (extension gardée).
function fatName(value, fallback = 'Sans titre') {
  let name = String(value || '').normalize('NFC').replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
  const ext = path.extname(name).slice(0, 6);
  let stem = ext ? name.slice(0, -ext.length) : name;
  stem = stem.replace(/[. ]+$/, '');
  while (Buffer.byteLength(stem + ext) > 200) stem = stem.slice(0, -1);
  stem = stem.replace(/[. ]+$/, '');
  if (!stem || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem)) stem = (stem ? stem + '_' : fallback);
  return stem + ext;
}

// Messages compréhensibles, sans chemin local.
function errorMessage(error) {
  switch (error && error.code) {
    case 'EEXIST': return 'Déjà présent';
    case 'ENOSPC': return 'Espace libre insuffisant';
    case 'EROFS': case 'EACCES': case 'EPERM': return 'Liseuse en lecture seule ou protégée';
    case 'ENOENT': return 'Fichier introuvable dans la bibliothèque';
    case 'EIO': case 'ENODEV': case 'ENXIO': return 'Liseuse débranchée pendant la copie';
    default:
      if (/^(Espace libre insuffisant|Lien symbolique interdit|Chemin non autorisé|Fichier non autorisé|Copie incomplète)$/.test(error?.message || '')) return error.message;
      return 'Copie impossible';
  }
}

module.exports = { detect, normalize, inventory, fatName, errorMessage, mountsText, FILESYSTEMS };
