/* Charly v8.1 — Espace « Gestion » de l'administrateur.
   - Interrupteur 📚 Catalogue / 🛠 Gestion (administrateurs seulement).
   - Catalogue : l'expérience lecteur, sans boutons d'administration sur les cartes.
   - Gestion : vue tableau de tous les livres, édition directe dans les cellules, sélection multiple,
     barre d'actions groupées avec aperçu, annulation et journal ; accès aux outils existants. */
(() => {
'use strict';

const host = () => window.charlyHost || {};
const profile = () => host().state?.profile || (window.CharlyAuth?.key || '');
const isAdmin = () => { try { return !!host().isAdmin?.(); } catch { return false; } };
const toast = (m, undo) => window.CharlyV8?.toast ? window.CharlyV8.toast(m, undo) : alert(m);
const CARD_TOOLS_KEY = 'charly-admin-card-tools';

function el(tag, cls, text, attrs) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  return e;
}
const btn = (text, cls, onclick, attrs) => el('button', cls, text, { type: 'button', onclick, ...(attrs || {}) });
async function api(url, body) {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: profile(), ...body }) } : undefined);
  let d = {}; try { d = await r.json(); } catch {}
  if (!r.ok || d.ok === false) throw new Error(d.error || `Erreur ${r.status}`);
  return d;
}
const TYPE_LABEL = { livre: '📖 Livre', bd: '🎨 BD' };
const ISSUE_LABELS = {
  no_style: 'Sans genre / style', no_index: 'Série sans numéro de tome', no_isbn: 'Sans ISBN',
  no_summary: 'Sans résumé', no_cover: 'Sans couverture', hidden: 'Masqués'
};

// ======================================================================
// Interrupteur de mode
// ======================================================================
let mode = 'catalogue';
function applyMode() {
  const admin = isAdmin();
  document.body.classList.toggle('v81-admin', admin);
  document.body.classList.toggle('v81-catalog', admin && mode === 'catalogue' && localStorage.getItem(CARD_TOOLS_KEY) !== '1');
  document.body.classList.toggle('v81-mode-gestion', admin && mode === 'gestion');
  document.querySelectorAll('.v81-switch button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  const sw = document.getElementById('v81Switch');
  if (sw) sw.hidden = !admin;
}
function setMode(next, opts = {}) {
  if (next === 'gestion' && !isAdmin()) next = 'catalogue';
  if (next === mode) return applyMode();
  mode = next;
  if (mode === 'gestion') openGestion(opts);
  else closeGestion(opts);
  applyMode();
}
function buildSwitch() {
  if (document.getElementById('v81Switch')) return;
  const sw = el('div', 'v81-switch', null, { id: 'v81Switch', role: 'group', 'aria-label': 'Mode administrateur', hidden: true });
  sw.append(
    btn('📚 Catalogue', '', () => setMode('catalogue'), { 'data-mode': 'catalogue', title: 'Parcourir comme un lecteur' }),
    btn('🛠 Gestion', '', () => setMode('gestion'), { 'data-mode': 'gestion', title: 'Gérer les livres (tableau, modifications groupées)' }));
  const mark = document.querySelector('.v3-sidebar .v3-mark');
  if (mark) mark.after(sw); else document.body.prepend(sw);
}

// ======================================================================
// Espace Gestion
// ======================================================================
let G = null, pushed = false, ignorePop = 0;
const T = { items: [], total: 0, offset: 0, loading: false, sel: new Set(), anchor: null, options: null, issues: {},
  f: { q: '', type: '', category: '', style: '', hidden: '', issue: '' }, sort: 'title', dir: 'asc', view: 'books' };

function buildGestion() {
  if (G) return G;
  const box = el('section', 'v81-gestion', null, { id: 'v81Gestion', role: 'region', 'aria-label': 'Gestion de la bibliothèque', tabindex: '-1' });
  const head = el('header', 'v81-head');
  const sw = el('div', 'v81-switch v81-switch-inline', null, { role: 'group', 'aria-label': 'Mode' });
  sw.append(btn('📚 Catalogue', '', () => setMode('catalogue'), { 'data-mode': 'catalogue' }), btn('🛠 Gestion', '', () => {}, { 'data-mode': 'gestion', 'aria-pressed': 'true' }));
  head.append(el('h2', '', '🛠 Gestion'), el('span', 'v81-grow'), sw);
  const nav = el('nav', 'v81-nav', null, { 'aria-label': 'Sections de la gestion' });
  const main = el('div', 'v81-main', null, { id: 'v81Main' });
  const body = el('div', 'v81-body');
  body.append(nav, main);
  const bar = el('div', 'v81-bulk', null, { id: 'v81Bulk', hidden: true, role: 'toolbar', 'aria-label': 'Actions sur la sélection' });
  box.append(head, body, bar);
  document.body.append(box);
  G = { box, nav, main, bar };
  // Phase de capture : la Gestion passe avant les raccourcis du catalogue (« / » = recherche, Ctrl+K…).
  window.addEventListener('keydown', e => {
    if (!box.classList.contains('v81-open') || document.querySelector('.v8-sheet.v8-open')) return;
    onKey(e);
    if (e.defaultPrevented) e.stopImmediatePropagation();
  }, true);
  return G;
}
function openGestion(opts = {}) {
  const g = buildGestion();
  g.box.classList.add('v81-open');
  document.documentElement.classList.add('v8-noscroll');
  if (!pushed && opts.hash !== false) { history.pushState({ v81: true }, '', location.pathname + location.search + '#gestion'); pushed = true; }
  drawNav();
  show(T.view, true);
  g.box.focus({ preventScroll: true });
}
function closeGestion(opts = {}) {
  if (!G || !G.box.classList.contains('v81-open')) return;
  G.box.classList.remove('v81-open');
  document.documentElement.classList.remove('v8-noscroll');
  if (pushed && !opts.fromHistory) { pushed = false; ignorePop++; history.back(); }
  else { pushed = false; if (location.hash === '#gestion') history.replaceState(null, '', location.pathname + location.search); }
  // Les modifications faites en Gestion doivent apparaître dans le catalogue.
  if (T.dirty) { T.dirty = false; host().reload?.(); }
  // (v9.1) Âges, genres ou thèmes changés : les listes des filtres viennent de la configuration chargée
  // à l'ouverture de la page ; on la recharge pour que les filtres correspondent au nouveau classement.
  if (T.reloadPage) { T.reloadPage = false; setTimeout(() => location.reload(), 0); }
}
window.addEventListener('popstate', () => {
  if (ignorePop) { ignorePop--; return; }
  if (pushed && G?.box.classList.contains('v81-open')) { pushed = false; mode = 'catalogue'; closeGestion({ fromHistory: true }); applyMode(); }
});

function drawNav() {
  const n = G.nav;
  n.replaceChildren();
  const item = (view, label, extra) => {
    const b = btn(label, 'v81-nav-btn', () => { if (extra) extra(); show(view); }, { 'aria-current': T.view === view && (!extra || T.f.issue === extra.issue) ? 'page' : null });
    return b;
  };
  n.append(el('div', 'v81-nav-title', 'Livres'));
  n.append(item('books', '▦ Tous les livres', Object.assign(() => { T.f = { q: '', type: '', category: '', style: '', hidden: '', issue: '' }; }, { issue: '' })));
  n.append(el('div', 'v81-nav-title', 'À traiter'));
  for (const [k, label] of Object.entries(ISSUE_LABELS)) {
    const fn = Object.assign(() => { T.f = { q: '', type: '', category: '', style: '', hidden: k === 'hidden' ? '' : '0', issue: k }; T.offset = 0; }, { issue: k });
    const b = item('books', label, fn);
    if (T.issues[k] != null) b.append(el('span', 'v81-count', T.issues[k].toLocaleString('fr-FR')));
    n.append(b);
  }
  n.append(item('triage', '⚡ Tri rapide au clavier'));
  n.append(el('div', 'v81-nav-title', 'Harmoniser'));
  n.append(item('authors-merge', '✍️ Unifier les auteurs'));
  n.append(item('authors-categories', '👤 Catégories par auteur'));
  n.append(item('series-titles', '🔤 Titres de séries'));
  n.append(item('metadata', '🧹 Vérifier les métadonnées'));
  n.append(item('classement', '🏷 Âges, genres et thèmes'));
  n.append(item('summaries', '🌐 Compléter depuis Internet'));
  n.append(el('div', 'v81-nav-title', 'Famille'));
  n.append(item('family', '👪 Suivi de la famille'));
  n.append(item('children', '🧒 Préférences des enfants'));
  n.append(el('div', 'v81-nav-title', 'Suivi'));
  n.append(item('sync', '🔄 Synchroniser avec Calibre'));
  n.append(item('maj', '⬆ Mise à jour de Charly'));
  n.append(item('journal', '🕘 Journal des modifications'));
  n.append(item('tools', '🧰 Outils'));
}
function show(view, first) {
  T.view = view;
  drawNav();
  if (view === 'journal') return drawJournal();
  if (view === 'tools') return drawTools();
  if (view === 'triage') return drawTriage();
  if (view === 'authors-merge') return drawAuthorsMerge();
  if (view === 'authors-categories') return drawAuthorCategories();
  if (view === 'series-titles') return drawSeriesTitles();
  if (view === 'sync') return drawSync();
  if (view === 'metadata') return drawMetadata();
  if (view === 'children') return drawChildren();
  if (view === 'family') return drawFamily();
  if (view === 'classement') return drawClassement();
  if (view === 'summaries') return drawSummaries();
  if (view === 'maj') return drawMaj();
  drawBooks(first);
}

// ---------------------------------------------------------------- tableau
const COLS = [
  { key: 'sel', label: '', w: '38px' },
  { key: 'cover', label: '', w: '44px' },
  { key: 'title', label: 'Titre', sort: 'title', edit: 'text', w: 'minmax(220px,2.2fr)' },
  { key: 'author', label: 'Auteur', sort: 'author', edit: 'text', w: 'minmax(140px,1.2fr)' },
  { key: 'series', label: 'Série', sort: 'series', edit: 'text', w: 'minmax(130px,1.2fr)' },
  { key: 'series_index', label: 'Tome', edit: 'text', w: '62px' },
  { key: 'type', label: 'Type', sort: 'type', edit: 'type', w: '92px' },
  { key: 'category', label: 'Catégorie', sort: 'category', edit: 'category', w: '130px' },
  { key: 'style', label: 'Genre / style', sort: 'style', edit: 'style', w: '140px' },
  { key: 'formats', label: 'Formats', w: '76px' },
  { key: 'isbn', label: 'ISBN', sort: 'isbn', w: '112px' },
  { key: 'hidden', label: 'Visible', sort: 'hidden', edit: 'hidden', w: '70px' }
];
const gridCols = COLS.map(c => c.w).join(' ');

function drawBooks() {
  const m = G.main;
  m.replaceChildren();
  // filtres
  const f = el('div', 'v81-filters');
  const q = el('input', 'v81-input v81-search', null, { type: 'search', placeholder: 'Rechercher titre, auteur, série, fichier…', value: T.f.q, 'aria-label': 'Rechercher' });
  let timer; q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { T.f.q = q.value; reload(); }, 250); });
  const sel = (key, label, opts) => {
    const s = el('select', 'v81-input', null, { 'aria-label': label });
    s.append(el('option', '', label, { value: '' }));
    for (const [v, l] of opts) s.append(el('option', '', l, { value: v }));
    s.value = T.f[key];
    s.addEventListener('change', () => { T.f[key] = s.value; reload(); });
    return s;
  };
  const o = T.options || { categories: [], bdStyles: [], bookStyles: [] };
  f.append(q,
    sel('type', 'Livres et BD', [['livre', 'Livres'], ['bd', 'BD']]),
    sel('category', 'Toutes catégories', o.categories.map(c => [c, c])),
    sel('style', 'Tous genres / styles', [...new Set([...o.bookStyles, ...o.bdStyles])].sort((a, b) => a.localeCompare(b, 'fr')).map(c => [c, c])),
    sel('hidden', 'Visibles et masqués', [['0', 'Visibles'], ['1', 'Masqués']]),
    sel('issue', 'Tous', Object.entries(ISSUE_LABELS)));
  const reset = btn('Réinitialiser', 'v81-btn v81-ghost', () => { T.f = { q: '', type: '', category: '', style: '', hidden: '', issue: '' }; drawBooks(); reload(); });
  f.append(reset);
  m.append(f);
  m.append(el('div', 'v81-status', '', { id: 'v81Status', 'aria-live': 'polite' }));
  const table = el('div', 'v81-table', null, { id: 'v81Table', role: 'grid', 'aria-rowcount': '0', 'aria-multiselectable': 'true' });
  const head = el('div', 'v81-tr v81-thead', null, { role: 'row', style: `grid-template-columns:${gridCols}` });
  for (const c of COLS) {
    if (c.key === 'sel') {
      const all = el('input', '', null, { type: 'checkbox', 'aria-label': 'Tout sélectionner sur la page', id: 'v81All' });
      all.addEventListener('change', () => { T.items.forEach(b => all.checked ? T.sel.add(b.id) : T.sel.delete(b.id)); paintSelection(); });
      const cell = el('div', 'v81-th', null, { role: 'columnheader' }); cell.append(all); head.append(cell); continue;
    }
    // (9.1, K-04) aria-sort appartient à l'en-tête de colonne, pas au bouton qu'il contient.
    const cell = el('div', 'v81-th', null, { role: 'columnheader', 'aria-sort': c.sort ? (T.sort === c.sort ? (T.dir === 'asc' ? 'ascending' : 'descending') : 'none') : null });
    if (c.sort) {
      const arrow = T.sort === c.sort ? (T.dir === 'asc' ? ' ▲' : ' ▼') : '';
      cell.append(btn(c.label + arrow, 'v81-sort', () => { if (T.sort === c.sort) T.dir = T.dir === 'asc' ? 'desc' : 'asc'; else { T.sort = c.sort; T.dir = 'asc'; } drawBooks(); reload(); }));
    } else cell.textContent = c.label;
    head.append(cell);
  }
  table.append(head, el('div', 'v81-tbody', null, { id: 'v81Body' }));
  m.append(table);
  const more = btn('Charger plus', 'v81-btn', () => load(false), { id: 'v81More', hidden: true });
  m.append(el('div', 'v81-more'), more);
  reload();
}
let seq = 0;
async function reload() { T.offset = 0; T.items = []; await load(true); }
async function load(reset) {
  const s = ++seq;
  const p = new URLSearchParams({ profile: profile(), sort: T.sort, dir: T.dir, limit: '200', offset: String(reset ? 0 : T.items.length) });
  for (const [k, v] of Object.entries(T.f)) if (v) p.set(k, v);
  if (!T.options) p.set('withCounts', '1');
  setStatus('Chargement…');
  let d;
  try { d = await api('/api/admin/books?' + p); } catch (e) { setStatus('Erreur : ' + e.message); return; }
  if (s !== seq) return;
  if (d.options) { T.options = d.options; T.issues = d.issues; drawNav(); const keep = document.activeElement; drawBooksFiltersOnly(); keep?.focus?.(); }
  T.total = d.total;
  T.items = reset ? d.items : T.items.concat(d.items);
  renderRows(reset);
}
function drawBooksFiltersOnly() {
  // Les listes de catégories et de genres arrivent avec le premier chargement : on reconstruit les filtres.
  const f = G.main.querySelector('.v81-filters');
  if (!f) return;
  const selects = f.querySelectorAll('select');
  const o = T.options;
  const fill = (s, opts) => { const v = s.value; const first = s.options[0]; s.replaceChildren(first); for (const [val, l] of opts) s.append(el('option', '', l, { value: val })); s.value = v; };
  fill(selects[1], o.categories.map(c => [c, c]));
  fill(selects[2], [...new Set([...o.bookStyles, ...o.bdStyles])].sort((a, b) => a.localeCompare(b, 'fr')).map(c => [c, c]));
}
function setStatus(t) { const s = document.getElementById('v81Status'); if (s) s.textContent = t; }

