'use strict';
/* Titres complets des tomes de série dans Charly : « Série - 02 - Sous-titre ».

   Choix de la famille (27/11/2026) : titres complets. Le numéro est sur deux chiffres (01, 02… 10),
   comme la majorité des titres déjà saisis, ce qui garde aussi l'ordre alphabétique correct.
   Les titres sont modifiés dans Charly seulement : Calibre et les fichiers ne changent pas.

   La fonction retire du titre d'origine ce qui répète la série et le numéro, quelle que soit la
   façon dont ils ont été saisis (« XIII - 08 Treize contre un », « Tome 8 : … », « Les Royaumes
   de Feu - 10 La Tempête de sable », « Le Petit Nicolas - Même pas peur »), puis reconstruit le
   titre. Elle est idempotente : appliquée à son propre résultat, elle le rend inchangé. */

const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const SEP = /^[\s\-–—:,.;|/]+/;

function volumeNumber(value) {
  const n = Number(String(value ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function formatVolume(n) {
  const [int, dec] = String(n).split('.');
  return int.padStart(2, '0') + (dec ? '.' + dec : '');
}

// Retire en tête de `text` un numéro égal à `volume` (« 8 », « 08 », « T8 », « Tome 8 », « n° 8 »…).
function stripVolume(text, volume) {
  const m = text.match(/^(?:(?:tome|tom\.|volume|vol\.?|t\.?|n°|no\.?|#)\s*)?(\d+(?:[.,]\d+)?)(?!\d)/i);
  if (!m || volumeNumber(m[1]) !== volume) return text;
  return text.slice(m[0].length);
}

// Retire en tête de `text` le nom de la série, sans tenir compte des accents ni des majuscules.
function stripSeries(text, series) {
  const f = fold(series);
  if (!f || !fold(text).startsWith(f)) return text;
  // fold() ne change pas la longueur des caractères latins usuels une fois recomposés : on coupe au
  // même nombre de caractères visibles, en vérifiant que la coupure tombe sur un séparateur.
  const rest = text.normalize('NFC').slice(series.normalize('NFC').length);
  return rest === '' || /^[\s\-–—:,.;|/(]/.test(rest) ? rest : text;
}

// Une passe : retire « Série + numéro », « Série - » (suivi d'une ponctuation) ou « Tome 8 : ».
// Le nom de la série suivi d'un simple espace est gardé : « Le Club des Cinq et le coffre aux
// merveilles » est un vrai titre, pas une répétition.
function stripOnce(text, series, volume) {
  const afterSeries = stripSeries(text, series);
  if (afterSeries !== text) {
    const trimmed = afterSeries.replace(SEP, '');
    const afterVolume = stripVolume(trimmed, volume);
    if (afterVolume !== trimmed) return afterVolume.replace(SEP, '');
    if (trimmed === '' || /^\s*[-–—:,]/.test(afterSeries)) return trimmed;
    return text;
  }
  // Numéro seul en tête : il faut un mot (« Tome 8 », « T8 ») ou une ponctuation (« 08 - »),
  // sinon « 8 femmes » perdrait son 8.
  const afterVolume = stripVolume(text, volume);
  if (afterVolume !== text && (/^\D/.test(text) || afterVolume === '' || /^\s*[-–—:,.]/.test(afterVolume))) return afterVolume.replace(SEP, '');
  return text;
}

function fullSeriesTitle(book) {
  const series = String(book.series || '').trim();
  const volume = volumeNumber(book.series_index);
  if (!series || volume === null) return null;
  let rest = String(book.title || '').trim();
  for (let i = 0; i < 3; i++) {               // « Série - 08 - Série - 08 - … » après de mauvais passages
    const next = stripOnce(rest, series, volume).trim();
    if (next === rest) break;
    rest = next;
  }
  const head = `${series} - ${formatVolume(volume)}`;
  return rest ? `${head} - ${rest}` : head;
}

module.exports = { fullSeriesTitle, formatVolume, volumeNumber };
