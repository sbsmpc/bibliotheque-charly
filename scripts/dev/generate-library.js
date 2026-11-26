#!/usr/bin/env node
'use strict';
// Générateur de bibliothèques synthétiques reproductibles (lot B1.11 / 3b).
// Produit une bibliothèque Calibre (dossiers Auteur/Titre (id)/, fichiers, metadata.opf, cover.jpg, metadata.db)
// et une vidéothèque (Films, Séries, Dessins Animés, Documentaires), lues par le VRAI code d'indexation de Charly.
// Aucune donnée réelle : noms et titres sont fabriqués à partir de listes, avec une graine fixe.
//
// Usage : node scripts/dev/generate-library.js --livres 7000 --videos 2000 --sortie <dossier> [--graine 42]
// Écrit aussi <sortie>/attendu.json : ce qu'une indexation correcte doit trouver (utilisé par les tests).
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function rng(seed) { // mulberry32 : rapide, déterministe
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

const FIRST = ['Élodie', 'Jean-Noël', 'Zoé', 'Anaïs', 'Gaëtan', 'Hélène', 'François', 'Maëlle', 'Noé', 'Chloé', 'Loïc', 'Inès', 'Yann', 'Bérénice', 'Joël', 'Agnès', 'Søren', 'Łucja', 'Niamh', 'Kenji'];
const LAST = ['Dupré', "d'Arcy", 'Lefèvre', "O'Connell", 'Müller', 'Bénard', 'Côté', 'Nguyễn', 'García', 'Šimić', 'Leroy', 'Mercier', 'Rousseau', 'Faure', 'André', 'Chevalier'];
const WORDS = ['jardin', 'ombre', 'étoile', 'rivière', 'secret', 'voyage', 'forêt', 'lumière', 'mémoire', 'île', 'château', 'été', 'hiver', 'dragon', 'cœur', 'phare', 'tempête', 'miroir', 'renard', 'horloge'];
const BD_STYLES_HINT = ['aventure', 'humour', 'fantastique', 'policier', 'science-fiction', 'manga'];
const COVER = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Comme Calibre : caractères interdits remplacés, longueur bornée.
const fsName = s => s.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 100);

function isbn13(r) {
  const d = [9, 7, 8, ...Array.from({ length: 9 }, () => Math.floor(r() * 10))];
  const sum = d.reduce((s, x, i) => s + x * (i % 2 ? 3 : 1), 0);
  return d.join('') + ((10 - sum % 10) % 10);
}

