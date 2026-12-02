'use strict';
// Aide de Charly (9.2) : la documentation du dépôt, mise en pages lisibles.
// - Dans l'application : /aide, sans connexion (on doit pouvoir lire l'aide quand on ne peut pas se connecter).
// - En site statique : scripts/docs-site.js écrit les mêmes pages dans un dossier (publication éventuelle).
// Le rendu Markdown est volontairement simple et sans dépendance : tout le texte est échappé, seuls
// les liens http(s), mailto et internes sont produits.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;

// Ordre et regroupement des pages. `file` est relatif à la racine du dépôt.
const SECTIONS = [
  { title: 'Commencer', pages: [
    { slug: 'guide', file: 'docs/GUIDE.md', title: 'Utiliser Charly au quotidien' },
    { slug: 'installation', file: 'docs/INSTALLATION.md' },
    { slug: 'demarrage', file: 'docs/DEMARRAGE.md' }
  ] },
  { title: 'Gérer la bibliothèque', pages: [
    { slug: 'gestion', file: 'docs/GESTION.md' },
    { slug: 'configuration', file: 'docs/CONFIGURATION.md' },
    { slug: 'services-externes', file: 'docs/SERVICES-EXTERNES.md' }
  ] },
  { title: 'Protéger ses données', pages: [
    { slug: 'sauvegarde', file: 'docs/SAUVEGARDE.md' },
    { slug: 'mise-a-jour', file: 'docs/MISE-A-JOUR.md' },
    { slug: 'migration', file: 'docs/MIGRATION.md' },
    { slug: 'essai', file: 'docs/ESSAI.md' }
  ] },
  { title: 'En cas de souci', pages: [
    { slug: 'depannage', file: 'docs/DEPANNAGE.md' },
    { slug: 'problemes-connus', file: 'docs/KNOWN-ISSUES.md' },
    { slug: 'compatibilite', file: 'docs/COMPATIBILITE.md' },
    { slug: 'desinstallation', file: 'docs/DESINSTALLATION.md' }
  ] },
  { title: 'À propos', pages: [
    { slug: 'accessibilite', file: 'docs/ACCESSIBILITE.md' },
    { slug: 'traduire', file: 'docs/TRADUIRE.md' },
    { slug: 'securite', file: 'SECURITY.md' }
  ] }
];
const PAGES = SECTIONS.flatMap(s => s.pages.map(p => Object.assign(p, { section: s.title })));
const BY_FILE = new Map(PAGES.map(p => [p.file, p]));
const IMAGE = /^[\w-]+\.(png|jpe?g|svg|webp)$/;

// ------------------------------------------------------------------ Markdown
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function slugify(text) {
  return String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section';
}
// Texte brut d'une ligne Markdown (titres, recherche).
const plain = s => String(s).replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '');

// Résout un lien Markdown écrit dans `fromFile`. Rend { href, external } ou null (lien non publiable).
function resolver(fromFile, opts) {
  return href => {
    href = String(href).trim();
    if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href)) return { href, external: true };
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return null; // javascript:, data:, file:…
    if (href.startsWith('#')) return { href };
    const [file, anchor] = href.split('#');
    const target = file.startsWith('/') ? path.posix.normalize(file.slice(1)) : path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), file));
    const page = BY_FILE.get(target);
    if (page) return { href: opts.pageHref(page.slug) + (anchor ? '#' + anchor : '') };
    if (target.startsWith('docs/images/') && IMAGE.test(path.posix.basename(target))) return { href: opts.base + 'images/' + path.posix.basename(target) };
    if (opts.repoUrl && !target.startsWith('..')) return { href: opts.repoUrl + '/blob/main/' + target + (anchor ? '#' + anchor : ''), external: true };
    return null;
  };
}

