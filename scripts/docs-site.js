#!/usr/bin/env node
'use strict';
// Site de documentation statique (9.2) : les pages de l'aide de Charly, en fichiers HTML.
// Usage : node scripts/docs-site.js [--out dossier] [--repo https://github.com/owner/depot] [--verifier]
// --verifier : construit en mémoire et échoue si un lien interne, une ancre ou une image manque.
const fs = require('node:fs');
const path = require('node:path');
const help = require('../help');

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const out = path.resolve(opt('--out') || 'dist/aide');
const repoUrl = opt('--repo');
const checkOnly = args.includes('--verifier');
const IMAGES = path.join(__dirname, '..', 'docs', 'images');

const images = fs.existsSync(IMAGES) ? fs.readdirSync(IMAGES).filter(f => /^[\w-]+\.(png|jpe?g|svg|webp)$/.test(f)) : [];
const OPTS = {
  base: '', indexHref: 'index.html', indexFile: 'index.html', appLink: false, repoUrl,
  pageHref: slug => slug + '.html', pageFile: slug => slug + '.html',
  fileOf: href => /^[\w-]+\.html$/.test(href) || /^images\/[\w.-]+$/.test(href) || /^[\w.-]+\.(css|js|json|svg)$/.test(href) ? href : null,
  extraFiles: new Set(images.map(f => 'images/' + f))
};

const { files, pages } = help.site(OPTS);
// L'aide de l'application est vérifiée aussi : mêmes pages, autres adresses.
const problems = [...help.checkLinks(files, OPTS), ...help.checkLinks(help.site(help.APP_OPTS).files, help.APP_OPTS).map(p => '[application] ' + p)];
if (problems.length) {
  console.error('Liens cassés dans l’aide :\n- ' + problems.join('\n- '));
  process.exit(1);
}
if (checkOnly) { console.log(`Aide vérifiée : ${pages.length} pages, aucun lien cassé.`); process.exit(0); }

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'images'), { recursive: true });
for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(out, name), content);
for (const f of images) fs.copyFileSync(path.join(IMAGES, f), path.join(out, 'images', f));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log(`Site de documentation écrit dans ${out} : ${pages.length} pages.`);
