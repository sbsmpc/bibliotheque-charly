'use strict';
// Résumés manquants (9.1) : liste par auteur, Internet coupé respecté, résumé Internet servi tel quel
// et non écrasé par la lecture locale, annulation d'un lot (résumés, ISBN, auteurs), droits.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { build } = require('../scripts/dev/build-dataset');
const { startDataset } = require('./fixtures/dataset-server');

test('Résumés manquants : sans Internet, lot Internet servi et annulable', { timeout: 5 * 60 * 1000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly resumes '));
  const ds = await build({ livres: 30, videos: 2, sortie: root, graine: 43 });
  ds.env.CHARLY_EXTERNAL_METADATA = 'non';
  // Deux livres sans résumé : leur metadata.opf n'a pas de description.
  const lib = new DatabaseSync(path.join(ds.dataDir, 'library.sqlite'), { readOnly: true });
  const folders = lib.prepare("SELECT folder_path FROM books WHERE type='livre' LIMIT 2").all().map(r => r.folder_path);
  lib.close();
  for (const f of folders) {
    const opf = path.join(f, 'metadata.opf');
    if (fs.existsSync(opf)) fs.writeFileSync(opf, fs.readFileSync(opf, 'utf8').replace(/<(dc:)?description\b[^>]*>[\s\S]*?<\/(dc:)?description>/gi, ''));
  }
  const s = await startDataset(ds);
  t.after(() => s.stop());
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const admin = await s.as('Admin'), papa = await s.as('Papa');
  assert.equal((await papa.get('/api/admin/summaries?profile=Papa')).status, 403);
  assert.equal((await papa.post('/api/admin/summaries/fill', { profile: 'Papa', ids: ['x'] })).status, 403);

  const d = (await admin.get('/api/admin/summaries?profile=Admin')).data;
  assert.equal(d.internet.enabled, false);
  assert.ok(d.total > 0);
  assert.equal(d.total, d.counts.summary);
  assert.equal(d.counts.summary, d.authors.flatMap(a => a.books).filter(b => b.m.includes('s')).length);
  assert.equal(d.incomplete, d.authors.reduce((n, a) => n + a.count, 0));
  const id = d.authors.flatMap(a => a.books).find(b => b.m.includes('s')).id;
  const r = await admin.post('/api/admin/summaries/fill', { profile: 'Admin', ids: [id] });
  assert.equal(r.status, 503, 'Internet désactivé : aucune requête');

  // Un résumé trouvé sur Internet (lot simulé) : servi tel quel, compté, annulable.
  const db = new DatabaseSync(path.join(ds.dataDir, 'library.sqlite'));
  db.exec('PRAGMA busy_timeout=5000');
  db.prepare("INSERT INTO charly_book_summaries(book_id,source,stamp,summary) VALUES(?,?,?,?) ON CONFLICT(book_id) DO UPDATE SET source=excluded.source,stamp=excluded.stamp,summary=excluded.summary")
    .run(id, 'internet:Google Books', 'lot:essai-1', 'Résumé venu d’Internet, assez long pour compter comme un vrai résumé de livre.');
  // (9.2) Le même lot a aussi rempli un ISBN et un auteur (inscrits au journal) ; un second ISBN
  // a été retouché à la main depuis : l'annulation ne doit pas l'écraser.
  const [b1, b2, b3] = db.prepare("SELECT id,isbn,author FROM books WHERE hidden=0 AND id!=? LIMIT 3").all(id);
  const log = db.prepare("INSERT INTO charly_admin_journal(batch_id,profile,label,book_id,field,old_value,new_value) VALUES('essai-1','Admin','Compléter depuis Internet',?,?,?,?)");
  db.prepare("UPDATE books SET isbn='9782070612758' WHERE id=?").run(b1.id); log.run(b1.id, 'isbn', b1.isbn, '9782070612758');
  db.prepare("UPDATE books SET author='Auteur Trouvé' WHERE id=?").run(b2.id); log.run(b2.id, 'author', b2.author, 'Auteur Trouvé');
  db.prepare("UPDATE books SET isbn='9780000000002' WHERE id=?").run(b3.id); log.run(b3.id, 'isbn', b3.isbn, '9782266320481');
  db.close();
  const sum = (await admin.get(`/api/books/${encodeURIComponent(id)}/summary?profile=Admin`)).data;
  assert.equal(sum.source, 'Google Books');
  assert.match(sum.summary, /venu d’Internet/);
  assert.equal((await admin.get(`/api/books/${encodeURIComponent(id)}/summary?profile=Admin`)).data.source, 'Google Books', 'pas écrasé par la lecture locale');
  const after = (await admin.get('/api/admin/summaries?profile=Admin')).data;
  assert.equal(after.total, d.total - 1);
  assert.equal(after.lastBatch.batchId, 'essai-1');
  const u = (await admin.post('/api/admin/summaries/undo', { profile: 'Admin', batchId: 'essai-1' })).data;
  assert.deepEqual([u.removed, u.restored, u.conflicts], [1, 2, 1]);
  const check = new DatabaseSync(path.join(ds.dataDir, 'library.sqlite'), { readOnly: true });
  const row = i => check.prepare('SELECT isbn,author FROM books WHERE id=?').get(i);
  assert.equal(row(b1.id).isbn, b1.isbn);
  assert.equal(row(b2.id).author, b2.author);
  assert.equal(row(b3.id).isbn, '9780000000002', 'retouché à la main : gardé');
  check.close();
  assert.equal((await admin.post('/api/admin/summaries/undo', { profile: 'Admin', batchId: 'essai-1' })).status, 404);
  assert.equal((await admin.get('/api/admin/summaries?profile=Admin')).data.total, d.total);
});