function inline(text, link) {
  const parts = String(text).split(/(`+[^`]*?`+)/);
  return parts.map((part, i) => {
    if (i % 2) return '<code>' + esc(part.replace(/^`+|`+$/g, '')) + '</code>';
    const keep = [];
    const hold = html => '\u0000' + (keep.push(html) - 1) + '\u0000';
    let s = part;
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, src) => {
      const r = link(src);
      return r && !r.external ? hold(`<img src="${esc(r.href)}" alt="${esc(alt)}" loading="lazy">`) : hold(esc(alt));
    });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, href) => {
      const r = link(href);
      const inner = inline(label, () => null);
      return hold(r ? `<a href="${esc(r.href)}"${r.external ? ' rel="noopener noreferrer"' : ''}>${inner}</a>` : `<span class="aide-file">${inner}</span>`);
    });
    s = s.replace(/https?:\/\/[^\s<>()]+[^\s<>().,;:!?»]/g, url => hold(`<a href="${esc(url)}" rel="noopener noreferrer">${esc(url)}</a>`));
    // Les références écrites en clair (« voir docs/SAUVEGARDE.md ») deviennent des liens vers la page.
    s = s.replace(/\b((?:docs\/)?[A-Z][A-Z0-9.-]*\.md)\b/g, (m, ref) => {
      const page = BY_FILE.get(ref.startsWith('docs/') || ref === 'SECURITY.md' ? ref : 'docs/' + ref);
      if (!page) return m;
      const r = link('/' + page.file);
      return r ? hold(`<a href="${esc(r.href)}">${esc(page.title || ref)}</a>`) : m;
    });
    s = esc(s);
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>');
    return s.replace(/\u0000(\d+)\u0000/g, (m, n) => keep[n]);
  }).join('');
}

function render(md, link) {
  const lines = String(md).replace(/\r\n?/g, '\n').split('\n');
  const out = [], headings = [], ids = new Set();
  let title = '';
  const uniqueId = text => { let id = slugify(text), n = 2; while (ids.has(id)) id = slugify(text) + '-' + n++; ids.add(id); return id; };
  const isList = l => /^\s*(?:[-*]|\d+\.)\s+/.test(l);
  const isTableRow = l => /^\s*\|.*\|\s*$/.test(l);
  const cells = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
  let i = 0;
  const blank = l => !l.trim();
  const startsBlock = l => /^(#{1,6}\s|```|>|---+\s*$)/.test(l.trim()) || isList(l) || isTableRow(l);
  while (i < lines.length) {
    const line = lines[i];
    if (blank(line)) { i++; continue; }
    const fence = line.match(/^\s*```(\w*)/);
    if (fence) {
      const code = [];
      for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]); i++) code.push(lines[i]);
      i++;
      out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      const level = Math.min(h[1].length, 4), text = plain(h[2]);
      if (level === 1 && !title) { title = text; out.push(`<h1>${inline(h[2], link)}</h1>`); }
      else { const id = uniqueId(text); headings.push({ level, id, text }); out.push(`<h${level} id="${id}">${inline(h[2], link)}</h${level}>`); }
      i++; continue;
    }
    if (/^\s*---+\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
    if (/^\s*>/.test(line)) {
      const quote = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) quote.push(lines[i].replace(/^\s*>\s?/, ''));
      out.push(`<blockquote>${render(quote.join('\n'), link).html}</blockquote>`);
      continue;
    }
    if (isTableRow(line) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] || '')) {
      const head = cells(line);
      const rows = [];
      for (i += 2; i < lines.length && isTableRow(lines[i]); i++) rows.push(cells(lines[i]));
      out.push('<div class="aide-table"><table><thead><tr>' + head.map(c => `<th scope="col">${inline(c, link)}</th>`).join('') + '</tr></thead><tbody>'
        + rows.map(r => '<tr>' + head.map((_, k) => `<td>${inline(r[k] || '', link)}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>');
      continue;
    }
    if (isList(line)) {
      // Listes imbriquées par indentation ; un bloc de code indenté reste dans l'élément.
      const items = [];
      while (i < lines.length && !blank(lines[i]) && (isList(lines[i]) || /^\s+\S/.test(lines[i]))) {
        const m = lines[i].match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
        if (m) { items.push({ indent: m[1].length, ordered: /\d/.test(m[2]), text: m[3], extra: [] }); i++; continue; }
        const last = items[items.length - 1];
        if (/^\s*```/.test(lines[i])) {
          const code = [];
          for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]); i++) code.push(lines[i].trim());
          i++;
          last.extra.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
          continue;
        }
        last.text += ' ' + lines[i].trim(); i++;
      }
      out.push(listHtml(items, link));
      continue;
    }
    const para = [];
    for (; i < lines.length && !blank(lines[i]) && !(para.length && startsBlock(lines[i])); i++) para.push(lines[i].trim());
    if (!para.length) { para.push(lines[i].trim()); i++; }
    out.push(`<p>${inline(para.join(' '), link)}</p>`);
  }
  return { html: out.join('\n'), title, headings };
}
function listHtml(items, link) {
  let html = '';
  const stack = [];
  for (const it of items) {
    while (stack.length && it.indent < stack[stack.length - 1].indent) html += `</li></${stack.pop().tag}>`;
    const top = stack[stack.length - 1];
    if (!top || it.indent > top.indent) { const tag = it.ordered ? 'ol' : 'ul'; stack.push({ indent: it.indent, tag }); html += `<${tag}>`; }
    else html += '</li>';
    html += '<li>' + inline(it.text, link) + it.extra.join('');
  }
  while (stack.length) html += `</li></${stack.pop().tag}>`;
  return html;
}

// ------------------------------------------------------------------ site
// Titres connus avant le rendu : les références écrites en clair portent le nom de la page.
for (const p of PAGES) if (!p.title) p.title = plain((readSource(p.file).match(/^#\s+(.*)$/m) || [, p.slug])[1]).trim();

// Une page absente (installation incomplète) ne casse pas l'aide : elle le dit.
function readSource(file) { try { return fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n?/g, '\n'); } catch { return '# ' + path.basename(file, '.md') + '\n\nCette page n’est pas présente dans cette installation.'; } }

// Construit toutes les pages. opts : { base, pageHref(slug), indexHref, appLink, repoUrl }
function build(opts) {
  const pages = PAGES.map(p => {
    const r = render(readSource(p.file), resolver(p.file, opts));
    return { ...p, html: r.html, headings: r.headings, source: readSource(p.file) };
  });
  const searchIndex = [];
  for (const p of pages) {
    let current = { id: '', heading: p.title, text: [] };
    const flush = () => { const text = current.text.join(' ').replace(/\s+/g, ' ').trim(); if (text || current.id) searchIndex.push({ page: p.slug, title: p.title, heading: current.heading, href: opts.pageHref(p.slug) + (current.id ? '#' + current.id : ''), text: text.slice(0, 600) }); };
    let k = 0;
    for (const line of p.source.split('\n')) {
      const h = line.match(/^(#{2,4})\s+(.*)$/);
      if (h) { flush(); const hd = p.headings[k++]; current = { id: hd ? hd.id : '', heading: plain(h[2]), text: [] }; }
      else if (!/^#\s/.test(line) && !/^\s*(```|\|?\s*:?-{3,})/.test(line)) current.text.push(plain(line).replace(/^\s*(?:[-*]|\d+\.)\s+/, '').replace(/[|>#]/g, ' '));
    }
    flush();
  }
  return { pages, searchIndex };
}

function layout({ opts, title, active, body, toc }) {
  const nav = SECTIONS.map(s => `<li><span class="aide-nav-title">${esc(s.title)}</span><ul>`
    + s.pages.map(p => `<li><a href="${esc(opts.pageHref(p.slug))}"${p.slug === active ? ' aria-current="page"' : ''}>${esc(p.title)}</a></li>`).join('')
    + '</ul></li>').join('');
  const tocHtml = toc && toc.length > 2 ? '<nav class="aide-toc" aria-label="Dans cette page"><p>Dans cette page</p><ul>'
    + toc.filter(h => h.level === 2).map(h => `<li><a href="#${h.id}">${esc(h.text)}</a></li>`).join('') + '</ul></nav>' : '';
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Aide de Charly</title>
<link rel="stylesheet" href="${opts.base}aide.css"><link rel="icon" href="${opts.base}charly-icon.svg">
<script src="${opts.base}aide.js" defer></script></head>
<body><a class="aide-skip" href="#contenu">Aller au contenu</a>
<header class="aide-top"><a class="aide-brand" href="${esc(opts.indexHref)}"><img src="${opts.base}charly-icon.svg" alt="" width="28" height="28"> Aide de Charly</a>
${opts.appLink ? '<a class="aide-back" href="/">← Retour à la bibliothèque</a>' : ''}</header>
<div class="aide-wrap"><nav class="aide-nav" aria-label="Pages de l’aide"><ul><li><a href="${esc(opts.indexHref)}"${active === '' ? ' aria-current="page"' : ''}>Accueil et recherche</a></li>${nav}</ul></nav>
<main id="contenu" tabindex="-1">${body.replace(/<\/h1>/, '</h1>' + tocHtml)}</main></div>
<footer class="aide-foot">Bibliothèque Charly · logiciel libre sous licence AGPL-3.0 · tout fonctionne sur votre ordinateur.</footer>
</body></html>`;
}

function indexBody(opts) {
  const cards = SECTIONS.map(s => `<section class="aide-card"><h2>${esc(s.title)}</h2><ul>`
    + s.pages.map(p => `<li><a href="${esc(opts.pageHref(p.slug))}">${esc(p.title)}</a></li>`).join('') + '</ul></section>').join('');
  return `<h1>Aide de Charly</h1>
<p class="aide-lead">Tout ce qu’il faut pour installer Charly, l’utiliser en famille et prendre soin de vos livres. Une question ? Tapez quelques mots.</p>
<form class="aide-search" role="search" action="${esc(opts.indexHref)}" data-index="${opts.base}recherche.json">
<label for="aideQ">Rechercher dans l’aide</label><input id="aideQ" name="q" type="search" autocomplete="off" placeholder="sauvegarde, mot de passe, Kindle…">
</form><p id="aideCount" class="aide-count" role="status"></p><ol id="aideResults" class="aide-results"></ol>
<div class="aide-cards">${cards}</div>`;
}

// Toutes les sorties d'un site : { 'chemin relatif': contenu }.
function site(opts) {
  const { pages, searchIndex } = build(opts);
  const files = {};
  files[opts.indexFile] = layout({ opts, title: 'Accueil', active: '', body: indexBody(opts) });
  for (const p of pages) files[opts.pageFile(p.slug)] = layout({ opts, title: p.title, active: p.slug, body: p.html, toc: p.headings });
  files['recherche.json'] = JSON.stringify(searchIndex);
  files['aide.css'] = fs.readFileSync(path.join(ROOT, 'public', 'aide', 'aide.css'), 'utf8');
  files['aide.js'] = fs.readFileSync(path.join(ROOT, 'public', 'aide', 'aide.js'), 'utf8');
  files['charly-icon.svg'] = fs.readFileSync(path.join(ROOT, 'public', 'charly-icon.svg'), 'utf8');
  return { files, pages, searchIndex };
}

// Liens cassés : liens internes vers une page ou une ancre inexistante, images absentes.
function checkLinks(files, opts) {
  const problems = [];
  const anchors = new Map();
  const pageNames = Object.keys(files).filter(n => typeof files[n] === 'string' && files[n].startsWith('<!doctype html>'));
  for (const name of pageNames) anchors.set(name, new Set([...files[name].matchAll(/ id="([^"]+)"/g)].map(m => m[1])));
  for (const name of pageNames) {
    for (const m of files[name].matchAll(/ (?:href|src)="([^"]+)"/g)) {
      const href = m[1].replace(/&amp;/g, '&');
      if (/^(https?:|mailto:)/.test(href) || href === '/') continue;
      const [target, anchor] = href.split('#');
      const file = target === '' ? name : opts.fileOf(target);
      if (file === null) { problems.push(`${name} : lien inconnu ${href}`); continue; }
      if (!(file in files) && !opts.extraFiles?.has(file)) { problems.push(`${name} : cible absente ${href}`); continue; }
      if (anchor && anchors.has(file) && !anchors.get(file).has(anchor)) problems.push(`${name} : ancre absente ${href}`);
    }
  }
  return problems;
}

// ------------------------------------------------------------------ dans l'application
const APP_OPTS = {
  base: '/aide/', indexHref: '/aide', indexFile: 'index', appLink: true,
  pageHref: slug => '/aide/' + slug, pageFile: slug => slug,
  fileOf: href => href === '/aide' ? 'index' : href.startsWith('/aide/') ? href.slice(6) : null
};
let cached = null;
function appSite() { return cached || (cached = site(APP_OPTS)); }

// Routes publiques (avant la connexion), installées par auth-gate.js.
function install(app) {
  const send = (res, type, body) => res.type(type).send(body);
  app.get('/aide', (req, res) => send(res, 'html', appSite().files.index));
  app.get('/aide/aide.css', (req, res) => send(res, 'css', appSite().files['aide.css']));
  app.get('/aide/aide.js', (req, res) => send(res, 'js', appSite().files['aide.js']));
  app.get('/aide/recherche.json', (req, res) => send(res, 'json', appSite().files['recherche.json']));
  app.get('/aide/charly-icon.svg', (req, res) => send(res, 'svg', appSite().files['charly-icon.svg']));
  app.get('/aide/images/:name', (req, res) => IMAGE.test(req.params.name) && fs.existsSync(path.join(ROOT, 'docs', 'images', req.params.name))
    ? res.sendFile(path.join(ROOT, 'docs', 'images', req.params.name)) : res.sendStatus(404));
  app.get('/aide/:page', (req, res) => {
    const files = appSite().files;
    const page = PAGES.find(p => p.slug === req.params.page);
    if (page) return send(res, 'html', files[page.slug]);
    res.status(404).type('html').send(layout({ opts: APP_OPTS, title: 'Page introuvable', active: null,
      body: `<h1>Page introuvable</h1><p>Cette page de l’aide n’existe pas. <a href="/aide">Retour à l’accueil de l’aide</a>.</p>` }));
  });
}

module.exports = { SECTIONS, PAGES, render, slugify, resolver, site, checkLinks, install, APP_OPTS };
