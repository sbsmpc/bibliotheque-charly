'use strict';
// Lot 3e — liseuse simulée : détection, inventaire en lecture seule, noms FAT.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const kindle = require('../kindle');
const { confined, copyExclusive } = require('../file-safety');

function sandbox(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'charly kindle ')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const media = path.join(root, 'media') + path.sep;
  fs.mkdirSync(media);
  const device = name => { const m = path.join(media, name); fs.mkdirSync(path.join(m, 'documents'), { recursive: true }); return m; };
  const esc = p => p.replace(/ /g, '\\040');
  return { root, media, device, esc };
}

test('Détection : FAT, préfixe, nom, dossier documents, lecture seule', t => {
  const { root, media, device, esc } = sandbox(t);
  const ok = device('Kindle');
  const spaced = device('Kindle de Léa');
  const ro = device('KINDLE-RO');
  const ext4 = device('Kindle-ext4');
  const other = device('CLE USB');
  const noDocs = path.join(media, 'Kindle-vide'); fs.mkdirSync(noDocs);
  const linkDocs = path.join(media, 'Kindle-lien'); fs.mkdirSync(linkDocs); fs.symlinkSync(root, path.join(linkDocs, 'documents'));
  const outside = path.join(root, 'ailleurs', 'Kindle'); fs.mkdirSync(path.join(outside, 'documents'), { recursive: true });
  const escape = path.join(media, 'Kindle-fuite'); fs.symlinkSync(outside, escape);
  const mounts = [
    `/dev/sdb1 ${esc(ok)} vfat rw,nosuid,nodev 0 0`,
    `/dev/sdc1 ${esc(spaced)} exfat rw 0 0`,
    `/dev/sdd1 ${esc(ro)} vfat ro,nosuid 0 0`,
    `/dev/sde1 ${esc(ext4)} ext4 rw 0 0`,
    `/dev/sdf1 ${esc(other)} vfat rw 0 0`,
    `/dev/sdg1 ${esc(noDocs)} vfat rw 0 0`,
    `/dev/sdh1 ${esc(linkDocs)} vfat rw 0 0`,
    `/dev/sdi1 ${esc(escape)} vfat rw 0 0`,
    `/dev/sdj1 /mnt/Kindle vfat rw 0 0`,
    'ligne incomplète'
  ].join('\n');
  const found = kindle.detect([media], mounts);
  assert.deepEqual(found.map(d => d.name), ['Kindle', 'Kindle de Léa', 'KINDLE-RO']);
  assert.equal(found[0].destination, path.join(ok, 'documents'));
  assert.deepEqual(found.map(d => d.readOnly), [false, false, true]);
  assert.deepEqual(kindle.detect([path.join(root, 'absent') + path.sep], mounts), []);
});

test('Le fichier de montage fictif n\'est lu qu\'en mode test', t => {
  const { root } = sandbox(t);
  const fake = path.join(root, 'mounts'); fs.writeFileSync(fake, 'faux');
  assert.equal(kindle.mountsText({ NODE_ENV: 'test', CHARLY_TEST_MOUNTS: fake }), 'faux');
  if (fs.existsSync('/proc/mounts')) assert.notEqual(kindle.mountsText({ CHARLY_TEST_MOUNTS: fake }), 'faux');
});

test('Inventaire en lecture seule : .sdr, cachés, liens et profondeur ignorés', t => {
  const { root, device } = sandbox(t);
  const m = device('Kindle');
  const docs = path.join(m, 'documents');
  const put = (rel, content = 'x') => { fs.mkdirSync(path.dirname(path.join(docs, rel)), { recursive: true }); fs.writeFileSync(path.join(docs, rel), content); };
  put('Livre un.mobi', 'abc');
  put('Auteur/Livre deux_0123abcd-1234-5678-9abc-def012345678.azw3');
  put('Auteur/Livre deux.sdr/Livre deux.mbp');
  put('Notes.sdr/livre.mobi');
  put('.cache/caché.mobi');
  put('.caché.mobi');
  put('a/b/c/d/e/profond.pdf');
  put('a/b/c/d/e/f/trop-profond.pdf');
  put('document.txt');
  fs.writeFileSync(path.join(root, 'secret.mobi'), 's');
  fs.symlinkSync(path.join(root, 'secret.mobi'), path.join(docs, 'lien.mobi'));
  fs.symlinkSync(root, path.join(docs, 'dossier-lien'));
  const before = fs.readdirSync(docs, { recursive: true }).sort();
  const dev = { mount: m, destination: docs, name: 'Kindle' };
  const files = kindle.inventory(dev, { confined }).sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(files.map(f => f.name), ['Livre deux_0123abcd-1234-5678-9abc-def012345678.azw3', 'Livre un.mobi', 'profond.pdf']);
  assert.equal(files.find(f => f.name === 'Livre un.mobi').bytes, 3);
  assert.equal(files[0].title, 'Livre deux');
  assert.equal(files[0].format, 'AZW3');
  assert.deepEqual(fs.readdirSync(docs, { recursive: true }).sort(), before); // rien de modifié
  assert.equal(kindle.inventory(dev, { confined, maxFiles: 1 }).length, 1);
  assert.equal(kindle.normalize(files[0].name), kindle.normalize('Livre deux.mobi'));
  assert.equal(kindle.normalize('Élève (2).mobi'), 'eleve');
});

