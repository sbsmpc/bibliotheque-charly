'use strict';
// Aide de Charly (9.2) : rendu Markdown sûr, pages complètes, aucun lien cassé.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const help = require('../help');

const page = (md, file = 'docs/X.md') => help.render(md, help.resolver(file, help.APP_OPTS));

test('Rendu : texte échappé, liens dangereux neutralisés', () => {
  const r = page('# Titre <b>\n\nUn <script>alert(1)</script> et [clic](javascript:alert(1)) et [data](data:text/html,x).\n\n![x](javascript:1)');
  assert.doesNotMatch(r.html, /<script|<b>|javascript:|data:text/);
  assert.match(r.html, /&lt;script&gt;/);
  assert.match(r.html, /<span class="aide-file">clic<\/span>/);
  assert.equal(r.title, 'Titre <b>');
  assert.doesNotMatch(page('[a](https://x.test/" onmouseover="y)').html, /" onmouseover/);
});

test('Rendu : titres avec ancres uniques, listes imbriquées, tableaux, code', () => {
  const r = page('# T\n\n## Été à Noël\n\n## Été à Noël\n\n1. un\n   - sous **gras**\n   ```\n   ./CMD.sh\n   ```\n2. deux\n\n| A | B |\n|---|---|\n| `x` | *i* |\n\n> note\n\n```\n<pas du html>\n```');
  assert.deepEqual(r.headings.map(h => h.id), ['ete-a-noel', 'ete-a-noel-2']);
  assert.match(r.html, /<ol><li>un<ul><li>sous <strong>gras<\/strong><pre><code>\.\/CMD\.sh<\/code><\/pre><\/li><\/ul><\/li><li>deux<\/li><\/ol>/);
  assert.match(r.html, /<th scope="col">A<\/th>/);
  assert.match(r.html, /<em>i<\/em>/);
  assert.match(r.html, /<blockquote><p>note<\/p><\/blockquote>/);
  assert.match(r.html, /&lt;pas du html&gt;/);
});

test('Rendu : liens entre pages, références en clair, images', () => {
  const r = page('Voir [la sauvegarde](SAUVEGARDE.md#restaurer), docs/DEPANNAGE.md, ../SECURITY.md et ![accueil](images/accueil.png). Mais pas docs/INCONNU.md.');
  assert.match(r.html, /href="\/aide\/sauvegarde#restaurer"/);
  assert.match(r.html, /href="\/aide\/depannage">Résoudre les problèmes fréquents</);
  assert.match(r.html, /href="\/aide\/securite"/);
  assert.match(r.html, /<img src="\/aide\/images\/accueil\.png" alt="accueil"/);
  assert.match(r.html, /docs\/INCONNU\.md/);
});

test('Toutes les pages existent, ont un titre, et aucun lien n’est cassé', () => {
  for (const p of help.PAGES) assert.ok(fs.existsSync(path.join(__dirname, '..', p.file)), p.file);
  const s = help.site(help.APP_OPTS);
  assert.deepEqual(help.checkLinks(s.files, help.APP_OPTS), []);
  for (const p of help.PAGES) {
    assert.ok(p.title && !/^\w+$/.test(p.title), 'titre de ' + p.slug);
    assert.match(s.files[p.slug], /<html lang="fr">/);
    assert.match(s.files[p.slug], new RegExp(`aria-current="page">${p.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}<`));
  }
  const index = JSON.parse(s.files['recherche.json']);
  assert.ok(index.some(r => r.page === 'depannage' && /mot de passe/i.test(r.text)));
  assert.ok(index.every(r => !/```|---/.test(r.text)));
});

test('Site statique : liens relatifs, aucun lien vers l’application', () => {
  const { execFileSync } = require('node:child_process');
  const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'charly aide '));
  try {
    execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'docs-site.js'), '--out', out], { encoding: 'utf8' });
    const html = fs.readFileSync(path.join(out, 'guide.html'), 'utf8');
    assert.match(html, /href="installation\.html"/);
    assert.doesNotMatch(html, /href="\/(?!\/)/);
    for (const f of ['index.html', 'aide.css', 'aide.js', 'recherche.json', 'images/accueil.png', '.nojekyll']) assert.ok(fs.existsSync(path.join(out, f)), f);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});
