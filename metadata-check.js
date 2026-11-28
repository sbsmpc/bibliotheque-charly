'use strict';
/* Vérifier les métadonnées (v9.0.0-rc.3), entièrement local : aucune requête Internet.

   Chaque règle trouve un type de problème précis et, quand c'est sûr, propose la correction
   (« avant → après »). Les règles sans correction automatique (doublons, tomes en double)
   listent les livres pour que l'administrateur décide. Les titres complets « Série - 02 - Titre »
   (choix de la famille) ne sont jamais signalés.

   Les corrections passent par applyFixes : chaque valeur n'est changée que si elle n'a pas bougé
   depuis l'analyse, et tout est inscrit dans le journal de la Gestion (annulable). */

const { fullSeriesTitle } = require('./series-titles');

const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const LOWER_WORDS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'd', 'von', 'van', 'der', 'den', 'di', 'da', 'y', 'of', 'the', 'and']);
const hasLetters = s => /\p{L}/u.test(s);
const isAllCaps = s => hasLetters(s) && s === s.toUpperCase() && s !== s.toLowerCase() && s.replace(/[^\p{L}]/gu, '').length > 3;

function cleanSpaces(s) { return String(s ?? '').replace(/\s+/g, ' ').trim(); }

// « HUGO Victor » → « Hugo Victor » ; « JEAN-PIERRE DE LA ROCHE » → « Jean-Pierre de la Roche ».
function nameCase(s) {
  return s.toLowerCase().split(' ').map((w, i) => (i > 0 && LOWER_WORDS.has(w)) ? w
    : w.replace(/(^|[-'’])(\p{L})/gu, (m, sep, c) => sep + c.toUpperCase())).join(' ');
}
// « LE PETIT PRINCE » → « Le petit prince » (majuscule initiale seulement : à vérifier).
function sentenceCase(s) { const l = s.toLowerCase(); return l.replace(/\p{L}/u, c => c.toUpperCase()); }

// « Hugo, Victor » → « Victor Hugo » ; plusieurs auteurs séparés par « ; » ou « & ».
function authorOrder(value) {
  const parts = value.split(/\s*;\s*|\s+&\s+/);
  let changed = false;
  const out = parts.map(p => {
    const m = p.match(/^([^,]+),\s*([^,]+)$/);
    if (!m) return p;
    // « Philippe Larbier, Christophe Cazenove » : deux auteurs, pas « Nom, Prénom ». Dans le doute
    // (plusieurs mots des deux côtés), rien n'est proposé.
    const words = x => x.trim().split(/\s+/).length;
    if (words(m[1]) > 1 && words(m[2]) > 1) return p;
    changed = true;
    return `${m[2].trim()} ${m[1].trim()}`;
  });
  return changed ? out.join(' & ') : null;
}

// Série écrite dans le titre alors que le champ série est vide : seulement les formes explicites.
function seriesFromTitle(title) {
  const t = cleanSpaces(title);
  let m = t.match(/^(.+?)[\s,]+(?:tome|t\.?|vol\.?|volume)\s*(\d+(?:[.,]\d+)?)\s*(?:[-–—:|]\s*(.+))?$/i);
  if (!m) m = t.match(/^(.+?)\s+[-–—]\s+(\d+(?:[.,]\d+)?)\s*(?:[-–—:|]\s*(.+))?$/);
  if (!m) return null;
  const name = m[1].replace(/[\s\-–—:,|]+$/, '').trim();
  if (name.length < 2) return null;
  return { series: name, series_index: m[2].replace(',', '.'), rest: (m[3] || '').trim() };
}

const RULES = [
  { key: 'spaces', label: 'Espaces en trop', help: 'Espaces doublés ou en début et fin de titre, d’auteur ou de série.', fix: true, checked: true },
  { key: 'author-order', label: 'Auteur au format « Nom, Prénom »', help: 'Charly écrit « Prénom Nom », comme sur les couvertures.', fix: true, checked: true },
  { key: 'author-caps', label: 'Auteur en majuscules', help: 'Proposition en minuscules avec majuscules initiales. À vérifier pour les noms particuliers.', fix: true, checked: false },
  { key: 'title-caps', label: 'Titre en majuscules', help: 'Proposition avec une seule majuscule initiale. À vérifier : les noms propres restent à corriger à la main.', fix: true, checked: false },
  { key: 'series-in-title', label: 'Série écrite dans le titre, champ série vide', help: 'Le titre contient « tome 3 » ou « - 03 - » : Charly remplit la série et le tome, et écrit le titre complet.', fix: true, checked: true },
  { key: 'author-missing', label: 'Auteur absent ou inconnu', help: 'À compléter depuis la fiche du livre ou le tableau.', fix: false },
  { key: 'index-duplicate', label: 'Même numéro de tome deux fois dans une série', help: 'Souvent deux éditions du même tome, ou un numéro mal saisi. À vérifier dans le tableau.', fix: false },
  { key: 'duplicates', label: 'Doublons possibles', help: 'Même titre et même auteur. Parfois deux formats du même livre rangés dans deux dossiers Calibre.', fix: false }
];

/** Analyse une liste de livres ({id,title,author,series,series_index,hidden}). */
function checkBooks(books) {
  const groups = Object.fromEntries(RULES.map(r => [r.key, []]));
  const visible = books.filter(b => !b.hidden);
  for (const b of visible) {
    const item = (changes) => ({ id: b.id, title: b.title, author: b.author, series: b.series || '', series_index: b.series_index || '', changes });
    // 1. espaces
    const sp = ['title', 'author', 'series'].filter(f => b[f] && cleanSpaces(b[f]) !== b[f]).map(f => ({ field: f, from: b[f], to: cleanSpaces(b[f]) }));
    if (sp.length) groups.spaces.push(item(sp));
    const author = cleanSpaces(b.author), title = cleanSpaces(b.title), series = cleanSpaces(b.series);
    // 2. auteur « Nom, Prénom »
    const ordered = author && authorOrder(author);
    if (ordered && ordered !== author) groups['author-order'].push(item([{ field: 'author', from: b.author, to: ordered }]));
    // 3. auteur en majuscules
    const a2 = ordered || author;
    if (isAllCaps(a2) && a2.split(' ').length > 1) groups['author-caps'].push(item([{ field: 'author', from: b.author, to: nameCase(a2) }]));
    // 4. titre en majuscules (le préfixe de série d'un titre complet est ignoré)
    const head = series && b.series_index ? fullSeriesTitle({ title: '', series, series_index: b.series_index }) : '';
    const own = head && title.startsWith(head) ? title.slice(head.length).replace(/^\s*-\s*/, '') : title;
    if (isAllCaps(own)) groups['title-caps'].push(item([{ field: 'title', from: b.title, to: head && own !== title ? `${head} - ${sentenceCase(own)}` : sentenceCase(title) }]));
    // 5. série dans le titre
    if (!series) {
      const s = seriesFromTitle(title);
      if (s) {
        const to = fullSeriesTitle({ title: s.rest, series: s.series, series_index: s.series_index });
        groups['series-in-title'].push(item([
          { field: 'series', from: b.series || '', to: s.series },
          { field: 'series_index', from: b.series_index || '', to: s.series_index },
          ...(to && to !== b.title ? [{ field: 'title', from: b.title, to }] : [])
        ]));
      }
    }
    // 6. auteur manquant
    if (!author || /^(inconnu|inconnue|unknown|anonyme|auteur inconnu|n\/a|-)$/i.test(author)) groups['author-missing'].push(item([]));
  }
  // 7. numéros en double dans une série
  const bySeries = new Map();
  for (const b of visible) if (cleanSpaces(b.series) && String(b.series_index || '').trim()) {
    const k = fold(cleanSpaces(b.series)) + '\u0000' + Number(String(b.series_index).replace(',', '.'));
    if (!bySeries.has(k)) bySeries.set(k, []);
    bySeries.get(k).push(b);
  }
  for (const list of bySeries.values()) if (list.length > 1) groups['index-duplicate'].push({ group: `${cleanSpaces(list[0].series)} — tome ${list[0].series_index}`, books: list.map(b => ({ id: b.id, title: b.title, author: b.author })) });
  // 8. doublons (même titre et même auteur, sans tenir compte des accents ni de la casse)
  const byWork = new Map();
  for (const b of visible) {
    const k = fold(cleanSpaces(b.title)) + '\u0000' + fold(cleanSpaces(b.author));
    if (!byWork.has(k)) byWork.set(k, []);
    byWork.get(k).push(b);
  }
  for (const list of byWork.values()) if (list.length > 1) groups.duplicates.push({ group: `${cleanSpaces(list[0].title)} — ${cleanSpaces(list[0].author)}`, books: list.map(b => ({ id: b.id, title: b.title, author: b.author, series: b.series || '' })) });

  return RULES.map(r => ({ ...r, count: groups[r.key].length, items: groups[r.key] }));
}

const FIELDS = new Set(['title', 'author', 'series', 'series_index']);
const LIMITS = { title: 300, author: 200, series: 200, series_index: 20 };

/** Valide les corrections reçues ; lève une erreur 400 compréhensible sinon. */
function validateFixes(fixes) {
  const bad = msg => Object.assign(new Error(msg), { status: 400 });
  if (!Array.isArray(fixes) || !fixes.length || fixes.length > 10000) throw bad('Sélection invalide (10 000 corrections au plus)');
  for (const f of fixes) {
    if (!f || typeof f.id !== 'string' || !Array.isArray(f.changes) || !f.changes.length) throw bad('Correction invalide');
    for (const c of f.changes) {
      if (!FIELDS.has(c.field) || typeof c.from !== 'string' || typeof c.to !== 'string') throw bad('Champ non modifiable');
      if (c.to.length > LIMITS[c.field] || ((c.field === 'title' || c.field === 'author') && !c.to.trim())) throw bad('Valeur invalide pour ' + c.field);
    }
  }
  return fixes;
}

module.exports = { checkBooks, validateFixes, RULES, authorOrder, nameCase, sentenceCase, seriesFromTitle, cleanSpaces };