function renderRows(reset) {
  const body = document.getElementById('v81Body');
  if (!body) return;
  if (reset) body.replaceChildren();
  const start = reset ? 0 : body.children.length;
  const frag = document.createDocumentFragment();
  T.items.slice(start).forEach((b, i) => frag.append(row(b, start + i)));
  body.append(frag);
  document.getElementById('v81Table').setAttribute('aria-rowcount', String(T.total));
  const more = document.getElementById('v81More');
  more.hidden = T.items.length >= T.total;
  more.textContent = `Charger ${Math.min(200, T.total - T.items.length)} de plus`;
  const label = `${T.total.toLocaleString('fr-FR')} livre${T.total > 1 ? 's' : ''}` + (T.items.length < T.total ? ` · ${T.items.length.toLocaleString('fr-FR')} affichés` : '');
  setStatus(T.total ? label : 'Aucun livre ne correspond.');
  paintSelection();
}
function styleOf(b) { return b.type === 'bd' ? b.bd_style : b.book_style; }
function row(b, index) {
  const r = el('div', 'v81-tr', null, { role: 'row', 'data-id': b.id, 'data-index': String(index), style: `grid-template-columns:${gridCols}` });
  if (b.hidden) r.classList.add('v81-hidden-row');
  for (const c of COLS) {
    const cell = el('div', 'v81-td', null, { role: 'gridcell', 'data-key': c.key });
    if (c.key === 'sel') {
      const cb = el('input', 'v81-cb', null, { type: 'checkbox', 'aria-label': 'Sélectionner ' + b.title });
      cb.addEventListener('click', e => toggleSelect(b, index, e.shiftKey, cb.checked));
      cell.append(cb);
    } else if (c.key === 'cover') {
      const th = el('div', 'v81-cover');
      if (b.coverUrl) { const img = el('img', '', null, { src: b.coverUrl, alt: '', loading: 'lazy' }); img.onerror = () => img.remove(); th.append(img); }
      th.title = 'Ouvrir la fiche';
      th.addEventListener('click', () => window.CharlyV8?.openBook(b));
      cell.append(th);
    } else {
      fillCell(cell, b, c);
      if (c.edit) {
        cell.classList.add('v81-editable');
        cell.tabIndex = 0;
        cell.title = 'Cliquer ou Entrée pour modifier';
        cell.addEventListener('click', () => startEdit(cell, b, c));
        cell.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startEdit(cell, b, c); } });
      }
    }
    r.append(cell);
  }
  return r;
}
function fillCell(cell, b, c) {
  cell.replaceChildren();
  const v = c.key === 'style' ? styleOf(b) : b[c.key];
  if (c.key === 'type') cell.textContent = TYPE_LABEL[b.type] || b.type;
  else if (c.key === 'formats') cell.textContent = (b.formats || []).join(' ').toUpperCase();
  else if (c.key === 'hidden') cell.textContent = b.hidden ? '🚫 Masqué' : '✓';
  else if (c.key === 'style') { cell.textContent = v && v !== 'autre' ? v : (b.type === 'bd' ? 'autre' : '—'); if (!v || v === 'autre') cell.classList.add('v81-empty'); else cell.classList.remove('v81-empty'); }
  else { cell.textContent = v || '—'; cell.classList.toggle('v81-empty', !v); }
  if (c.key === 'title') cell.title = b.title;
}

// ---------------------------------------------------------------- édition directe
function startEdit(cell, b, c) {
  if (cell.querySelector('.v81-editor')) return;
  let input;
  const cur = c.key === 'style' ? styleOf(b) : c.key === 'hidden' ? (b.hidden ? '1' : '0') : (b[c.key] || '');
  const o = T.options || { categories: [], bdStyles: [], bookStyles: [] };
  if (c.edit === 'text') input = el('input', 'v81-editor', null, { type: 'text', value: cur, 'aria-label': c.label });
  else if (c.edit === 'style' && b.type === 'livre') {
    input = el('input', 'v81-editor', null, { type: 'text', value: cur, list: 'v81Genres', 'aria-label': 'Genre' });
    ensureDatalist(o.bookStyles);
  } else {
    input = el('select', 'v81-editor', null, { 'aria-label': c.label });
    const opts = c.edit === 'type' ? [['livre', 'Livre'], ['bd', 'BD']]
      : c.edit === 'category' ? o.categories.map(x => [x, x])
      : c.edit === 'hidden' ? [['0', 'Visible'], ['1', 'Masqué']]
      : o.bdStyles.map(x => [x, x]);
    for (const [v, l] of opts) input.append(el('option', '', l, { value: v }));
    input.value = cur;
  }
  cell.replaceChildren(input);
  input.focus();
  if (input.select) input.select();
  let done = false;
  const finish = async (commit, move) => {
    if (done) return; done = true;
    const val = input.value.trim();
    const field = c.key === 'style' ? (b.type === 'bd' ? 'bd_style' : 'book_style') : c.key;
    if (commit && val !== String(cur)) {
      cell.classList.add('v81-saving');
      try {
        const r = await api('/api/admin/books/bulk', { ids: [b.id], changes: { [field]: val } });
        if (field === 'hidden') b.hidden = Number(val); else b[field] = field === 'book_style' ? val.toLocaleLowerCase('fr') : (field === 'series_index' ? val.replace(',', '.') : val);
        T.dirty = true;
        if (r.batchId) toast(`Modifié : ${b.title}`, () => undo(r.batchId));
        if (field === 'book_style' && val && !T.options.bookStyles.includes(b.book_style)) T.options.bookStyles.push(b.book_style);
      } catch (e) { toast(e.message); }
      cell.classList.remove('v81-saving');
    }
    fillCell(cell, b, c);
    const rowEl = cell.parentElement;
    rowEl?.classList.toggle('v81-hidden-row', !!b.hidden);
    if (move) {
      const cells = [...rowEl.querySelectorAll('.v81-editable')];
      const next = cells[cells.indexOf(cell) + (move > 0 ? 1 : -1)];
      if (next) next.click(); else cell.focus();
    } else cell.focus();
  };
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
    else if (e.key === 'Tab') { e.preventDefault(); finish(true, e.shiftKey ? -1 : 1); }
  });
  input.addEventListener('blur', () => setTimeout(() => finish(true), 0));
  if (input.tagName === 'SELECT') input.addEventListener('change', () => finish(true));
}
function ensureDatalist(values) {
  let dl = document.getElementById('v81Genres');
  if (!dl) { dl = el('datalist', '', null, { id: 'v81Genres' }); document.body.append(dl); }
  dl.replaceChildren(...values.map(v => el('option', '', null, { value: v })));
}

// ---------------------------------------------------------------- sélection
function toggleSelect(b, index, shift, checked) {
  if (shift && T.anchor != null) {
    const [a, z] = [Math.min(T.anchor, index), Math.max(T.anchor, index)];
    for (let i = a; i <= z; i++) { const it = T.items[i]; if (it) checked ? T.sel.add(it.id) : T.sel.delete(it.id); }
  } else checked ? T.sel.add(b.id) : T.sel.delete(b.id);
  T.anchor = index;
  paintSelection();
}
function paintSelection() {
  document.querySelectorAll('#v81Body .v81-tr').forEach(r => {
    const on = T.sel.has(r.dataset.id);
    r.classList.toggle('v81-selected', on);
    r.setAttribute('aria-selected', String(on));
    const cb = r.querySelector('.v81-cb'); if (cb) cb.checked = on;
  });
  const all = document.getElementById('v81All');
  if (all) { const n = T.items.filter(b => T.sel.has(b.id)).length; all.checked = n && n === T.items.length; all.indeterminate = n > 0 && n < T.items.length; }
  drawBulk();
}
async function selectAllResults() {
  const p = new URLSearchParams({ profile: profile(), idsOnly: '1' });
  for (const [k, v] of Object.entries(T.f)) if (v) p.set(k, v);
  try { const d = await api('/api/admin/books?' + p); d.ids.forEach(id => T.sel.add(id)); paintSelection(); }
  catch (e) { toast(e.message); }
}
function onKey(e) {
  if (T.view === 'triage') return triageKey(e);
  const a = document.activeElement;
  const inField = ['SELECT', 'TEXTAREA'].includes(a?.tagName) || (a?.tagName === 'INPUT' && !['checkbox', 'radio', 'button'].includes(a.type));
  if (e.key === 'Escape' && !inField && !document.querySelector('dialog[open]')) {
    if (T.sel.size) { T.sel.clear(); paintSelection(); } else setMode('catalogue');
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !inField && T.view === 'books') {
    e.preventDefault(); T.items.forEach(b => T.sel.add(b.id)); paintSelection();
  }
}

