// Charly v8.1 — espace Gestion : liste, modifications groupées, journal et annulation.
// Lancer : node tests/admin.test.js   (Node 22+, aucune dépendance)
const { DatabaseSync } = require('node:sqlite');
const assert = require('assert');
const raw = new DatabaseSync(':memory:');
const db = {
  exec: s => raw.exec(s),
  prepare: s => { const st = raw.prepare(s); const clean = a => a.map(x => (x && typeof x === 'object') ? Object.fromEntries(Object.entries(x).filter(([k]) => new RegExp('@' + k + '\\b').test(s))) : x);
    return { get: (...a) => st.get(...clean(a)), all: (...a) => st.all(...clean(a)), run: (...a) => st.run(...clean(a)) }; },
  transaction: fn => (...a) => { raw.exec('SAVEPOINT t'); try { const r = fn(...a); raw.exec('RELEASE t'); return r; } catch (e) { raw.exec('ROLLBACK TO t'); raw.exec('RELEASE t'); throw e; } }
};
db.exec(`CREATE TABLE books(id TEXT PRIMARY KEY,title,author,series DEFAULT '',series_index DEFAULT '',type DEFAULT 'livre',category DEFAULT 'tout public',
  bd_style DEFAULT 'autre',book_style DEFAULT '',hidden INTEGER DEFAULT 0,cover_path DEFAULT '',added_at,formats DEFAULT '[]',isbn DEFAULT '',calibre_id,search_key DEFAULT '',updated_at);
  CREATE TABLE charly_book_summaries(book_id,summary,updated_at);`);
const ins = db.prepare('INSERT INTO books(id,title,author,type,book_style,bd_style,series,series_index,isbn,hidden) VALUES(?,?,?,?,?,?,?,?,?,?)');
ins.run('1', 'Le Hobbit', 'Tolkien', 'livre', 'fantastique', 'autre', '', '', '978', 0);
ins.run('2', 'Dune', 'Herbert', 'livre', '', 'autre', 'Dune', '', '', 0);
ins.run('3', 'Astérix 1', 'Goscinny', 'bd', '', 'humour', 'Astérix', '1', '', 0);
ins.run('4', 'Inconnu', 'X', 'livre', '', 'autre', '', '', '', 1);
const normalize = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const rebuild = id => { const b = db.prepare('SELECT * FROM books WHERE id=?').get(id); db.prepare('UPDATE books SET search_key=? WHERE id=?').run(normalize([b.title, b.author, b.series, b.book_style].join(' ')), id); };
['1', '2', '3', '4'].forEach(rebuild);
const handlers = {};
const app = { get: (p, f) => handlers['GET ' + p] = f, post: (p, f) => handlers['POST ' + p] = f };
require('../admin-module.js')(app, db, { isAdminProfile: p => p === 'Admin', getCategories: () => ['enfants', 'ado', 'adultes', 'tout public'],
  BD_STYLES: ['humour', 'aventure', 'autre'], normalize, rebuildBookSearchKey: rebuild });
const call = (m, p, { query = {}, body = {} } = {}) => { let out; const res = { status(c) { this.c = c; return this; }, json(o) { out = { code: this.c || 200, ...o }; } }; handlers[m + ' ' + p]({ query, body }, res); return out; };
const list = q => call('GET', '/api/admin/books', { query: { profile: 'Admin', ...q } });
const bulk = body => call('POST', '/api/admin/books/bulk', { body: { profile: 'Admin', ...body } });
const book = id => db.prepare('SELECT * FROM books WHERE id=?').get(id);
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('✔', name); };

