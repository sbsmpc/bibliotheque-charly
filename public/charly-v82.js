/* Charly v8.2 — Accueil en rangées et filtres en puces. */
(() => {
'use strict';

const host = () => window.charlyHost || {};
const profile = () => host().state?.profile || localStorage.getItem('calibreProfile') || '';
const APPR = { adore: '😍', bien: '👍', moyen: '😐', pas_aime: '👎' };
const STATUS = { envie: '♡ Envie', en_cours: '📖 En cours', lu: '✓ Lu', abandonne: '⏸ Abandonné' };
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

// ======================================================================
// Accueil
// ======================================================================
let homeType = sessionStorage.getItem('charly-home-type') || '';
let visible = false, seq = 0;
const homeEl = () => document.getElementById('v82Home');

function show() {
  const h = homeEl(); if (!h) return;
  visible = true;
  document.body.classList.add('v82-home-on');
  h.hidden = false;
  render();
}
function hide() {
  const h = homeEl(); if (!h) return;
  visible = false;
  document.body.classList.remove('v82-home-on');
  h.hidden = true;
}
async function render(quiet) {
  const h = homeEl(); if (!h) return;
  const s = ++seq;
  if (!quiet) h.replaceChildren(skeleton());
  let d;
  try {
    const r = await fetch('/api/home?' + new URLSearchParams({ profile: profile(), type: homeType }));
    d = await r.json();
    if (!r.ok || d.ok === false) throw new Error(d.error || 'Accueil indisponible');
  } catch (e) { if (s === seq) h.replaceChildren(el('p', 'v82-error', 'Accueil indisponible : ' + e.message)); return; }
  if (s !== seq) return;
  const frag = document.createDocumentFragment();
  // En-tête
  const head = el('div', 'v82-head');
  const hello = el('div');
  const hour = new Date().getHours();
  hello.append(el('h2', '', `${hour < 18 ? 'Bonjour' : 'Bonsoir'} ${profile()} !`),
    el('p', 'v82-muted', `${d.counts.unread.toLocaleString('fr-FR')} ${homeType === 'bd' ? 'BD' : homeType === 'livre' ? 'livres' : 'livres et BD'} à découvrir dans la bibliothèque.`));
  const types = el('div', 'v82-seg', null, { role: 'group', 'aria-label': 'Afficher' });
  for (const [v, l] of [['', 'Tout'], ['livre', '📖 Livres'], ['bd', '🎨 BD']])
    types.append(btn(l, '', () => { homeType = v; sessionStorage.setItem('charly-home-type', v); render(); }, { 'aria-pressed': String(homeType === v) }));
  head.append(hello, types);
  frag.append(head);

  const R = d.rows;
  const nav = window.charlyNav, v8 = window.CharlyV8;
  row(frag, '▶ Continuer', 'Tes lectures en cours et les tomes suivants de tes séries.', R.continuer, v8 && { label: 'Mes lectures en cours', fn: () => v8.openShelf('enCours') });
  row(frag, '💌 Conseillés pour toi', 'Choisis par tes parents.', R.conseils, v8 && { label: 'Tout voir', fn: () => v8.openShelf('conseils') });
  row(frag, '♡ Mes envies', 'Les livres que tu as gardés de côté.', R.envies, v8 && { label: 'Toutes mes envies', fn: () => v8.openShelf('envies') });
  for (const g of R.parceQue) {
    row(frag, `✨ Parce que tu as aimé « ${g.source.title} »`, g.source.author ? `Même auteur ou même genre que ce livre de ${g.source.author}.` : '', g.items,
      { label: 'Revoir ce livre', fn: () => v8?.openBook(g.source) });
  }
  row(frag, '🆕 Nouveautés', 'Les derniers livres arrivés, pas encore lus.', R.nouveautes, nav && { label: 'Tout voir', fn: () => openCatalog('added_desc') });
  row(frag, '😍 Pépites de la famille', 'Les coups de cœur des autres lecteurs de la maison.', R.famille, v8 && { label: 'Tout voir', fn: () => v8.openShelf('famille') });
  row(frag, '🎲 Au hasard', 'Une sélection différente à chaque visite.', R.hasard, { label: '↻ Autres idées', fn: () => render(true) });
  if (!R.continuer.length && !R.envies.length && !R.parceQue.length) {
    const tip = el('div', 'v82-tip');
    tip.append(el('strong', '', 'Astuce'), el('span', '', ' Ouvre un livre puis indique « 📖 En cours », « ✓ Lu » ou ♡ : cette page se remplit avec tes lectures et des idées adaptées.'));
    frag.append(tip);
  }
  h.replaceChildren(frag);
}
function openCatalog(sort) {
  const h = host();
  const view = h.isAdmin?.() ? 'all' : (homeType || h.state?.readerType || 'livre');
  window.charlyNav?.setView(view);
  if (sort && h.els?.sortMode) { h.els.sortMode.value = sort; h.els.sortMode.dispatchEvent(new Event('change', { bubbles: true })); }
}
function skeleton() {
  const box = el('div', 'v82-skeleton', null, { 'aria-busy': 'true', 'aria-label': 'Chargement de l’accueil' });
  for (let r = 0; r < 3; r++) { const line = el('div', 'v82-row'); line.append(el('div', 'v82-sk-title')); const strip = el('div', 'v82-strip'); for (let i = 0; i < 7; i++) strip.append(el('div', 'v82-sk-card')); line.append(strip); box.append(line); }
  return box;
}
function row(parent, title, sub, items, action) {
  if (!items || !items.length) return;
  const sec = el('section', 'v82-row', null, { 'aria-label': title });
  const head = el('div', 'v82-row-head');
  const t = el('div');
  t.append(el('h3', '', title));
  if (sub) t.append(el('p', 'v82-muted', sub));
  head.append(t);
  if (action) head.append(btn(action.label + ' ›', 'v82-more', action.fn));
  const strip = el('div', 'v82-strip', null, { role: 'list' });
  for (const b of items) strip.append(card(b));
  const wrap = el('div', 'v82-strip-wrap');
  const prev = btn('‹', 'v82-scroll v82-prev', () => strip.scrollBy({ left: -strip.clientWidth * 0.85, behavior: 'smooth' }), { 'aria-label': 'Défiler vers la gauche', tabindex: '-1' });
  const next = btn('›', 'v82-scroll v82-next', () => strip.scrollBy({ left: strip.clientWidth * 0.85, behavior: 'smooth' }), { 'aria-label': 'Défiler vers la droite', tabindex: '-1' });
  const upd = () => { prev.hidden = strip.scrollLeft < 8; next.hidden = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 8; };
  strip.addEventListener('scroll', upd, { passive: true });
  setTimeout(upd, 50);
  wrap.append(prev, strip, next);
  sec.append(head, wrap);
  parent.append(sec);
}
function card(b) {
  const c = btn('', 'v82-card', () => window.CharlyV8?.openBook({ ...b, series_index: b.seriesIndex, coverUrl: b.coverUrl }), { role: 'listitem', title: b.title, 'data-book-id': b.id });
  const cov = el('div', 'v82-cover');
  if (b.coverUrl) { const img = el('img', '', null, { src: b.coverUrl, alt: '', loading: 'lazy', decoding: 'async' }); img.onerror = () => { img.remove(); cov.classList.add('v82-nocover'); cov.textContent = b.type === 'bd' ? '🎨' : '📘'; }; cov.append(img); }
  else { cov.classList.add('v82-nocover'); cov.textContent = b.type === 'bd' ? '🎨' : '📘'; }
  if (b.reading?.status) cov.append(el('span', 'v82-badge', STATUS[b.reading.status] + (b.reading.appreciation ? ' ' + APPR[b.reading.appreciation] : ''), { 'data-status': b.reading.status }));
  c.append(cov, el('span', 'v82-title', b.title), el('span', 'v82-author', b.author || ''));
  if (b.series && b.seriesIndex) c.append(el('span', 'v82-meta', `📚 ${b.series} · ${b.seriesIndex}`));
  if (b.reason) c.append(el('span', 'v82-reason', b.reason));
  return c;
}
window.addEventListener('charly:reading-changed', () => { if (visible) { clearTimeout(window.__v82t); window.__v82t = setTimeout(() => render(true), 400); } });
window.addEventListener('charly:profile-changed', () => { if (visible) setTimeout(() => render(), 50); });
window.CharlyHome = { show, hide, render, get visible() { return visible; } };

// ======================================================================
// Filtres en puces (au-dessus du catalogue)
// ======================================================================
const READ_CHIPS = [['unread', 'Non lus'], ['', 'Tous'], ['read', '✓ Lus'], ['wish', '♡ Envies'], ['reading', '📖 En cours'], ['loved', '😍 Coups de cœur']];
let chipsBox = null, expanded = false, drawTimer = null;
function buildChips() {
  if (chipsBox) return chipsBox;
  const anchor = document.getElementById('v3Toolbar') || document.querySelector('.v3-search-head');
  if (!anchor) return null;
  chipsBox = el('div', 'v82-chips wrap', null, { id: 'v82Chips', role: 'toolbar', 'aria-label': 'Filtres rapides' });
  anchor.after(chipsBox);
  return chipsBox;
}
function setFilter(id, value) {
  const s = document.getElementById(id);
  if (!s) return;
  s.value = value;
  s.dispatchEvent(new Event('change', { bubbles: true }));
  scheduleChips();
}
function drawChips() {
  const box = buildChips(); if (!box) return;
  const h = host(), els = h.els;
  if (!els?.readFilter) return;
  box.replaceChildren();
  // Lecture
  const g1 = el('div', 'v82-chip-group', null, { role: 'group', 'aria-label': 'Lecture' });
  for (const [v, l] of READ_CHIPS) g1.append(btn(l, 'v82-chip', () => setFilter('readFilter', v), { 'aria-pressed': String(els.readFilter.value === v) }));
  box.append(g1);
  // Genres / styles autorisés pour le type affiché
  const style = els.bdStyleFilter;
  const styles = [...style.options].filter(o => o.value).map(o => [o.value, o.textContent.trim()]);
  if (styles.length) {
    const g2 = el('div', 'v82-chip-group v82-genres', null, { role: 'group', 'aria-label': 'Genres' });
    const current = style.value;
    const LIMIT = 12;
    const list = expanded || styles.length <= LIMIT + 2 ? styles : styles.slice(0, LIMIT).concat(current && !styles.slice(0, LIMIT).some(s => s[0] === current) ? styles.filter(s => s[0] === current) : []);
    for (const [v, l] of list) {
      const on = current === v;
      g2.append(btn(on ? l + ' ✕' : l, 'v82-chip v82-chip-genre', () => setFilter('bdStyleFilter', on ? '' : v), { 'aria-pressed': String(on), title: on ? 'Retirer ce filtre' : 'Afficher ce genre' }));
    }
    if (styles.length > LIMIT + 2) g2.append(btn(expanded ? '− Moins' : `+ ${styles.length - LIMIT} genres`, 'v82-chip v82-chip-more', () => { expanded = !expanded; drawChips(); }));
    box.append(g2);
  }
  // Autres filtres actifs (catégorie, format, doublons…) : affichés pour pouvoir les retirer d'un clic.
  const active = [];
  const add = (id, label) => { const s = document.getElementById(id); if (s && s.value && !(id === 'sortMode')) active.push([id, `${label} : ${s.options[s.selectedIndex]?.textContent.trim() || s.value}`]); };
  add('categoryFilter', 'Catégorie'); add('fileFormatFilter', 'Format'); add('duplicateFilter', 'Doublons');
  if (h.isAdmin?.() && els.adminHiddenFilter?.value === '1') active.push(['adminHiddenFilter', 'Masqués visibles']);
  if (active.length) {
    const g3 = el('div', 'v82-chip-group', null, { role: 'group', 'aria-label': 'Filtres actifs' });
    for (const [id, label] of active) g3.append(btn(label + ' ✕', 'v82-chip v82-chip-active', () => setFilter(id, id === 'adminHiddenFilter' ? '0' : ''), { title: 'Retirer ce filtre' }));
    box.append(g3);
  }
}
function scheduleChips() { clearTimeout(drawTimer); drawTimer = setTimeout(drawChips, 30); }

function boot() {
  buildChips();
  for (const id of ['readFilter', 'bdStyleFilter', 'categoryFilter', 'fileFormatFilter', 'duplicateFilter', 'typeFilter', 'adminHiddenFilter'])
    document.getElementById(id)?.addEventListener('change', scheduleChips);
  // Les options de genre changent avec le type (Livres / BD) et le profil ; le titre change à chaque navigation.
  const style = document.getElementById('bdStyleFilter');
  if (style) new MutationObserver(scheduleChips).observe(style, { childList: true });
  const title = document.getElementById('v3PageTitle');
  if (title) new MutationObserver(scheduleChips).observe(title, { childList: true, characterData: true, subtree: true });
  window.addEventListener('charly:profile-changed', scheduleChips);
  scheduleChips();
  // Si la navigation a demandé l'accueil avant le chargement de ce script.
  if (host().state?.home && !visible) show();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
