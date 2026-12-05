'use strict';
// Compléter depuis Internet (9.2) : ISBN, auteur manquant, résumé ; garde-fous « rien plutôt que faux ».
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { lookup, wantedFields, validIsbn, toIsbn13, authorMissing } = require('../enrich');

const long = 'Une histoire de dragons et de prophétie, longue assez pour être un vrai résumé de quatrième de couverture.';
const gb = vols => ({ ok: true, status: 200, data: { items: vols.map(v => ({ volumeInfo: v })) } });
const none = { ok: true, status: 200, data: {} };
const ALL = { summary: true, isbn: true, author: true };

test('ISBN : contrôle, conversion ISBN-10 → ISBN-13', () => {
  assert.ok(validIsbn('978-2-07-061275-8'));
  assert.ok(!validIsbn('9782070612759'));
  assert.ok(validIsbn('2070612759'));
  assert.equal(toIsbn13('2070612759'), '9782070612758');
  assert.ok(authorMissing('Inconnu') && authorMissing('') && !authorMissing('Hergé'));
});

test('champs cherchés : seulement les vides ; pas d’ISBN sans auteur connu', () => {
  assert.deepEqual(wantedFields({ isbn: '', author: 'Hergé' }, ['summary', 'isbn', 'author'], { hasSummary: true }), { summary: false, isbn: true, author: false });
  assert.deepEqual(wantedFields({ isbn: '9782070612758', author: 'Inconnu' }, ['isbn', 'author']), { summary: false, isbn: false, author: true });
  assert.deepEqual(wantedFields({ isbn: '', author: '' }, ['isbn']), { summary: false, isbn: false, author: false });
});

