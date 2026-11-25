'use strict';
// Lot 2h — anonymisation du diagnostic et relevé d'erreurs (sans serveur).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const { anonymize, STEPS } = require('../setup-routes');
const errors = require('../recent-errors');

test('diagnostic anonymisé : chemins, compte système et identifiants remplacés', () => {
  const home = os.homedir();
  const config = { installDir: home + '/.local/share/bibliotheque-charly/application', dataDir: home + "/Données d'Élodie", calibreRoot: '/run/media/zoe/Disque/Calibre Library', backupDir: '/media/sauvegardes', videoRoot: home + '/Vidéos', exportRoot: home + '/Exports', cacheDir: home + '/.cache/x', configFile: home + '/.config/bibliotheque-charly/config.json' };
  const out = anonymize({ a: `Base : ${config.dataDir}/library.sqlite`, b: [config.calibreRoot + '/metadata.db', `${home}/autre`], c: 'compte 123e4567-e89b-12d3-a456-426614174000', n: 3 }, config);
  assert.equal(out.a, 'Base : <données>/library.sqlite');
  assert.deepEqual(out.b, ['<calibre>/metadata.db', '~/autre']);
  assert.equal(out.c, 'compte <uuid>');
  assert.equal(out.n, 3);
  assert.ok(!JSON.stringify(out).includes(home));
});

test('relevé d\'erreurs : forme de route seulement, 50 entrées au plus', () => {
  assert.equal(errors.routeShape({ route: { path: '/api/books/:id/summary' }, baseUrl: '' }), '/api/books/:id/summary');
  assert.equal(errors.routeShape({ path: '/api/books/Le%20livre%20secret/x' }), '/api/books/:valeur/x');
  for (let i = 0; i < 60; i++) errors.record({ method: 'GET', route: '/api/x', status: 500 });
  assert.equal(errors.list().length, 50);
  assert.deepEqual(Object.keys(errors.list()[0]).sort(), ['at', 'method', 'route', 'status']);
});

test('étapes de l\'assistant', () => {
  assert.deepEqual(STEPS, ['bienvenue', 'comptes', 'enfants', 'bibliotheque', 'videotheque', 'confidentialite', 'sauvegardes']);
});
