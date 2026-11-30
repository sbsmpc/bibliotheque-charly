'use strict';
// Fonctions du catalogue sorties de charly-app.js (9.1) : regroupement des séries, ligne
// d'informations, paramètres de la requête du catalogue.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../public/charly-core.js');

test('séries : nom explicite, déduit du titre, titres complets', () => {
  assert.equal(core.bookSeries({ title: 'Dune', series: '' }), '');
  assert.equal(core.bookSeries({ title: 'Les Royaumes de Feu - 10 - La Tempête', series: 'Les Royaumes de Feu' }), 'Les Royaumes de Feu');
  assert.equal(core.bookSeries({ title: 'Arsène Lupin 02 Contre Herlock Sholmes', series: 'Arsène Lupin 02' }), 'Arsène Lupin');
  assert.equal(core.bookSeries({ title: 'Tome 3', series: '' }), '', 'un mot générique n’est pas une série');
  assert.equal(core.seriesKey('  Les  Royaumes de FEU '), core.seriesKey('les royaumes de feu'));
  assert.equal(core.seriesKey('Énigmes'), 'enigmes');
});

test('une seule carte par série, y compris d’un lot à l’autre', () => {
  const seen = new Set();
  const lot1 = core.cardsFor([{ title: 'A', series: 'Saga' }, { title: 'B', series: 'saga' }, { title: 'Seul', series: '' }], seen);
  assert.deepEqual(lot1.map(c => [c.book.title, c.collapsedSeriesCard]), [['A', true], ['Seul', false]]);
  const lot2 = core.cardsFor([{ title: 'C', series: 'Saga' }, { title: 'D', series: 'Autre' }], seen);
  assert.deepEqual(lot2.map(c => c.book.title), ['D']);
});

test('ligne d’informations : âges et genres de la configuration, texte échappé', () => {
  const line = core.metaLine({ author: 'A <b>', category: 'Plus de 16 ans', type: 'bd', bd_style: 'documentaire', series: 'S', series_index: '2' },
    { age: { 'Plus de 16 ans': '16 ans et +' }, genre: { documentaire: 'Documentaire' } });
  assert.equal(line, 'A &lt;b&gt; · 16 ans et + · Documentaire · S #2');
  assert.equal(core.metaLine({ category: 'ado', type: 'bd', bd_style: 'autre' }), 'Ado');
});

test('requête du catalogue : filtres vides omis, lecteur restreint à son type', () => {
  const q = new URLSearchParams(core.catalogueQuery({ q: '  dragons ', genre: 'fantastique', theme: 'Dragons', read: '', sort: 'title', showHidden: true },
    { profile: 'Tom', limit: 250, offset: 0, admin: false, readerType: 'livre' }));
  assert.deepEqual(Object.fromEntries(q), { profile: 'Tom', limit: '250', offset: '0', q: 'dragons', bdStyle: 'fantastique', theme: 'Dragons', sort: 'title', type: 'livre' });
  const a = new URLSearchParams(core.catalogueQuery({ type: 'bd', showHidden: true }, { profile: 'Admin', limit: 10, offset: 20, admin: true }));
  assert.equal(a.get('type'), 'bd');
  assert.equal(a.get('showHidden'), '1');
});
