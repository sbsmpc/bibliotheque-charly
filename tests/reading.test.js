// Charly v8.0 — migration du suivi de lecture et règles de reading-core.js
// Lancer : node tests/reading.test.js   (Node 22+, aucune dépendance)
const { DatabaseSync } = require('node:sqlite');
const assert = require('assert');
const raw = new DatabaseSync(':memory:');
const db = {
  exec: s => raw.exec(s),
  prepare: s => { const st = raw.prepare(s); return { get: (...a) => st.get(...a), all: (...a) => st.all(...a), run: (...a) => st.run(...a) }; },
  transaction: fn => (...a) => { raw.exec('SAVEPOINT t'); try { const r = fn(...a); raw.exec('RELEASE t'); return r; } catch (e) { raw.exec('ROLLBACK TO t'); raw.exec('RELEASE t'); throw e; } }
};
db.exec(`CREATE TABLE books(id TEXT PRIMARY KEY,title,author,series DEFAULT '',series_index DEFAULT '',type DEFAULT 'livre',category DEFAULT 'tout public',bd_style DEFAULT 'autre',book_style DEFAULT '',hidden INTEGER DEFAULT 0,cover_path DEFAULT '',added_at,formats DEFAULT '[]',files DEFAULT '[]',isbn DEFAULT '');
CREATE TABLE ratings(profile TEXT NOT NULL,book_id TEXT NOT NULL,read INTEGER DEFAULT 0,rating INTEGER DEFAULT 0,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(profile,book_id));
CREATE TABLE charly_shelf(profile TEXT NOT NULL,book_id TEXT NOT NULL,status TEXT NOT NULL,comment TEXT NOT NULL DEFAULT '',started_at TEXT,finished_at TEXT,added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(profile,book_id));
CREATE TABLE charly_book_summaries(book_id,source,stamp,summary,updated_at);`);
for (let i = 1; i <= 12; i++) db.prepare("INSERT INTO books(id,title,author,series,series_index) VALUES(?,?,?,?,?)").run(String(i), 'Livre ' + i, 'Auteur', i <= 3 ? 'Saga' : '', i <= 3 ? String(i) : '');
const legacy = db.prepare('INSERT INTO ratings(profile,book_id,read,rating,updated_at) VALUES(?,?,?,?,?)');
legacy.run('A', '1', 1, 5, '2026-05-09 07:00:00');   // 5★ → 😍
legacy.run('A', '2', 1, 4, '2026-05-09 07:00:00');   // 4★ → 😍
legacy.run('A', '3', 1, 3, '2026-05-09 07:00:00');   // 3★ → 👍
legacy.run('A', '4', 1, 2, '2026-05-09 07:00:00');   // 2★ → 😐
legacy.run('A', '5', 1, 1, '2026-05-09 07:00:00');   // 1★ → 👎
legacy.run('A', '6', 1, 0, '2026-05-09 07:00:00');   // lu sans note
legacy.run('A', '7', 0, 3, '2026-05-09 07:00:00');   // noté sans case « lu » : lu quand même
legacy.run('A', '8', 0, 0, '2026-05-09 07:00:00');   // ligne vide : ignorée
const shelfRow = db.prepare('INSERT INTO charly_shelf(profile,book_id,status,comment,started_at,finished_at) VALUES(?,?,?,?,?,?)');
shelfRow.run('A', '1', 'lu', 'Super', null, '2025-12-10');
shelfRow.run('A', '9', 'a_lire', '', null, null);
shelfRow.run('A', '6', 'a_lire', '', null, null);    // déjà lu : ne redescend pas en envie
shelfRow.run('A', '10', 'en_cours', '', '2026-11-01 10:00:00', null);

const core = require('../reading-core.js');
core.installSchema(db);
const { schema,insertAccount } = require('../accounts');
db.exec(schema);
require('../privacy').installPrivacy(db);
insertAccount(db,{key:'Admin',name:'Admin',role:'admin',enabled:1});
insertAccount(db,{key:'A',name:'A',role:'adult',enabled:1});
insertAccount(db,{key:'B',name:'B',role:'adult',enabled:1});
const handlers = {};
const app = { get: (p, f) => handlers['GET ' + p] = f, post: (p, f) => handlers['POST ' + p] = f };
const api = core.mount(app, db, { getProfiles: () => ['A', 'B', 'Admin'], isAdminProfile: p => p === 'Admin', isVisibleToProfile: () => true });
const call = (m, p, { query = {}, body = {}, params = {} } = {}) => { let out; const res = { status(c) { this.c = c; return this; }, json(o) { out = { code: this.c || 200, ...o }; } }; handlers[m + ' ' + p]({ query, body, params }, res); return out; };
const row = (p, id) => db.prepare('SELECT * FROM charly_reading WHERE profile=? AND book_id=?').get(p, id);
const reads = (p, id) => db.prepare('SELECT finished_at FROM charly_reading_log WHERE profile=? AND book_id=? ORDER BY id').all(p, id).map(r => r.finished_at);
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('✔', name); };

