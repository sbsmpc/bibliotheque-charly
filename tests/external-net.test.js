'use strict';
// Lot 3d : requêtes vers Internet (couvertures, affiches, métadonnées).
// Aucun accès réseau : le fetch et la résolution DNS sont simulés.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { create, isPrivateAddress, hostAllowed } = require('../external-net');

const PUBLIC = async () => [{ address: '93.184.216.34', family: 4 }];
const json = (data, init = {}) => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' }, ...init });
const redirect = (location, status = 302) => new Response(null, { status, headers: { Location: location } });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const ALLOWED = ['api.example.test', 'cdn.example.test'];

test('Adresses locales, privées et réservées reconnues', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.10', '169.254.169.254', '100.64.0.1',
    '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fd00::1', 'fc00::1', '::ffff:192.168.0.1', '::ffff:7f00:1', 'ff02::1', 'n-importe-quoi'])
    assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700::1111', '[2a00:1450::1]'])
    assert.equal(isPrivateAddress(ip), false, ip);
  assert.equal(hostAllowed(['*.archive.org'], 'ia800.us.archive.org'), true);
  assert.equal(hostAllowed(['*.archive.org'], 'archive.org'), true);
  assert.equal(hostAllowed(['*.archive.org'], 'evilarchive.org'), false);
  assert.equal(hostAllowed(['openlibrary.org'], 'openlibrary.org.evil.test'), false);
});

test('externalMetadata=false : aucune requête émise, message explicite', async () => {
  let enabled = false;
  const net = create({ enabled: () => enabled, lookup: PUBLIC, fetcher: () => assert.fail('aucune requête attendue') });
  assert.equal(net.enabled(), false);
  await assert.rejects(net.fetchJson('https://api.example.test/x', { allowed: ALLOWED }), e => e.code === 'EXTERNAL_DISABLED' && e.status === 503 && /désactivées/.test(e.message));
  assert.throws(() => net.fetchImage('https://cdn.example.test/a.png', ALLOWED), e => e.code === 'EXTERNAL_DISABLED');
  await assert.rejects(net.probe('https://cdn.example.test/a.png', { allowed: ALLOWED }), e => e.code === 'EXTERNAL_DISABLED');
  assert.throws(() => net.assertEnabled(), e => e.code === 'EXTERNAL_DISABLED');
  enabled = true; // le réglage est relu à chaque appel
  assert.equal(net.enabled(), true);
});

test('Adresses refusées avant toute requête', async () => {
  const net = create({ lookup: PUBLIC, fetcher: () => assert.fail('aucune requête attendue') });
  const refused = e => e.code === 'EXTERNAL_REFUSED';
  for (const url of ['http://api.example.test/x', 'https://user:pw@api.example.test/x', 'https://api.example.test:8443/x',
    'https://autre.example.test/x', 'file:///etc/passwd', 'pas une adresse', 'https://127.0.0.1/x', 'https://[::1]/x'])
    await assert.rejects(net.fetchJson(url, { allowed: ALLOWED }), refused, url);
  // Même si une règle d'hôte trop large laisse passer une adresse IP littérale privée.
  await assert.rejects(net.fetchJson('https://192.168.1.1/x', { allowed: () => true }), refused);
  await assert.rejects(net.fetchJson('https://169.254.169.254/latest', { allowed: () => true }), refused);
});

test('Nom résolu vers le réseau local refusé ; nom inconnu signalé', async () => {
  const fetcher = () => assert.fail('aucune requête attendue');
  const rebinding = create({ fetcher, lookup: async () => [{ address: '93.184.216.34' }, { address: '10.0.0.5' }] });
  await assert.rejects(rebinding.fetchJson('https://api.example.test/x', { allowed: ALLOWED }), e => e.code === 'EXTERNAL_REFUSED');
  const unknown = create({ fetcher, lookup: async () => { throw Object.assign(Error('ENOTFOUND'), { code: 'ENOTFOUND' }); } });
  await assert.rejects(unknown.fetchJson('https://api.example.test/x', { allowed: ALLOWED }), e => e.code === 'EXTERNAL_UNREACHABLE' && /injoignable/.test(e.message));
});

test('Requête JSON : en-têtes, délai, données envoyées minimales', async () => {
  const calls = [];
  const net = create({ lookup: PUBLIC, fetcher: async (url, init) => { calls.push({ url: String(url), init }); return json({ items: [1, 2] }); } });
  const r = await net.fetchJson('https://api.example.test/search?q=isbn:9782070612758', { allowed: ALLOWED });
  assert.deepEqual(r, { status: 200, ok: true, data: { items: [1, 2] } });
  const { init } = calls[0];
  assert.equal(init.redirect, 'manual');
  assert.ok(init.signal instanceof AbortSignal);
  assert.match(init.headers['User-Agent'], /^BibliothequeCharly\//);
  assert.deepEqual(Object.keys(init.headers).sort(), ['Accept', 'User-Agent']); // ni cookie, ni profil
  // Réponse non JSON : données vides, sans exception.
  const text = create({ lookup: PUBLIC, fetcher: async () => new Response('<html>', { status: 503 }) });
  assert.deepEqual(await text.fetchJson('https://api.example.test/x', { allowed: ALLOWED }), { status: 503, ok: false, data: {} });
});

test('Délai dépassé : la requête est abandonnée', async t => {
  const net = create({ lookup: PUBLIC, fetcher: (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))) });
  const started = Date.now();
  const keepAlive = setTimeout(() => {}, 5000); // AbortSignal.timeout ne retient pas la boucle d'événements
  t.after(() => clearTimeout(keepAlive));
  await assert.rejects(net.fetchJson('https://api.example.test/lent', { allowed: ALLOWED, timeout: 50 }), e => e.name === 'TimeoutError');
  assert.ok(Date.now() - started < 2000);
});