function generate({ livres = 1000, videos = 200, sortie, graine = 42 }) {
  const r = rng(graine);
  const pick = list => list[Math.floor(r() * list.length)];
  const calibre = path.join(sortie, 'Calibre Library'), videoRoot = path.join(sortie, 'Vidéos');
  if (fs.existsSync(calibre) || fs.existsSync(videoRoot)) throw Error(`« ${sortie} » contient déjà une bibliothèque : choisissez un dossier neuf.`);
  fs.mkdirSync(calibre, { recursive: true });
  const meta = new DatabaseSync(path.join(calibre, 'metadata.db'));
  meta.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE books(id INTEGER PRIMARY KEY, title TEXT, sort TEXT, timestamp TEXT, path TEXT NOT NULL, has_cover INTEGER DEFAULT 0);
    CREATE TABLE identifiers(id INTEGER PRIMARY KEY, book INTEGER NOT NULL, type TEXT NOT NULL, val TEXT NOT NULL);`);
  const insBook = meta.prepare('INSERT INTO books(id,title,sort,timestamp,path,has_cover) VALUES(?,?,?,?,?,?)');
  const insId = meta.prepare("INSERT INTO identifiers(book,type,val) VALUES(?,'isbn',?)");
  const authorCount = Math.max(5, Math.round(livres / 6));
  const authors = Array.from({ length: authorCount }, (_, i) => {
    if (i % 50 === 7) return `${pick(FIRST)} ${pick(LAST)} & ${pick(FIRST)} ${pick(LAST)}`; // auteurs multiples
    if (i % 97 === 3) return `${pick(FIRST)} ${pick(FIRST)} ${pick(LAST)}-${pick(LAST)} de la ${cap(pick(WORDS))}-sur-${cap(pick(WORDS))}`; // nom très long
    return `${pick(FIRST)} ${pick(LAST)} ${i}`;
  });
  const expected = { books: 0, bd: 0, livres: 0, series: new Set(), decimalVolumes: 0, isbn: 0, covers: 0, authors: new Set(), multiAuthor: 0, videos: { total: 0, film: 0, serie: 0, 'dessin-anime': 0, documentaire: 0, episodes: 0 } };
  meta.exec('BEGIN');
  let id = 0;
  while (id < livres) {
    const author = authors[Math.floor(r() * authors.length)];
    const inSeries = r() < 0.35;
    const seriesName = inSeries ? `${cap(pick(WORDS))} et ${pick(WORDS)} — ${pick(LAST)}` : '';
    const volumes = inSeries ? 1 + Math.floor(r() * 12) : 1;
    const kind = r();
    const type = kind < 0.6 ? 'epub' : kind < 0.9 ? 'cbz' : 'pdf';
    for (let v = 1; v <= volumes && id < livres; v++) {
      id++;
      const decimal = inSeries && r() < 0.05;
      const index = decimal ? `${v}.5` : String(v);
      const title = inSeries ? `${seriesName} ${index}` : `${cap(pick(WORDS))} de l'${pick(WORDS)} ${id}`;
      const rel = path.join(fsName(author), `${fsName(title)} (${id})`);
      const dir = path.join(calibre, rel);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${fsName(title)} - ${fsName(author)}.${type}`), `contenu fictif ${id}`);
      const isbn = r() < 0.4 ? isbn13(r) : '';
      fs.writeFileSync(path.join(dir, 'metadata.opf'), `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
<dc:title>${xml(title)}</dc:title><dc:creator opf:role="aut">${xml(author)}</dc:creator>
${isbn ? `<dc:identifier opf:scheme="ISBN">${isbn}</dc:identifier>` : ''}<dc:description>Résumé fictif du livre ${id} : ${pick(WORDS)}, ${pick(WORDS)} et ${pick(WORDS)}.</dc:description>
${inSeries ? `<meta name="calibre:series" content="${xml(seriesName)}"/><meta name="calibre:series_index" content="${index}"/>` : ''}
</metadata></package>`);
      const cover = r() < 0.2;
      if (cover) fs.writeFileSync(path.join(dir, 'cover.jpg'), COVER);
      insBook.run(id, title, title, new Date(Date.UTC(2015, 0, 1) + id * 3600_000).toISOString(), rel.split(path.sep).join('/'), Number(cover));
      if (isbn) insId.run(id, isbn);
      expected.books++; expected[type === 'epub' ? 'livres' : 'bd']++;
      if (inSeries) expected.series.add(seriesName);
      if (decimal) expected.decimalVolumes++;
      if (isbn) expected.isbn++;
      if (cover) expected.covers++;
      expected.authors.add(author);
      if (author.includes(' & ')) expected.multiAuthor++;
    }
  }
  meta.exec('COMMIT'); meta.close();
  // Vidéothèque.
  const TYPES = { Films: 'film', 'Séries': 'serie', 'Dessins Animés': 'dessin-anime', Documentaires: 'documentaire' };
  const CATS = ['Aventure', 'Comédie', 'Nature', 'Histoire', 'Science-fiction', 'Famille'];
  let made = 0;
  while (made < videos) {
    const w = r(), folder = w < 0.45 ? 'Films' : w < 0.7 ? 'Séries' : w < 0.88 ? 'Dessins Animés' : 'Documentaires', type = TYPES[folder], cat = pick(CATS);
    if (type === 'serie' || (type === 'dessin-anime' && r() < 0.5)) {
      const show = `${cap(pick(WORDS))} ${pick(LAST)}`.replace(/'/g, ' ');
      const seasons = 1 + Math.floor(r() * 2);
      for (let s = 1; s <= seasons && made < videos; s++) for (let e = 1; e <= 4 && made < videos; e++) {
        const dir = path.join(videoRoot, folder, cat, show, `Saison ${s}`);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${show} S${String(s).padStart(2, '0')}E${String(e).padStart(2, '0')} - ${cap(pick(WORDS))}.mkv`), '');
        made++; expected.videos[type]++; expected.videos.episodes++;
      }
    } else {
      const dir = path.join(videoRoot, folder, cat);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${cap(pick(WORDS))} de l'${pick(WORDS)} ${made}.mp4`), '');
      made++; expected.videos[type]++;
    }
  }
  expected.videos.total = made;
  const out = { graine, calibreRoot: calibre, videoRoot, ...expected, series: expected.series.size, authors: expected.authors.size };
  fs.writeFileSync(path.join(sortie, 'attendu.json'), JSON.stringify(out, null, 2));
  return out;
}

module.exports = { generate };
if (require.main === module) {
  const v = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  if (!v('--sortie')) { console.error('Usage : generate-library.js --livres N --videos M --sortie <dossier neuf> [--graine 42]'); process.exit(2); }
  const t0 = Date.now();
  const r = generate({ livres: Number(v('--livres') || 1000), videos: Number(v('--videos') || 200), sortie: path.resolve(v('--sortie')), graine: Number(v('--graine') || 42) });
  console.log(JSON.stringify({ ...r, secondes: (Date.now() - t0) / 1000 }, null, 1));
}
