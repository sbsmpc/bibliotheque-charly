'use strict';
// Lot 2d — sauvegarde cohérente, vérification, restauration.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { createBackup, verifyBackup, restoreBackup, listBackups, BackupError } = require('../backup');

const fixture = n => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');

function install(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "charly sauvegarde d'Élodie "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const data = path.join(root, 'données'), backups = path.join(root, 'sauvegardes'), media = path.join(root, 'Calibre Library');
  fs.mkdirSync(data); fs.mkdirSync(media);
  fs.writeFileSync(path.join(media, 'livre original.epub'), 'ORIGINAL');
  const l = new DatabaseSync(path.join(data, 'library.sqlite'));
  l.exec('PRAGMA journal_mode=WAL;' + fixture('library-alpha1.sql'));
  l.exec(`INSERT INTO charly_profiles(name,birth_date,is_admin) VALUES('Admin','1980-01-01',1);
    INSERT INTO books(id,title,author,folder_path,search_key) VALUES('b1','Livre','A','${media.replaceAll("'", "''")}','livre');
    INSERT INTO charly_reading(profile,book_id,status,comment) VALUES('Admin','b1','lu','commentaire privé');`);
  l.close();
  const v = new DatabaseSync(path.join(data, 'videos.sqlite'));
  v.exec('PRAGMA journal_mode=WAL;' + fixture('videos-alpha1.sql'));
  v.close();
  fs.mkdirSync(path.join(data, 'custom-covers', 'série'), { recursive: true });
  fs.writeFileSync(path.join(data, 'custom-covers', 'série', 'b1.jpg'), 'IMAGE');
  fs.writeFileSync(path.join(data, 'operator.hash'), 'a'.repeat(32) + ':' + 'b'.repeat(128));
  const configFile = path.join(root, 'config.json');
  fs.writeFileSync(configFile, '{"port":3030}');
  return { root, data, backups, media, configFile };
}
const count = (dir, sql) => { const db = new DatabaseSync(path.join(dir, 'library.sqlite'), { readOnly: true }); try { return db.prepare(sql).get().n; } finally { db.close(); } };

test('sauvegarde : contenu, permissions, manifeste, sans médias originaux', async t => {
  const { data, backups, configFile } = install(t);
  const { path: dir, manifest } = await createBackup({ dataDir: data, backupDir: backups, configFiles: [configFile] });
  assert.match(path.basename(dir), /^charly-manuelle-\d{8}-\d{6}$/);
  assert.deepEqual(Object.keys(manifest.files).sort(), ['config/config.json', 'custom-covers/série/b1.jpg', 'library.sqlite', 'operator.hash', 'videos.sqlite']);
  assert.equal(manifest.formatVersion, 1);
  assert.deepEqual(manifest.schema, { library: 2, videos: 2 });
  assert.equal(manifest.mode, 'à froid');
  assert.equal(manifest.software, require('../package.json').version);
  // Windows : pas de droits Unix (les fichiers du profil sont déjà réservés au compte).
  if (process.platform !== 'win32') assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
  // Windows : pas de droits Unix (les fichiers du profil sont déjà réservés au compte).
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(dir, 'library.sqlite')).mode & 0o777, 0o600);
  assert.ok(!fs.existsSync(path.join(dir, 'library.sqlite-wal')), 'copie autonome, sans WAL');
  assert.ok(!JSON.stringify(manifest).includes(data), 'aucun chemin local dans le manifeste');
  assert.equal(count(dir, "SELECT count(*) n FROM charly_reading WHERE comment='commentaire privé'"), 1);
  assert.deepEqual(verifyBackup(dir).files, manifest.files);
  assert.deepEqual(fs.readdirSync(backups), [path.basename(dir)], 'aucun dossier temporaire laissé');
});

test('cohérence : une écriture pendant la sauvegarde n\'y entre dans aucune des deux bases', async t => {
  const { data, backups } = install(t);
  const hook = async () => {
    const l = new DatabaseSync(path.join(data, 'library.sqlite'));
    l.exec("INSERT INTO charly_reading(profile,book_id,status) VALUES('Admin','pendant','envie')"); l.close();
    const v = new DatabaseSync(path.join(data, 'videos.sqlite'));
    v.exec("INSERT INTO videos(id,title,type,relative_path,filename,extension) VALUES('pendant','x','film','x','x','mp4')"); v.close();
  };
  const { path: dir } = await createBackup({ dataDir: data, backupDir: backups, _hook: hook });
  assert.equal(count(dir, "SELECT count(*) n FROM charly_reading WHERE book_id='pendant'"), 0);
  const v = new DatabaseSync(path.join(dir, 'videos.sqlite'), { readOnly: true });
  assert.equal(v.prepare("SELECT count(*) n FROM videos WHERE id='pendant'").get().n, 0);
  v.close();
  assert.equal(count(data, "SELECT count(*) n FROM charly_reading WHERE book_id='pendant'"), 1, 'la base vivante a bien reçu l\'écriture');
});

