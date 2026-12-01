'use strict';
// AppImage (9.2) : choix du lanceur, page du premier démarrage protégée par jeton, lanceur de bureau.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const appimage = require('../appimage');

function home(t) {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), 'charly appimage '));
  t.after(() => fs.rmSync(h, { recursive: true, force: true }));
  const env = { XDG_CONFIG_HOME: path.join(h, '.config'), XDG_DATA_HOME: path.join(h, '.local', 'share'), XDG_CACHE_HOME: path.join(h, '.cache') };
  return { h, env };
}
const no = async () => false, yes = async () => true;

test('Lanceur : premier démarrage, démarrage, déjà ouvert, installation classique protégée', { skip: process.platform !== 'linux' && 'Linux uniquement' }, async t => {
  const { h, env } = home(t);
  assert.equal((await appimage.situation({ env, home: h, responds: no })).action, 'premier');
  const p = appimage.paths({ env, home: h });
  fs.mkdirSync(path.dirname(p.configFile), { recursive: true });
  fs.writeFileSync(p.configFile, JSON.stringify({ port: 3077 }));
  // Configuration d'une installation classique : jamais utilisée par l'AppImage.
  await assert.rejects(appimage.situation({ env, home: h, responds: no }), /déjà installé sur cet ordinateur/);
  // … sauf pour ouvrir le Charly qui tourne déjà.
  const open = await appimage.situation({ env, home: h, responds: yes });
  assert.equal(open.action, 'ouvrir');
  assert.equal(open.config.port, 3077);
  fs.writeFileSync(p.marker, 'AppImage');
  assert.equal((await appimage.situation({ env, home: h, responds: no })).action, 'demarrer');
});

test('Lanceur : données ou programme d’une installation classique sans configuration : refus', { skip: process.platform !== 'linux' && 'Linux uniquement' }, async t => {
  const { h, env } = home(t);
  const data = path.join(env.XDG_DATA_HOME, 'bibliotheque-charly', 'data');
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'library.sqlite'), 'pas vide');
  await assert.rejects(appimage.situation({ env, home: h, responds: no }), /contient déjà|INSTALLER/);
  fs.rmSync(data, { recursive: true });
  const prog = path.join(env.XDG_DATA_HOME, 'bibliotheque-charly', 'application');
  fs.mkdirSync(prog, { recursive: true });
  for (const f of ['server.js', 'package.json']) fs.writeFileSync(path.join(prog, f), '');
  await assert.rejects(appimage.situation({ env, home: h, responds: no }), /installation classique/);
});

test('Premier démarrage : hôte, origine, jeton, validation, une seule création', { skip: process.platform !== 'linux' && 'Linux uniquement' }, async t => {
  const port = await appimage.freePort({ except: [] });
  let created = 0;
  const evil = '"><script>alert(1)</script>';
  const first = await appimage.firstRunServer({ port, target: 3099, token: 'jeton-de-test-0123456789',
    defaults: { calibreCandidates: [{ dir: '/livres/' + evil }] },
    create: async c => { created++; assert.equal(c.adminName, 'Maman'); assert.equal(c.calibreRoot, '/livres'); return { ok: true }; } });
  t.after(() => first.close());
  const base = `http://127.0.0.1:${port}`;
  assert.match(first.url, /#jeton=jeton-de-test-0123456789$/);
  const pageRes = await fetch(base + '/premier-demarrage');
  assert.equal(pageRes.status, 200);
  assert.match(pageRes.headers.get('content-security-policy'), /connect-src 'self' http:\/\/127\.0\.0\.1:3099/);
  assert.match(pageRes.headers.get('content-security-policy'), /script-src 'self'/);
  const html = await pageRes.text();
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /jeton-de-test/);
  assert.match(await (await fetch(base + '/premier-demarrage.js')).text(), /127\.0\.0\.1:3099/);
  const http = require('node:http');
  const host = await new Promise(r => http.get(base + '/', { headers: { Host: 'exemple.test' } }, res => { res.resume(); r(res.statusCode); }));
  assert.equal(host, 403);
  const post = (body, origin = base) => fetch(base + '/premier-demarrage', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) });
  const good = { jeton: 'jeton-de-test-0123456789', nom: 'Maman', motDePasse: 'une phrase assez longue', calibre: '/livres' };
  assert.equal((await post(good, 'http://exemple.test')).status, 403);
  assert.equal((await post(good, null)).status, 403);
  assert.equal((await post({ ...good, jeton: 'jeton-de-test-012345678X' })).status, 403);
  assert.equal((await post({ ...good, jeton: 'court' })).status, 403);
  assert.equal((await post({ ...good, motDePasse: 'court' })).status, 400);
  assert.equal((await post({ ...good, calibre: 'relatif' })).status, 400);
  assert.equal(created, 0);
  assert.equal((await post(good)).status, 200);
  assert.deepEqual(await first.done, { ok: true });
  assert.equal((await post(good)).status, 409);
  assert.equal(created, 1);
});

test('Échec de création : message rendu, nouvel essai possible', { skip: process.platform !== 'linux' && 'Linux uniquement' }, async t => {
  const port = await appimage.freePort();
  let n = 0;
  const first = await appimage.firstRunServer({ port, target: 3098, token: 'jeton-test-abcdefghij', defaults: {},
    create: async () => { if (++n === 1) throw new appimage.AppImageError('Disque plein.', 'Libérez de la place.'); return { ok: true }; } });
  t.after(() => first.close());
  const base = `http://127.0.0.1:${port}`;
  const post = () => fetch(base + '/premier-demarrage', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ jeton: 'jeton-test-abcdefghij', nom: 'Admin', motDePasse: 'une phrase assez longue', calibre: '/livres' }) });
  const r1 = await post();
  assert.equal(r1.status, 400);
  assert.match((await r1.json()).error, /Disque plein\. Libérez de la place\./);
  assert.equal((await post()).status, 200);
});

test('Menu des applications : lanceur de l’AppImage, jamais celui d’une installation classique', { skip: process.platform !== 'linux' && 'Linux uniquement' }, t => {
  const { h, env } = home(t);
  assert.equal(appimage.installLauncher({ env, home: h }).installed, false, 'hors AppImage : rien');
  const withImage = { ...env, APPIMAGE: path.join(h, 'Mes "applis" $HOME', 'Charly 100%.AppImage') };
  const r = appimage.installLauncher({ env: withImage, home: h });
  assert.equal(r.installed, true);
  const text = fs.readFileSync(r.file, 'utf8');
  assert.match(text, /Exec=".*Mes \\"applis\\" \\\$HOME\/Charly 100%%\.AppImage"/);
  assert.ok(fs.existsSync(path.join(env.XDG_DATA_HOME, 'icons', 'hicolor', 'scalable', 'apps', 'bibliotheque-charly.svg')));
  fs.writeFileSync(r.file, '[Desktop Entry]\nExec=/ailleurs/CHARLY.sh ouvrir\n');
  assert.equal(appimage.installLauncher({ env: withImage, home: h }).reason, 'lanceur existant');
  assert.match(fs.readFileSync(r.file, 'utf8'), /CHARLY\.sh/);
});