ok('réservé à l’administrateur', () => { assert.equal(list({ profile: 'Enfant' }).code, 403); assert.equal(bulk({ profile: 'Enfant', ids: ['1'], changes: { category: 'ado' } }).code, 403); });
ok('liste, tri et compteurs « à traiter »', () => {
  const r = list({ withCounts: '1', sort: 'title' });
  assert.equal(r.total, 4); assert.deepEqual(r.items.map(b => b.id), ['3', '2', '4', '1']);
  assert.equal(r.issues.no_style, 1); assert.equal(r.issues.no_isbn, 2); assert.equal(r.issues.no_index, 1); assert.equal(r.issues.hidden, 1);
});
ok('tri par série (numéro de tome décimal)', () => { const r = list({ sort: 'series' }); assert.equal(r.code, 200); assert.deepEqual(r.items.map(b => b.id), ['1', '4', '3', '2']); });
ok('filtres : recherche, type, problème', () => {
  assert.equal(list({ q: 'tolkien' }).total, 1); assert.equal(list({ type: 'bd' }).total, 1);
  assert.deepEqual(list({ issue: 'no_style' }).items.map(b => b.id).sort(), ['2', '4']);
  assert.equal(list({ idsOnly: '1', type: 'livre' }).ids.length, 3);
});
ok('aperçu : rien n’est écrit', () => {
  const r = bulk({ ids: ['1', '2', '3'], changes: { category: 'ado' }, preview: true });
  assert.equal(r.preview, true); assert.equal(r.books, 3); assert.equal(r.perField.category.changes, 3);
  assert.equal(book('1').category, 'tout public');
});
let batch;
ok('application : modifie, journalise, recalcule la recherche', () => {
  const r = bulk({ ids: ['1', '2', '3'], changes: { category: 'ado', book_style: 'Science Fiction' } });
  batch = r.batchId;
  assert.ok(batch); assert.equal(book('2').category, 'ado'); assert.equal(book('2').book_style, 'science fiction');
  assert.equal(book('1').book_style, 'science fiction');
  assert.equal(book('3').book_style, '', 'le genre ne s’applique pas aux BD'); assert.equal(r.skipped.wrongType, 1);
  assert.ok(book('2').search_key.includes('science fiction'));
});
ok('journal : un lot avec son libellé', () => {
  const j = call('GET', '/api/admin/journal', { query: { profile: 'Admin' } });
  assert.equal(j.batches.length, 1); assert.equal(j.batches[0].books, 3); assert.match(j.batches[0].label, /catégorie → ado/);
});
ok('annulation : anciennes valeurs, sauf celles modifiées depuis', () => {
  bulk({ ids: ['1'], changes: { category: 'adultes' } });          // modifiée depuis : ne doit pas être écrasée
  const r = call('POST', '/api/admin/undo', { body: { profile: 'Admin', batchId: batch } });
  assert.equal(r.conflicts, 1);
  assert.equal(book('2').category, 'tout public'); assert.equal(book('2').book_style, '');
  assert.equal(book('1').category, 'adultes'); assert.equal(book('1').book_style, 'fantastique');
  assert.equal(call('POST', '/api/admin/undo', { body: { profile: 'Admin', batchId: batch } }).code, 404);
});
ok('édition d’un seul champ (cellule)', () => { bulk({ ids: ['2'], changes: { series_index: '1,5' } }); assert.equal(book('2').series_index, '1.5'); });
ok('masquer / afficher', () => { bulk({ ids: ['1', '4'], changes: { hidden: '0' } }); assert.equal(book('4').hidden, 0); bulk({ ids: ['4'], changes: { hidden: true } }); assert.equal(book('4').hidden, 1); });
ok('valeurs refusées : catégorie inconnue, titre vide, champ non modifiable, style BD inconnu', () => {
  assert.equal(bulk({ ids: ['1'], changes: { category: 'pirates' } }).code, 400);
  assert.equal(bulk({ ids: ['1'], changes: { title: '  ' } }).code, 400);
  assert.equal(bulk({ ids: ['1'], changes: { folder_path: '/tmp' } }).code, 400);
  assert.equal(bulk({ ids: ['3'], changes: { bd_style: 'gore' } }).code, 400);
  assert.equal(bulk({ ids: [], changes: { category: 'ado' } }).code, 400);
});
ok('changer le type puis le style dans le même lot', () => {
  const r = bulk({ ids: ['2'], changes: { type: 'bd', bd_style: 'aventure' } });
  assert.equal(r.skipped.wrongType, 0); assert.equal(book('2').type, 'bd'); assert.equal(book('2').bd_style, 'aventure');
});
console.log(`\n${n}/${n} tests passés`);
