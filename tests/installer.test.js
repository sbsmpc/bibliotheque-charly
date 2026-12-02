'use strict';
// Lot 2e — installateur : détection, plan, application, mode non interactif.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync, execFileSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const installer = require('../installer');
const { verifySecret } = require('../accounts');
const { upgrade } = require('../migrations');
const { hashPassword } = require('../auth-gate');
const guard = require('../migrations/a21-startup-guard');

const fixture = n => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
class Adapter { constructor(f) { this.db = new DatabaseSync(f, { readOnly: true }); } prepare(s) { return this.db.prepare(s); } close() { this.db.close(); } }
const PASSWORD = 'mot de passe très sûr';

async function freePort() {
  const s = net.createServer().listen(0, '127.0.0.1'); await new Promise(r => s.once('listening', r));
  const { port } = s.address(); await new Promise(r => s.close(r)); return port;
}
function sandbox(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "charly install d'Élodie "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
function pairIn(dir, librarySql, extra = '') {
  fs.mkdirSync(dir, { recursive: true });
  const l = new DatabaseSync(path.join(dir, 'library.sqlite')); l.exec(librarySql); l.exec("INSERT INTO charly_profiles(name,birth_date,is_admin) VALUES('Maman','1980-01-01',1),('Zoé','2015-01-01',0)" + extra); l.close();
  const v = new DatabaseSync(path.join(dir, 'videos.sqlite')); v.exec(fixture('videos-alpha1.sql')); v.close();
}
async function choicesFor(root, extra = {}) {
  const calibre = path.join(root, 'Calibre Library');
  fs.mkdirSync(calibre, { recursive: true }); fs.writeFileSync(path.join(calibre, 'metadata.db'), '');
  return { installDir: path.join(root, 'programme'), dataDir: path.join(root, 'données'), backupDir: path.join(root, 'sauvegardes'),
    calibreRoot: calibre, videoRoot: null, exportRoot: path.join(root, 'Exports'), port: await freePort(),
    adminName: 'Admin', adminPassword: PASSWORD, configFile: path.join(root, 'config', 'config.json'), allowUnverified: true, ...extra };
}
// Remplace « server.js --init-db » (qui exige les dépendances installées) par le DDL réel de la v9 alpha.1 (schéma 2).
const stubSteps = {
  installDependencies() {},
  initDatabases(dir, env) {
    const data = JSON.parse(fs.readFileSync(env.CHARLY_CONFIG, 'utf8')).dataDir;
    const l = new DatabaseSync(path.join(data, 'library.sqlite')); l.exec(fixture('library-alpha1.sql'));
    l.prepare('INSERT INTO charly_profiles(name,is_admin) VALUES(?,1)').run(env.CHARLY_ADMIN); l.close();
    const v = new DatabaseSync(path.join(data, 'videos.sqlite')); v.exec(fixture('videos-alpha1.sql')); v.close();
  },
  diagnose() { return { ok: true }; }
};

test('recherche des bibliothèques Calibre : préférences, récentes, emplacements habituels', t => {
  const home = sandbox(t);
  const lib = (...p) => { const d = path.join(home, ...p); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'metadata.db'), ''); return d; };
  const pref = lib('Livres numériques de la famille'), recent = lib('Ancienne bibliothèque'), usual = lib('Calibre Library');
  fs.mkdirSync(path.join(home, '.config', 'calibre'), { recursive: true });
  fs.writeFileSync(path.join(home, '.config', 'calibre', 'global.py.json'), JSON.stringify({ library_path: pref }));
  fs.writeFileSync(path.join(home, '.config', 'calibre', 'gui.json'), JSON.stringify({ library_usage_stats: { [recent]: 3, [path.join(home, 'disparue')]: 1 } }));
  const found = installer.findCalibreLibraries({ home, user: 'personne', platform: 'linux' });
  assert.deepEqual(found.map(f => f.dir), [pref, recent, usual]);
  assert.equal(found[0].source, 'préférences de Calibre');
});

