'use strict';
// Accès SQLite (9.2) : node:sqlite avec l'API better-sqlite3 utilisée par Charly, mêmes réglages.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('../sqlite');

function tmp(t) { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'charly sqlite ')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; }

test('Lignes ordinaires, paramètres nommés et positionnels, itération, pragma', t => {
  const db = new Database(path.join(tmp(t), 'a.sqlite'));
  assert.equal(db.pragma('journal_mode = WAL', { simple: true }), 'wal');
  db.exec('CREATE TABLE t(id INTEGER PRIMARY KEY, nom TEXT)');
  const ins = db.prepare('INSERT INTO t(nom) VALUES(@nom)');
  assert.equal(ins.run({ nom: 'Hergé' }).changes, 1);
  // Clés en trop ignorées (comme better-sqlite3), y compris un nom qui n'apparaît que dans une chaîne.
  db.prepare("SELECT @nom AS n, '@autre' AS s").get({ nom: 'x', autre: 'y', inutile: 1 });
  db.prepare('INSERT INTO t(nom) VALUES(?)').run('Verne');
  const row = db.prepare('SELECT * FROM t WHERE nom=?').get('Hergé');
  assert.deepEqual(row, { id: 1, nom: 'Hergé' });
  assert.equal(Object.getPrototypeOf(row), Object.prototype);
  assert.equal(db.prepare('SELECT * FROM t WHERE nom=?').get('personne'), undefined);
  assert.deepEqual([...db.prepare('SELECT nom FROM t ORDER BY id').iterate()], [{ nom: 'Hergé' }, { nom: 'Verne' }]);
  assert.throws(() => db.prepare('SELECT * FROM t WHERE nom="Hergé"').all(), /no such column/, 'guillemets doubles : identifiants seulement');
  db.close();
});

test('Transactions : validation, annulation, imbrication par points de sauvegarde', t => {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE t(v INTEGER)');
  const add = v => db.prepare('INSERT INTO t VALUES(?)').run(v);
  db.transaction(() => { add(1); add(2); })();
  assert.throws(() => db.transaction(() => { add(3); throw Error('non'); })(), /non/);
  db.transaction(() => {
    add(4);
    assert.equal(db.inTransaction, true);
    try { db.transaction(() => { add(5); throw Error('interne'); })(); } catch {}
    add(6);
  })();
  assert.equal(db.inTransaction, false);
  assert.deepEqual(db.prepare('SELECT v FROM t ORDER BY v').all().map(r => r.v), [1, 2, 4, 6]);
});

test('Clés étrangères vérifiées, lecture seule, fichier obligatoire', t => {
  const dir = tmp(t), file = path.join(dir, 'b.sqlite');
  const db = new Database(file);
  db.exec('CREATE TABLE p(id TEXT PRIMARY KEY); CREATE TABLE c(p TEXT REFERENCES p(id))');
  assert.throws(() => db.prepare('INSERT INTO c VALUES(?)').run('absent'), /FOREIGN KEY/);
  db.close();
  const ro = new Database(file, { readonly: true, fileMustExist: true });
  assert.throws(() => ro.exec('INSERT INTO p VALUES(1)'), /readonly/);
  ro.close();
  assert.throws(() => new Database(path.join(dir, 'absent.sqlite'), { fileMustExist: true }), e => e.code === 'SQLITE_CANTOPEN');
  assert.equal(fs.existsSync(path.join(dir, 'absent.sqlite')), false);
});

// Tant que better-sqlite3 est installé (transition), on vérifie que les réglages sont les mêmes.
let Better = null;
try { Better = require('better-sqlite3'); } catch {}
test('Mêmes réglages que better-sqlite3', { skip: !Better && 'better-sqlite3 n’est plus installé' }, t => {
  const dir = tmp(t);
  const a = new Database(path.join(dir, 'a.sqlite')), b = new Better(path.join(dir, 'b.sqlite'));
  for (const p of ['foreign_keys', 'cache_size', 'busy_timeout', 'recursive_triggers', 'case_sensitive_like'])
    assert.equal(a.pragma(p, { simple: true }), b.pragma(p, { simple: true }), p);
  for (const [db, name] of [[a, 'node:sqlite'], [b, 'better-sqlite3']])
    assert.throws(() => db.prepare('SELECT "x" AS v').get(), /no such column/, name);
  a.close(); b.close();
});
