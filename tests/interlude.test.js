// Charly v8.3 — reprise des lectures enregistrées par un serveur v7 après la migration v8.
// Lancer : node tests/interlude.test.js   (Node 22+, aucune dépendance)
const { DatabaseSync } = require('node:sqlite');
const assert = require('assert');
const raw = new DatabaseSync(':memory:');
const db = {
  exec: s => raw.exec(s),
  prepare: s => { const st = raw.prepare(s); return { get: (...a) => st.get(...a), all: (...a) => st.all(...a), run: (...a) => st.run(...a) }; },
  transaction: fn => (...a) => { raw.exec('SAVEPOINT t'); try { const r = fn(...a); raw.exec('RELEASE t'); return r; } catch (e) { raw.exec('ROLLBACK TO t'); raw.exec('RELEASE t'); throw e; } }
};
db.exec(`CREATE TABLE books(id TEXT PRIMARY KEY,title,author);
CREATE TABLE ratings(profile TEXT NOT NULL,book_id TEXT NOT NULL,read INTEGER DEFAULT 0,rating INTEGER DEFAULT 0,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(profile,book_id));
CREATE TABLE charly_shelf(profile TEXT NOT NULL,book_id TEXT NOT NULL,status TEXT NOT NULL,comment TEXT NOT NULL DEFAULT '',started_at TEXT,finished_at TEXT,added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(profile,book_id));`);
const core = require('../reading-core');

// État v7 avant la migration
db.prepare("INSERT INTO ratings VALUES('A','lu-avant',1,3,'2026-05-01 10:00:00')").run();
db.prepare("INSERT INTO ratings VALUES('A','decoche',1,4,'2026-05-01 10:00:00')").run();
core.installSchema(db);
const migratedAt = db.prepare("SELECT updated_at FROM charly_meta WHERE key='reading_v8_migrated'").get().updated_at;
const later = '2099-01-01 08:00:00';   // forcément après la migration

// Période v7 : écritures du serveur v7 dans les anciennes tables
db.prepare('INSERT INTO ratings VALUES(?,?,?,?,?)').run('A', 'nouveau', 1, 5, later);          // coché lu + 5★
db.prepare('INSERT INTO ratings VALUES(?,?,?,?,?)').run('A', 'sans-note', 1, 0, later);        // coché lu sans note
db.prepare('UPDATE ratings SET rating=1, updated_at=? WHERE book_id=?').run(later, 'lu-avant'); // note changée
db.prepare('UPDATE ratings SET read=0, rating=0, updated_at=? WHERE book_id=?').run(later, 'decoche'); // décoché
db.prepare("INSERT INTO charly_shelf(profile,book_id,status,started_at,updated_at) VALUES('A','commence','en_cours',?,?)").run(later, later);
db.prepare("INSERT INTO charly_shelf(profile,book_id,status,updated_at) VALUES('A','envie','a_lire',?)").run(later);
db.prepare("INSERT INTO charly_shelf(profile,book_id,status,finished_at,updated_at) VALUES('A','nouveau','lu','2026-11-20',?)").run(later);
db.prepare("INSERT INTO ratings VALUES('A','ancien',1,2,?)").run(migratedAt); // même seconde que la migration : déjà migré

const report = core.recoverLegacyInterlude(db);
const r = id => db.prepare("SELECT * FROM charly_reading WHERE profile='A' AND book_id=?").get(id);
const logs = id => db.prepare("SELECT finished_at,approx FROM charly_reading_log WHERE profile='A' AND book_id=? ORDER BY id").all(id);
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('✔ ' + name); };

ok('lu + 5★ pendant la période v7 → Lu 😍', () => { assert.equal(r('nouveau').status, 'lu'); assert.equal(r('nouveau').appreciation, 'adore'); });
ok('la date saisie dans le carnet v7 remplace la date approximative', () => { assert.deepEqual(logs('nouveau').map(l => [l.finished_at, l.approx]), [['2026-11-20', 0]]); assert.equal(r('nouveau').finished_at, '2026-11-20'); });
ok('lu sans note → Lu sans appréciation, date approximative', () => { assert.equal(r('sans-note').status, 'lu'); assert.equal(r('sans-note').appreciation, null); assert.equal(logs('sans-note')[0].approx, 1); });
ok('note modifiée sur un livre déjà lu → appréciation mise à jour, pas de nouvelle lecture', () => { assert.equal(r('lu-avant').appreciation, 'pas_aime'); assert.equal(logs('lu-avant').length, 1); });
ok('un livre décoché n\'est jamais retiré du suivi', () => { assert.equal(r('decoche').status, 'lu'); assert.equal(report.decochesIgnores, 1); });
ok('carnet « en cours » et « à lire » repris', () => { assert.equal(r('commence').status, 'en_cours'); assert.equal(r('envie').status, 'envie'); });
ok('une ligne antérieure ou égale à la migration est ignorée', () => { assert.equal(r('ancien'), undefined); });
ok('compte rendu', () => { assert.equal(report.lus, 2); assert.equal(report.appreciations, 1); assert.equal(report.enCours, 1); assert.equal(report.envies, 1); assert.equal(report.datesCompletees, 1); });
ok('second démarrage : rien n\'est repris deux fois', () => {
  const again = core.recoverLegacyInterlude(db);
  assert.equal(again.lus + again.appreciations + again.envies + again.enCours + again.datesCompletees, 0);
  assert.equal(logs('nouveau').length, 1);
});
ok('une nouvelle période v7 plus tard est aussi reprise', () => {
  db.prepare("INSERT INTO ratings VALUES('A','plus-tard',1,3,'2099-02-01 08:00:00')").run();
  const third = core.recoverLegacyInterlude(db);
  assert.equal(third.lus, 1); assert.equal(r('plus-tard').appreciation, 'bien');
});
console.log(`\n${n}/10 tests passés`);
