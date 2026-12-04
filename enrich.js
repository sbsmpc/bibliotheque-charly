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
const frenchIsbn = s => /^9782/.test(s) || /^97910/.test(s);

// Bibliothèque familiale francophone : un résumé n'est retenu que s'il est en français, et un ISBN
// que s'il est celui d'une édition française (retour du 04/12 : « Némésis » recevait le résumé
// anglais de « Nemesis » et un ISBN portugais). Mieux vaut rien.
const FR_WORDS = new Set('le la les des du un une et est dans pour qui que sur au aux il elle ne pas son sa ses mais avec par se ce cette leur'.split(' '));
const EN_WORDS = new Set('the and of to is in his her with that for on was he she it its from their this an by but'.split(' '));
function looksFrench(text) {
  let fr = 0, en = 0;
  for (const w of String(text || '').toLowerCase().split(/[^a-zàâçéèêëîïôûùüÿœæ]+/)) { if (FR_WORDS.has(w)) fr++; else if (EN_WORDS.has(w)) en++; }
  return fr >= 3 && fr > en * 2;
}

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
 * { summary?, isbn?, author?, sources: { champ: source } }.
 * state (partagé par toute une recherche) : { googleOff } passe à vrai quand Google Books refuse
 * (429/403, quota des requêtes anonymes souvent épuisé, retour du 04/12) ; la recherche continue
 * alors avec Open Library seule. Lève { quota: true } seulement si Open Library refuse aussi.
 */
