'use strict';
// Âge conseillé : ordre de l'échelle et extension d'une liste de catégories jusqu'à son niveau.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ordered, expand, levelOf, label } = require('../age-levels');

const REAL = ['enfants', 'ado', 'adultes', 'tout public', 'Plus de 16 ans'];   // ordre trouvé chez la famille

test('échelle dans l’ordre, catégories personnalisées à la fin', () => {
  assert.deepEqual(ordered(REAL), ['tout public', 'enfants', 'ado', 'Plus de 16 ans', 'adultes']);
  assert.deepEqual(ordered(['ado', 'jeunesse', 'tout public']), ['tout public', 'ado', 'jeunesse']);
  assert.equal(label('Plus de 16 ans'), '16 ans et +');
  assert.equal(label('tout public'), 'Tout âge');
  assert.equal(label('jeunesse'), 'jeunesse');
});

test('un compte voit tout jusqu’à son niveau', () => {
  const o = ordered(REAL);
  assert.deepEqual(expand(['enfants'], o), ['tout public', 'enfants']);
  assert.deepEqual(expand(['ado'], o), ['tout public', 'enfants', 'ado']);
  assert.deepEqual(expand(['Plus de 16 ans'], o), ['tout public', 'enfants', 'ado', 'Plus de 16 ans']);
  assert.deepEqual(expand(['adultes', 'Plus de 16 ans'], o), o);
  assert.equal(levelOf(['enfants', 'ado'], o), 'ado');
  assert.deepEqual(expand([], o), [], 'liste vide : aucun livre, comme avant');
  assert.equal(levelOf([], o), null);
});
