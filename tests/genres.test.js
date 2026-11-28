'use strict';
// Genre unique : propositions par défaut et conversion des styles autorisés d'un compte.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { propose, mapAllowed, label } = require('../genres');

test('propositions : regroupement en Documentaire, sujets en thèmes', () => {
  assert.deepEqual(propose('enseignement'), { genre: 'documentaire', theme: '' });
  assert.deepEqual(propose('éducatif'), { genre: 'documentaire', theme: '' });
  assert.deepEqual(propose('dragons'), { genre: 'fantastique', theme: 'Dragons' });
  assert.deepEqual(propose('émotions'), { genre: '', theme: 'Émotions' });
  assert.deepEqual(propose('manga'), { genre: 'manga', theme: '' }, 'valeur inconnue gardée');
  assert.equal(label('science fiction'), 'Science-fiction');
  assert.equal(label(''), 'Sans genre');
});

test('styles autorisés convertis sans rien cacher de ce qui était visible', () => {
  assert.deepEqual(mapAllowed(['humour', 'sorcellerie', 'fantastique'], {}).sort(), ['fantastique', 'humour']);
  const withEmpty = mapAllowed(['', 'aventure'], {});
  assert.ok(withEmpty.includes('') && withEmpty.includes('autre') && withEmpty.includes('aventure'));
  assert.ok(mapAllowed(['émotions'], {}).includes(''), 'un sujet sans genre garde visibles les livres sans genre');
  assert.deepEqual(mapAllowed(['girly'], { girly: { genre: 'romance' } }), ['romance'], 'correspondance modifiée par l’administrateur');
});
