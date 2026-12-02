'use strict';
// Lot 1e — identification des schémas historiques et refus des schémas inconnus.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { detect, detectPair, describe, SUPPORTED } = require('../migrations/schema-detect');
const { migrate } = require('../migrations/v9-alpha2');
const guard = require('../migrations/a21-startup-guard');
const { extract } = require('../scripts/dev/extract-schema');
const signatures = require('../migrations/schema-signatures.json');

const fixture = name => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
class Adapter { constructor(f) { this.db = new DatabaseSync(f, { readOnly: true }); } prepare(s) { return this.db.prepare(s); } close() { this.db.close(); } }

function workdir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-schéma l’été '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function build(dir, name, ...sql) {
  const db = new DatabaseSync(path.join(dir, name));
  for (const s of sql) db.exec(s);
  return db;
}
function pair(t, librarySql, videoSql = fixture('videos-alpha1.sql'), extra = '') {
  const dir = workdir(t);
  build(dir, 'library.sqlite', librarySql, "INSERT INTO charly_profiles(name,birth_date,is_admin) VALUES('Admin','1980-01-01',1)", extra).close();
  build(dir, 'videos.sqlite', videoSql).close();
  fs.writeFileSync(path.join(dir, 'operator.hash'), 'a'.repeat(32) + ':' + 'b'.repeat(128));
  return dir;
}
const open = (dir, n) => new DatabaseSync(path.join(dir, n + '.sqlite'), { readOnly: true });

test('versions prises en charge déclarées explicitement', () => {
  assert.deepEqual(SUPPORTED, [
    { schema: 1, software: ['7.22.0'] },
    { schema: 2, software: ['8.4.0', '9.0.0-alpha.1'] },
    { schema: 3, software: ['9.0.0-alpha.2'] },
    { schema: 4, software: ['9.1.0'] }
  ]);
});

test('schéma 1 : DDL réel v7.22 reconnu', t => {
  const db = build(workdir(t), 'l.sqlite', fixture('library-v7.22.sql'));
  const r = detect(db, 'library');
  assert.equal(r.status, 'known');
  assert.equal(r.schema, 1);
  assert.deepEqual(r.unknown, []);
  db.close();
});

test('schéma 2 : DDL Alpha 1 reconnu comme v8.4.0 / alpha.1', t => {
  const dir = workdir(t);
  const l = build(dir, 'l.sqlite', fixture('library-alpha1.sql'));
  const v = build(dir, 'v.sqlite', fixture('videos-alpha1.sql'));
  assert.equal(detect(l, 'library').schema, 2);
  assert.deepEqual(detect(l, 'library').software, ['8.4.0', '9.0.0-alpha.1']);
  assert.equal(detect(v, 'videos').schema, 2);
  assert.equal(detectPair(l, v).compatible, true);
  l.close(); v.close();
});

test('schéma 3 : base réellement migrée par Alpha 2', t => {
  const dir = pair(t, fixture('library-alpha1.sql'));
  migrate(dir, 'Admin');
  const l = open(dir, 'library'), v = open(dir, 'videos');
  const found = detectPair(l, v);
  assert.equal(found.library.schema, 3);
  assert.equal(found.videos.schema, 4, 'vidéothèque identique aux schémas 3 et 4 : reconnue au plus récent');
  assert.equal(found.compatible, true);
  l.close(); v.close();
});

test('mise à niveau commencée : niveau atteint et éléments suivants signalés', t => {
  const db = build(workdir(t), 'l.sqlite', fixture('library-v7.22.sql'), 'CREATE TABLE charly_meta(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT)');
  const r = detect(db, 'library');
  assert.equal(r.status, 'known');
  assert.equal(r.schema, 1);
  assert.deepEqual(r.ahead, ['charly_meta']);
  assert.match(describe(r), /mise à niveau commencée/);
  db.close();
});

test('refus : table inconnue, colonne inconnue, base trop ancienne', t => {
  const dir = workdir(t);
  const a = build(dir, 'a.sqlite', fixture('library-alpha1.sql'), 'CREATE TABLE plugin_maison(x)');
  const b = build(dir, 'b.sqlite', fixture('library-alpha1.sql'), 'ALTER TABLE books ADD COLUMN note_perso TEXT');
  const c = build(dir, 'c.sqlite', 'CREATE TABLE books(id TEXT PRIMARY KEY, title TEXT)');
  assert.deepEqual([detect(a, 'library').status, detect(a, 'library').unknown], ['unknown', ['plugin_maison']]);
  assert.deepEqual([detect(b, 'library').status, detect(b, 'library').unknown], ['unknown', ['books.note_perso']]);
  const old = detect(c, 'library');
  assert.equal(old.status, 'unknown');
  assert.ok(old.missing.includes('charly_profiles'));
  assert.match(describe(old), /7\.22\.0 et ultérieures/);
  for (const db of [a, b, c]) db.close();
});

test('base vide et type de base invalide', t => {
  const db = build(workdir(t), 'e.sqlite');
  assert.equal(detect(db, 'library').status, 'empty');
  assert.throws(() => detect(db, 'autre'), /Type de base invalide/);
  db.close();
});

test('refus du mélange de bases issues de versions différentes', t => {
  const migrated = pair(t, fixture('library-alpha1.sql'));
  migrate(migrated, 'Admin');
  const dir = workdir(t);
  const v = build(dir, 'v.sqlite', fixture('videos-alpha1.sql'));
  const l = open(migrated, 'library');
  const found = detectPair(l, v);
  assert.equal(found.compatible, false);
  assert.match(found.problems[0], /ne jamais mélanger/);
  l.close(); v.close();
});

for (const [label, librarySql, extra, message] of [
  ['schéma 1 (v7.22)', fixture('library-v7.22.sql'), '', /Charly 7\.22/],
  ['schéma inconnu', fixture('library-alpha1.sql'), 'CREATE TABLE plugin_maison(x)', /éléments inconnus/]
]) {
  test(`migration Alpha 2 refusée sans rien modifier : ${label}`, t => {
    const dir = pair(t, librarySql, fixture('videos-alpha1.sql'), extra);
    const before = ['library.sqlite', 'videos.sqlite'].map(f => sha(path.join(dir, f)));
    assert.throws(() => migrate(dir, 'Admin'), message);
    assert.equal(fs.existsSync(path.join(dir, 'A2.1-MIGRATION.json')), false);
    assert.deepEqual(['library.sqlite', 'videos.sqlite'].map(f => sha(path.join(dir, f))), before);
  });
}

test('barrière de démarrage : base existante au schéma inconnu refusée', t => {
  const dir = pair(t, fixture('library-alpha1.sql'), fixture('videos-alpha1.sql'), 'CREATE TABLE plugin_maison(x)');
  assert.throws(() => guard(dir, Adapter, { initializing: true }), /Démarrage interdit : .*éléments inconnus/);
  const ok = pair(t, fixture('library-alpha1.sql'));
  assert.equal(guard(ok, Adapter, { initializing: true }), false);
});

test('les signatures correspondent au code : tout changement de schéma impose un nouveau niveau', () => {
  const current = extract(path.join(__dirname, '..'));
  const last = signatures.levels.at(-1);
  assert.deepEqual(current.library, last.library, 'Schéma bibliothèque modifié : régénérer schema-signatures.json avec un nouveau niveau');
  assert.deepEqual(current.videos, last.videos, 'Schéma vidéothèque modifié : régénérer schema-signatures.json avec un nouveau niveau');
});