// ---------------------------------------------------------------- actions groupées
function drawBulk() {
  const bar = G?.bar;
  if (!bar) return;
  const n = T.sel.size;
  bar.hidden = !n || T.view !== 'books';
  if (bar.hidden) return;
  bar.replaceChildren();
  bar.append(el('strong', 'v81-bulk-count', `${n.toLocaleString('fr-FR')} sélectionné${n > 1 ? 's' : ''}`));
  const pageAll = T.items.length && T.items.every(b => T.sel.has(b.id));
  if (pageAll && T.total > T.items.length && n < T.total) bar.append(btn(`Sélectionner les ${T.total.toLocaleString('fr-FR')} résultats`, 'v81-link', selectAllResults));
  const o = T.options || { categories: [], bdStyles: [], bookStyles: [] };
  const act = (label, title, fields) => bar.append(btn(label, 'v81-btn', () => bulkDialog(title, fields)));
  act('Catégorie', 'Changer la catégorie', [{ field: 'category', label: 'Catégorie', options: o.categories }]);
  act('Genre (livres)', 'Changer le genre des livres', [{ field: 'book_style', label: 'Genre', datalist: o.bookStyles, free: true }]);
  act('Style (BD)', 'Changer le style des BD', [{ field: 'bd_style', label: 'Style BD', options: o.bdStyles }]);
  act('Type', 'Changer le type', [{ field: 'type', label: 'Type', options: ['livre', 'bd'] }]);
  act('Série…', 'Rattacher à une série', [{ field: 'series', label: 'Nom de la série', free: true }]);
  act('Auteur…', 'Changer l’auteur', [{ field: 'author', label: 'Auteur', free: true }]);
  bar.append(btn('Masquer', 'v81-btn', () => bulkApply({ hidden: '1' }, null, true)));
  bar.append(btn('Afficher', 'v81-btn', () => bulkApply({ hidden: '0' }, null, true)));
  bar.append(btn('🔎 Couvertures', 'v81-btn', bulkCovers, { title: 'Chercher les couvertures manquantes (ISBN)' }));
  bar.append(el('span', 'v81-grow'), btn('✕ Désélectionner', 'v81-btn v81-ghost', () => { T.sel.clear(); paintSelection(); }));
}
function bulkDialog(title, fields) {
  const d = el('dialog', 'v81-dialog');
  const form = el('form', '', null, { method: 'dialog' });
  form.append(el('h3', '', title), el('p', 'v81-muted', `${T.sel.size.toLocaleString('fr-FR')} livre${T.sel.size > 1 ? 's' : ''} sélectionné${T.sel.size > 1 ? 's' : ''}`));
  const inputs = {};
  for (const f of fields) {
    const lab = el('label', 'v81-field', f.label);
    let i;
    if (f.options) { i = el('select', 'v81-input'); for (const v of f.options) i.append(el('option', '', v, { value: v })); }
    else { i = el('input', 'v81-input', null, { type: 'text', list: f.datalist ? 'v81Genres' : null, required: f.field !== 'series' ? true : null, placeholder: f.field === 'series' ? 'Laisser vide pour retirer de la série' : '' }); if (f.datalist) ensureDatalist(f.datalist); }
    lab.append(i); form.append(lab); inputs[f.field] = i;
  }
  const preview = el('div', 'v81-preview', 'Choisis une valeur pour voir l’aperçu.');
  const actions = el('div', 'v81-dialog-actions');
  const apply = el('button', 'v81-btn v81-primary', 'Appliquer', { type: 'button', disabled: true });
  actions.append(btn('Annuler', 'v81-btn v81-ghost', () => d.close()), apply);
  form.append(preview, actions);
  d.append(form);
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  const changes = () => Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()]));
  let pseq = 0, lastKey = null;
  const refresh = async () => {
    const c = changes();
    // Ne recalcule pas si rien n'a changé (évite que la fenêtre bouge au moment du clic sur Appliquer).
    const key = JSON.stringify(c);
    if (key === lastKey) return;
    lastKey = key;
    if (Object.entries(c).some(([k, v]) => !v && k !== 'series')) { preview.textContent = 'Choisis une valeur pour voir l’aperçu.'; apply.disabled = true; return; }
    const s = ++pseq;
    preview.classList.add('v81-busy');
    try {
      const r = await api('/api/admin/books/bulk', { ids: [...T.sel], changes: c, preview: true });
      if (s !== pseq) return;
      preview.classList.remove('v81-busy');
      preview.replaceChildren(previewView(r));
      apply.disabled = !r.edits;
      apply.textContent = r.edits ? `Appliquer à ${r.books.toLocaleString('fr-FR')} livre${r.books > 1 ? 's' : ''}` : 'Rien à modifier';
    } catch (e) { if (s === pseq) { preview.classList.remove('v81-busy'); preview.textContent = e.message; apply.disabled = true; } }
  };
  for (const i of Object.values(inputs)) { i.addEventListener('input', refresh); i.addEventListener('change', refresh); }
  apply.addEventListener('click', async () => { apply.disabled = true; await bulkApply(changes(), d); });
  d.showModal();
  refresh();
}
function previewView(r) {
  const box = el('div');
  const LBL = { category: 'Catégorie', book_style: 'Genre', bd_style: 'Style BD', type: 'Type', series: 'Série', author: 'Auteur', hidden: 'Visibilité', title: 'Titre', series_index: 'Tome' };
  for (const [field, pf] of Object.entries(r.perField)) {
    const p = el('p');
    p.append(el('strong', '', `${LBL[field] || field} → ${field === 'hidden' ? (pf.to === '1' ? 'masqué' : 'visible') : (pf.to || '(vide)')} : `),
      document.createTextNode(`${pf.changes} modification${pf.changes > 1 ? 's' : ''}`));
    if (pf.unchanged) p.append(document.createTextNode(`, ${pf.unchanged} déjà à cette valeur`));
    box.append(p);
    if (pf.from.length) box.append(el('p', 'v81-muted v81-small', 'Valeurs actuelles : ' + pf.from.map(x => `${x.value || '(vide)'} × ${x.count}`).join(' · ')));
  }
  if (r.skipped.wrongType) box.append(el('p', 'v81-warn', `${r.skipped.wrongType} livre(s) ignoré(s) : le genre ne concerne que les livres, le style que les BD.`));
  if (r.skipped.missing) box.append(el('p', 'v81-warn', `${r.skipped.missing} livre(s) introuvable(s).`));
  return box;
}
async function bulkApply(changes, dialog, confirmFirst) {
  if (confirmFirst) {
    let r;
    try { r = await api('/api/admin/books/bulk', { ids: [...T.sel], changes, preview: true }); } catch (e) { return toast(e.message); }
    if (!r.edits) return toast('Rien à modifier : la sélection est déjà dans cet état.');
    if (!confirm(`${changes.hidden === '1' ? 'Masquer' : 'Afficher'} ${r.books} livre${r.books > 1 ? 's' : ''} ? (Annulable)`)) return;
  }
  try {
    const r = await api('/api/admin/books/bulk', { ids: [...T.sel], changes });
    dialog?.close();
    T.dirty = true;
    toast(`✓ ${r.label}`, r.batchId ? () => undo(r.batchId) : null);
    T.options = null;     // recharger les listes (nouveaux genres) et les compteurs
    await reload();
  } catch (e) { toast(e.message); if (dialog) dialog.querySelector('.v81-primary').disabled = false; }
}
async function undo(batchId) {
  try {
    const r = await api('/api/admin/undo', { batchId });
    T.dirty = true;
    toast(r.conflicts ? `Annulé (${r.restored}) · ${r.conflicts} valeur(s) modifiée(s) depuis, laissée(s) telle(s) quelle(s)` : `Modification annulée (${r.restored})`);
    if (T.view === 'books') { T.options = null; await reload(); } else if (T.view === 'journal') drawJournal();
  } catch (e) { toast(e.message); }
}
async function bulkCovers() {
  const ids = [...T.sel].slice(0, 100);
  if (!confirm(`Chercher les couvertures (par ISBN) de ${ids.length} livre${ids.length > 1 ? 's' : ''}${T.sel.size > 100 ? ' (100 au maximum par passage)' : ''} ?`)) return;
  let found = 0, done = 0;
  for (const id of ids) {
    try { const r = await api(`/api/books/${encodeURIComponent(id)}/cover-auto`, {}); if (r.found) found++; } catch {}
    done++;
    setStatus(`Couvertures : ${done}/${ids.length} · ${found} trouvée(s)`);
  }
  T.dirty = true;
  toast(`${found} couverture(s) trouvée(s) sur ${ids.length}`);
  await reload();
}

// ---------------------------------------------------------------- tri rapide (v8.2)
/* Un livre à la fois : 1 à 9 attribuent les valeurs les plus utilisées, « / » ouvre « Autre… »,
   S ou → passe, Retour arrière annule le dernier classement. Chaque classement est journalisé. */
const TR = { field: 'book_style', source: 'todo', queue: [], i: 0, done: 0, history: [], summaryCtl: null };
const TR_FIELDS = {
  book_style: { label: 'Genre des livres', type: 'livre', todo: 'no_style' },
  bd_style: { label: 'Style des BD', type: 'bd', todo: 'no_style' },
  category: { label: 'Catégorie', type: '', todo: '' }
};
async function drawTriage() {
  const m = G.main;
  m.replaceChildren(el('h3', 'v81-h', '⚡ Tri rapide'));
  const bar = el('div', 'v81-filters');
  const fieldSel = el('select', 'v81-input', null, { 'aria-label': 'Ce que je classe' });
  for (const [k, f] of Object.entries(TR_FIELDS)) fieldSel.append(el('option', '', f.label, { value: k }));
  fieldSel.value = TR.field;
  const srcSel = el('select', 'v81-input', null, { 'aria-label': 'Livres à classer' });
  srcSel.append(el('option', '', 'Livres à compléter', { value: 'todo' }), el('option', '', 'Livres du filtre du tableau', { value: 'filter' }));
  srcSel.value = TR.source;
  const restart = () => { TR.field = fieldSel.value; TR.source = srcSel.value; TR.queue = []; TR.i = 0; TR.done = 0; TR.history = []; drawTriage(); };
  fieldSel.addEventListener('change', restart); srcSel.addEventListener('change', restart);
  bar.append(fieldSel, srcSel, el('span', 'v81-muted v81-small', 'Touches : 1–9 choisir · / autre valeur · S ou → passer · ← retour arrière pour annuler'));
  m.append(bar);
  const stage = el('div', 'v82-tri', null, { id: 'v82Tri', 'aria-live': 'polite' });
  m.append(stage);
  if (!T.options || !T.options.usage) { stage.textContent = 'Chargement…'; try { const d = await api('/api/admin/books?' + new URLSearchParams({ profile: profile(), withCounts: '1', limit: '1' })); T.options = d.options; T.issues = d.issues; } catch (e) { stage.textContent = e.message; return; } }
  if (!TR.queue.length) {
    const f = TR_FIELDS[TR.field];
    const p = new URLSearchParams({ profile: profile(), limit: '500', sort: 'series' });
    if (TR.source === 'todo') {
      if (f.type) p.set('type', f.type);
      if (f.todo) p.set('issue', f.todo);
      p.set('hidden', '0');
      if (TR.field === 'category') p.set('sort', 'added'), p.set('dir', 'desc');
    } else for (const [k, v] of Object.entries(T.f)) if (v) p.set(k, v);
    if (TR.source === 'filter' && f.type) p.set('type', f.type);
    try { const d = await api('/api/admin/books?' + p); TR.queue = d.items; TR.total = d.total; }
    catch (e) { stage.textContent = e.message; return; }
  }
  drawTriageCard();
}
function triageValues() {
  const o = T.options;
  const used = (o.usage?.[TR.field] || []).map(x => x.v);
  const all = TR.field === 'book_style' ? o.bookStyles : TR.field === 'bd_style' ? o.bdStyles.filter(v => v !== 'autre') : o.categories;
  return [...new Set([...used, ...all])];
}
function drawTriageCard() {
  const stage = document.getElementById('v82Tri'); if (!stage) return;
  stage.replaceChildren();
  const b = TR.queue[TR.i];
  const progress = el('div', 'v82-tri-progress');
  const remaining = Math.max(0, TR.queue.length - TR.i);
  progress.append(el('strong', '', `${TR.done} classé${TR.done > 1 ? 's' : ''}`), el('span', 'v81-muted', ` · ${remaining} restant${remaining > 1 ? 's' : ''} dans cette série de ${TR.queue.length}${TR.total > TR.queue.length ? ` (sur ${TR.total})` : ''}`));
  const meter = el('div', 'v82-tri-meter'); meter.append(el('i', '', null, { style: `width:${TR.queue.length ? Math.round(TR.i / TR.queue.length * 100) : 100}%` }));
  stage.append(progress, meter);
  if (!b) {
    const end = el('div', 'v82-tri-end');
    end.append(el('p', '', TR.queue.length ? '🎉 Série terminée.' : 'Aucun livre à classer ici.'), btn('↻ Charger la suite', 'v81-btn v81-primary', () => { TR.queue = []; TR.i = 0; drawTriage(); }));
    if (TR.history.length) end.append(btn('↶ Annuler le dernier', 'v81-btn', triageUndo));
    stage.append(end);
    return;
  }
  const card = el('div', 'v82-tri-card');
  const cov = el('div', 'v82-tri-cover');
  if (b.coverUrl) { const img = el('img', '', null, { src: b.coverUrl, alt: '' }); img.onerror = () => { img.remove(); cov.textContent = b.type === 'bd' ? '🎨' : '📘'; }; cov.append(img); } else cov.textContent = b.type === 'bd' ? '🎨' : '📘';
  const info = el('div', 'v82-tri-info');
  info.append(el('h4', '', b.title), el('div', 'v81-muted', b.author));
  if (b.series) info.append(el('div', 'v81-small', `📚 ${b.series}${b.series_index ? ' · tome ' + b.series_index : ''}`));
  const cur = TR.field === 'category' ? b.category : TR.field === 'bd_style' ? b.bd_style : b.book_style;
  info.append(el('div', 'v81-small', `Actuellement : ${cur && cur !== 'autre' ? cur : '—'} · ${b.type === 'bd' ? 'BD' : 'livre'} · ${b.category}`));
  const sum = el('p', 'v82-tri-summary v81-muted', 'Recherche du résumé…');
  info.append(sum);
  card.append(cov, info);
  stage.append(card);
  // Résumé (sans bloquer le classement)
  TR.summaryCtl?.abort(); TR.summaryCtl = new AbortController();
  fetch(`/api/books/${encodeURIComponent(b.id)}/summary?profile=${encodeURIComponent(profile())}`, { signal: TR.summaryCtl.signal })
    .then(r => r.ok ? r.json() : null).then(r => { if (sum.isConnected) sum.textContent = r?.summary ? r.summary.slice(0, 700) + (r.summary.length > 700 ? '…' : '') : 'Pas de résumé.'; })
    .catch(() => { if (sum.isConnected) sum.textContent = ''; });
  // Choix
  const choices = el('div', 'v82-tri-choices', null, { role: 'group', 'aria-label': 'Choisir' });
  triageValues().slice(0, 9).forEach((v, k) => choices.append(btn('', 'v82-tri-choice', () => triageSet(v), { 'aria-keyshortcuts': String(k + 1) })));
  [...choices.children].forEach((c, k) => { c.append(el('kbd', '', String(k + 1)), el('span', '', triageValues()[k])); });
  stage.append(choices);
  const other = el('div', 'v82-tri-other');
  const input = el('input', 'v81-input', null, { type: 'text', placeholder: 'Autre valeur… (touche /)', list: 'v82TriList', id: 'v82TriOther', 'aria-label': 'Autre valeur' });
  let dl = document.getElementById('v82TriList'); if (!dl) { dl = el('datalist', '', null, { id: 'v82TriList' }); document.body.append(dl); }
  dl.replaceChildren(...triageValues().map(v => el('option', '', null, { value: v })));
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && input.value.trim()) { e.preventDefault(); triageSet(input.value.trim()); } if (e.key === 'Escape') { input.value = ''; input.blur(); } });
  other.append(input, btn('Passer (S)', 'v81-btn', triageSkip), btn('↶ Annuler le dernier', 'v81-btn', triageUndo, { disabled: !TR.history.length }), btn('Ouvrir la fiche', 'v81-btn v81-ghost', () => window.CharlyV8?.openBook(b)));
  stage.append(other);
}
async function triageSet(value) {
  const b = TR.queue[TR.i]; if (!b) return;
  try {
    const r = await api('/api/admin/books/bulk', { ids: [b.id], changes: { [TR.field]: value }, label: `Tri rapide : ${b.title} → ${value}` });
    TR.history.push({ i: TR.i, batchId: r.batchId || null });
    if (TR.field === 'category') b.category = value; else b[TR.field] = value;
    TR.done++; TR.i++; T.dirty = true;
    if (TR.field === 'book_style' && !T.options.bookStyles.includes(value.toLocaleLowerCase('fr'))) T.options.bookStyles.push(value.toLocaleLowerCase('fr'));
    drawTriageCard();
  } catch (e) { toast(e.message); }
}
function triageSkip() { if (TR.i < TR.queue.length) { TR.history.push({ i: TR.i, batchId: null }); TR.i++; drawTriageCard(); } }
async function triageUndo() {
  const last = TR.history.pop(); if (!last) return;
  if (last.batchId) { try { await api('/api/admin/undo', { batchId: last.batchId }); TR.done = Math.max(0, TR.done - 1); } catch (e) { toast(e.message); } }
  TR.i = last.i;
  drawTriageCard();
}
function triageKey(e) {
  const a = document.activeElement;
  const typing = a && (a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'button'].includes(a.type)));
  if (document.querySelector('dialog[open]') || typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[1-9]$/.test(e.key)) { const v = triageValues()[Number(e.key) - 1]; if (v) { e.preventDefault(); triageSet(v); } }
  else if (e.key === '/') { e.preventDefault(); document.getElementById('v82TriOther')?.focus(); }
  else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowRight') { e.preventDefault(); triageSkip(); }
  else if (e.key === 'Backspace' || e.key === 'ArrowLeft') { e.preventDefault(); triageUndo(); }
  else if (e.key === 'Escape') setMode('catalogue');
}