test('sauvegarde à chaud signalée ; refus si l\'arrêt est exigé', async t => {
  const { data, backups } = install(t);
  const server = net.createServer().listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  t.after(() => server.close());
  const port = server.address().port;
  assert.equal((await createBackup({ dataDir: data, backupDir: backups, port })).manifest.mode, 'à chaud');
  await assert.rejects(createBackup({ dataDir: data, backupDir: backups, port, requireStopped: true, label: 'avant-migration' }), /en cours d'exécution/);
});

test('sauvegardes altérées détectées', async t => {
  const { data, backups } = install(t);
  const make = async () => { await new Promise(r => setTimeout(r, 1100)); return (await createBackup({ dataDir: data, backupDir: backups })).path; };
  const cases = [
    [dir => fs.appendFileSync(path.join(dir, 'operator.hash'), 'x'), /modifié ou endommagé/],
    [dir => fs.unlinkSync(path.join(dir, 'custom-covers', 'série', 'b1.jpg')), /manquant/],
    [dir => fs.writeFileSync(path.join(dir, 'intrus.txt'), 'x'), /inattendu/],
    [dir => fs.writeFileSync(path.join(dir, 'manifest.json'), '{'), /manifeste illisible/],
    [dir => { const b = fs.readFileSync(path.join(dir, 'library.sqlite')); b.fill(0x41, 4096, 4160); fs.writeFileSync(path.join(dir, 'library.sqlite'), b); }, /modifié ou endommagé/]
  ];
  for (const [damage, message] of cases) {
    const dir = await make();
    damage(dir);
    assert.throws(() => verifyBackup(dir), e => e instanceof BackupError && message.test(e.message) && Boolean(e.solution));
  }
  const list = listBackups(backups);
  assert.equal(list.length, 5);
  assert.ok(list.every(b => !b.valid));
});

test('restauration vers un dossier neuf : données identiques, configuration non réinstallée', async t => {
  const { root, data, backups, configFile } = install(t);
  const { path: dir } = await createBackup({ dataDir: data, backupDir: backups, configFiles: [configFile] });
  const target = path.join(root, "restauré l'hiver");
  const r = await restoreBackup(dir, target);
  assert.equal(count(target, "SELECT count(*) n FROM charly_reading WHERE comment='commentaire privé'"), 1);
  assert.equal(fs.readFileSync(path.join(target, 'custom-covers', 'série', 'b1.jpg'), 'utf8'), 'IMAGE');
  assert.ok(!fs.existsSync(path.join(target, 'config')), 'configuration jamais réinstallée');
  assert.ok(!fs.existsSync(path.join(target, 'manifest.json')));
  assert.equal(r.configCopy, path.join(dir, 'config'));
  await assert.rejects(restoreBackup(dir, target), /n'est pas vide/);
  fs.appendFileSync(path.join(dir, 'operator.hash'), 'x');
  await assert.rejects(restoreBackup(dir, path.join(root, 'autre')), /inutilisable/);
  assert.ok(!fs.existsSync(path.join(root, 'autre')));
});

test('restauration de l\'installation : ancien dossier conservé ; refus si Charly tourne', async t => {
  const { data, backups } = install(t);
  const { path: dir } = await createBackup({ dataDir: data, backupDir: backups });
  const l = new DatabaseSync(path.join(data, 'library.sqlite'));
  l.exec("INSERT INTO charly_reading(profile,book_id,status) VALUES('Admin','après','envie')"); l.close();
  const server = net.createServer().listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  await assert.rejects(restoreBackup(dir, data, { mode: 'installation', port: server.address().port }), /en cours d'exécution/);
  server.close();
  const r = await restoreBackup(dir, data, { mode: 'installation' });
  assert.equal(count(data, "SELECT count(*) n FROM charly_reading WHERE book_id='après'"), 0, 'données restaurées');
  assert.equal(count(r.previous, "SELECT count(*) n FROM charly_reading WHERE book_id='après'"), 1, 'données précédentes conservées');
});

test('protections : sauvegarde dans les données refusée, lien symbolique refusé', async t => {
  const { data, backups } = install(t);
  await assert.rejects(createBackup({ dataDir: data, backupDir: path.join(data, 'sauvegardes') }), /ne peut pas se trouver/);
  fs.symlinkSync('/etc/hostname', path.join(data, 'custom-covers', 'lien.jpg'));
  await assert.rejects(createBackup({ dataDir: data, backupDir: backups }), /Lien symbolique/);
  assert.deepEqual(fs.existsSync(backups) ? fs.readdirSync(backups) : [], [], 'aucune sauvegarde partielle laissée');
});

test('commande : sauvegarder, lister, vérifier, restaurer', t => {
  const { root, data, backups } = install(t);
  const env = { ...process.env, CHARLY_DATA_DIR: data, CHARLY_BACKUP_DIR: backups, PORT: '39871', CHARLY_CONFIG: path.join(root, 'absent.json'), CALIBRE_ROOT: path.join(root, 'Calibre Library') };
  const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'backup.js'), ...args], { encoding: 'utf8', env });
  const saved = run('sauvegarder');
  assert.equal(saved.status, 0, saved.stderr);
  const dir = /Sauvegarde vérifiée : (.+)/.exec(saved.stdout)[1];
  assert.match(run('lister').stdout, /✓ charly-manuelle/);
  assert.equal(run('verifier', dir).status, 0);
  const restored = run('restaurer', dir, '--vers', path.join(root, 'neuf'));
  assert.equal(restored.status, 0, restored.stderr);
  assert.match(run('restaurer', dir).stderr, /--vers/);
});
