'use strict';
// Vérifier les métadonnées : règles locales, cas tirés de la bibliothèque réelle.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkBooks, validateFixes, authorOrder, seriesFromTitle } = require('../metadata-check');

let n = 0;
const book = (title, author, series = '', series_index = '', hidden = 0) => ({ id: 'b' + (++n), title, author, series, series_index, hidden });
const group = (r, key) => r.find(g => g.key === key);

test('auteur « Nom, Prénom » ; deux auteurs séparés par une virgule laissés tels quels', () => {
  assert.equal(authorOrder('Andrews, Ilona'), 'Ilona Andrews');
  assert.equal(authorOrder('Clemens,James'), 'James Clemens');
  assert.equal(authorOrder('Beaton, M. C.'), 'M. C. Beaton');
  assert.equal(authorOrder('Hugo, Victor ; Dumas, Alexandre'), 'Victor Hugo & Alexandre Dumas');
  assert.equal(authorOrder('Philippe Larbier, Christophe Cazenove'), null);
  assert.equal(authorOrder('Victor Hugo'), null);
});

test('série dans le titre : formes explicites seulement, titre complet proposé', () => {
  assert.deepEqual(seriesFromTitle('Saga Frisson - tome 3 - Fusion'), { series: 'Saga Frisson', series_index: '3', rest: 'Fusion' });
  assert.deepEqual(seriesFromTitle('La Noxiance, tome 2'), { series: 'La Noxiance', series_index: '2', rest: '' });
  assert.deepEqual(seriesFromTitle('Le Bal Des Maudits - T 2'), { series: 'Le Bal Des Maudits', series_index: '2', rest: '' });
  assert.equal(seriesFromTitle('Les 4 filles du docteur March'), null);
  assert.equal(seriesFromTitle('Cubitus 3 Un oscar pour Cubitus'), null);
  const r = checkBooks([book('Enfants de la lune - Tome 1 - Crépuscule', 'X')]);
  assert.deepEqual(group(r, 'series-in-title').items[0].changes.map(c => [c.field, c.to]),
    [['series', 'Enfants de la lune'], ['series_index', '1'], ['title', 'Enfants de la lune - 01 - Crépuscule']]);
});

test('majuscules, espaces, auteur manquant ; titres complets et sigles non signalés', () => {
  const r = checkBooks([
    book('LE DERNIER JOUR D’UN CONDAMNÉ', 'Victor Hugo'),
    book('Magyk - 04 - La Quête', 'Angie Sage', 'Magyk', '4'),
    book('Rapport', 'UNESCO'),
    book('Cubitus 3  Un oscar', ' Dupa '),
    book('Sire Gauvain', 'Anonyme'),
    book('CACHÉ', 'Personne', '', '', 1)
  ]);
  assert.equal(group(r, 'title-caps').items[0].changes[0].to, 'Le dernier jour d’un condamné');
  assert.equal(group(r, 'title-caps').count, 1, 'livre masqué ignoré');
  assert.equal(group(r, 'author-caps').count, 0);
  assert.deepEqual(group(r, 'spaces').items[0].changes.map(c => c.to), ['Cubitus 3 Un oscar', 'Dupa']);
  assert.equal(group(r, 'author-missing').count, 1);
  assert.equal(group(r, 'series-in-title').count, 0);
  assert.equal(group(r, 'author-order').count, 0);
});

test('tomes en double et doublons regroupés', () => {
  const r = checkBooks([
    book('La Cabane magique - 41 - A', 'Mary Pope Osborne', 'La Cabane magique', '41'),
    book('La Cabane magique - 41 - B', 'Mary Pope Osborne', 'La cabane magique', '41.0'),
    book('Un tueur si proche', 'Ann Rule'), book('Un tueur si proche', 'ann rule')
  ]);
  assert.equal(group(r, 'index-duplicate').count, 1);
  assert.equal(group(r, 'index-duplicate').items[0].books.length, 2);
  assert.equal(group(r, 'duplicates').count, 1);
});

test('corrections reçues validées', () => {
  assert.throws(() => validateFixes([]), /Sélection invalide/);
  assert.throws(() => validateFixes([{ id: 'a', changes: [{ field: 'hidden', from: '0', to: '1' }] }]), /non modifiable/);
  assert.throws(() => validateFixes([{ id: 'a', changes: [{ field: 'title', from: 'x', to: ' ' }] }]), /invalide/);
  assert.equal(validateFixes([{ id: 'a', changes: [{ field: 'author', from: 'Hugo, Victor', to: 'Victor Hugo' }] }]).length, 1);
});