// ---------------------------------------------------------------- journal
async function drawJournal() {
  const m = G.main;
  m.replaceChildren(el('h3', 'v81-h', 'Journal des modifications'), el('p', 'v81-muted', 'Les 100 dernières modifications faites depuis la Gestion. « Annuler » remet les anciennes valeurs, sauf celles modifiées depuis.'));
  const list = el('div', 'v81-journal');
  m.append(list);
  try {
    const { batches } = await api('/api/admin/journal?profile=' + encodeURIComponent(profile()));
    if (!batches.length) return list.append(el('p', 'v81-muted', 'Aucune modification pour l’instant.'));
    for (const b of batches) {
      const it = el('div', 'v81-journal-item');
      const when = new Date(b.createdAt.replace(' ', 'T') + 'Z');
      it.append(el('div', '', null));
      it.firstChild.append(el('strong', '', b.label), el('div', 'v81-muted v81-small', `${when.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })} · ${b.profile} · ${b.books} livre${b.books > 1 ? 's' : ''}`));
      if (b.undoneAt) it.append(el('span', 'v81-badge', 'Annulée'));
      else it.append(btn('↶ Annuler', 'v81-btn', async () => { if (confirm('Annuler cette modification ?')) { await undo(b.batchId); drawJournal(); } }));
      list.append(it);
    }
  } catch (e) { list.append(el('p', 'v81-warn', e.message)); }
}

// ---------------------------------------------------------------- sauvegardes (v9.0.0-rc.3)
const DATE_FR = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short' });
function backupText(s) {
  if (!s.last) return 'Aucune sauvegarde pour l’instant.';
  const kind = s.last.label === 'automatique' ? 'automatique' : s.last.label.replace(/-/g, ' ');
  return `Dernière sauvegarde (${kind}) : ${DATE_FR.format(new Date(s.last.createdAt))}. ${s.count} sauvegarde${s.count > 1 ? 's' : ''} gardée${s.count > 1 ? 's' : ''}.`;
}
function backupCard() {
  const box = el('section', 'v81-backup', null, { 'aria-labelledby': 'v81BackupTitle' });
  const title = el('h4', '', '🛟 Sauvegardes', { id: 'v81BackupTitle' });
  const line = el('p', '', 'Chargement…', { role: 'status' });
  const note = el('p', 'v81-muted v81-small');
  const now = btn('Sauvegarder maintenant', 'v81-btn', async () => {
    now.disabled = true; line.textContent = 'Sauvegarde en cours… (quelques secondes)';
    try { const r = await api('/api/admin/backups/now', {}); paint(r.status); toast('✓ Sauvegarde faite et vérifiée'); }
    catch (e) { line.textContent = e.message; box.classList.add('v81-backup-warn'); }
    finally { now.disabled = false; }
  });
  function paint(s) {
    box.classList.toggle('v81-backup-warn', !!(s.stale || s.lastError));
    line.textContent = (s.lastError ? `⚠ La dernière sauvegarde automatique a échoué : ${s.lastError} ` : s.stale ? `⚠ Pas de sauvegarde depuis plus de ${s.staleDays} jours. ` : '') + backupText(s);
    note.textContent = (s.enabled ? 'Charly se sauvegarde tout seul une fois par jour et garde 7 jours, puis une sauvegarde par semaine pendant 4 semaines. ' : 'Sauvegardes automatiques désactivées dans la configuration (autoBackup). ')
      + `Dossier : ${s.backupDir}. Pensez à en copier une de temps en temps sur un autre disque.`;
  }
  box.append(title, line, now, note);
  api('/api/admin/backups').then(paint).catch(e => { line.textContent = e.message; });
  return box;
}
// Rappel à l'administrateur, une fois par jour au plus, si les sauvegardes sont en retard ou en échec.
async function backupReminder() {
  const key = 'charly-backup-reminder', today = new Date().toISOString().slice(0, 10);
  try { if (localStorage.getItem(key) === today) return; } catch {}
  try {
    const s = await api('/api/admin/backups');
    if (!s.enabled || !(s.lastError || s.stale)) return;
    toast(s.lastError ? '⚠ La sauvegarde automatique a échoué : voir Gestion › Outils' : `⚠ Pas de sauvegarde depuis plus de ${s.staleDays} jours : voir Gestion › Outils`);
    try { localStorage.setItem(key, today); } catch {}
  } catch {}
}

// ---------------------------------------------------------------- harmoniser (v9.0.0-rc.3)
// Ces trois outils s'ouvraient dans une fenêtre par-dessus la page ; ils sont désormais des vues de
// la Gestion, au clavier, avec un message d'état lu par les lecteurs d'écran et une annulation par
// le journal.
const normalizeText = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function viewHead(title, intro) {
  const status = el('p', 'v81-muted', '', { role: 'status', 'aria-live': 'polite' });
  G.main.replaceChildren(el('h3', 'v81-h', title), el('p', 'v81-muted', intro), status);
  return status;
}
function done(status, r, what) {
  status.textContent = `✓ ${what}`;
  if (r.batchId) toast(`✓ ${what}`, () => undo(r.batchId));
}
// Liste longue : affiche par paquets, avec « Afficher plus ».
function paged(container, items, render, size = 40) {
  let shown = 0;
  const more = btn('Afficher plus', 'v81-btn', () => step());
  function step() {
    for (const it of items.slice(shown, shown + size)) container.append(render(it));
    shown += size;
    more.hidden = shown >= items.length;
    if (!more.isConnected) container.after(more);
  }
  step();
}
function searchBox(label, onInput) {
  const input = el('input', 'v81-input v81-search', null, { type: 'search', 'aria-label': label, placeholder: label });
  let t; input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => onInput(input.value.trim()), 250); });
  return input;
}

async function drawAuthorsMerge() {
  const status = viewHead('Unifier les auteurs', 'Charly regroupe les noms qui semblent désigner la même personne (« Hergé » et « HERGE », « Jules Verne » et « Verne, Jules »). Choisissez le nom à garder, décochez les homonymes, puis fusionnez. Calibre et les fichiers ne changent pas ; la fusion s’annule depuis le journal.');
  status.textContent = 'Recherche des variantes…';
  let d;
  try { d = await api('/api/charly/author-unification'); } catch (e) { status.textContent = e.message; return; }
  if (T.view !== 'authors-merge') return;
  const list = el('div', 'v81-harmonize');
  const search = searchBox('Filtrer par nom', q => draw(q));
  G.main.append(search, list);
  function card(g) {
    const box = el('fieldset', 'v81-group');
    box.append(el('legend', '', g.map(a => a.author).join(' · ')));
    const name = 'keep-' + Math.random().toString(36).slice(2);
    const rows = g.map((a, i) => {
      const row = el('div', 'v81-variant');
      const keep = el('input', '', null, { type: 'radio', name, value: a.author, id: name + i, checked: i === 0 });
      const merge = el('input', '', null, { type: 'checkbox', id: name + 'm' + i, checked: true, 'aria-label': `Fusionner « ${a.author} »` });
      row.append(keep, el('label', '', `${a.author} (${a.total} livre${a.total > 1 ? 's' : ''})`, { for: name + i }), el('label', 'v81-small', null, { for: name + 'm' + i }));
      row.lastChild.append(merge, document.createTextNode(' fusionner'));
      keep.addEventListener('change', sync);
      return { a, keep, merge, row };
    });
    function sync() { for (const r of rows) { r.merge.disabled = r.keep.checked; r.merge.parentElement.hidden = r.keep.checked; } }
    sync();
    const go = btn('Fusionner', 'v81-btn', async () => {
      const target = rows.find(r => r.keep.checked).a.author;
      const sources = rows.filter(r => !r.keep.checked && r.merge.checked).map(r => r.a.author);
      if (!sources.length) { status.textContent = 'Cochez au moins un nom à fusionner.'; return; }
      go.disabled = true;
      try {
        const r = await api('/api/charly/author-unification', { target, sources });
        T.dirty = true; T.options = null;
        box.replaceChildren(el('p', '', `✓ ${sources.join(', ')} → ${target} (${r.changed} livre${r.changed > 1 ? 's' : ''})`));
        done(status, r, `${r.changed} livre${r.changed > 1 ? 's' : ''} rattaché${r.changed > 1 ? 's' : ''} à ${target}.`);
      } catch (e) { status.textContent = e.message; go.disabled = false; }
    });
    box.append(...rows.map(r => r.row), go);
    return box;
  }
  function draw(q = '') {
    const f = normalizeText(q);
    const groups = d.groups.filter(g => !f || g.some(a => normalizeText(a.author).includes(f)));
    list.replaceChildren();
    G.main.querySelector('.v81-harmonize + .v81-btn')?.remove();
    status.textContent = `${d.totalAuthors.toLocaleString('fr-FR')} auteurs · ${groups.length} groupe${groups.length > 1 ? 's' : ''} de variantes${q ? ' pour « ' + q + ' »' : ''}.`;
    if (!groups.length) list.append(el('p', 'v81-muted', 'Aucune variante à fusionner.'));
    else paged(list, groups, card, 30);
  }
  draw();
}

async function drawAuthorCategories() {
  const status = viewHead('Catégories par auteur', 'Associez des catégories à un auteur : elles servent de suggestion pour ses livres. Avec une seule catégorie, vous pouvez aussi l’appliquer à tous ses livres (annulable depuis le journal).');
  const list = el('div', 'v81-harmonize');
  const search = searchBox('Chercher un auteur', q => load(q));
  G.main.append(search, list);
  async function load(q = '') {
    status.textContent = 'Chargement…';
    let d;
    try { d = await api('/api/charly/authors?q=' + encodeURIComponent(q)); } catch (e) { status.textContent = e.message; return; }
    if (T.view !== 'authors-categories') return;
    list.replaceChildren();
    G.main.querySelector('.v81-harmonize + .v81-btn')?.remove();
    status.textContent = d.authors.length ? `${d.authors.length} auteur${d.authors.length > 1 ? 's' : ''}${q ? ' pour « ' + q + ' »' : ' (les plus fournis d’abord)'}.` : 'Aucun auteur trouvé.';
    paged(list, d.authors, a => {
      const box = el('fieldset', 'v81-group');
      box.append(el('legend', '', `${a.author} (${a.total} livre${a.total > 1 ? 's' : ''})`));
      const chips = el('div', 'v81-chips');
      const checks = d.categories.map(c => { const l = el('label', 'v81-chip'); const i = el('input', '', null, { type: 'checkbox', value: c, checked: a.categories.includes(c) }); l.append(i, document.createTextNode(' ' + c)); chips.append(l); return i; });
      const applyLabel = el('label', 'v81-small');
      const apply = el('input', '', null, { type: 'checkbox' });
      applyLabel.append(apply, document.createTextNode(' Appliquer aussi à ses livres'));
      const sync = () => { const n = checks.filter(i => i.checked).length; apply.disabled = n !== 1; if (n !== 1) apply.checked = false; applyLabel.title = n === 1 ? '' : 'Possible avec une seule catégorie cochée'; };
      checks.forEach(i => i.addEventListener('change', sync)); sync();
      const save = btn('Enregistrer', 'v81-btn', async () => {
        save.disabled = true;
        try {
          const categories = checks.filter(i => i.checked).map(i => i.value);
          const r = await api('/api/charly/authors', { author: a.author, categories, applyToBooks: apply.checked });
          a.categories = categories; T.dirty = true;
          done(status, r, `${a.author} : ${categories.length ? categories.join(', ') : 'aucune catégorie'}${apply.checked ? ', appliquée à ses livres' : ''}.`);
        } catch (e) { status.textContent = e.message; }
        finally { save.disabled = false; }
      });
      box.append(chips, applyLabel, save);
      return box;
    }, 30);
  }
  load();
}