test('ISBN par titre et auteur, édition française préférée ; autre livre ignoré', async () => {
  const fetchJson = async url => url.includes('googleapis') ? gb([
    { title: 'La Prophétie', authors: ['Autre Auteur'], industryIdentifiers: [{ type: 'ISBN_13', identifier: '9782070612758' }] },
    { title: 'The Dragonet Prophecy', authors: ['Tui T. Sutherland'], language: 'en', industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780545349239' }] },
    { title: 'La Prophétie', authors: ['Tui T. Sutherland'], language: 'en', industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780545349239' }] },
    { title: 'La Prophétie', authors: ['Tui T. Sutherland'], language: 'fr', industryIdentifiers: [{ type: 'ISBN_10', identifier: '2070612759' }], description: long }
  ]) : none;
  const book = { title: 'Les Royaumes de Feu - 01 - La Prophétie', series: 'Les Royaumes de Feu', author: 'Tui T. Sutherland', isbn: '' };
  const r = await lookup(book, fetchJson, ALL);
  assert.equal(r.isbn, '9782070612758');
  assert.equal(r.summary, long);
  assert.equal(r.author, undefined, 'auteur connu : jamais remplacé');
});

test('auteur manquant : rempli seulement si toutes les fiches au titre identique sont d’accord', async () => {
  const book = { title: 'Le Petit Prince', author: 'Inconnu', isbn: '' };
  const agree = async () => gb([{ title: 'Le petit prince', authors: ['Antoine de Saint-Exupéry'] }, { title: 'Le Petit Prince', authors: ['Antoine de Saint-Exupéry'] }, { title: 'Le Petit Prince illustré', authors: ['Quelqu’un'] }]);
  assert.equal((await lookup(book, agree, ALL)).author, 'Antoine de Saint-Exupéry');
  const disagree = async () => gb([{ title: 'Le Petit Prince', authors: ['Antoine de Saint-Exupéry'] }, { title: 'Le Petit Prince', authors: ['Joann Sfar'] }]);
  const r = await lookup(book, disagree, ALL);
  assert.equal(r.author, undefined);
  assert.equal(r.isbn, undefined, 'pas d’ISBN pour un livre sans auteur');
  assert.equal(r.summary, undefined);
});

test('Open Library en secours pour l’ISBN ; quota signalé', async () => {
  const fetchJson = async url => url.includes('openlibrary.org/search') ? { ok: true, status: 200, data: { docs: [
    { title: 'Dune', author_name: ['Autre'], isbn: ['9782266320481'] },
    { title: 'Dune', author_name: ['Frank Herbert'], isbn: ['0441013597', '9782266320481'] }
  ] } } : gb([]);
  const r = await lookup({ title: 'Dune', author: 'Frank Herbert', isbn: '' }, fetchJson, { isbn: true });
  assert.equal(r.isbn, '9782266320481');
  assert.equal(r.sources.isbn, 'Open Library');
  await assert.rejects(lookup({ title: 'X', author: 'Y', isbn: '' }, async () => ({ ok: false, status: 429 }), { isbn: true }), e => e.quota === true);
});

test('rien à chercher : aucune requête', async () => {
  let calls = 0;
  await lookup({ title: 'X', author: 'Y' }, async () => { calls++; return none; }, { summary: false, isbn: false, author: false });
  assert.equal(calls, 0);
});

test('Google Books refuse (429, quota anonyme) : Open Library prend le relais pour toute la recherche', async () => {
  const calls = [];
  const fetchJson = async url => {
    calls.push(url);
    if (url.includes('googleapis')) return { ok: false, status: 429, data: {} };
    if (url.includes('/search.json')) return { ok: true, status: 200, data: { docs: [
      { key: '/works/OL1W', title: 'Astérix le Gaulois', author_name: ['René Goscinny', 'Albert Uderzo'], language: ['fre'], isbn: ['9782012101333', '0752866052'] }
    ] } };
    if (url.endsWith('/works/OL1W.json')) return { ok: true, status: 200, data: { description: { value: long } } };
    return none;
  };
  const state = {};
  const r = await lookup({ title: 'Astérix le Gaulois', author: 'René Goscinny', isbn: '' }, fetchJson, ALL, state);
  assert.equal(state.googleOff, true);
  assert.equal(r.isbn, '9782012101333');
  assert.equal(r.summary, long);
  assert.equal(r.sources.summary, 'Open Library');
  // Livre suivant : Google n'est plus interrogé.
  const before = calls.filter(u => u.includes('googleapis')).length;
  await lookup({ title: 'Inconnu au bataillon', author: 'Inconnu', isbn: '' }, fetchJson, ALL, state);
  assert.equal(calls.filter(u => u.includes('googleapis')).length, before);
  const a = await lookup({ title: 'Astérix le Gaulois', author: '', isbn: '' }, fetchJson, ALL, {});
  assert.equal(a.author, 'René Goscinny & Albert Uderzo');
  assert.equal(a.sources.author, 'Open Library');
});

test('Google injoignable pour un livre : Open Library essayée quand même, raison gardée', async () => {
  const fetchJson = async url => {
    if (url.includes('googleapis')) throw new Error('délai dépassé');
    return { ok: true, status: 200, data: { docs: [{ key: '/works/OL2W', title: "La Serpe d'or", author_name: ['René Goscinny'], language: ['fre'], isbn: ['9782012101340'] }] } };
  };
  const r = await lookup({ title: "Astérix et Obélix - 02 - La Serpe d'or", series: 'Astérix', author: 'René Goscinny', isbn: '' }, fetchJson, { isbn: true });
  assert.equal(r.isbn, '9782012101340');
  assert.match(r.trace.join(' '), /Google Books injoignable/);
});

test('Fondation : l’ISBN de « Prélude à Fondation » n’est pas retenu (retour du 04/12)', async () => {
  const fetchJson = async url => url.includes('search.json') ? { ok: true, status: 200, data: { docs: [
    { title: 'Prélude à Fondation', author_name: ['Isaac Asimov'], language: ['fre'], isbn: ['9782266256988'] },
    { title: 'TERRE ET FONDATION', author_name: ['Isaac Asimov', 'Jean Bonnefoy'], isbn: ['9782070415731'] }
  ] } } : { ok: false, status: 429, data: {} };
  const r = await lookup({ title: 'Fondation', author: 'Isaac Asimov', isbn: '' }, fetchJson, { isbn: true, summary: true });
  assert.equal(r.isbn, undefined);
  assert.equal(r.summary, undefined);
  assert.match(r.trace.join(' '), /0 œuvre\(s\) et 0 édition\(s\)/);
});

// Réponse réelle d'Open Library (q=Fondation Asimov, avec les éditions), relevée le 04/12/2026.
const REAL_FONDATION = { docs: [
  { key: '/works/OL46224W', title: 'Foundation and Empire', author_name: ['Isaac Asimov'], editions: { docs: [{ title: 'Fondation et empire', language: ['fre'], isbn: ['2207300927', '9782207300923'] }] } },
  { key: '/works/OL46125W', title: 'Foundation', author_name: ['Isaac Asimov'], editions: { docs: [{ title: 'Fondation', language: ['fre'], isbn: ['9782070360536', '2070360539'] }] } },
  { key: '/works/OL46172W', title: 'Prelude to Foundation', author_name: ['Isaac Asimov'], editions: { docs: [{ title: 'Prélude à fondation', language: ['fre'], isbn: ['9782891113823', '2891113829'] }] } },
  { key: '/works/OL46347W', title: 'Foundation and Earth', author_name: ['Isaac Asimov'], editions: { docs: [{ title: 'Le cycle de Fondation. 5, Terre et fondation', isbn: ['9782070417520', '2070417522'] }] } },
  { key: '/works/OL46302W', title: "Foundation's Edge", author_name: ['Isaac Asimov'], editions: { docs: [{ title: 'Fondation Foudroyee', language: ['fre'], isbn: ['9782207303573', '2207303578'] }] } }
] };

test('livre traduit : ISBN de l’édition française trouvé par les éditions ; pas de résumé en anglais', async () => {
  const calls = [];
  const fetchJson = async url => { calls.push(url); return url.includes('search.json') ? { ok: true, status: 200, data: REAL_FONDATION } : { ok: false, status: 429, data: {} }; };
  const pick = async title => (await lookup({ title, author: 'Isaac Asimov', isbn: '' }, fetchJson, { isbn: true, summary: true })).isbn;
  assert.equal(await pick('Fondation'), '9782070360536');
  assert.equal(await pick('Fondation et Empire'), '9782207300923');
  assert.equal(await pick('Prélude à Fondation'), '9782891113823');
  assert.equal(await pick('Fondation foudroyée'), '9782207303573');
  assert.equal(calls.filter(u => u.includes('/works/')).length, 0, 'œuvre trouvée par une traduction : sa description (anglaise) n’est pas demandée');
});

test('Némésis (retour du 04/12) : ni résumé anglais, ni ISBN étranger', async () => {
  const { looksFrench } = require('../enrich');
  const en = 'Tearing its way through space on a collision course for Earth is Nemesis, a fiery ball of destruction, a dwarf star as red as the color of blood. Circling Nemesis is a world where the children of the Rotor colony grow.';
  assert.equal(looksFrench(en), false);
  assert.equal(looksFrench(long), true);
  const fetchJson = async url => {
    if (url.includes('search.json')) return { ok: true, status: 200, data: { docs: [{ key: '/works/OL3W', title: 'Nemesis', author_name: ['Isaac Asimov'], isbn: ['9789721031302', '9780553286281'], editions: { docs: [{ title: 'Nêmesis', language: ['por'], isbn: ['9789721031302'] }] } }] } };
    if (url.includes('/works/')) return { ok: true, status: 200, data: { description: en } };
    return { ok: false, status: 429, data: {} };
  };
  const r = await lookup({ title: 'Isaac Asimov - 15 - Némésis', series: 'Isaac Asimov', author: 'Isaac Asimov', isbn: '' }, fetchJson, { isbn: true, summary: true });
  assert.equal(r.isbn, undefined);
  assert.equal(r.summary, undefined);
  assert.match(r.trace.join(' '), /aucune édition française/);
  assert.match(r.trace.join(' '), /pas en français/);
});

test('recherche Open Library sans apostrophes ni traits d’union ; numéro parasite retiré (retour du 04/12)', async () => {
  const urls = [];
  const fetchJson = async url => { urls.push(decodeURIComponent(url)); return url.includes('search.json') ? { ok: true, status: 200, data: { docs: [] } } : { ok: false, status: 429, data: {} }; };
  await lookup({ title: "Isaac Asimov - 26 - La fin de l'éternité", series: 'Isaac Asimov', author: 'Isaac Asimov', isbn: '' }, fetchJson, { isbn: true });
  await lookup({ title: 'Casse-tête au Club des Veufs Noirs', author: 'Isaac Asimov', isbn: '' }, fetchJson, { isbn: true });
  await lookup({ title: 'Le robot qui revait (7630)', author: 'Isaac Asimov', isbn: '' }, fetchJson, { isbn: true });
  const qs = urls.filter(u => u.includes('search.json')).map(u => u.match(/q=([^&]*)/)[1]);
  assert.deepEqual(qs, ['La fin de l éternité Isaac Asimov', 'Casse tête au Club des Veufs Noirs Isaac Asimov', 'Le robot qui revait Isaac Asimov']);
});