test('Taille de réponse bornée (annoncée ou réelle)', async () => {
  const big = 'x'.repeat(5000);
  const announced = create({ lookup: PUBLIC, fetcher: async () => new Response(big, { headers: { 'Content-Length': '999999999' } }) });
  await assert.rejects(announced.fetchJson('https://api.example.test/x', { allowed: ALLOWED, maxBytes: 1000 }), e => e.code === 'EXTERNAL_TOO_LARGE');
  const streamed = create({ lookup: PUBLIC, fetcher: async () => new Response(new ReadableStream({
    pull(c) { c.enqueue(new TextEncoder().encode(big)); } // flux sans fin
  })) });
  await assert.rejects(streamed.fetchJson('https://api.example.test/x', { allowed: ALLOWED, maxBytes: 20000 }), e => e.code === 'EXTERNAL_TOO_LARGE');
});

test('Redirections : suivies seulement vers un hôte autorisé et public, nombre limité', async () => {
  const routes = {
    'https://api.example.test/isbn/1.json': () => redirect('/books/OL1M.json'),
    'https://api.example.test/books/OL1M.json': () => json({ title: 'Livre' }),
    'https://api.example.test/fuite': () => redirect('https://autre.example.test/'),
    'https://api.example.test/local': () => redirect('https://127.0.0.1/admin'),
    'https://api.example.test/http': () => redirect('http://api.example.test/books/OL1M.json'),
    'https://api.example.test/vide': () => new Response(null, { status: 301 }),
    'https://api.example.test/boucle': () => redirect('/boucle', 307)
  };
  const seen = [];
  const net = create({ lookup: PUBLIC, fetcher: async url => { seen.push(String(url)); return routes[String(url)](); } });
  assert.deepEqual((await net.fetchJson('https://api.example.test/isbn/1.json', { allowed: ALLOWED })).data, { title: 'Livre' });
  for (const path of ['fuite', 'local', 'http', 'vide', 'boucle'])
    await assert.rejects(net.fetchJson('https://api.example.test/' + path, { allowed: ALLOWED }), e => e.code === 'EXTERNAL_REFUSED', path);
  assert.equal(seen.filter(u => u.endsWith('/boucle')).length, 4); // requête initiale + 3 redirections au plus
  assert.ok(!seen.some(u => u.includes('autre.example.test') || u.includes('127.0.0.1') || u.startsWith('http:')));
});

test('Nombre de requêtes simultanées limité', async () => {
  let active = 0, peak = 0;
  const net = create({ lookup: PUBLIC, maxConcurrent: 2, fetcher: async () => {
    active++; peak = Math.max(peak, active);
    await new Promise(r => setTimeout(r, 20));
    active--; return json({});
  } });
  await Promise.all(Array.from({ length: 7 }, (_, i) => net.fetchJson('https://api.example.test/' + i, { allowed: ALLOWED })));
  assert.equal(peak, 2);
  assert.deepEqual(net.stats(), { active: 0, waiting: 0 });
});

test('Image : redirection revalidée, contrôles de file-safety conservés', async () => {
  const net = create({ lookup: PUBLIC, fetcher: async url => {
    const u = String(url);
    if (u === 'https://covers.example.test/b/isbn/1-L.jpg') return redirect('https://ia800.us.archive.org/1.png');
    if (u === 'https://ia800.us.archive.org/1.png') return new Response(PNG, { headers: { 'Content-Type': 'image/png' } });
    if (u === 'https://covers.example.test/faux.png') return new Response(PNG, { headers: { 'Content-Type': 'image/jpeg' } });
    if (u === 'https://covers.example.test/ailleurs.png') return redirect('https://evil.example.test/1.png');
    throw Error('inattendu ' + u);
  } });
  const hosts = ['covers.example.test', '*.archive.org'];
  assert.deepEqual(await net.fetchImage('https://covers.example.test/b/isbn/1-L.jpg', hosts), PNG);
  await assert.rejects(net.fetchImage('https://covers.example.test/faux.png', hosts), /Type image/);
  await assert.rejects(net.fetchImage('https://covers.example.test/ailleurs.png', hosts), e => e.code === 'EXTERNAL_REFUSED');
  const probe = create({ lookup: PUBLIC, fetcher: async () => new Response(PNG, { headers: { 'Content-Type': 'image/png', 'Content-Length': String(PNG.length) } }) });
  assert.deepEqual(await probe.probe('https://covers.example.test/p.png', { allowed: hosts }), { status: 200, ok: true, type: 'image/png', bytes: PNG.length });
});

test('arrêt demandé : la requête en cours est interrompue tout de suite (retour du 04/12)', async () => {
  const fetcher = (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
  const ext = create({ fetcher, lookup: PUBLIC });
  const stop = new AbortController();
  const started = Date.now();
  const pending = ext.fetchJson('https://api.example.test/x', { allowed: ALLOWED, timeout: 30000, signal: stop.signal });
  setTimeout(() => stop.abort(), 50);
  await assert.rejects(pending);
  assert.ok(Date.now() - started < 2000, 'interrompue sans attendre le délai de 30 s');
  await assert.rejects(ext.fetchJson('https://api.example.test/y', { allowed: ALLOWED, signal: stop.signal }), 'déjà arrêtée : aucune requête');
});
