'use strict';
/* Résumés automatiques (v9.1), retour du 27/11/2026 : « détecter si accès à Internet et proposer un
   remplissage auto du résumé, avec des options comme compléter tous les résumés de cet auteur ».

   Recherche d'un résumé pour un livre, dans cet ordre :
     1. Google Books par ISBN ;
     2. Google Books par titre et auteur (titre sans le préfixe « Série - 02 - ») ;
     3. Open Library par ISBN.
   Un résultat n'est retenu que si le titre et l'auteur correspondent : mieux vaut pas de résumé
   qu'un résumé d'un autre livre. Seules sont envoyées les données nécessaires à la recherche
   (ISBN, titre, auteur), aux services déclarés dans docs/SERVICES-EXTERNES.md. */

const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const MIN_LENGTH = 80, MAX_LENGTH = 6000;

function cleanText(html) {
  const text = String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return text.length > MAX_LENGTH ? text.slice(0, MAX_LENGTH).replace(/\s+\S*$/, '') + '…' : text;
}

// « Les Royaumes de Feu - 01 - La Prophétie » → « La Prophétie » ; sinon le titre tel quel.
function ownTitle(book) {
  // Numéro parasite en fin de titre, « Le robot qui revait (7630) », « Fondation (03) » (retour du 04/12).
  const t = String(book.title || '').trim().replace(/\s*\(\d+\)$/, '');
  const s = String(book.series || '').trim();
  if (s && t.toLowerCase().startsWith(s.toLowerCase())) {
    // Le préfixe n'est retiré que s'il est bien suivi de « - 02 - » (sinon : « Astérix » devant
    // « Astérix et Obélix - 02 - … » laissait « et Obélix - 02 - … »).
    const m = t.slice(s.length).match(/^\s*[-–—:]\s*\d+(?:[.,]\d+)?\s*[-–—:]?\s*(.*)$/);
    if (m && m[1].trim()) return m[1].trim();
  }
  // Titre complet « Série - 02 - Titre » dont le champ série diffère ou manque (retour du 04/12 :
  // « Astérix et Obélix - 02 - La Serpe d'or » cherché tel quel ne trouvait rien).
  const m = t.match(/^(.+?)\s+[-–—]\s+\d+(?:[.,]\d+)?\s+[-–—]\s+(.+)$/);
  if (m && m[2].trim()) return m[2].trim();
  return t;
}

// Titre identique (accents, casse et ponctuation ignorés). Seul le sous-titre de la fiche trouvée
// peut être ignoré (« Fondation : le cycle, tome 1 » ou « Fondation (édition poche) » pour
// « Fondation »). Un titre seulement CONTENU ne suffit plus (retour du 04/12 : « Fondation » prenait
// l'ISBN de « Prélude à Fondation »).
function titleMatches(candidate, book) {
  const raw = String(candidate || '');
  const forms = new Set([fold(raw), fold(raw.split(/\s*[:(]/)[0])].filter(Boolean));
  const wanted = [fold(ownTitle(book)), fold(book.title)].filter(Boolean);
  return wanted.some(w => forms.has(w));
}
function authorMatches(authors, book) {
  const wanted = fold(book.author).split(' ').filter(w => w.length > 2);
  if (!wanted.length) return true;
  const got = fold((authors || []).join(' '));
  return wanted.some(w => got.includes(w));
}

/**
 * Cherche un résumé. fetchJson(url) → { ok, status, data } (external-net). Renvoie
 * { summary, source } ou { summary: '', reason } ; lève une erreur { quota: true } si le service refuse (429).
 */
async function lookup(book, fetchJson) {
  const isbn = String(book.isbn || '').replace(/[^0-9Xx]/g, '');
  const google = async q => {
    const r = await fetchJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=10&printType=books`);
    if (r.status === 429 || r.status === 403) throw Object.assign(new Error('Google Books refuse les requêtes pour le moment (quota atteint).'), { quota: true });
    return r.ok && Array.isArray(r.data?.items) ? r.data.items : [];
  };
  const pick = items => {
    for (const it of items) {
      const v = it.volumeInfo || {};
      const text = cleanText(v.description);
      if (text.length >= MIN_LENGTH && titleMatches(v.title, book) && authorMatches(v.authors, book)) return text;
    }
    return '';
  };
  if (isbn) {
    const text = pick(await google('isbn:' + isbn));
    if (text) return { summary: text, source: 'Google Books (ISBN)' };
  }
  const q = `intitle:${ownTitle(book)}` + (book.author ? ` inauthor:${String(book.author).split(/[&,;]/)[0].trim()}` : '');
  const text = pick(await google(q));
  if (text) return { summary: text, source: 'Google Books' };
  if (isbn) {
    const r = await fetchJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&jscmd=details&format=json`);
    const d = r.ok ? r.data?.[`ISBN:${isbn}`]?.details : null;
    const desc = cleanText(typeof d?.description === 'string' ? d.description : d?.description?.value);
    if (desc.length >= MIN_LENGTH && titleMatches(d.title, book)) return { summary: desc, source: 'Open Library' };
  }
  return { summary: '', reason: 'introuvable' };
}

module.exports = { lookup, cleanText, ownTitle, titleMatches, authorMatches, MIN_LENGTH };