async function lookup(book, fetchJson, want, state = {}) {
  const out = { sources: {}, trace: [] };   // trace : pourquoi rien n'a été retenu, affiché à l'administrateur
  if (!want.summary && !want.isbn && !want.author) return out;
  const isbn = normalizeIsbn(book.isbn);
  const google = async q => {
    if (state.googleOff) return [];
    let r;
    // Google injoignable pour ce livre : on passe à Open Library au lieu d'abandonner le livre.
    try { r = await fetchJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=20&printType=books`); }
    catch (e) { out.trace.push(`Google Books injoignable (${e.message}${e.cause ? ' : ' + (e.cause.code || e.cause.message || e.cause) : ''})`); return []; }
    if (r.status === 429 || r.status === 403) { state.googleOff = true; out.trace.push(`Google Books : refus ${r.status} (quota)`); return []; }
    if (!r.ok) out.trace.push(`Google Books : erreur ${r.status}`);
    return r.ok && Array.isArray(r.data?.items) ? r.data.items.map(it => it.volumeInfo || {}) : [];
  };
  const openLibrary = async url => {
    const r = await fetchJson(url);
    if (r.status === 429 || r.status === 403) throw Object.assign(new Error('Google Books et Open Library refusent les requêtes pour le moment (quota atteint).'), { quota: true });
    return r;
  };
  const olText = d => cleanText(typeof d?.description === 'string' ? d.description : d?.description?.value);
  const firstAuthor = () => String(book.author).split(/[&,;]/)[0].trim();
  const known = !authorMissing(book.author);
  // Une fiche « correspond » si le titre correspond et, quand l'auteur du livre est connu, l'auteur aussi.
  const matches = v => titleMatches(v.title, book) && (!known || authorMatches(v.authors, book));
  const takeSummary = (vols, source) => {
    if (!want.summary || out.summary) return;
    for (const v of vols) {
      const text = cleanText(v.description);
      if (text.length >= MIN_LENGTH && known && matches(v) && looksFrench(text)) { out.summary = text; out.sources.summary = source; return; }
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
    if (!state.googleOff && !out.trace.some(t => t.startsWith('Google Books injoignable'))) out.trace.push(`Google Books : ${byTitle.length} fiche(s) pour « ${ownTitle(book)} », ${byTitle.filter(matches).length} qui correspond(ent)`);
    takeSummary(byTitle, 'Google Books');
    if (want.isbn) {
      const good = byTitle.filter(matches).map(v => ({ isbn: isbnFromVolume(v), fr: v.language === 'fr' })).filter(c => c.isbn && (c.fr || frenchIsbn(c.isbn)));
      const best = good.find(c => c.fr && frenchIsbn(c.isbn)) || good[0];
      if (best) { out.isbn = best.isbn; out.sources.isbn = 'Google Books'; }
    }
    if (want.author) {
      const exact = byTitle.filter(v => fold(v.title) === fold(ownTitle(book)) || fold(v.title) === fold(book.title));
      const names = new Set(exact.map(v => (v.authors || []).join(' & ').trim()).filter(Boolean));
      if (names.size === 1) { out.author = [...names][0]; out.sources.author = 'Google Books'; }
    }
  }
  // 3. Open Library : ce qui manque encore (tout, si Google Books refuse).
  if (want.summary && !out.summary && isbn && known) {
    const r = await openLibrary(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&jscmd=details&format=json`);
    const d = r.ok ? r.data?.[`ISBN:${isbn}`]?.details : null;
    const desc = olText(d);
    if (desc.length >= MIN_LENGTH && titleMatches(d.title, book) && looksFrench(desc)) { out.summary = desc; out.sources.summary = 'Open Library'; }
  }
  const needOl = (want.isbn && !out.isbn) || (want.author && !out.author) || (want.summary && !out.summary && known);
  if (needOl) {
    // Recherche générale (titre + auteur) avec les éditions : Open Library range un livre traduit sous
    // le titre original de l'œuvre (« Foundation ») ; l'édition française (« Fondation ») est dans
    // editions.docs (retour du 04/12, Asimov).
    // Apostrophes et traits d'union gênent la recherche d'Open Library (« La fin de l'éternité » : 0 fiche).
    const q = (ownTitle(book) + (known ? ' ' + firstAuthor() : '')).replace(/['’‘`\-–—]+/g, ' ').replace(/\s+/g, ' ').trim();
    const r = await openLibrary(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=key,title,author_name,isbn,language,editions,editions.title,editions.isbn,editions.language&limit=20`);
    const docs = r.ok && Array.isArray(r.data?.docs) ? r.data.docs : [];
    const byAuthor = d => !known || authorMatches(d.author_name, book);
    const editionsOf = d => Array.isArray(d.editions?.docs) ? d.editions.docs : [];
    // Correspondance au niveau de l'œuvre (même langue que le livre) ou d'une de ses éditions.
    const workHits = docs.filter(d => byAuthor(d) && titleMatches(d.title, book));
    const editionHits = docs.filter(byAuthor).flatMap(d => editionsOf(d).filter(e => titleMatches(e.title, book)).map(e => ({ ...e, work: d })));
    out.trace.push(r.ok ? `Open Library : ${docs.length} fiche(s) pour « ${q} », ${workHits.length} œuvre(s) et ${editionHits.length} édition(s) qui correspondent`
      + (docs.length && !workHits.length && !editionHits.length ? ` (ex. « ${docs[0].title} » de ${(docs[0].author_name || ['?']).join(', ')})` : '') : `Open Library : erreur ${r.status}`);
    if (want.isbn && !out.isbn && known) {
      const isbns = list => (list || []).map(normalizeIsbn).filter(validIsbn).map(toIsbn13);
      // Édition française : langue « fre » indiquée, sinon préfixe français de l'ISBN.
      const fromEdition = e => (e.language || []).includes('fre') ? isbns(e.isbn) : isbns(e.isbn).filter(frenchIsbn);
      const list = [...editionHits.map(fromEdition), ...workHits.map(d => isbns(d.isbn).filter(frenchIsbn))].find(l => l.length);
      const pick = list && (list.find(frenchIsbn) || list[0]);
      if (pick) { out.isbn = pick; out.sources.isbn = 'Open Library'; }
      else if (editionHits.length || workHits.length) out.trace.push('aucune édition française avec ISBN');
    }
    if (want.author && !out.author) {
      const exact = t => fold(t) === fold(ownTitle(book)) || fold(t) === fold(book.title);
      const hits = docs.filter(d => exact(d.title) || editionsOf(d).some(e => exact(e.title)));
      const names = new Set(hits.map(d => (d.author_name || []).join(' & ').trim()).filter(Boolean));
      if (names.size === 1) { out.author = [...names][0]; out.sources.author = 'Open Library'; }
    }
    // Résumé de l'œuvre : seulement si c'est le titre de l'œuvre qui correspond. Trouvée par le titre
    // d'une traduction, sa description est souvent dans la langue d'origine.
    const work = workHits[0];
    if (want.summary && !out.summary && known && work?.key && /^\/works\/OL\d+W$/.test(work.key)) {
      const w = await openLibrary(`https://openlibrary.org${work.key}.json`);
      const desc = w.ok ? olText(w.data) : '';
      if (desc.length >= MIN_LENGTH && looksFrench(desc)) { out.summary = desc; out.sources.summary = 'Open Library'; }
      else if (desc.length >= MIN_LENGTH) out.trace.push('résumé trouvé mais pas en français');
    }
  }
  return out;
}

module.exports = { lookup, looksFrench, wantedFields, authorMissing, normalizeIsbn, validIsbn, toIsbn13 };
