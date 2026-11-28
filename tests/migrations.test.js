'use strict';
// Lot 2c — chaîne de migrations versionnées, de Charly 7.22 jusqu'au schéma courant.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { upgrade, plan, MigrationError, VERIFIED_KEY } = require('../migrations');
const { verifyBackup: verify } = require('../backup');
const { hashPassword } = require('../auth-gate');
const guard = require('../migrations/a21-startup-guard');

const fixture = n => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
class Adapter { constructor(f) { this.db = new DatabaseSync(f, { readOnly: true }); } prepare(s) { return this.db.prepare(s); } close() { this.db.close(); } }

// Base v7.22 réaliste (DDL réel) avec des lectures synthétiques couvrant les cas de conversion.
function v722(t, { videos = true, operator = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "charly migration l'été "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'données'), backups = path.join(root, 'sauvegardes');
  fs.mkdirSync(dir);
  const l = new DatabaseSync(path.join(dir, 'library.sqlite'));
  l.exec(fixture('library-v7.22.sql'));
  l.exec(`
    INSERT INTO charly_profiles(name,birth_date,is_admin) VALUES('Admin','1980-01-01',1),('Zoé','2015-06-01',0);
    INSERT INTO books(id,title,author,folder_path,search_key) VALUES('b1','Livre 1','A','f1','livre 1'),('b2','Livre 2','A','f2','livre 2'),
      ('b3','Livre 3','B','f3','livre 3'),('b4','Livre 4','B','f4','livre 4'),('b5','Livre 5','C','f5','livre 5'),('b6','Livre 6','C','f6','livre 6');
    INSERT INTO ratings(profile,book_id,read,rating,updated_at) VALUES
      ('Zoé','b1',1,4,'2024-03-10 18:00:00'),   -- lu, 4 étoiles → adore
      ('Zoé','b2',1,0,'2024-04-01 09:00:00'),   -- lu sans note → lu, sans appréciation
      ('Zoé','b3',0,3,'2024-05-02 10:00:00'),   -- noté sans case lu → lu, bien
      ('Zoé','b4',0,0,'2024-05-03 10:00:00'),   -- rien → ignoré
      ('Admin','b1',1,1,'2023-01-01 12:00:00'); -- 1 étoile → pas_aime
    INSERT INTO charly_shelf(profile,book_id,status,comment,started_at,finished_at) VALUES
      ('Zoé','b5','a_lire','',NULL,NULL),
      ('Zoé','b6','en_cours','Super début','2024-06-01',NULL),
      ('Zoé','b1','lu','Mon préféré',NULL,'2024-03-09');`);
  l.close();
  if (videos) { const v = new DatabaseSync(path.join(dir, 'videos.sqlite')); v.exec(fixture('videos-alpha1.sql')); v.close(); }
  if (operator) fs.writeFileSync(path.join(dir, 'operator.hash'), hashPassword('mot de passe opérateur de test'), { mode: 0o600 });
  return { root, dir, backups };
}
const rows = (dir, sql, ...a) => { const db = new DatabaseSync(path.join(dir, 'library.sqlite'), { readOnly: true }); try { return db.prepare(sql).all(...a); } finally { db.close(); } };
const legacy = dir => JSON.stringify([rows(dir, 'SELECT * FROM ratings ORDER BY profile,book_id'), rows(dir, 'SELECT * FROM charly_shelf ORDER BY profile,book_id'), rows(dir, 'SELECT * FROM charly_profiles ORDER BY name')]);

test('simulation : plan complet, prérequis signalés, aucune écriture', async t => {
  const { dir, backups } = v722(t, { operator: false });
  const before = sha(path.join(dir, 'library.sqlite'));
  const r = await upgrade(dir, { simulation: true, backupDir: backups });
  assert.equal(r.from, 1);
  assert.equal(r.to, 4);
  assert.deepEqual(r.steps.map(s => s.id), ['schema-1-vers-2', 'schema-2-vers-3', 'schema-3-vers-4']);
  assert.equal(r.blockers.length, 2, 'administrateur et operator.hash manquants');
  assert.equal(sha(path.join(dir, 'library.sqlite')), before);
  assert.equal(fs.existsSync(backups), false);
});

