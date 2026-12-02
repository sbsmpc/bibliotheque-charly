'use strict';
/* Âge conseillé (v9.1), décision de la famille du 28/11/2026.

   Les « catégories » de livres sont des âges. Elles deviennent une échelle dans l'ordre :
   Tout âge < Enfants < Ado < 16 ans et + < Adultes. « 16 ans et + » et « Adultes » restent
   distincts : un jeune adulte peut avoir besoin d'un niveau qui n'est pas « Adultes ».

   Stockage inchangé : un compte garde la liste des catégories qu'il peut voir. Choisir un niveau
   revient à enregistrer toutes les catégories jusqu'à ce niveau, si bien que la règle de visibilité
   existante (catégorie du livre dans la liste du compte) reste la seule appliquée. */

const CANONICAL = ['tout public', 'enfants', 'ado', 'Plus de 16 ans', 'adultes'];
const LABELS = { 'tout public': 'Tout âge', enfants: 'Enfants', ado: 'Ado', 'Plus de 16 ans': '16 ans et +', adultes: 'Adultes' };
const HINTS = { 'tout public': 'pour tous', enfants: 'moins de 10 ans', ado: '10 à 15 ans', 'Plus de 16 ans': '16 ans et plus', adultes: '18 ans et plus' };
// Tranche d'âge (server.js ageGroup) → niveau suggéré à la création ou à l'anniversaire, jamais imposé.
const SUGGEST = { enfant: 'enfants', ado: 'ado', adulte: 'adultes' };

const label = name => LABELS[name] || name;

/** Catégories dans l'ordre de l'échelle : les cinq connues d'abord, les autres ensuite, dans leur ordre actuel. */
function ordered(names) {
  const known = CANONICAL.filter(n => names.includes(n));
  return [...known, ...names.filter(n => !CANONICAL.includes(n))];
}

/** Liste d'un compte → toutes les catégories jusqu'au niveau le plus élevé qu'elle contient. */
function expand(list, order) {
  const idx = (list || []).map(c => order.indexOf(c)).filter(i => i >= 0);
  if (!idx.length) return [...(list || [])];
  return order.slice(0, Math.max(...idx) + 1);
}

/** Niveau d'un compte : la catégorie la plus élevée de sa liste (null si la liste est vide). */
function levelOf(list, order) {
  const idx = (list || []).map(c => order.indexOf(c)).filter(i => i >= 0);
  return idx.length ? order[Math.max(...idx)] : null;
}

module.exports = { CANONICAL, LABELS, HINTS, SUGGEST, label, ordered, expand, levelOf };
