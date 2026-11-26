'use strict';
// Lot 3b — générateur de bibliothèques synthétiques : reproductible, cas difficiles présents.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { generate } = require('../scripts/dev/generate-library');

function tree(root) {
  const h = crypto.createHash('sha256');
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const f = path.join(d, e.name); h.update(path.relative(root, f)); if (e.isDirectory()) walk(f); else if (!e.name.startsWith('metadata.db')) h.update(fs.readFileSync(f)); } };
  walk(root); return h.digest('hex');
}

test('reproductible, conforme à attendu.json, cas difficiles présents', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'charly-gen-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const a = generate({ livres: 600, videos: 150, sortie: path.join(root, 'a') });
  const b = generate({ livres: 600, videos: 150, sortie: path.join(root, 'b') });
  const media = d => tree(path.join(root, d, 'Calibre Library')) + tree(path.join(root, d, 'Vidéos'));
  assert.equal(media('a'), media('b'), 'même graine : même bibliothèque');
  generate({ livres: 600, videos: 150, sortie: path.join(root, 'c'), graine: 7 });
  assert.notEqual(media('a'), media('c'), 'autre graine : autre bibliothèque');
  assert.equal(a.books, 600);
  assert.equal(a.livres + a.bd, 600);
  assert.ok(a.series > 10 && a.decimalVolumes > 0 && a.isbn > 0 && a.covers > 0 && a.multiAuthor > 0);
  assert.equal(a.videos.total, 150);
  const meta = new DatabaseSync(path.join(a.calibreRoot, 'metadata.db'), { readOnly: true });
  assert.equal(meta.prepare('SELECT count(*) n FROM books').get().n, 600);
  assert.equal(meta.prepare('SELECT count(*) n FROM identifiers').get().n, a.isbn);
  const paths = meta.prepare('SELECT path FROM books').all().map(r => r.path);
  meta.close();
  assert.ok(paths.every(p => fs.existsSync(path.join(a.calibreRoot, p))), 'chemins de metadata.db existants');
  assert.ok(paths.some(p => /[éèêëàçôœ]/.test(p)) && paths.some(p => p.includes("'")), 'accents et apostrophes');
  assert.throws(() => generate({ livres: 1, videos: 0, sortie: path.join(root, 'a') }), /déjà une bibliothèque/);
});