test('détection des installations existantes : six situations', async t => {
  const root = sandbox(t);
  const dir = n => path.join(root, n);
  assert.equal(installer.detectExisting(dir('absent')).kind, 'vierge');
  fs.mkdirSync(dir('vide')); assert.equal(installer.detectExisting(dir('vide')).kind, 'vierge');
  fs.mkdirSync(dir('autre')); fs.writeFileSync(path.join(dir('autre'), 'photos.zip'), '');
  assert.equal(installer.detectExisting(dir('autre')).kind, 'inconnue');
  fs.mkdirSync(dir('partielle')); { const l = new DatabaseSync(path.join(dir('partielle'), 'library.sqlite')); l.exec(fixture('library-alpha1.sql')); l.close(); }
  assert.equal(installer.detectExisting(dir('partielle')).kind, 'partielle');
  pairIn(dir('ancienne'), fixture('library-v7.22.sql'));
  const old = installer.detectExisting(dir('ancienne'));
  assert.deepEqual([old.kind, old.schema, old.admins], ['migration', 1, ['Maman']]);
  pairIn(dir('interrompue'), fixture('library-alpha1.sql'));
  fs.writeFileSync(path.join(dir('interrompue'), 'A2.1-MIGRATION.json'), JSON.stringify({ state: 'pending' }));
  assert.equal(installer.detectExisting(dir('interrompue')).kind, 'endommagee');
  pairIn(dir('corrompue'), fixture('library-alpha1.sql'));
  { const f = path.join(dir('corrompue'), 'library.sqlite'); const b = fs.readFileSync(f); b.fill(0x41, 4096, 4160); fs.writeFileSync(f, b); }
  assert.equal(installer.detectExisting(dir('corrompue')).kind, 'endommagee');
  pairIn(dir('etrangere'), fixture('library-alpha1.sql'), '; CREATE TABLE extension(x)');
  assert.equal(installer.detectExisting(dir('etrangere')).kind, 'inconnue');
  pairIn(dir('v9'), fixture('library-alpha1.sql'));
  fs.writeFileSync(path.join(dir('v9'), 'operator.hash'), hashPassword(PASSWORD));
  await upgrade(dir('v9'), { admin: 'Maman', backupDir: dir('sauv') });
  assert.equal(installer.detectExisting(dir('v9')).kind, 'compatible');
  // Dossier d'installation.
  assert.equal(installer.detectInstallDir(dir('absent')).kind, 'vierge');
  fs.mkdirSync(dir('charly')); fs.writeFileSync(path.join(dir('charly'), 'server.js'), ''); fs.writeFileSync(path.join(dir('charly'), 'package.json'), '{}');
  assert.match(installer.detectInstallDir(dir('charly')).solution, /METTRE_A_JOUR_SANS_EFFACER/);
  assert.equal(installer.detectInstallDir(dir('autre')).kind, 'inconnue');
  assert.equal(installer.detectInstallDir(installer.PACKAGE_DIR).kind, 'sur-place');
});

