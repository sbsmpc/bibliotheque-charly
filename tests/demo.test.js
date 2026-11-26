'use strict';
// RC 1 — démonstration isolée : données fictives, réglages hérités ignorés, rien hors du
// dossier temporaire, effacement à l'arrêt.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('Démonstration isolée : connexion fictive, aucune donnée réelle touchée, nettoyage', { timeout: 5 * 60 * 1000 }, async t => {
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'charly maison '));
  const real = path.join(fakeHome, 'Calibre Library');
  fs.mkdirSync(real);
  fs.writeFileSync(path.join(real, 'metadata.db'), 'vraie bibliothèque');
  const saved = { ...process.env };
  t.after(() => { for (const k of Object.keys(process.env)) delete process.env[k]; Object.assign(process.env, saved); fs.rmSync(fakeHome, { recursive: true, force: true }); });
  // Réglages d'une vraie installation présents dans le terminal : la démonstration doit les ignorer.
  Object.assign(process.env, { HOME: fakeHome, XDG_CONFIG_HOME: path.join(fakeHome, '.config'), XDG_DATA_HOME: path.join(fakeHome, '.local/share'), XDG_CACHE_HOME: path.join(fakeHome, '.cache'),
    CALIBRE_ROOT: real, CHARLY_DATA_DIR: path.join(fakeHome, 'données'), KINDLE_MOUNT_PREFIXES: fakeHome + '/', CHARLY_CONFIG: path.join(fakeHome, 'config.json'), CHARLY_EXTERNAL_METADATA: 'oui' });
  const before = fs.readdirSync(fakeHome, { recursive: true }).sort();
  const { start } = require('../scripts/demo');
  const demo = await start({ livres: 40, videos: 8 });
  try {
    assert.ok(demo.root.startsWith(os.tmpdir()) && !demo.root.startsWith(fakeHome));
    const base = demo.url.replace(/\/$/, '');
    const accounts = (await (await fetch(base + '/auth/avatars')).json()).accounts;
    assert.deepEqual(accounts.map(a => a.name).sort(), demo.family.map(f => f.name).sort());
    const admin = demo.family.find(f => f.role === 'admin');
    const login = await fetch(base + '/auth/login', { method: 'POST', redirect: 'manual', headers: { Origin: base }, body: new URLSearchParams({ id: accounts.find(a => a.name === admin.name).id, secret: admin.secret }) });
    assert.equal(login.status, 303);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const books = await (await fetch(base + '/api/books?limit=1', { headers: { Cookie: cookie } })).json();
    assert.equal(books.total > 0, true);
    // Recherches Internet coupées par défaut, même si le terminal les autorisait.
    assert.match(login.headers.get('content-security-policy') || '', /img-src 'self' data: blob:;/);
    assert.doesNotMatch(demo.log(), new RegExp(real.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  } finally { await demo.stop(); }
  assert.equal(fs.existsSync(demo.root), false, 'dossier temporaire effacé');
  assert.deepEqual(fs.readdirSync(fakeHome, { recursive: true }).sort(), before, 'aucun fichier créé ou modifié dans la maison');
  assert.equal(fs.readFileSync(path.join(real, 'metadata.db'), 'utf8'), 'vraie bibliothèque');
});