async function drawSeriesTitles() {
  const status = viewHead('Titres de séries', 'Les tomes de série prennent un titre complet « Série - 01 - Titre ». Décochez les séries à laisser telles quelles. Calibre et les fichiers ne changent pas ; l’opération s’annule depuis le journal.');
  status.textContent = 'Préparation de l’aperçu…';
  let d;
  try { d = await api('/api/admin/quality/series-titles?profile=' + encodeURIComponent(profile())); } catch (e) { status.textContent = e.message; return; }
  if (T.view !== 'series-titles') return;
  if (!d.total) { status.textContent = 'Tous les titres de séries sont déjà au format « Série - 01 - Titre ».'; return; }
  const bar = el('div', 'v81-filters');
  const count = el('strong');
  const list = el('div', 'v81-harmonize');
  const checks = [];
  const refresh = () => { const n = checks.filter(c => c.checked).reduce((t, c) => t + Number(c.dataset.count), 0); count.textContent = `${n.toLocaleString('fr-FR')} titre${n > 1 ? 's' : ''} sélectionné${n > 1 ? 's' : ''}`; apply.disabled = !n; };
  const apply = btn('Appliquer', 'v81-btn', async () => {
    const series = checks.filter(c => c.checked).map(c => c.value);
    apply.disabled = true; status.textContent = 'Modification en cours…';
    try {
      const r = await api('/api/admin/quality/series-titles/apply', { series });
      T.dirty = true; T.options = null;
      done(status, r, `${r.changed.toLocaleString('fr-FR')} titre${r.changed > 1 ? 's' : ''} mis à jour.`);
      drawSeriesTitles().then(() => { if (G.main.querySelector('[role=status]')) G.main.querySelector('[role=status]').textContent = `✓ ${r.changed.toLocaleString('fr-FR')} titres mis à jour. Annulable depuis le journal.`; });
    } catch (e) { status.textContent = e.message; refresh(); }
  });
  bar.append(btn('Tout cocher', 'v81-btn', () => { checks.forEach(c => { c.checked = true; }); refresh(); }), btn('Tout décocher', 'v81-btn', () => { checks.forEach(c => { c.checked = false; }); refresh(); }), count, apply);
  G.main.append(bar, list);
  status.textContent = `${d.total.toLocaleString('fr-FR')} titres dans ${d.series.length} séries à harmoniser.`;
  for (const g of d.series) {
    const c = el('input', '', null, { type: 'checkbox', value: g.series, checked: true });
    c.dataset.count = g.count; c.addEventListener('change', refresh); checks.push(c);
  }
  paged(list, d.series.map((g, i) => [g, checks[i]]), ([g, c]) => {
    const row = el('label', 'v81-variant v81-series-row');
    const text = el('span');
    text.append(el('strong', '', `${g.series} (${g.count})`));
    for (const x of g.examples) text.append(el('span', 'v81-muted v81-small v81-example', `${x.from} → ${x.to}`));
    row.append(c, text);
    return row;
  }, 60);
  refresh();
}
window.CharlyAdmin = Object.assign(window.CharlyAdmin || {}, { open(view) { if (!isAdmin()) return; T.view = view; if (mode === 'gestion') show(view); else setMode('gestion'); } });

// ---------------------------------------------------------------- outils existants
function drawTools() {
  const m = G.main;
  m.replaceChildren(el('h3', 'v81-h', 'Outils'));
  m.append(backupCard());
  const grid = el('div', 'v81-tools');
  const click = (id, leave) => () => { const b = document.getElementById(id); if (!b) return toast('Outil indisponible'); if (leave) setMode('catalogue'); setTimeout(() => b.click(), leave ? 250 : 0); };
  const panel = tab => () => { if (!window.CharlyTools) return toast('Outil indisponible'); window.CharlyTools.open(tab); };
  const tools = [
    ['⬆', 'Mise à jour de Charly', 'Déposer une nouvelle version, mettre à jour en un clic, revenir en arrière.', () => show('maj')],
    ['🔄', 'Synchroniser avec Calibre', 'Voir ce que Calibre apporte, puis synchroniser.', () => show('sync')],
    ['📚', 'Catégories', 'Créer, renommer, affecter des séries ou des livres.', click('categoryManagerBtn')],
    ['🎨', 'Genres des livres', 'Créer un genre, l’appliquer à tous les livres d’un auteur.', click('stylesManagerBtn')],
    ['📗', 'Éditer une série', 'Catégorie, type et style de toute une série.', click('bulkSeriesBtn')],
    ['🧩', 'Tomes manquants', 'Trous de numérotation dans les séries.', panel('series')],
    ['✍️', 'Unifier les auteurs', 'Fusionner les variantes d’un même nom.', () => show('authors-merge')],
    ['👤', 'Catégories par auteur', 'Associer des catégories à un auteur.', () => show('authors-categories')],
    ['🖼', 'Couvertures manquantes', 'Recherche par ISBN, livre par livre.', panel('covers')],
    ['🌐', 'Compléter depuis Internet', 'Résumés, ISBN et auteurs manquants, depuis des sites publics.', () => show('summaries')],
    ['🔤', 'Uniformiser les titres de séries', 'Titres complets « Série - 01 - Titre ».', () => show('series-titles')],
    ['🧹', 'Vérifier les métadonnées', 'Auteurs, titres, séries, doublons : la liste des problèmes et leur correction.', () => show('metadata')],
    ['👥', 'Profils lecteurs', 'Âges, catégories et styles autorisés.', () => window.CharlyAccounts ? window.CharlyAccounts.open() : toast('Outil indisponible')],
    ['🧒', 'Préférences des enfants', 'Pour chaque enfant : catégorie, genre et séries mises en avant.', () => show('children')],
    ['👪', 'Suivi de la famille', 'Ce que lisent les enfants : en cours, terminés, envies.', () => show('family')]
    // (v9.0.0-rc.3) « Vidéothèque » retirée : ce n'est pas un outil. Elle reste dans le menu « Aller à ».
  ];
  for (const [icon, name, desc, fn] of tools) {
    const b = btn('', 'v81-tool', fn);
    b.append(el('span', 'v81-tool-icon', icon), el('strong', '', name), el('span', 'v81-muted v81-small', desc));
    grid.append(b);
  }
  m.append(grid);
  const pref = el('label', 'v81-pref');
  const cb = el('input', '', null, { type: 'checkbox' });
  cb.checked = localStorage.getItem(CARD_TOOLS_KEY) === '1';
  cb.addEventListener('change', () => { localStorage.setItem(CARD_TOOLS_KEY, cb.checked ? '1' : '0'); applyMode(); });
  pref.append(cb, document.createTextNode(' Afficher aussi les boutons d’administration sur les cartes du catalogue (Éditer, Masquer, couvertures…)'));
  m.append(pref);
}
// ---------------------------------------------------------------- mise à jour de Charly (9.2)
// Déposer l'archive d'une version, lire la simulation, mettre à jour en un clic ; retour arrière.
let majPoll = null;
async function drawMaj() {
  clearTimeout(majPoll);
  const status = viewHead('Mise à jour de Charly', 'Téléchargez l’archive (.zip) et son empreinte (.zip.sha256) depuis la page des publications, déposez-les ici : Charly vérifie l’archive et montre ce que la mise à jour va faire. Pendant la mise à jour, Charly s’arrête une à deux minutes, fait une sauvegarde, installe la nouvelle version à côté de l’ancienne, puis redémarre. L’ancienne version est gardée : vous pouvez y revenir.');
  let d;
  try { d = await api('/api/admin/maj?profile=' + encodeURIComponent(profile())); } catch (e) { status.textContent = e.message; return; }
  if (T.view !== 'maj') return;
  status.textContent = `Version installée : ${d.version}.`;
  if (d.appimage) {
    const box = el('section', 'v81-group');
    box.append(el('h4', '', 'Charly en AppImage'), el('p', '', 'Pour mettre Charly à jour : téléchargez la nouvelle AppImage sur la page des publications, arrêtez Charly, puis remplacez l’ancien fichier par le nouveau (même nom, ou mettez à jour le lanceur). Vos données sont gardées ; si elles doivent être converties, Charly fait d’abord une sauvegarde.'));
    G.main.append(box);
    return;
  }
  const st = d.status;
  if (st && !['fini', 'echec'].includes(st.state)) return follow(d.version);
  if (st?.state === 'fini') G.main.append(el('p', 'v81-group', '✓ ' + st.message));
  if (st?.state === 'echec') { const p = el('div', 'v81-group v81-backup-warn'); p.append(el('strong', '', '⚠ La dernière opération a échoué : ' + st.message), el('span', 'v81-small', st.solution || '')); G.main.append(p); }
  // Dépôt de l'archive
  const box = el('section', 'v81-group', null, { 'aria-labelledby': 'v92Depot' });
  box.append(el('h4', '', 'Nouvelle version', { id: 'v92Depot' }));
  const zip = el('input', '', null, { type: 'file', accept: '.zip', id: 'v92Zip' });
  const sha = el('input', '', null, { type: 'file', accept: '.sha256,.txt', id: 'v92Sha' });
  const l1 = el('label', 'v81-fix-line', 'Archive (.zip) '); l1.append(zip);
  const l2 = el('label', 'v81-fix-line', 'Empreinte (.zip.sha256, conseillée) '); l2.append(sha);
  const result = el('div', 'v81-fix', null, { 'aria-live': 'polite' });
  const check = btn('Vérifier l’archive', 'v81-btn', async () => {
    if (!zip.files[0]) { result.textContent = 'Choisissez le fichier .zip.'; return; }
    check.disabled = true; result.textContent = 'Envoi et vérification…';
    try {
      const hash = sha.files[0] ? (await sha.files[0].text()).trim().split(/\s+/)[0] : '';
      const r = await fetch('/api/admin/maj/archive?profile=' + encodeURIComponent(profile()) + (hash ? '&sha256=' + encodeURIComponent(hash) : ''), { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: zip.files[0] });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Erreur ' + r.status);
      showPending(j);
    } catch (e) { result.textContent = e.message; }
    finally { check.disabled = false; }
  });
  function showPending(p) {
    result.replaceChildren(el('strong', '', `Version ${p.version} · ${p.verifiedSha ? 'empreinte vérifiée ✓' : 'empreinte non vérifiée (pas de fichier .sha256)'}`), el('pre', 'v92-sim', p.output));
    if (p.simulationOk ?? p.ok) result.append(btn(`Mettre à jour vers la ${p.version}`, 'v81-btn', async e => {
      e.target.disabled = true;
      try { await api('/api/admin/maj/lancer', {}); follow(d.version); } catch (er) { result.append(el('p', 'v81-warn', er.message)); e.target.disabled = false; }
    }));
    else result.append(el('p', 'v81-warn', 'La simulation signale un problème : corrigez-le avant de mettre à jour (voir ci-dessus).'));
  }
  box.append(l1, l2, check, result);
  if (d.pending) showPending(d.pending);
  G.main.append(box);
  // Retour arrière
  if (d.previous) {
    const back = el('section', 'v81-group');
    back.append(el('h4', '', 'Revenir à la version précédente'), el('p', 'v81-small', `La version ${d.previous.version} est conservée.` + (d.previous.dataChanged ? ' Les données ont été converties pour la version actuelle : y revenir restaure la sauvegarde d’avant la mise à jour, et les changements faits depuis seront perdus.' : ' Vos données restent telles quelles.')));
    back.append(btn(`Revenir à la ${d.previous.version}`, 'v81-btn', async e => {
      if (!confirm(`Revenir à la version ${d.previous.version} ?` + (d.previous.dataChanged ? '\n\nLes changements faits depuis la mise à jour seront perdus.' : ''))) return;
      e.target.disabled = true;
      try { await api('/api/admin/maj/retour', { restoreData: !!d.previous.dataChanged }); follow(d.version); } catch (er) { back.append(el('p', 'v81-warn', er.message)); e.target.disabled = false; }
    }));
    G.main.append(back);
  }
  // Suivi : Charly s'arrête puis redémarre ; on relit l'état jusqu'à la fin.
  function follow(before) {
    const p = el('div', 'v81-group v91-progress', null, { role: 'status', 'aria-live': 'polite' });
    G.main.replaceChildren(el('h3', 'v81-h', 'Mise à jour de Charly'), p);
    const LABEL = { lancement: 'Préparation…', arret: 'Arrêt de Charly…', 'mise-a-jour': 'Sauvegarde, installation et bascule…', retour: 'Retour à la version précédente…', redemarrage: 'Redémarrage de Charly…' };
    const tick = async () => {
      let j = null;
      try { j = await (await fetch('/api/admin/maj?profile=' + encodeURIComponent(profile()))).json(); } catch {}
      if (!j || !j.ok) { p.textContent = '⏳ Charly redémarre… (la page se reconnectera toute seule)'; majPoll = setTimeout(tick, 3000); return; }
      const s = j.status || {};
      if (s.state === 'fini' || s.state === 'echec') {
        p.textContent = s.state === 'fini' ? `✓ ${s.message} La page va se recharger.` : `⚠ ${s.message} ${s.solution || ''}`;
        if (s.state === 'fini') setTimeout(() => location.reload(), 2500);
        return;
      }
      p.textContent = (LABEL[s.state] || 'En cours…') + (s.message ? ' ' + s.message : '');
      majPoll = setTimeout(tick, 2000);
    };
    tick();
  }
}