test('plan : problèmes explicites, avertissements, aucune écriture', async t => {
  const root = sandbox(t);
  const c = await choicesFor(root, { adminPassword: 'court', calibreRoot: path.join(root, 'pas de calibre') });
  fs.mkdirSync(path.dirname(c.configFile)); fs.writeFileSync(c.configFile, '{"port":4000}');
  const server = net.createServer().listen(c.port, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  t.after(() => server.close());
  const p = await installer.plan(c);
  const all = p.problems.join('\n');
  assert.match(all, /12 à 1024 caractères/);
  assert.match(all, /configuration existe déjà/);
  assert.match(all, /port .* déjà utilisé/);
  assert.match(p.warnings.join(), /aucune bibliothèque Calibre/);
  assert.ok(!fs.existsSync(c.installDir) && !fs.existsSync(c.dataDir), 'rien n\'est créé par le plan');
  await assert.rejects(installer.apply(p, { steps: stubSteps }), /Installation impossible/);
});

test('installation neuve : programme, configuration, bases, administrateur vérifié', async t => {
  const root = sandbox(t);
  const c = await choicesFor(root);
  const p = await installer.plan(c);
  assert.deepEqual(p.problems, []);
  assert.equal(p.data.kind, 'vierge');
  const r = await installer.apply(p, { steps: stubSteps });
  assert.ok(fs.existsSync(path.join(c.installDir, 'server.js')));
  assert.ok(!fs.existsSync(path.join(c.installDir, 'node_modules')) && !fs.existsSync(path.join(c.installDir, '.git')));
  const config = JSON.parse(fs.readFileSync(c.configFile, 'utf8'));
  assert.deepEqual(config, { dataDir: c.dataDir, backupDir: c.backupDir, calibreRoot: c.calibreRoot, exportRoot: c.exportRoot, port: c.port });
  // Windows : pas de droits Unix (les fichiers du profil sont déjà réservés au compte).
  if (process.platform !== 'win32') assert.equal(fs.statSync(c.configFile).mode & 0o777, 0o600);
  assert.ok(!JSON.stringify(config).includes(PASSWORD) && !fs.readFileSync(c.configFile, 'utf8').includes(PASSWORD));
  assert.match(fs.readFileSync(path.join(c.installDir, '.env'), 'utf8'), /CHARLY_CONFIG=/, 'configuration non standard désignée par .env');
  assert.equal(guard(c.dataDir, Adapter), true, 'base vérifiée : Charly peut démarrer');
  const db = new DatabaseSync(path.join(c.dataDir, 'library.sqlite'), { readOnly: true });
  const admin = db.prepare("SELECT a.display_name, c.hash FROM charly_accounts a JOIN charly_credentials c ON c.account_id=a.id WHERE a.role='admin'").get();
  db.close();
  assert.equal(admin.display_name, 'Admin');
  assert.equal(await verifySecret(PASSWORD, admin.hash), true);
  assert.equal(r.values.port, c.port);
  // Relancer sur la même cible : refus (installation existante).
  assert.match((await installer.plan(await choicesFor(root, { installDir: c.installDir, dataDir: c.dataDir, configFile: c.configFile, port: c.port }))).problems.join(), /existe déjà/);
});

test('échec pendant une installation neuve : rien n\'est laissé', async t => {
  const root = sandbox(t);
  const c = await choicesFor(root);
  const p = await installer.plan(c);
  await assert.rejects(installer.apply(p, { steps: { ...stubSteps, initDatabases() { throw new installer.InstallError('panne simulée'); } } }), /panne simulée/);
  for (const f of [c.installDir, c.dataDir, c.backupDir, c.configFile]) assert.ok(!fs.existsSync(f), f);
});

test('reprise de données v7.22 : sauvegarde, migration, lectures conservées', async t => {
  const root = sandbox(t);
  const c = await choicesFor(root, { adminName: 'Maman' });
  pairIn(c.dataDir, fixture('library-v7.22.sql'), "; INSERT INTO ratings(profile,book_id,read,rating) VALUES('Zoé','b1',1,4)");
  const p = await installer.plan(c);
  assert.equal(p.data.kind, 'migration');
  assert.deepEqual(p.problems, []);
  assert.match((await installer.plan({ ...c, adminName: 'Inconnu' })).problems.join(), /profil administrateur existant/);
  await installer.apply(p, { steps: stubSteps });
  const db = new DatabaseSync(path.join(c.dataDir, 'library.sqlite'), { readOnly: true });
  assert.equal(db.prepare("SELECT appreciation FROM charly_reading WHERE profile='Zoé'").get().appreciation, 'adore');
  db.close();
  assert.ok(fs.readdirSync(c.backupDir).some(n => n.startsWith('charly-avant-migration-')));
});

test('données Charly 9 existantes : réutilisées sans mot de passe ni modification', async t => {
  const root = sandbox(t);
  const c = await choicesFor(root, { adminName: 'Maman', adminPassword: undefined });
  pairIn(c.dataDir, fixture('library-alpha1.sql'));
  fs.writeFileSync(path.join(c.dataDir, 'operator.hash'), hashPassword(PASSWORD));
  await upgrade(c.dataDir, { admin: 'Maman', backupDir: path.join(root, 'ancien') });
  const before = sha(path.join(c.dataDir, 'library.sqlite'));
  const p = await installer.plan(c);
  assert.equal(p.data.kind, 'compatible');
  assert.deepEqual(p.problems, []);
  await installer.apply(p, { steps: stubSteps });
  assert.equal(sha(path.join(c.dataDir, 'library.sqlite')), before);
});

test('mode non interactif : simulation, mot de passe jamais en argument ni en clair', async t => {
  const root = sandbox(t);
  const c = await choicesFor(root);
  const answers = path.join(root, 'réponses.json');
  const { adminPassword, allowUnverified, ...rest } = c;
  fs.writeFileSync(answers, JSON.stringify(rest));
  const run = (extra, input) => spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'install.js'), '--non-interactif', '--reponses', answers, '--simulation', '--paquet-non-verifie', ...extra], { encoding: 'utf8', input });
  const ok = run(['--mot-de-passe-stdin'], PASSWORD + '\n');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /Mode simulation/);
  assert.ok(!ok.stdout.includes(PASSWORD));
  assert.ok(!fs.existsSync(c.installDir) && !fs.existsSync(c.configFile));
  const secretFile = path.join(root, 'secret.txt');
  fs.writeFileSync(secretFile, PASSWORD, { mode: 0o644 });
  // Windows : pas de droits Unix sur le fichier ; il est simplement lu.
  if (process.platform !== 'win32') assert.match(run(['--mot-de-passe-fichier', secretFile]).stderr, /lisible par d'autres comptes/);
  fs.writeFileSync(answers, JSON.stringify({ ...rest, adminPassword: PASSWORD }));
  assert.match(run(['--mot-de-passe-stdin'], PASSWORD).stderr, /ne doit pas figurer/);
});

