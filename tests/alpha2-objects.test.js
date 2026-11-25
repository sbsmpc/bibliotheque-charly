'use strict';
// Lot 1c — contrôles objet par objet des routes « session » qui n'étaient couvertes par aucun test.
// Serveur réel sur une copie de test (même fixture que alpha2-http.test.js).
// Livres de la fixture : visible (ado/aventure), categorie (adultes), style (policier), masque (masqué).
// Le compte Jeune (enfant) n'a accès qu'à « visible ».
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Database = require('better-sqlite3');
const { makeFixture, start, secret, pin } = require('./fixtures/alpha2-server');

test('Routes session : objets d’autrui, masqués ou interdits', async t => {
  const fixture = await makeFixture();
  let server;
  t.after(async () => { if (server) await server.stop(); fixture.cleanup(); });
  server = await start(fixture);
  const request = (pathname, { method = 'GET', cookie, body } = {}) => fetch(server.origin + pathname, {
    method, redirect: 'manual',
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...(method === 'GET' ? {} : { Origin: server.origin }),
      ...(body instanceof URLSearchParams ? {} : body ? { 'Content-Type': 'application/json' } : {}) },
    body: body instanceof URLSearchParams ? body : body ? JSON.stringify(body) : undefined
  });
  const login = async (key, value) => {
    const r = await request('/auth/login', { method: 'POST', body: new URLSearchParams({ id: fixture.ids[key], secret: value }) });
    assert.equal(r.status, 303, 'connexion ' + key);
    return r.headers.get('set-cookie').split(';')[0];
  };
  const child = await login('Jeune', pin), adult = await login('Adulte', secret), admin = await login('Admin', secret);
  const get = async (url, cookie) => { const r = await request(url, { cookie }); return { status: r.status, body: r.status === 200 ? await r.json() : null }; };
  const send = (url, cookie, body, method = 'POST') => request(url, { method, cookie, body });
  const privateRows = (profile, ids) => {
    const db = new Database(path.join(fixture.root, 'library.sqlite'), { readonly: true, fileMustExist: true });
    try { return db.prepare(`SELECT count(*) n FROM charly_reading WHERE profile=? AND book_id IN (${ids.map(() => '?').join(',')})`).get(profile, ...ids).n; }
    finally { db.close(); }
  };

  // Annuaire : un lecteur ne voit des autres que l'identifiant et le nom affiché.
  const directory = (await get('/api/charly/profiles', child)).body.profiles;
  for (const entry of directory.filter(p => p.id !== fixture.ids.Jeune)) assert.deepEqual(Object.keys(entry).sort(), ['id', 'name']);

  // Recommandations : une appréciation d'autrui n'apparaît qu'une fois partagée, et disparaît à la révocation.
  const lovedByAdult = async () => ((await get('/api/reading/recommendations', child)).body.recommendations || [])
    .some(b => b.reasons.some(r => /Apprécié par/.test(r)));
  assert.deepEqual((await get('/api/reading/recommendations', child)).body.recommendations.map(b => b.id), ['visible']);
  assert.equal(await lovedByAdult(), false);
  assert.equal((await send('/api/me/shares/visible', adult, { status: false, rating: true, comment: false }, 'PUT')).status, 200);
  assert.equal(await lovedByAdult(), true);
  assert.equal((await send('/api/me/shares/visible', adult, { status: false, rating: false, comment: false }, 'PUT')).status, 200);
  assert.equal(await lovedByAdult(), false);

  // Ancienne route /api/rating : aucune écriture sur un livre interdit, masqué ou inexistant.
  for (const id of ['categorie', 'style', 'masque', 'inexistant'])
    assert.equal((await send('/api/rating', child, { bookId: id, rating: 5 })).status, 404, id);
  assert.equal(privateRows('Jeune', ['categorie', 'style', 'masque', 'inexistant']), 0);
  assert.equal((await send('/api/rating', child, { bookId: 'visible', rating: 4 })).status, 200);
  assert.equal(privateRows('Jeune', ['visible']), 1);

  // Comparaison : rien de commun tant que l'adulte ne partage pas son statut ; révocation immédiate.
  const compare = async () => (await get('/api/reading/compare?other=' + fixture.ids.Adulte, child)).body;
  assert.equal((await compare()).commonCount, 0);
  await send('/api/me/shares/visible', adult, { status: true, rating: false, comment: false }, 'PUT');
  assert.equal((await compare()).commonCount, 1);
  await send('/api/me/shares/visible', adult, { status: false, rating: false, comment: false }, 'PUT');
  assert.equal((await compare()).commonCount, 0);
  assert.equal((await get('/api/reading/compare?other=inconnu', child)).status, 400);

  // Séries : seuls les tomes visibles du lecteur.
  assert.deepEqual((await get('/api/series/Saga/books', child)).body.items.map(b => b.id), ['visible']);
  assert.deepEqual((await get('/api/series/Saga/books', adult)).body.items.map(b => b.id).sort(), ['categorie', 'style', 'visible']);

  // Recherche de lecture : catalogue filtré ; cible étrangère refusée.
  assert.deepEqual((await get('/api/reading/search?q=Roman', child)).body.books, []);
  assert.deepEqual((await get('/api/reading/search?q=Aventure', child)).body.books.map(b => b.id), ['visible']);
  assert.equal((await get('/api/reading/search?q=Roman&target=Adulte', child)).status, 403);

  // Date de fin : livre interdit refusé, cible étrangère refusée par la politique.
  assert.equal((await send('/api/reading/completion-date', child, { bookId: 'categorie', date: '2026-01-02' })).status, 404);
  assert.equal((await send('/api/reading/completion-date', child, { bookId: 'visible', date: '2026-01-02', target: 'Adulte' })).status, 403);
  assert.equal((await send('/api/reading/completion-date', child, { bookId: 'visible', date: '2026-01-02' })).status, 200);

  // Soirées débat : un enfant ne voit ni ne note une soirée sur un livre interdit.
  assert.equal((await send('/api/reading/debates', admin, { bookId: 'categorie', date: '2026-02-01', notes: 'notes animateur' })).status, 200);
  const event = (await get('/api/reading/debates', admin)).body.events.find(e => e.bookId === 'categorie');
  assert.ok(event);
  assert.equal((await get('/api/reading/debates', child)).body.events.some(e => e.bookId === 'categorie'), false);
  assert.equal((await send('/api/reading/debates/rating', child, { id: event.id, rating: 5 })).status, 404);
  assert.equal((await send('/api/reading/debates/rating', adult, { id: event.id, rating: 4 })).status, 200);
  assert.equal((await get('/api/reading/debates', adult)).body.events.find(e => e.id === event.id).notes, undefined);

  // Lecture à voix haute : filtrée selon le lecteur.
  assert.equal((await send('/api/reading/family-aloud', admin, { bookId: 'categorie', status: 'a_lire' })).status, 200);
  assert.equal((await get('/api/reading/family-aloud', child)).body.items.some(b => b.id === 'categorie'), false);
  assert.equal((await get('/api/reading/family-aloud', adult)).body.items.some(b => b.id === 'categorie'), true);

  // Vidéothèque : la configuration ne révèle aucun chemin local.
  const config = await get('/api/videos/config', child);
  assert.equal(config.status, 200);
  assert.ok(!JSON.stringify(config.body).includes(fixture.root));

  // Vidéos (M02) : aucun chemin relatif ni nom de dossier dans les réponses lecteur.
  for (const cookie of [child, adult]) {
    const videos = (await get('/api/videos', cookie)).body;
    assert.ok(videos.items.length > 0);
    assert.ok(videos.items.every(v => !('relative_path' in v)));
    assert.ok(!JSON.stringify(videos).includes('Films/'));
  }

  // Inventaire Kindle : refusé à un enfant sans permission explicite.
  assert.equal((await get('/api/kindle/books', child)).status, 403);
  assert.equal((await get('/api/kindle/status', child)).status, 403);
});