test('Noms compatibles FAT et copie sans écrasement vers la liseuse', t => {
  const { root, device } = sandbox(t);
  assert.equal(kindle.fatName('Tome 1: Le retour?.mobi'), 'Tome 1 Le retour.mobi');
  assert.equal(kindle.fatName('Fin. .mobi'), 'Fin.mobi');
  assert.equal(kindle.fatName('con.mobi'), 'con_.mobi');
  assert.equal(kindle.fatName('   '), 'Sans titre');
  assert.equal(kindle.fatName('A/B\\C|D*"<>'), 'A B C D');
  const long = kindle.fatName('é'.repeat(300) + '.mobi');
  assert.ok(Buffer.byteLength(long) <= 200 && long.endsWith('.mobi'));
  const calibre = path.join(root, 'calibre'); fs.mkdirSync(calibre);
  fs.writeFileSync(path.join(calibre, 'livre.mobi'), 'contenu mobi');
  const m = device('Kindle');
  const author = kindle.fatName('Dupont : Jean', 'Auteur inconnu');
  assert.equal(copyExclusive(calibre, path.join(calibre, 'livre.mobi'), m, ['documents', author], 'livre.mobi'), 12);
  assert.equal(fs.readFileSync(path.join(m, 'documents', 'Dupont Jean', 'livre.mobi'), 'utf8'), 'contenu mobi');
  fs.writeFileSync(path.join(m, 'documents', 'Dupont Jean', 'livre.mobi'), 'version annotée');
  assert.throws(() => copyExclusive(calibre, path.join(calibre, 'livre.mobi'), m, ['documents', author], 'livre.mobi'), e => kindle.errorMessage(e) === 'Déjà présent');
  assert.equal(fs.readFileSync(path.join(m, 'documents', 'Dupont Jean', 'livre.mobi'), 'utf8'), 'version annotée');
});

test('Messages d\'erreur sans chemin local', () => {
  const err = (code, message = `${code}: /home/famille/Calibre Library/secret.mobi`) => Object.assign(Error(message), { code });
  assert.equal(kindle.errorMessage(err('ENOSPC')), 'Espace libre insuffisant');
  assert.equal(kindle.errorMessage(err('EROFS')), 'Liseuse en lecture seule ou protégée');
  assert.equal(kindle.errorMessage(err('EIO')), 'Liseuse débranchée pendant la copie');
  assert.equal(kindle.errorMessage(err('ENOENT')), 'Fichier introuvable dans la bibliothèque');
  assert.equal(kindle.errorMessage(err(undefined, 'Lien symbolique interdit')), 'Lien symbolique interdit');
  assert.equal(kindle.errorMessage(err('EWHATEVER')), 'Copie impossible');
  for (const code of ['ENOSPC', 'EROFS', 'EIO', 'ENOENT', 'EWHATEVER']) assert.doesNotMatch(kindle.errorMessage(err(code)), /\//);
});

test('Racine atteinte par un lien (Fedora Silverblue : /home → /var/home)', t => {
  const { root } = sandbox(t);
  const real = path.join(root, 'var', 'home'); fs.mkdirSync(path.join(real, 'Calibre', 'Auteur'), { recursive: true });
  fs.writeFileSync(path.join(real, 'Calibre', 'Auteur', 'livre.pdf'), 'pdf');
  const linked = path.join(root, 'home'); fs.symlinkSync(real, linked);
  const calibre = path.join(linked, 'Calibre');
  // Cible exprimée depuis la racine donnée ou depuis la racine réelle.
  assert.equal(confined(calibre, path.join(calibre, 'Auteur', 'livre.pdf')), path.join(real, 'Calibre', 'Auteur', 'livre.pdf'));
  assert.equal(confined(calibre, path.join(real, 'Calibre', 'Auteur')), path.join(real, 'Calibre', 'Auteur'));
  assert.throws(() => confined(calibre, path.join(linked, 'ailleurs')), /non autorisé/);
  assert.throws(() => confined(calibre, path.join(calibre, '..', 'x')), /non autorisé/);
  fs.symlinkSync(root, path.join(real, 'Calibre', 'piege'));
  assert.throws(() => confined(calibre, path.join(calibre, 'piege', 'x')), /Lien symbolique/);
  const exportRoot = path.join(linked, 'Exports'); fs.mkdirSync(exportRoot);
  assert.equal(copyExclusive(calibre, path.join(calibre, 'Auteur', 'livre.pdf'), exportRoot, ['Auteur', 'Titre'], 'livre.pdf'), 3);
  assert.equal(fs.readFileSync(path.join(real, 'Exports', 'Auteur', 'Titre', 'livre.pdf'), 'utf8'), 'pdf');
});