ok('conversion des étoiles : ≥4 😍, 3 👍, 2 😐, 1 👎, 0 sans avis', () => {
  assert.deepEqual(['1', '2', '3', '4', '5', '6'].map(id => row('A', id).appreciation), ['adore', 'adore', 'bien', 'moyen', 'pas_aime', null]);
});
ok('tous les anciens « lus » restent lus', () => { for (const id of ['1', '2', '3', '4', '5', '6', '7']) assert.equal(row('A', id).status, 'lu'); });
ok('une ligne v7 vide n’est pas migrée', () => assert.equal(row('A', '8'), undefined));
ok('date du carnet conservée, sinon date d’enregistrement v7 (approximative)', () => {
  assert.equal(row('A', '1').finished_at, '2025-12-10'); assert.equal(row('A', '2').finished_at, '2026-05-09'); assert.deepEqual(reads('A', '2'), ['2026-05-09']);
  assert.equal(db.prepare("SELECT approx FROM charly_reading_log WHERE profile='A' AND book_id='2'").get().approx, 1);
  assert.equal(db.prepare("SELECT approx FROM charly_reading_log WHERE profile='A' AND book_id='1'").get().approx, 0);
});
ok('commentaire et date d’ajout v7 conservés', () => { assert.equal(row('A', '1').comment, 'Super'); assert.equal(row('A', '2').added_at, '2026-05-09 07:00:00'); });
ok('« à lire » → envie, « en cours » conservé, un livre lu ne redescend pas', () => { assert.equal(row('A', '9').status, 'envie'); assert.equal(row('A', '10').status, 'en_cours'); assert.equal(row('A', '6').status, 'lu'); });
ok('migration exécutée une seule fois', () => { const before = db.prepare('SELECT COUNT(*) n FROM charly_reading_log').get().n; core.installSchema(db); assert.equal(db.prepare('SELECT COUNT(*) n FROM charly_reading_log').get().n, before); });
ok('anciennes tables intactes', () => { assert.equal(db.prepare('SELECT COUNT(*) n FROM ratings').get().n, 8); assert.equal(db.prepare('SELECT COUNT(*) n FROM charly_shelf').get().n, 4); });
ok('vue de compatibilité : 😍 vaut 5 étoiles', () => assert.equal(db.prepare("SELECT rating FROM charly_reading_stars WHERE profile='A' AND book_id='2'").get().rating, 5));

ok('envie → en cours (date de début) → lu (date choisie)', () => {
  api.setReading('B', '11', { status: 'envie' });
  api.setReading('B', '11', { status: 'en_cours' });
  assert.ok(row('B', '11').started_at);
  api.setReading('B', '11', { status: 'lu', finishedAt: '2026-10-03', appreciation: 'bien' });
  assert.deepEqual(reads('B', '11'), ['2026-10-03']); assert.equal(row('B', '11').finished_at, '2026-10-03');
});
ok('relecture : une seconde date, la plus récente fait foi', () => { api.setReading('B', '11', { status: 'lu', reread: true, finishedAt: '2026-11-20' }); assert.deepEqual(reads('B', '11'), ['2026-10-03', '2026-11-20']); assert.equal(row('B', '11').finished_at, '2026-11-20'); });
ok('re-cliquer « lu » sans relecture ne duplique pas', () => { api.setReading('B', '11', { status: 'lu' }); assert.equal(reads('B', '11').length, 2); });
ok('aller-retour hésitant le même jour : pas de doublon', () => { api.setReading('B', '12', { status: 'lu' }); api.setReading('B', '12', { status: 'envie' }); api.setReading('B', '12', { status: 'lu' }); assert.equal(reads('B', '12').length, 1); });
ok('appréciation effaçable, inchangée si non fournie', () => { api.setReading('B', '11', { comment: 'ok' }); assert.equal(row('B', '11').appreciation, 'bien'); api.setReading('B', '11', { appreciation: null }); assert.equal(row('B', '11').appreciation, null); });
ok('retirer le livre efface aussi l’historique', () => { api.setReading('B', '12', { status: null }); assert.equal(row('B', '12'), undefined); assert.equal(reads('B', '12').length, 0); });
ok('dates futures et invalides refusées', () => { assert.throws(() => api.setReading('B', '11', { status: 'lu', finishedAt: '2999-01-01' })); assert.throws(() => api.setReading('B', '11', { status: 'lu', finishedAt: '2026-02-30' })); });
ok('statut et appréciation invalides refusés', () => { assert.throws(() => api.setReading('B', '11', { status: 'fini' })); assert.throws(() => api.setReading('B', '11', { appreciation: 'super' })); });
ok('supprimer la dernière lecture datée → le livre repasse « en cours »', () => {
  api.setReading('B', '1', { status: 'lu', finishedAt: '2026-01-05' });
  const id = db.prepare("SELECT id FROM charly_reading_log WHERE profile='B' AND book_id='1'").get().id;
  assert.equal(call('POST', '/api/me/reading/log', { body: { profile: 'B', id, remove: true } }).code, 200);
  assert.equal(row('B', '1').status, 'en_cours');
});
ok('personne ne peut modifier le suivi d’un autre', () => {
  assert.equal(call('POST', '/api/me/reading', { body: { profile: 'B', target: 'A', bookId: '11', status: 'envie' } }).code, 403);
  assert.equal(call('POST', '/api/me/reading', { body: { profile: 'Admin', target: 'B', bookId: '2', status: 'envie' } }).code, 403);
});
ok('Mes lectures : listes, statistiques et lectures sans date', () => {
  const r = call('GET', '/api/me/readings', { query: { profile: 'A' } });
  assert.equal(r.lus.length, 7); assert.equal(r.envies.length, 1); assert.equal(r.enCours.length, 1);
  assert.equal(r.stats.loved, 2); assert.equal(r.stats.undated, 0); assert.equal(r.stats.perYear['2025'], 1); assert.equal(r.stats.perYear['2026'], 6);
});
ok('fiche livre : série, position et tomes lus', () => {
  const d = call('GET', '/api/books/:id/detail', { query: { profile: 'A' }, params: { id: '2' } });
  assert.equal(d.series.total, 3); assert.equal(d.series.position, 1); assert.equal(d.series.read, 3); assert.equal(d.series.prev.id, '1'); assert.equal(d.series.next.id, '3');
  assert.equal(d.reading.status, 'lu');
});
ok('fiche livre : avis privé par défaut et partage granulaire', () => {
  const get=()=>call('GET','/api/books/:id/detail',{query:{profile:'B'},params:{id:'1'}}).family;
  assert.deepEqual(get(),[]);
  db.exec("INSERT INTO charly_reading_shares(account_id,book_id,share_comment) SELECT id,'1',1 FROM charly_accounts WHERE legacy_key='A'");
  assert.deepEqual(get(),[{profile:'A',status:null,appreciation:null,comment:'Super'}]);
});
ok('corriger une date approximative la rend exacte', () => {
  const id = db.prepare("SELECT id FROM charly_reading_log WHERE profile='A' AND book_id='3'").get().id;
  call('POST', '/api/me/reading/log', { body: { profile: 'A', id, finishedAt: '2024-07-14' } });
  assert.deepEqual(db.prepare('SELECT finished_at, approx FROM charly_reading_log WHERE id=?').get(id), { finished_at: '2024-07-14', approx: 0 });
});

