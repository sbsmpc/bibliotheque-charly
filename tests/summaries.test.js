'use strict';
// Résumés automatiques : recherche, garde-fous de correspondance, nettoyage, quota.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { lookup, cleanText, ownTitle } = require('../summaries');

const long = 'Une histoire de dragons et de prophétie, longue assez pour être un vrai résumé de quatrième de couverture.';
const gb = items => ({ ok: true, status: 200, data: { items } });
const vol = (title, authors, description) => ({ volumeInfo: { title, authors, description } });

test('titre propre d’un tome de série', () => {
  assert.equal(ownTitle({ title: 'Les Royaumes de Feu - 01 - La Prophétie', series: 'Les Royaumes de Feu' }), 'La Prophétie');
  assert.equal(ownTitle({ title: 'Dune', series: '' }), 'Dune');
  assert.equal(cleanText('<p>Un <b>beau</b> livre</p><p>Suite&nbsp;&amp; fin</p>'), 'Un beau livre\n\nSuite & fin');
});

test('ISBN d’abord, puis titre et auteur ; un autre livre n’est jamais retenu', async () => {
  const calls = [];
  const fetchJson = async url => {
    calls.push(url);
    if (url.includes('isbn%3A')) return gb([vol('Autre livre', ['Quelqu’un'], long)]);
    if (url.includes('intitle')) return gb([vol('Mauvais', ['Tui T. Sutherland'], long), vol('La Prophétie', ['Tui T. Sutherland'], '<p>' + long + '</p>')]);
    return { ok: false, status: 404 };
  };
  const r = await lookup({ title: 'Les Royaumes de Feu - 01 - La Prophétie', series: 'Les Royaumes de Feu', author: 'Tui T. Sutherland', isbn: '978-2-07-000000-0' }, fetchJson);
  assert.equal(r.source, 'Google Books');
  assert.equal(r.summary, long);
  assert.ok(calls[0].includes('isbn%3A9782070000000'));
  assert.ok(decodeURIComponent(calls[1]).includes('intitle:La Prophétie'));
});

test('auteur différent, texte trop court : introuvable plutôt que faux', async () => {
  const fetchJson = async () => gb([vol('Dune', ['Autre Auteur'], long), vol('Dune', ['Frank Herbert'], 'Trop court.')]);
  assert.deepEqual(await lookup({ title: 'Dune', author: 'Frank Herbert' }, fetchJson), { summary: '', reason: 'introuvable' });
});

test('Open Library par ISBN en dernier recours ; quota signalé', async () => {
  const ol = async url => url.includes('openlibrary') ? { ok: true, status: 200, data: { 'ISBN:9782070612758': { details: { title: 'Le Petit Prince', description: { value: long } } } } } : gb([]);
  const r = await lookup({ title: 'Le Petit Prince', author: 'Antoine de Saint-Exupéry', isbn: '9782070612758' }, ol);
  assert.equal(r.source, 'Open Library');
  await assert.rejects(lookup({ title: 'X', author: 'Y' }, async () => ({ ok: false, status: 429 })), e => e.quota === true);
});

test('titre propre : série différente ou absente (retour du 04/12, Astérix)', () => {
  const t = "Astérix et Obélix - 02 - La Serpe d'or";
  for (const series of ['Astérix', '', 'Astérix et Obélix']) assert.equal(ownTitle({ title: t, series }), "La Serpe d'or");
  assert.equal(ownTitle({ title: 'Spider-Man - Homecoming', series: '' }), 'Spider-Man - Homecoming');
});

test('titre : un titre seulement contenu ne correspond pas (retour du 04/12 : Fondation)', () => {
  const { titleMatches } = require('../summaries');
  const fondation = { title: 'Fondation', series: '' };
  assert.equal(titleMatches('Prélude à Fondation', fondation), false);
  assert.equal(titleMatches('Terre et Fondation', fondation), false);
  assert.equal(titleMatches('FONDATION', fondation), true);
  assert.equal(titleMatches('Fondation : le cycle de Fondation, tome 1', fondation), true);
  assert.equal(titleMatches('Fondation (édition poche)', fondation), true);
  assert.equal(titleMatches('Fondation', { title: 'Fondation et Empire' }), false);
  const serpe = { title: "Astérix et Obélix - 02 - La Serpe d'or", series: 'Astérix' };
  assert.equal(titleMatches("La Serpe d'or", serpe), true);
  assert.equal(titleMatches("Astérix Le Gaulois / Astérix - La Serpe D'or", serpe), false, 'recueil de deux albums');
});
