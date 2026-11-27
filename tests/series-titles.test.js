'use strict';
// Titres complets des tomes de série (choix de la famille du 27/11/2026). Cas tirés de la
// bibliothèque réelle, noms de séries publics.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fullSeriesTitle: f } = require('../series-titles');
const t = (title, series, series_index) => f({ title, series, series_index });

test('titre seul → titre complet, numéro sur deux chiffres', () => {
  assert.equal(t("À l'hôtel Bertram", 'Agatha Christie', '3'), "Agatha Christie - 03 - À l'hôtel Bertram");
  assert.equal(t('Obscuritas', 'A.N.G.E.', '10'), 'A.N.G.E. - 10 - Obscuritas');
  assert.equal(t('Hors-série', 'Astérix', '1,5'), 'Astérix - 01.5 - Hors-série');
});

test('série et numéro déjà saisis, sous toutes les formes', () => {
  assert.equal(t('XIII - 08 Treize Contre un', 'XIII', '8'), 'XIII - 08 - Treize Contre un');
  assert.equal(t('Les Royaumes de Feu - 10 La Tempête de sable', 'Les Royaumes de feu', '10'), 'Les Royaumes de feu - 10 - La Tempête de sable');
  assert.equal(t('Magyk 4 La Quête', 'Magyk', '4'), 'Magyk - 04 - La Quête');
  assert.equal(t('Emile et Margot T14', 'Emile et Margot', '14'), 'Emile et Margot - 14');
  assert.equal(t('Tome 8 : Le retour', 'X', '8'), 'X - 08 - Le retour');
  assert.equal(t('Le Petit Nicolas - Meme Pas Peur', 'Le Petit Nicolas', '10'), 'Le Petit Nicolas - 10 - Meme Pas Peur');
  assert.equal(t('Le Chateau des Animaux 1 Miss Bengalore', 'Le Château des Animaux', '1'), 'Le Château des Animaux - 01 - Miss Bengalore');
});

test('le nom de la série qui fait partie du titre est gardé', () => {
  assert.equal(t('Le Club des Cinq - 18 - Le Club des Cinq et le coffre aux merveilles', 'Le Club des Cinq', '18'),
    'Le Club des Cinq - 18 - Le Club des Cinq et le coffre aux merveilles');
  assert.equal(t('8 femmes', 'Ozon', '8'), 'Ozon - 08 - 8 femmes');
  assert.equal(t('Dune', 'Dune', '1'), 'Dune - 01');
});

test('idempotent, et sans effet hors série', () => {
  for (const [a, b, c] of [['XIII - 08 Treize Contre un', 'XIII', '8'], ['Yakari 21 le souffleur de nuages', 'Yakari', '21'], ['Dune', 'Dune', '1']]) {
    const once = t(a, b, c);
    assert.equal(t(once, b, c), once);
  }
  assert.equal(t('Seul', '', '1'), null);
  assert.equal(t('Seul', 'Série', ''), null);
  assert.equal(t('Seul', 'Série', '0'), null);
});
