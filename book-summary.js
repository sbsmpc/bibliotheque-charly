'use strict';
// Résumé d'un livre lu dans son fichier (9.2) : description du metadata.opf de Calibre, ou de l'OPF
// contenu dans un EPUB. En Node seul (plus de Python), avec les mêmes limites qu'avant :
// OPF ≤ 4 Mo, EPUB ≤ 15 000 fichiers, container.xml ≤ 256 Ko, résumé ≤ 30 000 caractères.
// Le fichier est lu par son descripteur, déjà ouvert et vérifié par file-safety.openRegular.
const fs = require('node:fs');
const zlib = require('node:zlib');

const MAX_OPF = 4_000_000, MAX_CONTAINER = 256_000, MAX_ENTRIES = 15_000, MAX_TEXT = 30_000;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function unescape(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}
const squash = s => s.split(/\s+/).filter(Boolean).join(' ');

/** Description d'un document OPF (dc:description, ou comments), en texte brut. */
function description(xml) {
  const text = String(xml);
  for (const m of text.matchAll(/<((?:[\w.-]+:)?(?:description|comments))\b[^>]*?(\/)?>/gi)) {
    if (m[2]) continue;
    const end = text.indexOf(`</${m[1]}`, m.index + m[0].length);
    if (end < 0) continue;
    let inner = text.slice(m.index + m[0].length, end);
    // Comme avant : texte de l'élément (balises XML retirées, entités XML décodées), puis HTML décodé
    // une seconde fois et ses balises retirées.
    inner = inner.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ' ');
    inner = unescape(unescape(inner)).replace(/<[^>]*>/g, ' ');
    const result = squash(inner);
    if (result) return result.slice(0, MAX_TEXT);
  }
  return '';
}

function readAt(fd, position, length) {
  const buf = Buffer.alloc(length);
  let n = 0;
  while (n < length) { const r = fs.readSync(fd, buf, n, length - n, position + n); if (!r) break; n += r; }
  return buf.subarray(0, n);
}

/** Entrées d'une archive ZIP (répertoire central) : nom → { method, compressed, size, offset }. */
function zipEntries(fd, size) {
  const tail = readAt(fd, Math.max(0, size - 65_557), Math.min(size, 65_557));
  const at = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (at < 0) throw Error('EPUB illisible (fin de l’archive introuvable)');
  const count = tail.readUInt16LE(at + 10), cdSize = tail.readUInt32LE(at + 12), cdOffset = tail.readUInt32LE(at + 16);
  if (count > MAX_ENTRIES) throw Error('EPUB trop volumineux en nombre de fichiers');
  if (cdOffset + cdSize > size) throw Error('EPUB illisible');
  const cd = readAt(fd, cdOffset, cdSize);
  const entries = new Map();
  for (let p = 0, i = 0; i < count && p + 46 <= cd.length; i++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) throw Error('EPUB illisible (répertoire)');
    const nameLen = cd.readUInt16LE(p + 28), extraLen = cd.readUInt16LE(p + 30), commentLen = cd.readUInt16LE(p + 32);
    const name = cd.toString('utf8', p + 46, p + 46 + nameLen);
    entries.set(name, { method: cd.readUInt16LE(p + 10), compressed: cd.readUInt32LE(p + 20), size: cd.readUInt32LE(p + 24), offset: cd.readUInt32LE(p + 42) });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}
function zipRead(fd, size, entry, max) {
  if (entry.size > max) throw Error('Fichier trop volumineux dans l’EPUB');
  const head = readAt(fd, entry.offset, 30);
  if (head.length < 30 || head.readUInt32LE(0) !== 0x04034b50) throw Error('EPUB illisible (entrée)');
  const start = entry.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
  if (start + entry.compressed > size) throw Error('EPUB illisible');
  const data = readAt(fd, start, entry.compressed);
  if (entry.method === 0) return data.subarray(0, max);
  if (entry.method === 8) return zlib.inflateRawSync(data, { maxOutputLength: max + 1 });
  throw Error('Compression EPUB non prise en charge');
}

/** Résumé lu dans un fichier .opf ou .epub ouvert (descripteur et taille). */
function summaryFromFile(fd, size, ext) {
  ext = String(ext).toLowerCase();
  if (ext === '.opf') return description(readAt(fd, 0, Math.min(size, MAX_OPF + 1)).toString('utf8'));
  if (ext !== '.epub') return '';
  const entries = zipEntries(fd, size);
  const container = entries.get('META-INF/container.xml');
  if (!container) return '';
  if (container.size > MAX_CONTAINER) throw Error('Conteneur EPUB trop volumineux');
  const rootfile = /<(?:[\w.-]+:)?rootfile\b[^>]*\bfull-path\s*=\s*("([^"]*)"|'([^']*)')/i.exec(zipRead(fd, size, container, MAX_CONTAINER).toString('utf8'));
  const opf = rootfile && unescape(rootfile[2] ?? rootfile[3]);
  const entry = opf && entries.get(opf);
  return entry ? description(zipRead(fd, size, entry, MAX_OPF).toString('utf8')) : '';
}

module.exports = { summaryFromFile, description, zipEntries };
