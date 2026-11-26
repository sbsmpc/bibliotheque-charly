'use strict';
// Lot 3h — réponses d'erreur sans fuite et niveaux de journal (sans dépendances).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const httpErrors = require('../http-errors');
const logger = require('../logger');

function fakeRes(path = '/api/x') {
  return { req: { method: 'POST', path }, headersSent: false, code: 0, body: null,
    status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
}
const quiet = fn => { const e = console.error; const lines = []; console.error = (...a) => lines.push(a.map(String).join(' ')); try { fn(); } finally { console.error = e; } return lines; };

test('Erreur interne : message générique avec référence, détail dans le journal seulement', () => {
  const sqlite = Object.assign(new Error('SQLITE_BUSY: database is locked /home/famille/.local/share/charly/library.sqlite'), { name: 'SqliteError', code: 'SQLITE_BUSY' });
  const fsErr = Object.assign(new Error("ENOENT: no such file or directory, open '/home/famille/Calibre/x.epub'"), { code: 'ENOENT' });
  for (const err of [sqlite, fsErr, new TypeError("Cannot read properties of undefined (reading 'id')"), new SyntaxError('Unexpected token'), null, 'texte', {}]) {
    const res = fakeRes();
    const log = quiet(() => httpErrors.send(res, err));
    assert.equal(res.code, 500);
    assert.equal(res.body.ok, false);
    assert.match(res.body.error, /^Erreur interne du serveur \(référence [0-9a-f]{6}\)/);
    assert.doesNotMatch(res.body.error, /SQLITE|ENOENT|home|undefined|token/);
    assert.ok(log.some(l => l.includes(res.body.reference)), 'référence consignée');
  }
});

test('Erreurs prévues : statut et message conservés', () => {
  const cases = [
    [Object.assign(new Error('Action réservée à un profil administrateur'), { status: 403 }), 403],
    [new Error('Choisir un nom canonique et au moins une variante'), 400],
    [Object.assign(new Error('Ouvrage introuvable'), { status: 404 }), 404],
    [Object.assign(new Error('Les recherches sur Internet sont désactivées'), { name: 'ExternalError', code: 'EXTERNAL_DISABLED', status: 503 }), 503],
    [Object.assign(new Error('Service externe injoignable'), { name: 'ExternalError', code: 'EXTERNAL_UNREACHABLE', status: 502 }), 502]
  ];
  for (const [err, status] of cases) {
    const res = fakeRes();
    const log = quiet(() => httpErrors.send(res, err));
    assert.equal(res.code, status);
    assert.deepEqual(res.body, { ok: false, error: err.message });
    assert.deepEqual(log, []);
  }
  // Statut 500 déclaré sur une erreur ordinaire : traité comme interne.
  const res = fakeRes();
  quiet(() => httpErrors.send(res, Object.assign(new Error('détail interne'), { status: 500 })));
  assert.equal(res.code, 500);
  assert.doesNotMatch(res.body.error, /détail interne/);
  // Réponse déjà envoyée : rien de plus.
  const sent = fakeRes(); sent.headersSent = true;
  quiet(() => httpErrors.send(sent, new Error('x')));
  assert.equal(sent.code, 0);
});

test('Gestionnaires asynchrones : rejet transmis à Express au lieu d\'arrêter le serveur', async () => {
  const errors = [];
  const next = e => errors.push(e);
  httpErrors.wrap(async () => { throw new Error('async'); })({}, {}, next);
  await new Promise(r => setImmediate(r));
  httpErrors.wrap(() => { throw new Error('sync'); })({}, {}, next);
  assert.deepEqual(errors.map(e => e.message), ['async', 'sync']);
  const errorHandler = (err, req, res, next) => {};
  assert.equal(httpErrors.wrap(errorHandler), errorHandler, 'gestionnaire d\'erreur inchangé');
  let called = false;
  httpErrors.wrap((req, res, nxt) => { called = true; nxt(); })({}, {}, () => {});
  assert.ok(called);
});

test('Niveaux de journal : seuil, heure, console.error toujours actif', () => {
  const lines = [];
  const make = () => Object.fromEntries(['error', 'warn', 'log', 'info', 'debug'].map(m => [m, (...a) => lines.push(m + ':' + a.join(' '))]));
  for (const [level, expected] of [['erreur', ['error']], ['avertissement', ['error', 'warn']], ['info', ['error', 'warn', 'log', 'info']], ['debug', ['error', 'warn', 'log', 'info', 'debug']], ['inconnu', ['error', 'warn', 'log', 'info']]]) {
    lines.length = 0;
    const target = make();
    logger.apply(level, target, () => 'HEURE');
    for (const m of ['error', 'warn', 'log', 'info', 'debug']) target[m]('message');
    assert.deepEqual(lines, expected.map(m => m + ':HEURE message'), level);
    logger.apply('erreur', target, () => 'H2'); // réapplicable sans empiler les préfixes
    lines.length = 0; target.error('x');
    assert.deepEqual(lines, ['error:H2 x']);
  }
  lines.length = 0;
  const target = make();
  logger.apply('info', target, null); // sous systemd : pas d'heure ajoutée
  target.log('a');
  assert.deepEqual(lines, ['log:a']);
});

test('Journal systemd détecté par le flux réel, pas par la seule variable héritée', () => {
  assert.equal(logger.toJournal({}), false);
  assert.equal(logger.toJournal({ JOURNAL_STREAM: '1:2' }), false);
  const st = require('node:fs').fstatSync(2);
  assert.equal(logger.toJournal({ JOURNAL_STREAM: `${st.dev}:${st.ino}` }), true);
});