test('schéma 1 → 2 : reprise fidèle des lectures v7, tables historiques intactes, sauvegarde vérifiée', async t => {
  const { dir, backups } = v722(t);
  const historical = legacy(dir);
  const r = await upgrade(dir, { target: 2, backupDir: backups });
  assert.deepEqual(r.applied.map(a => a.step), ['schema-1-vers-2']);
  verify(r.backup);
  assert.equal(r.backup.startsWith(backups), true);
  const reading = Object.fromEntries(rows(dir, 'SELECT profile,book_id,status,appreciation,comment,started_at,finished_at FROM charly_reading')
    .map(x => [x.profile + '/' + x.book_id, x]));
  assert.deepEqual([reading['Zoé/b1'].status, reading['Zoé/b1'].appreciation, reading['Zoé/b1'].comment, reading['Zoé/b1'].finished_at], ['lu', 'adore', 'Mon préféré', '2024-03-09']);
  assert.deepEqual([reading['Zoé/b2'].status, reading['Zoé/b2'].appreciation], ['lu', null]);
  assert.deepEqual([reading['Zoé/b3'].status, reading['Zoé/b3'].appreciation], ['lu', 'bien']);
  assert.equal(reading['Zoé/b4'], undefined);
  assert.equal(reading['Zoé/b5'].status, 'envie');
  assert.deepEqual([reading['Zoé/b6'].status, reading['Zoé/b6'].started_at, reading['Zoé/b6'].comment], ['en_cours', '2024-06-01', 'Super début']);
  assert.equal(reading['Admin/b1'].appreciation, 'pas_aime');
  assert.equal(legacy(dir), historical, 'ratings, charly_shelf et charly_profiles inchangés');
  const history = JSON.parse(rows(dir, "SELECT value FROM charly_meta WHERE key='schema_history'")[0].value);
  assert.deepEqual(history.map(h => h.step), ['schema-1-vers-2']);
  // Idempotence : déjà à jour pour la cible 2, aucune nouvelle sauvegarde.
  const again = await upgrade(dir, { target: 2, backupDir: backups });
  assert.equal(again.status, 'à jour');
  assert.equal(fs.readdirSync(backups).length, 1);
});

test('schéma 1 → 3 : comptes créés, démarrage autorisé seulement par la marque de vérification', async t => {
  const { dir, backups } = v722(t);
  delete process.env.CHARLY_ALPHA2_TEST_COPY;
  const r = await upgrade(dir, { admin: 'Admin', backupDir: backups });
  assert.deepEqual(r.applied.map(a => a.step), ['schema-1-vers-2', 'schema-2-vers-3', 'schema-3-vers-4']);
  assert.equal((await plan(dir)).status, 'à jour');
  assert.deepEqual(rows(dir, "SELECT legacy_key,role FROM charly_accounts ORDER BY legacy_key").map(a => [a.legacy_key, a.role]), [['Admin', 'admin'], ['Zoé', 'child']]);
  assert.equal(rows(dir, "SELECT count(*) n FROM charly_reading WHERE profile='Zoé'")[0].n, 5, 'lectures conservées après le schéma 3');
  assert.equal(rows(dir, 'SELECT count(*) n FROM charly_reading_shares')[0].n, 0, 'historique privé par défaut');
  assert.equal(guard(dir, Adapter), true, 'base vérifiée : démarrage autorisé hors copie de test');
  const db = new DatabaseSync(path.join(dir, 'library.sqlite'));
  db.prepare('DELETE FROM charly_meta WHERE key=?').run(VERIFIED_KEY);
  db.close();
  assert.throws(() => guard(dir, Adapter), /Démarrage interdit/, 'sans marque de vérification, la barrière reste fermée');
});

test('prérequis manquants : refus avant toute écriture ou sauvegarde', async t => {
  const { dir, backups } = v722(t);
  const before = sha(path.join(dir, 'library.sqlite'));
  await assert.rejects(upgrade(dir, { backupDir: backups }), e => e instanceof MigrationError && /administrateur/.test(e.message));
  assert.equal(sha(path.join(dir, 'library.sqlite')), before);
  assert.equal(fs.existsSync(backups), false);
});

test('vidéothèque absente : refus explicite', async t => {
  const { dir, backups } = v722(t, { videos: false });
  await assert.rejects(upgrade(dir, { admin: 'Admin', backupDir: backups }), e => /videos\.sqlite/.test(e.message) && /Démarrez une fois/.test(e.solution));
});

test('échec en cours de route : message avec la sauvegarde à restaurer', async t => {
  const { dir, backups } = v722(t);
  fs.writeFileSync(path.join(dir, 'operator.hash'), 'contenu invalide');
  await assert.rejects(upgrade(dir, { admin: 'Admin', backupDir: backups }), e => {
    assert.ok(e instanceof MigrationError);
    assert.match(e.message, /Comptes individuels/);
    const backup = /« ([^»]+) »/.exec(e.solution)[1];
    verify(backup);
    return true;
  });
});

test('rétrogradation refusée et base vierge sans action', async t => {
  const { dir, backups } = v722(t);
  await upgrade(dir, { admin: 'Admin', backupDir: backups });
  assert.throws(() => plan(dir, { target: 2 }), /plus récentes/);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-vierge-'));
  t.after(() => fs.rmSync(empty, { recursive: true, force: true }));
  assert.equal(plan(empty).status, 'vierge');
});

test('commande : simulation lisible, sans écriture', t => {
  const { dir, backups } = v722(t);
  const before = sha(path.join(dir, 'library.sqlite'));
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'migrate.js'), '--simulation', '--dossier', dir, '--sauvegardes', backups], { encoding: 'utf8' });
  assert.equal(r.status, 1, 'administrateur manquant signalé');
  assert.match(r.stdout, /schéma 1 \(Charly 7\.22\.0\)/);
  assert.match(r.stdout, /Mode simulation/);
  assert.match(r.stdout, /option --admin/);
  assert.equal(sha(path.join(dir, 'library.sqlite')), before);
});