// ---------------------------------------------------------------- compléter depuis Internet (v9.1 → 9.2)
// Résumé, ISBN, auteur manquant : choisis par l'administrateur, cherchés en tâche de fond, annulables par lot.
let summaryPoll = null;
const ENRICH = [
  { key: 'summary', letter: 's', label: 'Résumés', help: 'quand le titre et l’auteur correspondent' },
  { key: 'isbn', letter: 'i', label: 'ISBN', help: 'seulement pour les livres dont l’auteur est connu ; édition française préférée' },
  { key: 'author', letter: 'a', label: 'Auteurs manquants', help: 'seulement si toutes les fiches trouvées donnent le même auteur' }
];
const ENRICH_NAME = { summary: 'Résumé', isbn: 'ISBN', author: 'Auteur' };
const enrichChoice = new Set(['summary', 'isbn']);
async function drawSummaries() {
  clearTimeout(summaryPoll);
  const status = viewHead('Compléter depuis Internet', 'Charly cherche ce qui manque sur des sites publics (Google Books, Open Library), avec seulement le titre, l’auteur et l’ISBN du livre. Il ne remplit que les champs vides, et seulement quand la correspondance est sûre : mieux vaut rien que faux. Chaque recherche forme un lot que vous pouvez annuler.');
  status.textContent = 'Recherche des livres incomplets…';
  let d;
  try { d = await api('/api/admin/summaries?profile=' + encodeURIComponent(profile())); } catch (e) { status.textContent = e.message; return; }
  if (T.view !== 'summaries') return;
  const net = d.internet;
  // Bouton grisé seulement si les recherches Internet sont désactivées par le réglage. Un test d'accès
  // raté (délai, quota…) n'empêche pas d'essayer : la raison est affichée à côté (retour du 04/12).
  const online = net.enabled;
  const fr = n => n.toLocaleString('fr-FR');
  status.textContent = `${fr(d.counts.summary)} sans résumé · ${fr(d.counts.isbn)} sans ISBN · ${fr(d.counts.author)} sans auteur. ` + (net.enabled && net.reachable ? '🌐 Internet disponible.' + (net.note ? ' ' + net.note : '') : '');
  if (!(net.enabled && net.reachable)) {
    const why = el('p', 'v81-group', null, { role: 'note' });
    why.append(el('strong', '', net.enabled ? '⚠ Le test d’accès à Internet a échoué. ' : '⚠ Les recherches sur Internet sont désactivées. '),
      document.createTextNode(net.enabled
        ? `Détail : ${net.message || 'pas de réponse'}. Vous pouvez quand même lancer une recherche : si Internet ne répond vraiment pas, elle s’arrêtera avec un message.`
        : 'Le réglage « externalMetadata » vaut « non » (fichier charly.json ou variable CHARLY_EXTERNAL_METADATA). Remettez-le à « oui » et redémarrez Charly pour utiliser cet outil. Voir docs/CONFIGURATION.md.'));
    G.main.append(why);
  }
  const progress = el('div', 'v81-group v91-progress', null, { 'aria-live': 'polite' });
  G.main.append(progress);
  // Retour immédiat près du bouton cliqué et dans la zone de progression (en haut, rendue visible) :
  // un clic ne doit jamais rester sans réaction visible (retour du 04/12).
  let launcher = null;   // bouton cliqué : il affiche lui aussi l'avancement, là où l'on regarde
  const start = async (ids, button) => {
    launcher = button || null;
    const msg = t => { progress.hidden = false; progress.replaceChildren(el('strong', '', t)); progress.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    if (button) { button.disabled = true; button.textContent = 'Recherche lancée…'; }
    msg('Lancement de la recherche…');
    try { await api('/api/admin/summaries/fill', { ids: ids.slice(0, 500), fields: [...enrichChoice] }); paintJob(); }
    catch (e) { msg('⚠ ' + e.message); toast('⚠ ' + e.message); if (button) { button.disabled = false; button.textContent = 'Réessayer'; } }
  };
  const paintJob = async () => {
    let j;
    try { j = (await api('/api/admin/summaries/job?profile=' + encodeURIComponent(profile()))).job; } catch { return; }
    if (T.view !== 'summaries') return;
    progress.hidden = false;
    if (launcher?.isConnected) launcher.textContent = j.running ? `En cours : ${j.done} / ${j.total}…` : j.stopped ? '⚠ Arrêtée (détail en haut de la page)' : `✓ Terminé : ${j.found} livre${j.found > 1 ? 's' : ''} complété${j.found > 1 ? 's' : ''} (détail en haut)`;
    const tally = () => (j.fields || ['summary']).map(f => `${ENRICH_NAME[f]} : ${j.added?.[f] ?? (f === 'summary' ? j.found : 0)}`).join(' · ');
    if (j.running) {
      // Construit une fois, puis seulement mis à jour : redessiner toutes les 2 s faisait perdre
      // le clic sur « Arrêter » (retour du 04/12).
      let live = progress.querySelector('.v92-live');
      if (!live) {
        live = el('div', 'v92-live');
        const stop = btn('Arrêter', 'v81-btn v92-stop', async () => {
          stop.disabled = true; stop.textContent = 'Arrêt demandé…';
          try { await api('/api/admin/summaries/stop', {}); } catch (e) { stop.disabled = false; stop.textContent = 'Arrêter'; toast('⚠ ' + e.message); }
        });
        live.append(el('strong', 'v92-title'), el('progress'), el('span', 'v81-small v92-tally'), stop);
        progress.replaceChildren(live);
      }
      live.querySelector('.v92-title').textContent = j.stopped ? `Arrêt en cours : ${j.done} / ${j.total}` : `Recherche en cours : ${j.done} / ${j.total}`;
      Object.assign(live.querySelector('progress'), { max: j.total, value: j.done });
      live.querySelector('.v92-tally').textContent = `${tally()} · ${j.missing} sans résultat sûr${j.errors ? ' · ' + j.errors + ' erreur(s)' : ''}${j.note ? ' · ' + j.note : ''}`;
      summaryPoll = setTimeout(paintJob, 2000);
    } else if (j.batchId) {
      progress.replaceChildren();
      progress.append(el('strong', '', `✓ Dernière recherche : ${j.found} livre${j.found > 1 ? 's' : ''} complété${j.found > 1 ? 's' : ''} sur ${j.total}`),
        el('span', 'v81-small', `${tally()} · ${j.missing} sans résultat sûr${j.errors ? ' · ' + j.errors + ' erreur(s) de connexion' : ''}${j.stopped ? ' · ' + j.stopped : ''}${j.note ? ' · ' + j.note : ''}`));
      if (j.found) progress.append(btn('Annuler ce lot', 'v81-btn', async () => {
        try { const r = await api('/api/admin/summaries/undo', { batchId: j.batchId }); status.textContent = `Lot annulé : ${r.removed} résumé(s) retiré(s), ${r.restored} ISBN ou auteur(s) remis comme avant${r.conflicts ? `, ${r.conflicts} laissé(s) car modifié(s) depuis` : ''}.`; drawSummaries(); } catch (e) { status.textContent = e.message; }
      }));
      if (j.changes?.length) {
        const det = el('details', 'v81-group');
        det.append(el('summary', '', `Voir ce qui a été ajouté (${j.changes.length}${j.changes.length >= 500 ? ' premiers' : ''})`));
        const ul = el('ul', 'v81-small');
        for (const c of j.changes) {
          const li = el('li');
          li.append(el('strong', '', c.title, { translate: 'no' }), document.createTextNode(` — ${ENRICH_NAME[c.field]} : `), el('span', '', c.value + (c.field === 'summary' && c.value.length >= 160 ? '…' : ''), { translate: 'no' }), el('span', 'v81-muted', ` (${c.source})`));
          ul.append(li);
        }
        det.append(ul); progress.append(det);
      }
      if (j.misses?.length) {
        const det = el('details', 'v81-group');
        det.append(el('summary', '', `Voir les livres sans résultat et pourquoi (${j.misses.length}${j.misses.length >= 200 ? ' premiers' : ''})`));
        const ul = el('ul', 'v81-small');
        for (const m of j.misses) { const li = el('li'); li.append(el('strong', '', m.title, { translate: 'no' }), el('span', 'v81-muted', ' — ' + m.why, { translate: 'no' })); ul.append(li); }
        det.append(ul); progress.append(det);
      }
    } else { progress.replaceChildren(); progress.hidden = true; }   // gardée dans la page (pas retirée) : la prochaine recherche s'y affiche
  };
  paintJob();
  if (!d.incomplete) return;
  const choose = el('fieldset', 'v81-group');
  choose.append(el('legend', '', 'Que faut-il compléter ?'));
  for (const f of ENRICH) {
    const id = 'v92enrich-' + f.key;
    const box = el('input', '', null, { type: 'checkbox', id });
    box.checked = enrichChoice.has(f.key);
    box.addEventListener('change', () => { box.checked ? enrichChoice.add(f.key) : enrichChoice.delete(f.key); draw(search.value); });
    const lab = el('label', '', null, { for: id });
    lab.append(box, document.createTextNode(` ${f.label} (${fr(d.counts[f.key])}) `), el('span', 'v81-muted v81-small', '— ' + f.help));
    const row = el('div'); row.append(lab); choose.append(row);
  }
  const bar = el('div', 'v81-filters');
  const list = el('div', 'v81-harmonize');
  const search = searchBox('Chercher un auteur', q => draw(q));
  G.main.append(choose, bar, list);
  const letters = () => ENRICH.filter(f => enrichChoice.has(f.key)).map(f => f.letter);
  const concerned = books => books.filter(b => letters().some(l => b.m.includes(l)));
  function draw(q = '') {
    const f = normalizeText(q);
    const groups = d.authors.map(a => ({ ...a, books: concerned(a.books) })).filter(a => a.books.length);
    const all = groups.flatMap(a => a.books.map(b => b.id));
    bar.replaceChildren(btn(all.length ? `Compléter les ${fr(Math.min(all.length, 500))} premiers livres` : 'Rien à compléter avec ces choix', 'v81-btn', e => start(all, e.currentTarget), { disabled: !online || !all.length }), search);
    list.replaceChildren();
    paged(list, groups.filter(a => !f || normalizeText(a.author).includes(f)), a => {
      const box = el('details', 'v81-group');
      box.append(el('summary', '', `${a.author} (${a.books.length})`, { translate: 'no' }));
      box.append(btn(`Compléter les ${a.books.length} livre${a.books.length > 1 ? 's' : ''} de cet auteur`, 'v81-btn', e => start(a.books.map(b => b.id), e.currentTarget), { disabled: !online }));
      const ul = el('ul', 'v81-small');
      const tags = b => ENRICH.filter(x => enrichChoice.has(x.key) && b.m.includes(x.letter)).map(x => ENRICH_NAME[x.key].toLowerCase()).join(', ');
      for (const b of a.books.slice(0, 50)) { const li = el('li'); li.append(el('span', '', b.title, { translate: 'no' }), el('span', 'v81-muted', ` — sans ${tags(b)}`)); ul.append(li); }
      if (a.books.length > 50) ul.append(el('li', 'v81-muted', `… et ${a.books.length - 50} autres`));
      box.append(ul);
      return box;
    }, 40);
  }
  draw();
}

// ---------------------------------------------------------------- classement (v9.1)
// Âge conseillé : les catégories deviennent une échelle (Tout âge < Enfants < Ado < 16 ans et + <
// Adultes). Aperçu par enfant avant d'appliquer, annulable. Genres et thèmes : étape suivante.
async function drawClassement() {
  const status = viewHead('Âges, genres et thèmes', 'Trois réglages, chacun avec un seul rôle : l’âge conseillé décide qui peut voir un livre, le genre dit de quel type d’histoire il s’agit, les thèmes aident à trouver et à recommander.');
  let d;
  try { d = await api('/api/admin/age-levels?profile=' + encodeURIComponent(profile())); } catch (e) { status.textContent = e.message; return; }
  if (T.view !== 'classement') return;
  status.textContent = d.applied ? '✓ Le classement par âge est appliqué.' : 'Le classement par âge n’est pas encore appliqué : relisez l’aperçu ci-dessous.';
  const sec = el('section', 'v81-group', null, { 'aria-labelledby': 'v91Age' });
  sec.append(el('h4', '', '1 · Âge conseillé', { id: 'v91Age' }), el('p', 'v81-muted v81-small', 'Une échelle, dans l’ordre. Un compte enfant voit tout jusqu’à son niveau. « 16 ans et + » et « Adultes » restent distincts.'));
  const levels = el('div', 'v91-levels');
  for (const l of d.levels) {
    const c = el('div', 'v91-level');
    c.append(el('strong', '', l.label), el('span', 'v91-count', l.count.toLocaleString('fr-FR')), el('span', 'v81-muted v81-small', l.hint || (l.known ? '' : 'catégorie personnalisée')));
    levels.append(c);
  }
  sec.append(levels);
  if (d.children.length) {
    const wrapT = el('div', 'v91-table');
    const t = el('table');
    const head = el('tr');
    for (const h of ['Enfant', 'Niveau', d.applied ? 'Livres visibles' : 'Livres visibles aujourd’hui', d.applied ? '' : 'Après']) head.append(el('th', '', h, { scope: 'col' }));
    t.append(el('thead'), el('tbody'));
    t.tHead.append(head);
    const lbl = n => d.levels.find(l => l.name === n)?.label || n || '—';
    for (const c of d.children) {
      const tr = el('tr');
      tr.append(el('th', '', c.profile, { scope: 'row' }), el('td', '', c.level ? `jusqu’à ${lbl(c.level)}` : 'aucun livre' + (c.suggested ? ` (suggéré : ${lbl(c.suggested)})` : '')),
        el('td', '', (d.applied ? c.after : c.before).visible.toLocaleString('fr-FR')), el('td', '', d.applied ? '' : `${c.after.visible.toLocaleString('fr-FR')}${c.after.visible > c.before.visible ? ' (+' + (c.after.visible - c.before.visible).toLocaleString('fr-FR') + ')' : ''}`));
      t.tBodies[0].append(tr);
    }
    wrapT.append(t);
    sec.append(wrapT);
    if (d.children.some(c => c.stylesCount)) sec.append(el('p', 'v81-muted v81-small', 'Les « styles autorisés » de chaque compte s’appliquent encore : ils seront remplacés par les thèmes à éviter à l’étape suivante.'));
  }
  const go = d.applied
    ? btn('Annuler le classement par âge', 'v81-btn', async () => { go.disabled = true; try { await api('/api/admin/age-levels/undo', {}); T.reloadPage = true; await drawClassement(); G.main.querySelector('[role=status]').textContent = 'Classement par âge annulé : les anciennes listes de catégories sont rétablies.'; } catch (e) { status.textContent = e.message; go.disabled = false; } })
    : btn('Appliquer le classement par âge', 'v81-btn', async () => { go.disabled = true; try { await api('/api/admin/age-levels/apply', {}); T.reloadPage = true; T.options = null; await drawClassement(); G.main.querySelector('[role=status]').textContent = '✓ Classement par âge appliqué. Le niveau de chaque enfant se règle désormais dans « Profils lecteurs ».'; } catch (e) { status.textContent = e.message; go.disabled = false; } });
  sec.append(go);
  G.main.append(sec);
  drawGenres().then(drawAvoid);
}

// « À éviter » : chaque enfant voit tout ce qui correspond à son âge, sauf quelques genres et thèmes.
async function drawAvoid() {
  if (T.view !== 'classement') return;
  const sec = el('section', 'v81-group', null, { 'aria-labelledby': 'v91Avoid' });
  sec.append(el('h4', '', '4 · Ce que chaque enfant évite', { id: 'v91Avoid' }),
    el('p', 'v81-muted v81-small', 'Remplace la liste des « styles autorisés » : un enfant voit tous les livres de son âge, sauf les genres et thèmes cochés ici. Charly propose de garder à l’écart ce que le compte ne voyait pas jusqu’ici.'));
  const info = el('p', '', 'Chargement…', { role: 'status' });
  sec.append(info);
  G.main.append(sec);
  let d;
  try { d = await api('/api/admin/avoid?profile=' + encodeURIComponent(profile())); } catch (e) { info.textContent = e.message; return; }
  if (!d.ready) { info.textContent = 'Appliquez d’abord le genre unique (section 2).'; return; }
  const draw = plan => {
    sec.querySelectorAll('.v91-avoid, .v81-btn').forEach(n => n.remove());
    info.textContent = plan.applied ? '✓ « À éviter » appliqué : réglez chaque enfant ci-dessous.' : 'Relisez la proposition pour chaque enfant, puis appliquez.';
    const picks = {};
    for (const c of plan.children) {
      const box = el('fieldset', 'v81-group v91-avoid');
      box.append(el('legend', '', `${c.profile} · ${c.before.visible.toLocaleString('fr-FR')} → ${c.after.visible.toLocaleString('fr-FR')} livres visibles`));
      const group = (title, items, chosen) => {
        const wrap = el('div', 'v81-fix'); wrap.append(el('span', 'v81-small', title));
        const chips = el('div', 'v81-chips'); const inputs = [];
        for (const [value, label] of items) { const l = el('label', 'v81-chip'); const i = el('input', '', null, { type: 'checkbox', checked: chosen.includes(value) }); i.value = value; l.append(i, document.createTextNode(' ' + label)); chips.append(l); inputs.push(i); }
        if (!items.length) chips.append(el('span', 'v81-muted v81-small', 'aucun'));
        wrap.append(chips); box.append(wrap); return inputs;
      };
      const gi = group('Genres à éviter', plan.genres.map(g => [g.key, g.label]), c.avoid.genres);
      const ti = group('Thèmes à éviter', plan.themes.map(t => [t, t]), c.avoid.themes);
      picks[c.profile] = () => ({ genres: gi.filter(i => i.checked).map(i => i.value), themes: ti.filter(i => i.checked).map(i => i.value) });
      if (plan.applied) box.append(btn('Enregistrer pour ' + c.profile, 'v81-btn', async e => {
        e.target.disabled = true; try { draw(await api('/api/admin/avoid/child', { child: c.profile, ...picks[c.profile]() })); T.reloadPage = true; info.textContent = `✓ Réglages de ${c.profile} enregistrés.`; } catch (er) { info.textContent = er.message; e.target.disabled = false; }
      }));
      sec.append(box);
    }
    const all = () => Object.fromEntries(Object.entries(picks).map(([k, f]) => [k, f()]));
    if (plan.applied) sec.append(btn('Annuler « À éviter » (retour aux styles autorisés)', 'v81-btn', async e => {
      e.target.disabled = true; try { draw(await api('/api/admin/avoid/undo', {})); T.reloadPage = true; info.textContent = 'Annulé : les styles autorisés de chaque compte s’appliquent de nouveau.'; } catch (er) { info.textContent = er.message; e.target.disabled = false; }
    }));
    else sec.append(
      btn('Recalculer l’aperçu', 'v81-btn', async () => { try { draw(await api('/api/admin/avoid/preview', { children: all() })); } catch (e) { info.textContent = e.message; } }),
      btn('Appliquer « À éviter »', 'v81-btn', async e => {
        e.target.disabled = true; try { draw(await api('/api/admin/avoid/apply', { children: all() })); T.reloadPage = true; info.textContent = '✓ Appliqué. Annulable ci-dessous.'; } catch (er) { info.textContent = er.message; e.target.disabled = false; }
      }));
  };
  draw(d);
}

// Genre unique et thèmes : la correspondance ancienne valeur → genre + thème est modifiable avant d'appliquer.
async function drawGenres() {
  const sec = el('section', 'v81-group', null, { 'aria-labelledby': 'v91Genre' });
  sec.append(el('h4', '', '2 · Genre et 3 · Thèmes', { id: 'v91Genre' }),
    el('p', 'v81-muted v81-small', 'Un seul genre par livre, la même liste pour les livres et les BD. Les anciennes valeurs qui décrivent un sujet deviennent des thèmes (plusieurs par livre, pour chercher et recommander, jamais pour cacher). Vérifiez chaque ligne, puis appliquez.'));
  const info = el('p', '', 'Chargement…', { role: 'status' });
  sec.append(info);
  G.main.append(sec);
  let d;
  try { d = await api('/api/admin/genres?profile=' + encodeURIComponent(profile())); } catch (e) { info.textContent = e.message; return; }
  if (T.view !== 'classement') return;
  const draw = plan => {
    sec.querySelectorAll('.v91-table, .v91-after, .v81-btn, .v91-themes').forEach(n => n.remove());
    info.textContent = plan.applied ? '✓ Genre unique appliqué.' : `${plan.rows.length} anciennes valeurs à ranger.`;
    if (plan.applied) {
      const chips = el('div', 'v81-chips v91-themes');
      for (const t of plan.themes) chips.append(el('span', 'v81-chip', `${t.theme} · ${t.n.toLocaleString('fr-FR')}`));
      sec.append(chips, btn('Annuler le genre unique', 'v81-btn', async e => { e.target.disabled = true; try { await api('/api/admin/genres/undo', {}); T.reloadPage = true; await drawClassement(); G.main.querySelector('[role=status]').textContent = 'Genre unique annulé : anciennes valeurs et styles des comptes rétablis.'; } catch (er) { info.textContent = er.message; e.target.disabled = false; } }));
      return;
    }
    const wrap = el('div', 'v91-table'), t = el('table'), head = el('tr');
    for (const h of ['Ancienne valeur', 'Livres', 'BD', 'Genre', 'Thème']) head.append(el('th', '', h, { scope: 'col' }));
    t.append(el('thead'), el('tbody')); t.tHead.append(head);
    const inputs = [];
    for (const r of plan.rows) {
      const tr = el('tr');
      const g = el('select', 'v81-input', null, { 'aria-label': `Genre pour « ${r.old || 'sans genre'} »` });
      g.append(el('option', '', 'Sans genre', { value: '' }));
      for (const x of plan.genres) g.append(el('option', '', x.label, { value: x.key, selected: x.key === r.genre }));
      const th = el('input', 'v81-input', null, { type: 'text', value: r.theme, placeholder: '—', maxlength: 40, 'aria-label': `Thème pour « ${r.old || 'sans genre'} »` });
      inputs.push({ old: r.old, g, th });
      tr.append(el('th', '', r.old || '(sans genre)', { scope: 'row' }), el('td', '', r.livres.toLocaleString('fr-FR')), el('td', '', r.bd.toLocaleString('fr-FR')));
      const c1 = el('td'); c1.append(g); const c2 = el('td'); c2.append(th); tr.append(c1, c2);
      t.tBodies[0].append(tr);
    }
    wrap.append(t); sec.append(wrap);
    const mapping = () => Object.fromEntries(inputs.map(i => [i.old, { genre: i.g.value, theme: i.th.value }]));
    const after = el('div', 'v91-after');
    const paintAfter = p => {
      after.replaceChildren(el('strong', '', 'Ce que verront les enfants'));
      if (!p.children.length) after.append(el('p', 'v81-muted v81-small', 'Aucun compte enfant.'));
      for (const c of p.children) after.append(el('p', 'v81-small', `${c.profile} : ${c.before.visible.toLocaleString('fr-FR')} → ${c.after.visible.toLocaleString('fr-FR')} livres · genres autorisés : ${c.after.styles.map(x => plan.genres.find(g => g.key === x)?.label || x).join(', ') || 'aucun'}`));
    };
    paintAfter(plan);
    sec.append(after,
      btn('Recalculer l’aperçu', 'v81-btn', async () => { try { paintAfter(await api('/api/admin/genres/preview', { mapping: mapping() })); } catch (e) { info.textContent = e.message; } }),
      el('p', 'v81-muted v81-small', 'Charly fait une sauvegarde vérifiée juste avant d’appliquer. Après application, revenir à Charly 9.0 demande de la restaurer, sauf si vous annulez ici d’abord.'),
      btn('Appliquer le genre unique et les thèmes', 'v81-btn', async e => {
        e.target.disabled = true; info.textContent = 'Application en cours…';
        try { await api('/api/admin/genres/apply', { mapping: mapping() }); T.reloadPage = true; T.options = null; T.issues = {}; await drawClassement(); G.main.querySelector('[role=status]').textContent = '✓ Genre unique et thèmes appliqués (sauvegarde faite avant). Étape suivante : section 4.'; }
        catch (er) { info.textContent = er.message; e.target.disabled = false; }
      }));
  };
  draw(d);
}

// ---------------------------------------------------------------- suivi de la famille (v9.0.0-rc.3)
const APPRECIATION = { adore: '😍 adoré', bien: '👍 bien aimé', moyen: '😐 moyen', pas_aime: '👎 pas aimé' };
const dayFr = v => v ? new Date(String(v).replace(' ', 'T') + (String(v).length <= 10 ? 'T12:00:00Z' : 'Z')).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : '';
async function drawFamily() {
  const status = viewHead('Suivi de la famille', 'Ce que lisent les enfants : livres en cours, terminés et envies, avec leurs dates. Leurs avis (appréciation, commentaire) restent privés, sauf s’ils choisissent de les partager. Les enfants le savent : c’est écrit dans leur « Mes lectures ». Les comptes adultes ne sont jamais suivis.');
  let d;
  try { d = await api('/api/admin/family-overview?profile=' + encodeURIComponent(profile())); } catch (e) { status.textContent = e.message; return; }
  if (T.view !== 'family') return;
  if (!d.children.length) { status.textContent = 'Aucun compte enfant pour l’instant.'; G.main.append(btn('Créer un compte enfant', 'v81-btn', () => window.CharlyAccounts?.open())); return; }
  status.textContent = `${d.children.length} enfant${d.children.length > 1 ? 's' : ''}.`;
  const wrap = el('div', 'v81-family');
  G.main.append(wrap);
  const list = (title, items, line, emptyText) => {
    const sec = el('section', 'v81-family-sec');
    sec.append(el('h5', '', title));
    if (!items.length) { sec.append(el('p', 'v81-muted v81-small', emptyText)); return sec; }
    const ul = el('ul', 'v81-small');
    for (const b of items) ul.append(el('li', '', line(b)));
    sec.append(ul); return sec;
  };
  const name = b => `${b.title}${b.author ? ' — ' + b.author : ''}`;
  for (const c of d.children) {
    const card = el('article', 'v81-group v81-family-card', null, { 'aria-labelledby': 'fam-' + c.profile });
    card.append(el('h4', '', c.profile, { id: 'fam-' + c.profile }));
    const kpi = el('div', 'v81-kpis');
    for (const [v, l] of [[c.counts.enCours, 'en cours'], [c.counts.lusCetteAnnee, `lus en ${d.year}`], [c.counts.lus, 'lus en tout'], [c.counts.envies, 'envies']]) { const k = el('div', 'v81-kpi'); k.append(el('strong', '', String(v)), el('span', 'v81-small', l)); kpi.append(k); }
    card.append(kpi,
      list('📖 En cours', c.enCours, b => `${name(b)}${b.startedAt ? ' · commencé le ' + dayFr(b.startedAt) : ''}`, 'Aucun livre en cours.'),
      list('✓ Derniers lus', c.recents, b => `${name(b)}${b.finishedAt ? ' · fini le ' + dayFr(b.finishedAt) : ''}${b.appreciation ? ' · ' + APPRECIATION[b.appreciation] : ''}${b.comment ? ' · « ' + b.comment + ' »' : ''}`, 'Aucun livre terminé pour l’instant.'),
      list('♡ Envies', c.envies, name, 'Aucune envie notée.'));
    if (c.guided.length) {
      const sec = el('section', 'v81-family-sec');
      sec.append(el('h5', '', '🧭 Lectures guidées'));
      for (const g of c.guided) {
        const row = el('div', 'v81-fix-line v81-small');
        row.append(el('span', '', `${name(g)} · ${g.year}${g.note ? ' · ' + g.note : ''}`), btn('Retirer', 'v81-btn', async () => {
          try { await api('/api/family/guided', { child: c.profile, bookId: g.id, year: g.year, remove: true }); drawFamily(); } catch (e) { status.textContent = e.message; }
        }, { 'aria-label': `Retirer la lecture guidée ${g.title}` }));
        sec.append(row);
      }
      card.append(sec);
    }
    wrap.append(card);
  }
}

// ---------------------------------------------------------------- préférences des enfants (v9.0.0-rc.3)
// Ce que Charly met en avant pour chaque enfant : catégorie de départ du catalogue, genre préféré,
// séries recommandées. Les limites (âge, catégories et genres autorisés) se règlent dans les comptes.
async function drawChildren() {
  const status = viewHead('Préférences des enfants', 'Pour chaque enfant, choisissez ce que Charly met en avant : la catégorie affichée au départ, un genre préféré et des séries à recommander. Ce ne sont que des suggestions : ce que l’enfant a le droit de voir se règle dans « Profils lecteurs » (comptes).');
  let d;
  try { d = await api('/api/admin/child-preferences?profile=' + encodeURIComponent(profile())); } catch (e) { status.textContent = e.message; return; }
  if (T.view !== 'children') return;
  if (!d.children.length) {
    status.textContent = 'Aucun compte enfant pour l’instant.';
    G.main.append(btn('Créer un compte enfant', 'v81-btn', () => window.CharlyAccounts?.open()));
    return;
  }
  status.textContent = `${d.children.length} enfant${d.children.length > 1 ? 's' : ''}.`;
  const listId = 'v81SeriesList';
  const dl = el('datalist', '', null, { id: listId });
  for (const name of d.series) dl.append(el('option', '', null, { value: name }));
  const wrap = el('div', 'v81-harmonize');
  G.main.append(dl, wrap);
  const AGE = { enfant: 'moins de 10 ans', ado: '10 à 15 ans', adulte: '16 ans et plus' };
  for (const c of d.children) {
    const box = el('fieldset', 'v81-group');
    box.append(el('legend', '', `${c.profile}${c.ageGroup ? ' · ' + AGE[c.ageGroup] : ''}`));
    const sel = (label, items, value, none) => {
      const l = el('label', 'v81-fix-line'); const s = el('select', 'v81-input');
      s.append(el('option', '', none, { value: '' }));
      for (const x of items) s.append(el('option', '', x, { value: x, selected: x === value }));
      l.append(el('span', '', label), s); return [l, s];
    };
    const [catL, cat] = sel('Catégorie au départ', c.allowedCategories, c.preferredCategory, 'Toutes celles autorisées');
    const [styL, sty] = sel('Genre préféré', c.allowedStyles, c.preferredStyle, 'Aucun en particulier');
    const series = [...c.recommendedSeries];
    const chips = el('div', 'v81-chips', null, { 'aria-label': `Séries recommandées à ${c.profile}` });
    const drawChips = () => {
      chips.replaceChildren();
      if (!series.length) chips.append(el('span', 'v81-muted v81-small', 'Aucune série recommandée.'));
      series.forEach((name, i) => { const chip = el('span', 'v81-chip'); chip.append(document.createTextNode(name), btn('✕', 'v81-chip-x', () => { series.splice(i, 1); drawChips(); }, { 'aria-label': `Retirer ${name}` })); chips.append(chip); });
    };
    drawChips();
    const add = el('input', 'v81-input', null, { type: 'text', list: listId, placeholder: 'Ajouter une série (choisir dans la liste)', 'aria-label': `Ajouter une série recommandée à ${c.profile}` });
    const addIt = () => { const v = add.value.trim(); if (!v) return; if (!d.series.includes(v)) { status.textContent = `« ${v} » n’est pas une série de la bibliothèque.`; return; } if (!series.includes(v) && series.length < 30) series.push(v); add.value = ''; drawChips(); };
    add.addEventListener('change', addIt);
    add.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addIt(); } });
    const save = btn('Enregistrer', 'v81-btn', async () => {
      save.disabled = true;
      try {
        await api('/api/admin/child-preferences', { child: c.profile, preferredCategory: cat.value, preferredStyle: sty.value, recommendedSeries: series });
        status.textContent = `✓ Préférences de ${c.profile} enregistrées.`;
      } catch (e) { status.textContent = e.message; }
      finally { save.disabled = false; }
    });
    const seriesL = el('div', 'v81-fix');
    seriesL.append(el('span', '', 'Séries recommandées'), chips, add);
    box.append(catL, styL, seriesL, save);
    wrap.append(box);
  }
}