test('installation réelle de bout en bout puis connexion de l\'administrateur', { skip: process.env.CHARLY_TEST_RESEAU !== '1' && 'réseau requis (CHARLY_TEST_RESEAU=1)', timeout: 15 * 60 * 1000 }, async t => {
  const root = sandbox(t);
  const pkg = path.join(root, 'paquet');
  fs.mkdirSync(pkg);
  if (process.env.CHARLY_TEST_ARCHIVE) {
    // Installation depuis l'archive de distribution construite par scripts/package.js (CI, lot 3i).
    const unpack = path.join(root, 'archive');
    execFileSync('unzip', ['-q', process.env.CHARLY_TEST_ARCHIVE, '-d', unpack]);
    fs.rmdirSync(pkg);
    fs.renameSync(path.join(unpack, fs.readdirSync(unpack)[0]), pkg);
    assert.ok(fs.existsSync(path.join(pkg, 'SHA256SUMS')), 'SHA256SUMS fourni par l\'archive');
  } else {
    execFileSync('bash', ['-c', 'git archive HEAD | tar -x -C "$1"', '_', pkg], { cwd: path.join(__dirname, '..') });
    require('../package-integrity').writeChecksums(pkg);
  }
  const c = await choicesFor(root);
  const { adminPassword, allowUnverified, ...rest } = c;
  const answers = path.join(root, 'réponses.json');
  fs.writeFileSync(answers, JSON.stringify({ ...rest, start: true, openBrowser: false }));
  const out = execFileSync(path.join(pkg, 'INSTALLER.sh'), ['--non-interactif', '--reponses', answers, '--mot-de-passe-stdin'], { input: PASSWORD, encoding: 'utf8', env: { ...process.env, XDG_CACHE_HOME: path.join(root, 'cache') } });
  assert.match(out, /Bibliothèque Charly est installée/);
  // Archive hors ligne (9.2) : composants fournis utilisés, npm jamais appelé (registre injoignable en CI).
  if (process.env.CHARLY_TEST_HORS_LIGNE === '1') assert.match(out, /installer les composants fournis dans l'archive \(sans Internet\)/);
  assert.match(out, /Charly est démarré/);
  const base = `http://127.0.0.1:${c.port}`;
  const pid = Number(/processus (\d+)/.exec(out)[1]);
  t.after(() => { try { process.kill(pid); } catch {} });
  const avatars = await (await fetch(base + '/auth/avatars')).json();
  const admin = avatars.accounts.find(a => a.name === 'Admin');
  const login = await fetch(base + '/auth/login', { method: 'POST', redirect: 'manual', headers: { Origin: base }, body: new URLSearchParams({ id: admin.id, secret: PASSWORD }) });
  assert.equal(login.status, 303);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const me = await (await fetch(base + '/api/auth/me', { headers: { Cookie: cookie } })).json();
  assert.equal(me.role, 'admin');
});
