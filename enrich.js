'use strict';
/* Compléter depuis Internet (9.2), retour du 04/12/2026 : « compléter les résumés, ISBN, auteur…
   en s'appuyant sur des données publiques ».

   Pour un livre, cherche ce qui manque parmi : résumé, ISBN, auteur. Sources publiques, dans cet
   ordre : Google Books (par ISBN, puis par titre et auteur), puis Open Library. Seules les
   données nécessaires à la recherche (ISBN, titre, auteur) sont envoyées, aux services déclarés
   dans docs/SERVICES-EXTERNES.md.

   Règle d'or : mieux vaut ne rien remplir que remplir faux.
     - Résumé : titre ET auteur correspondent (règles de summaries.js).
     - ISBN   : seulement si le livre n'en a pas ; titre ET auteur du livre correspondent (un livre
                sans auteur n'obtient pas d'ISBN). Une édition française est préférée.
     - Auteur : seulement si l'auteur est absent ou « Inconnu » ; titre identique (accents et
                casse ignorés) et toutes les fiches trouvées d'accord sur le même auteur. */

const { cleanText, ownTitle, titleMatches, authorMatches, MIN_LENGTH } = require('./summaries');

const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const UNKNOWN_AUTHOR = /^(inconnu|inconnue|unknown|anonyme|auteur inconnu|n\/a|-)$/i;
const authorMissing = a => !String(a || '').trim() || UNKNOWN_AUTHOR.test(String(a).trim());

function normalizeIsbn(v) { return String(v || '').replace(/^urn:isbn:/i, '').replace(/[^0-9Xx]/g, '').toUpperCase(); }
function validIsbn(v) {
  const s = normalizeIsbn(v);
  if (/^\d{13}$/.test(s)) {
    const sum = [...s].reduce((t, c, i) => t + Number(c) * (i % 2 ? 3 : 1), 0);
    return sum % 10 === 0;
  }
  if (/^\d{9}[\dX]$/.test(s)) {
    const sum = [...s].reduce((t, c, i) => t + (c === 'X' ? 10 : Number(c)) * (10 - i), 0);
    return sum % 11 === 0;
  }
  return false;
}
// ISBN-10 → ISBN-13 (préfixe 978), pour écrire toujours la forme moderne.
function toIsbn13(v) {
  const s = normalizeIsbn(v);
  if (s.length === 13) return s;
  const core = '978' + s.slice(0, 9);
  const sum = [...core].reduce((t, c, i) => t + Number(c) * (i % 2 ? 3 : 1), 0);
  return core + ((10 - sum % 10) % 10);
}
const frenchIsbn = s => /^978(2|10)/.test(s) || /^979(10)/.test(s);

/** Champs que l'on peut chercher pour ce livre. */
function wantedFields(book, fields, { hasSummary = false } = {}) {
  const f = new Set(fields);
  return {
    summary: f.has('summary') && !hasSummary,
    isbn: f.has('isbn') && !normalizeIsbn(book.isbn) && !authorMissing(book.author),
    author: f.has('author') && authorMissing(book.author)
  };
}

function isbnFromVolume(v) {
  const ids = (v.industryIdentifiers || []).map(i => normalizeIsbn(i.identifier)).filter(validIsbn).map(toIsbn13);
  return ids[0] || '';
}

/**
 * fetchJson(url) → { ok, status, data } (external-net). Renvoie
 * { summary?, isbn?, author?, sources: { champ: source } } ; lève { quota: true } si un service refuse (429/403).
 */
async function lookup(book, fetchJson, want) {
  const out = { sources: {} };
  if (!want.summary && !want.isbn && !want.author) return out;
  const isbn = normalizeIsbn(book.isbn);
  const google = async q => {
    const r = await fetchJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=20&printType=books`);
    if (r.status === 429 || r.status === 403) throw Object.assign(new Error('Google Books refuse les requêtes pour le moment (quota atteint).'), { quota: true });
    return r.ok && Array.isArray(r.data?.items) ? r.data.items.map(it => it.volumeInfo || {}) : [];
  };
  const known = !authorMissing(book.author);
  // Une fiche « correspond » si le titre correspond et, quand l'auteur du livre est connu, l'auteur aussi.
  const matches = v => titleMatches(v.title, book) && (!known || authorMatches(v.authors, book));
  const takeSummary = (vols, source) => {
    if (!want.summary || out.summary) return;
    for (const v of vols) {
      const text = cleanText(v.description);
      if (text.length >= MIN_LENGTH && known && matches(v)) { out.summary = text; out.sources.summary = source; return; }
    }
  };

  // 1. Google Books par ISBN (le livre en a déjà un : seul le résumé peut manquer, ou l'auteur).
  if (isbn) {
    const vols = await google('isbn:' + isbn);
    takeSummary(vols, 'Google Books (ISBN)');
  }
  // 2. Google Books par titre (et auteur s'il est connu).
  let byTitle = [];
  if ((want.summary && !out.summary) || want.isbn || want.author) {
    const q = `intitle:${ownTitle(book)}` + (known ? ` inauthor:${String(book.author).split(/[&,;]/)[0].trim()}` : '');
    byTitle = await google(q);
    takeSummary(byTitle, 'Google Books');
    if (want.isbn) {
      const good = byTitle.filter(matches).map(v => ({ isbn: isbnFromVolume(v), fr: v.language === 'fr' })).filter(c => c.isbn);
      const best = good.find(c => c.fr && frenchIsbn(c.isbn)) || good.find(c => c.fr) || good[0];
      if (best) { out.isbn = best.isbn; out.sources.isbn = 'Google Books'; }
    }
    if (want.author) {
      const exact = byTitle.filter(v => fold(v.title) === fold(ownTitle(book)) || fold(v.title) === fold(book.title));
      const names = new Set(exact.map(v => (v.authors || []).join(' & ').trim()).filter(Boolean));
      if (names.size === 1) { out.author = [...names][0]; out.sources.author = 'Google Books'; }
    }
  }
  // 3. Open Library : résumé par ISBN, ou ISBN par titre et auteur.
  if (want.summary && !out.summary && isbn && known) {
    const r = await fetchJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&jscmd=details&format=json`);
    const d = r.ok ? r.data?.[`ISBN:${isbn}`]?.details : null;
    const desc = cleanText(typeof d?.description === 'string' ? d.description : d?.description?.value);
    if (desc.length >= MIN_LENGTH && titleMatches(d.title, book)) { out.summary = desc; out.sources.summary = 'Open Library'; }
  }
  if (want.isbn && !out.isbn) {
    const r = await fetchJson(`https://openlibrary.org/search.json?title=${encodeURIComponent(ownTitle(book))}&author=${encodeURIComponent(String(book.author).split(/[&,;]/)[0].trim())}&fields=title,author_name,isbn,language&limit=10`);
    if (r.status === 429) throw Object.assign(new Error('Open Library refuse les requêtes pour le moment.'), { quota: true });
    const docs = r.ok && Array.isArray(r.data?.docs) ? r.data.docs : [];
    for (const d of docs) {
      if (!titleMatches(d.title, book) || !authorMatches(d.author_name, book)) continue;
      const list = (d.isbn || []).map(normalizeIsbn).filter(validIsbn).map(toIsbn13);
      const pick = list.find(frenchIsbn) || list[0];
      if (pick) { out.isbn = pick; out.sources.isbn = 'Open Library'; break; }
    }
  }
  return out;
}

module.exports = { lookup, wantedFields, authorMissing, normalizeIsbn, validIsbn, toIsbn13 };