// ---------------------------------------------------------------- vérifier les métadonnées (v9.0.0-rc.3)
// Avant : une vérification qui affichait trois nombres et renvoyait vers chaque fiche. Désormais :
// la liste des problèmes par type, la correction proposée (modifiable), appliquée en un clic.
const FIELD_LABEL = { title: 'Titre', author: 'Auteur', series: 'Série', series_index: 'Tome' };
function findInTable(q) { T.f = { q, type: '', category: '', style: '', hidden: '', issue: '' }; T.offset = 0; T.dirty = true; show('books'); }
async function drawMetadata() {
  const status = viewHead('Vérifier les métadonnées', 'Charly repère, sans Internet, les fiches mal écrites : auteur au format « Nom, Prénom », série cachée dans le titre, majuscules, espaces en trop, doublons. Les corrections proposées sont modifiables avant d’être appliquées ; tout s’annule depuis le journal. Calibre et les fichiers ne changent pas.');
  status.textContent = 'Analyse de la bibliothèque…';
  let d;
  try { d = await api('/api/admin/metadata/check?profile=' + encodeURIComponent(profile())); } catch (e) { status.textContent = e.message; return; }
  if (T.view !== 'metadata') return;
  const groups = d.groups.filter(g => g.count);
  const fixable = groups.filter(g => g.fix).reduce((n, g) => n + g.count, 0);
  status.textContent = groups.length
    ? `${d.total.toLocaleString('fr-FR')} livres analysés · ${fixable.toLocaleString('fr-FR')} correction${fixable > 1 ? 's' : ''} proposée${fixable > 1 ? 's' : ''} · ${groups.filter(g => !g.fix).reduce((n, g) => n + g.count, 0).toLocaleString('fr-FR')} point(s) à vérifier à la main.`
    : `✓ ${d.total.toLocaleString('fr-FR')} livres analysés : aucun problème trouvé.`;
  const wrap = el('div', 'v81-harmonize');
  G.main.append(wrap);
  for (const g of groups) {
    const box = el('details', 'v81-group', null, { open: g.fix && g.checked ? true : null });
    box.append(el('summary', '', `${g.label} (${g.count.toLocaleString('fr-FR')})`), el('p', 'v81-muted v81-small', g.help));
    const list = el('div', 'v81-harmonize');
    if (g.fix) {
      const rows = g.items.map(it => {
        const check = el('input', '', null, { type: 'checkbox', checked: !!g.checked, 'aria-label': `Corriger « ${it.title} »` });
        const inputs = it.changes.map(c => ({ c, input: el('input', 'v81-input', null, { type: 'text', value: c.to, 'aria-label': `${FIELD_LABEL[c.field]} corrigé pour « ${it.title} »` }) }));
        return { it, check, inputs };
      });
      const count = el('strong');
      const refresh = () => { const n = rows.filter(r => r.check.checked).length; count.textContent = `${n} sélectionné${n > 1 ? 's' : ''}`; go.disabled = !n; };
      const go = btn('Corriger la sélection', 'v81-btn', async () => {
        const picked = rows.filter(r => r.check.checked);
        const fixes = picked.map(r => ({ id: r.it.id, changes: r.inputs.map(({ c, input }) => ({ field: c.field, from: c.from, to: input.value.replace(/\s+/g, ' ').trim() })) }));
        go.disabled = true; status.textContent = 'Correction en cours…';
        try {
          const r = await api('/api/admin/metadata/apply', { fixes, label: g.label });
          T.dirty = true; T.options = null; T.issues = {};
          const msg = `${r.books} livre${r.books > 1 ? 's' : ''} corrigé${r.books > 1 ? 's' : ''} (${g.label.toLowerCase()})${r.conflicts ? ` · ${r.conflicts} ignoré(s) car modifié(s) entre-temps` : ''}.`;
          if (r.batchId) toast('✓ ' + msg, () => undo(r.batchId).then(() => { if (T.view === 'metadata') drawMetadata(); }));
          await drawMetadata();
          const st = G.main.querySelector('[role=status]'); if (st) st.textContent = '✓ ' + msg + ' ' + st.textContent;
        } catch (e) { status.textContent = e.message; refresh(); }
      });
      const bar = el('div', 'v81-filters');
      bar.append(btn('Tout cocher', 'v81-btn', () => { rows.forEach(r => { r.check.checked = true; }); refresh(); }), btn('Tout décocher', 'v81-btn', () => { rows.forEach(r => { r.check.checked = false; }); refresh(); }), count, go);
      rows.forEach(r => r.check.addEventListener('change', refresh));
      box.append(bar, list);
      paged(list, rows, r => {
        const row = el('div', 'v81-variant v81-fix-row');
        const text = el('div', 'v81-fix');
        text.append(el('strong', '', r.it.title), el('span', 'v81-muted v81-small', ' — ' + r.it.author));
        for (const { c, input } of r.inputs) { const line = el('label', 'v81-fix-line'); line.append(el('span', 'v81-small', `${FIELD_LABEL[c.field]} : « ${c.from || '(vide)'} » →`), input); text.append(line); }
        row.append(r.check, text);
        return row;
      }, 40);
      refresh();
    } else {
      box.append(list);
      paged(list, g.items, it => {
        const row = el('div', 'v81-fix-row');
        if (it.books) {
          row.append(el('strong', '', `${it.group} · ${it.books.length} livres`));
          const ul = el('ul', 'v81-small');
          for (const b of it.books) ul.append(el('li', '', `${b.title} — ${b.author}`));
          row.append(ul, btn('Voir dans le tableau', 'v81-btn', () => findInTable(it.books[0].title)));
        } else row.append(el('span', '', `${it.title} — ${it.author || '(sans auteur)'} `), btn('Voir dans le tableau', 'v81-btn', () => findInTable(it.title)));
        return row;
      }, 30);
    }
    wrap.append(box);
  }
}