// Correctif v8.0.1 : base déjà migrée par la v8.0 (anciens « lus » sans date) → dates v7 rétablies.
ok('v8.0.1 : rétablit les dates v7 d’une base migrée par la v8.0, sans toucher aux dates saisies', () => {
  const raw2 = new DatabaseSync(':memory:');
  const db2 = { exec: s => raw2.exec(s), prepare: s => { const st = raw2.prepare(s); return { get: (...a) => st.get(...a), all: (...a) => st.all(...a), run: (...a) => st.run(...a) }; }, transaction: db.transaction.bind(null) };
  db2.transaction = fn => (...a) => { raw2.exec('SAVEPOINT t'); try { const r = fn(...a); raw2.exec('RELEASE t'); return r; } catch (e) { raw2.exec('ROLLBACK TO t'); raw2.exec('RELEASE t'); throw e; } };
  db2.exec(`CREATE TABLE ratings(profile,book_id,read,rating,updated_at);
    INSERT INTO ratings VALUES('A','1',1,5,'2026-05-09 07:00:00'),('A','2',1,0,'2026-06-01 08:00:00');
    CREATE TABLE charly_meta(key TEXT PRIMARY KEY, value TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO charly_meta(key,value,updated_at) VALUES('reading_v8_migrated','{}','2026-11-23 16:30:00');
    CREATE TABLE charly_reading(profile,book_id,status,appreciation,comment DEFAULT '',started_at,finished_at,added_at,updated_at,PRIMARY KEY(profile,book_id));
    INSERT INTO charly_reading(profile,book_id,status,appreciation) VALUES('A','1','lu','adore'),('A','2','lu',NULL),('A','3','lu',NULL);
    CREATE TABLE charly_reading_log(id INTEGER PRIMARY KEY AUTOINCREMENT,profile,book_id,finished_at,created_at);
    INSERT INTO charly_reading_log(profile,book_id,finished_at,created_at) VALUES('A','1',NULL,'2026-11-23 16:30:00'),('A','2','2025-03-03','2026-11-23 16:30:00'),('A','3',NULL,'2026-11-23 17:00:00');`);
  core.installSchema(db2);
  const logs = db2.prepare('SELECT book_id, finished_at, approx FROM charly_reading_log ORDER BY book_id').all().map(r => ({ ...r }));
  assert.deepEqual(logs, [{ book_id: '1', finished_at: '2026-05-09', approx: 1 }, { book_id: '2', finished_at: '2025-03-03', approx: 0 }, { book_id: '3', finished_at: null, approx: 0 }]);
  assert.equal(db2.prepare("SELECT finished_at FROM charly_reading WHERE book_id='1'").get().finished_at, '2026-05-09');
  core.installSchema(db2); // une seule fois
  assert.equal(db2.prepare("SELECT value FROM charly_meta WHERE key='reading_v8_dates_restored'").get().value, '1');
});
console.log(`\n${n}/${n} tests passés`);
