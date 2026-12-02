/* Charly — fonctions du catalogue sans effet de bord (9.1, découpage de charly-app.js).
   Chargé avant charly-app.js dans le navigateur (window.CharlyCore) et testé directement par Node
   (tests/charly-core.test.js). Aucune dépendance au DOM ni à l'état de la page. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CharlyCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Libellés par défaut ; remplacés par ceux de la configuration (âges, genre unique) quand ils existent.
  const CATEGORY_LABELS = { enfants: 'Enfants', ado: 'Ado', adultes: 'Adultes', 'tout public': 'Tout public' };
  const TYPE_LABELS = { livre: 'Livre', bd: 'BD' };

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;').replaceAll("'", '&#039;');
  }

  // Clé de regroupement d'une série : sans accents, espaces ni majuscules.
  function seriesKey(name) {
    return String(name || '').trim().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').toLocaleLowerCase('fr');
  }
  // Les anciens imports Calibre n'ont pas toujours le champ série : on ne le déduit du titre que
  // lorsqu'un numéro de volume explicite est présent.
  function inferredSeries(book) {
    const title = String(book.title || '').trim();
    const numbered = title.match(/^(.{3,80}?)\s+(?:[-–:]\s*)?(?:tome\s*)?(\d{1,3})(?=\s*(?:[-–:.«]|$|[A-ZÀÂÄÇÉÈÊËÎÏÔÖÙÛÜ]))/i);
    if (!numbered) return '';
    const prefix = numbered[1].trim().replace(/[-–:]$/, '').trim();
    if (!prefix || /^(?:livre|tome|volume)$/i.test(prefix)) return '';
    return prefix;
  }
  function bookSeries(book) {
    const explicit = String(book.series || '').trim();
    const inferred = inferredSeries(book);
    if (!explicit) return inferred;
    // Ex. « Arsène Lupin 02 Contre Herlock Sholmes » et « Arsène Lupin ».
    if (inferred && seriesKey(explicit).startsWith(seriesKey(inferred))) return inferred;
    return explicit;
  }

  /**
   * Cartes à afficher pour un lot de livres : une seule carte par série (la première rencontrée),
   * en tenant compte des séries déjà affichées par les lots précédents (`seen`, modifié).
   */
  function cardsFor(books, seen) {
    const out = [];
    for (const book of books) {
      const name = bookSeries(book), key = seriesKey(name);
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      out.push({ book, collapsedSeriesCard: Boolean(key), seriesName: name });
    }
    return out;
  }

  /** Ligne d'informations d'une carte (déjà échappée). labels : { age, genre } facultatifs. */
  function metaLine(book, labels = {}) {
    const age = labels.age || {}, genre = labels.genre || {};
    const bits = [];
    if (book.author) bits.push(book.author);
    if (book.category) bits.push(age[book.category] || CATEGORY_LABELS[book.category] || book.category);
    if (book.type === 'bd' && book.bd_style && book.bd_style !== 'autre') bits.push(genre[book.bd_style] || book.bd_style);
    if (book.series) bits.push(book.series_index ? `${book.series} #${book.series_index}` : book.series);
    return bits.map(escapeHtml).join(' · ');
  }

  /**
   * Paramètres de la requête du catalogue. f : valeurs des filtres ; ctx : { profile, limit, offset,
   * admin, readerType }. Un lecteur (non administrateur) est toujours restreint à son type.
   */
  function catalogueQuery(f, ctx) {
    const p = new URLSearchParams();
    p.set('profile', ctx.profile);
    p.set('limit', String(ctx.limit));
    p.set('offset', String(ctx.offset || 0));
    const set = (k, v) => { if (v) p.set(k, v); };
    set('q', String(f.q || '').trim());
    set('type', f.type);
    set('bdStyle', f.genre);
    set('theme', f.theme);
    set('category', f.category);
    set('readFilter', f.read);
    set('fileFormat', f.format);
    set('duplicates', f.duplicates);
    set('sort', f.sort);
    if (!ctx.admin) p.set('type', ctx.readerType);
    if (ctx.admin && f.showHidden) p.set('showHidden', '1');
    return p.toString();
  }

  return { CATEGORY_LABELS, TYPE_LABELS, escapeHtml, seriesKey, inferredSeries, bookSeries, cardsFor, metaLine, catalogueQuery };
});