// ---------------------------------------------------------------- synchronisation (v9.0.0-rc.3)
// Avant : un bouton « Lancer ? » puis « N ouvrages analysés ». Désormais : ce qui va changer, puis le bilan.
const SYNC_PARTS = [
  ['added', '📗', 'nouveau livre', 'nouveaux livres', 'ajoutés au catalogue'],
  ['reappeared', '↩️', 'livre revenu', 'livres revenus', 'de nouveau visibles (leur dossier est réapparu)'],
  ['updated', '🗂', 'livre aux fichiers changés', 'livres aux fichiers changés', 'formats ou couverture mis à jour'],
  ['hidden', '🙈', 'livre à masquer', 'livres à masquer', 'dossier introuvable dans Calibre : masqués, pas supprimés (lectures et notes gardées)']
];
function syncReport(r, done) {
  const box = el('div', 'v81-harmonize');
  const changes = SYNC_PARTS.reduce((n, [k]) => n + (k === 'hidden' && r.massiveVanish ? 0 : r[k].n), 0);
  if (r.massiveVanish) box.append(el('p', 'v81-warn', `⚠ ${r.hidden.n} livres sont introuvables, soit plus de la moitié du catalogue : le disque est peut-être débranché ou le dossier déplacé. Par prudence, Charly ne masquera rien.`));
  if (!changes) { box.append(el('p', '', done ? '✓ Synchronisation faite : rien n’a changé, Charly était déjà à jour.' : 'Rien à faire : Charly est à jour avec Calibre.')); return box; }
  for (const [k, icon, one, many, what] of SYNC_PARTS) {
    const part = r[k];
    if (!part.n || (k === 'hidden' && r.massiveVanish)) continue;
    const d = el('details', 'v81-group');
    d.append(el('summary', '', `${icon} ${part.n.toLocaleString('fr-FR')} ${part.n > 1 ? many : one} — ${what}`));
    const ul = el('ul', 'v81-small');
    for (const b of part.sample) ul.append(el('li', '', `${b.title} — ${b.author}`));
    if (part.n > part.sample.length) ul.append(el('li', 'v81-muted', `… et ${(part.n - part.sample.length).toLocaleString('fr-FR')} autres`));
    d.append(ul);
    box.append(d);
  }
  box.append(el('p', 'v81-muted v81-small', `${r.unchanged.toLocaleString('fr-FR')} livres inchangés · ${r.count.toLocaleString('fr-FR')} dossiers lus.`));
  return box;
}
async function drawSync() {
  const status = viewHead('Synchroniser avec Calibre', 'Charly lit votre dossier Calibre pour repérer les livres ajoutés, revenus ou disparus. Vos corrections faites dans Charly (titres, auteurs, séries, catégories, genres), les lectures et les notes ne sont jamais écrasées ; un livre disparu est masqué, jamais supprimé. Charly le fait déjà tout seul toutes les 30 minutes : ce bouton sert quand vous venez d’ajouter des livres.');
  const area = el('div');
  const preview = btn('Voir ce qui va changer', 'v81-btn', run(true));
  const sync = btn('Synchroniser maintenant', 'v81-btn', run(false), { hidden: true });
  G.main.append(el('div', 'v81-filters', null), area);
  G.main.querySelector('.v81-filters').append(preview, sync);
  try {
    const d = await api('/api/charly/sync-status');
    if (T.view !== 'sync') return;
    const when = d.last ? `Dernière synchronisation (${d.last.source}) : ${DATE_FR.format(new Date(d.last.at))}.` : 'Pas encore de synchronisation depuis le démarrage de Charly.';
    status.textContent = `${when} Dossier Calibre : ${d.calibreRoot}. ${d.total.toLocaleString('fr-FR')} livres dans Charly.`;
  } catch (e) { status.textContent = e.message; }
  function run(dry) {
    return async () => {
      preview.disabled = sync.disabled = true;
      status.textContent = dry ? 'Lecture du dossier Calibre…' : 'Synchronisation en cours…';
      try {
        const r = await api('/api/scan', dry ? { preview: true } : {});
        if (T.view !== 'sync') return;
        area.replaceChildren(el('h4', '', dry ? 'Ce qui va changer' : 'Bilan'), syncReport(r, !dry));
        const changes = SYNC_PARTS.some(([k]) => r[k].n && !(k === 'hidden' && r.massiveVanish));
        status.textContent = dry ? (changes ? 'Aperçu prêt : rien n’a encore été modifié.' : 'Aperçu prêt : Charly est à jour.') : `✓ Synchronisation faite le ${DATE_FR.format(new Date(r.at))}.`;
        sync.hidden = !dry || !changes;
        if (!dry) { T.dirty = true; T.options = null; T.issues = {}; }
      } catch (e) { status.textContent = 'Synchronisation impossible : ' + e.message; }
      finally { preview.disabled = sync.disabled = false; }
    };
  }
}

// ======================================================================
function boot() {
  buildSwitch();
  applyMode();
  window.addEventListener('charly:profile-changed', () => { if (!isAdmin()) setMode('catalogue'); T.sel.clear(); T.options = null; setTimeout(applyMode, 0); });
  // Le profil courant (et donc le statut administrateur) n'est connu qu'après l'initialisation du catalogue.
  let tries = 0;
  const wait = setInterval(() => {
    if (host().isAdmin && (host().state?.profiles?.length || tries > 40)) {
      clearInterval(wait); applyMode();
      if (isAdmin()) setTimeout(backupReminder, 4000);
      if (location.hash === '#gestion' && isAdmin()) { history.replaceState(null, '', location.pathname + location.search); setMode('gestion'); }
    }
    tries++;
  }, 150);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
// Fusion (et non remplacement) : open() est défini plus haut et sert aux autres modules (9.0.0-rc.4).
Object.defineProperties(window.CharlyAdmin = Object.assign(window.CharlyAdmin || {}, { setMode }), { mode: { get() { return mode; }, configurable: true } });
})();
