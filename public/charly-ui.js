/* Charly 8.3 (sur la base v8.2) — coque d'interface : menu profil, ambiance, barre latérale, menus des cartes,
   palette de commandes (Ctrl/⌘ K), notifications, navigation mobile.
   Ce module n'appelle aucune API d'écriture : il réorganise l'interface et délègue
   chaque action aux boutons existants (mêmes gestionnaires, mêmes règles d'accès). */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const qs = (s, r = document) => r.querySelector(s);
const qsa = (s, r = document) => [...r.querySelectorAll(s)];
const icon = name => `<svg class="cu-ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr');
const profile = () => (window.CharlyAuth?.key || '');
const isAdmin = () => !document.body.classList.contains('reader-mode');
const AVATAR = ['#7a3b5c', '#2f5d7c', '#3f6b4b', '#8a5a1c', '#5a4a86', '#2d6a6a', '#8c3f3f'];
const avatarColor = name => { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) | 0; return AVATAR[Math.abs(h) % AVATAR.length]; };
const initial = name => String(name || '?').trim().charAt(0).toLocaleUpperCase('fr');

/* ---------- Notifications ---------- */
const toastBox = document.createElement('div');
toastBox.className = 'cu-toasts'; toastBox.setAttribute('role', 'status'); toastBox.setAttribute('aria-live', 'polite');
document.body.append(toastBox);
function toast(message, opts = {}) {
  const text = String(message ?? '').trim(); if (!text) return;
  const error = opts.error ?? /impossible|erreur|échec|introuvable|refus/i.test(text);
  const t = document.createElement('div'); t.className = 'cu-toast' + (error ? ' cu-toast-error' : '');
  const p = document.createElement('div'); p.textContent = text;
  const x = document.createElement('button'); x.type = 'button'; x.setAttribute('aria-label', 'Fermer la notification'); x.innerHTML = icon('close');
  t.append(p, x); toastBox.append(t);
  while (toastBox.children.length > 4) toastBox.firstElementChild.remove();
  const leave = () => { if (!t.isConnected) return; t.classList.add('cu-leaving'); setTimeout(() => t.remove(), 200); };
  x.onclick = leave;
  const ms = opts.duration ?? Math.min(12000, 3200 + text.length * 45) + (error ? 3000 : 0);
  let timer = setTimeout(leave, ms);
  t.addEventListener('mouseenter', () => clearTimeout(timer));
  t.addEventListener('mouseleave', () => { timer = setTimeout(leave, 2000); });
}
// Les messages bloquants deviennent des notifications ; les confirmations restent des confirmations.
window.alert = msg => toast(msg);

// Les messages d'état du catalogue (#notice) sont relayés en notification.
const notice = $('notice');
if (notice) {
  const initialNotice = notice.textContent.trim();
  let lastNotice = initialNotice;
  new MutationObserver(() => {
    const text = notice.textContent.trim();
    if (!text || text === lastNotice) return;
    lastNotice = text;
    const error = /impossible|erreur/i.test(text);
    notice.classList.toggle('cu-notice-error', error);
    if (!/…$/.test(text) || error) toast(text, {error});
  }).observe(notice, {childList: true, characterData: true, subtree: true});
}

/* ---------- Ambiance ---------- */
const themeBtn = $('cuThemeBtn');
function syncTheme() {
  const t = document.documentElement.dataset.charlytheme || 'clair';
  try { localStorage.setItem('charly-theme-last', t); } catch {}
  if (themeBtn) {
    const dark = t === 'sombre';
    themeBtn.innerHTML = icon(dark ? 'sun' : 'moon');
    themeBtn.setAttribute('aria-label', dark ? 'Passer en ambiance claire' : 'Passer en ambiance sombre');
  }
  const meta = qsa('meta[name="theme-color"]');
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
  meta.forEach(m => m.setAttribute('content', bg));
}
new MutationObserver(syncTheme).observe(document.documentElement, {attributes: true, attributeFilter: ['data-charlytheme']});
function setTheme(value) {
  const sel = $('charly-theme');
  if (sel) { sel.value = value; sel.dispatchEvent(new Event('change')); }
  else document.documentElement.dataset.charlytheme = value;
}
themeBtn?.addEventListener('click', () => setTheme((document.documentElement.dataset.charlytheme === 'sombre') ? 'clair' : 'sombre'));
syncTheme();

/* ---------- Menu profil (lecteur + affichage) ---------- */
const profileBtn = $('cuProfileBtn'), profileMenu = $('cuProfileMenu');
const prefs = $('cuPrefs');
// Les réglages d'affichage du module Personnalisation rejoignent le menu profil.
for (const id of ['charly-theme', 'charly-density', 'charly-textSize']) { const label = $(id)?.closest('label'); if (label && prefs) prefs.append(label); }
if ($('charly-ui-status') && prefs) prefs.after($('charly-ui-status'));
// (9.2) Langue de l'interface, propre à ce navigateur ; les noms des langues restent dans leur langue.
if (prefs && window.CharlyI18n) {
  const label = document.createElement('label');
  label.append('Langue ');
  const select = document.createElement('select');
  select.id = 'charly-lang';
  select.setAttribute('translate', 'no');
  for (const [code, name] of Object.entries(window.CharlyI18n.languages)) select.append(new Option(name, code, false, code === window.CharlyI18n.lang));
  select.addEventListener('change', () => window.CharlyI18n.setLang(select.value));
  label.append(select);
  prefs.append(label);
}
const densityLabel = $('charly-density')?.closest('label'); if (densityLabel) densityLabel.firstChild.textContent = 'Couvertures ';
function syncProfileButton() {
  const name = profile();
  if ($('cuAvatar')) { $('cuAvatar').textContent = initial(name); $('cuAvatar').style.setProperty('--avatar', avatarColor(name)); }
  if ($('cuProfileName')) $('cuProfileName').textContent = name;
  profileBtn?.setAttribute('aria-label', `Lecteur : ${name}. Changer de lecteur ou d'affichage`);
}
function decorateProfiles() {
  for (const b of qsa('#profiles .profile')) {
    if (b.dataset.cuDone) continue;
    const raw = b.textContent.trim(); const admin = / · admin$/.test(raw); const name = raw.replace(/ · admin$/, '');
    b.dataset.cuDone = '1'; b.dataset.profile = name;
    b.innerHTML = `<span class="cu-avatar" style="--avatar:${avatarColor(name)}">${esc(initial(name))}</span><span>${esc(name)}</span>${admin ? '<small>Gestion</small>' : ''}`;
    b.addEventListener('click', () => setTimeout(() => { closePopovers(); syncProfileButton(); }, 0));
  }
  syncProfileButton();
}
if ($('profiles')) new MutationObserver(decorateProfiles).observe($('profiles'), {childList: true});
decorateProfiles();
window.addEventListener('charly:profile-changed', syncProfileButton);

function openPopover(btn, pop) { closePopovers(pop); pop.hidden = false; btn.setAttribute('aria-expanded', 'true'); }
function closePopovers(except) {
  if (profileMenu && profileMenu !== except && !profileMenu.hidden) { profileMenu.hidden = true; profileBtn?.setAttribute('aria-expanded', 'false'); }
  const admin = $('v3AdminDetails'); if (admin?.open && admin !== except) admin.open = false;
  qsa('.cu-card-menu').forEach(m => { if (m !== except) closeCardMenu(m); });
}
profileBtn?.addEventListener('click', e => { e.stopPropagation(); if (profileMenu.hidden) { openPopover(profileBtn, profileMenu); qs('#profiles .profile.active, #profiles .profile', profileMenu)?.focus(); } else closePopovers(); });
document.addEventListener('click', e => {
  if (profileMenu && !profileMenu.hidden && !profileMenu.contains(e.target) && !profileBtn.contains(e.target)) closePopovers();
  const admin = $('v3AdminDetails');
  if (admin?.open && (!admin.contains(e.target) || e.target.closest('.admin-actions button'))) setTimeout(() => { admin.open = false; }, 0);
  if (!e.target.closest('.cu-card-menu, .cu-card-menu-btn')) qsa('.cu-card-menu').forEach(closeCardMenu);
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  // « Mes lectures » ne se fermait avec Échap que si le focus était resté dans la page.
  const shelfBox = qs('.v8-shelf.v8-open');
  if (shelfBox && !qs('.v8-sheet.v8-open') && !shelfBox.contains(document.activeElement)) { window.CharlyV8?.closeShelf(); return; }
  if (profileMenu && !profileMenu.hidden) { closePopovers(); profileBtn.focus(); return; }
  if (document.body.classList.contains('cu-nav-open')) { setNav(false); return; }
  closePopovers();
});

/* ---------- Barre latérale ---------- */
const sidebar = $('cuSidebar'), personal = $('cuPersonalNav');
function placePersonal() {
  const year = qs('.cr-side-entry');
  if (year && personal && !year.dataset.cuDone) {
    year.dataset.cuDone = '1'; year.innerHTML = `${icon('year')}<span>Mon année</span>`;
    personal.querySelector('.cu-nav-label').after(year);
  }
}
placePersonal(); setTimeout(placePersonal, 300);
$('cuToolsNav')?.addEventListener('click', () => { setNav(false); $('chTrigger')?.click(); });
// En mode Catalogue (v8.1), l'administrateur voit la bibliothèque comme un lecteur : les outils sont dans la Gestion.
function syncAdminNav() { if ($('cuToolsNav')) $('cuToolsNav').hidden = !isAdmin() || !$('chTrigger') || document.body.classList.contains('v81-catalog'); }
new MutationObserver(() => { syncAdminNav(); syncTabbar(); }).observe(document.body, {attributes: true, attributeFilter: ['class']});

// Tiroir mobile
const menuBtn = $('cuMenuBtn'), sideScrim = $('cuSidebarScrim');
function setNav(open) {
  document.body.classList.toggle('cu-nav-open', open);
  if (sideScrim) sideScrim.hidden = !open || !matchMedia('(max-width:900px)').matches;
  menuBtn?.setAttribute('aria-expanded', String(open));
  if (open) qs('.v3-nav.active', sidebar)?.focus();
}
menuBtn?.addEventListener('click', () => setNav(!document.body.classList.contains('cu-nav-open')));
sideScrim?.addEventListener('click', () => setNav(false));
sidebar?.addEventListener('click', e => { if (e.target.closest('.v3-nav, .v6-actions button, .v61-shelf-item, .cw-link')) setNav(false); });

// Titre de l'onglet du navigateur = vue courante
const pageTitle = $('v3PageTitle');
if (pageTitle) new MutationObserver(() => { document.title = `${pageTitle.textContent} — Charly`; }).observe(pageTitle, {childList: true, characterData: true, subtree: true});

// Bouton Filtres : signale les filtres actifs
const filtersBtn = $('v3FiltersToggle');
if (filtersBtn) new MutationObserver(() => filtersBtn.classList.toggle('cu-has-count', /·\s*\d/.test(filtersBtn.textContent))).observe(filtersBtn, {childList: true, characterData: true, subtree: true});

/* ---------- Cartes ---------- */
const library = $('library');
function closeCardMenu(menu) { if (!menu || menu.hidden) return; menu.hidden = true; const card = menu.closest('.book'); card?.classList.remove('cu-menu-open'); card?.querySelector('.cu-card-menu-btn')?.setAttribute('aria-expanded', 'false'); }
function decorateCard(card) {
  if (card.dataset.cuDone) return; card.dataset.cuDone = '1';
  const cover = qs('.cover', card); const body = qs('.book-body', card); if (!cover || !body) return;
  const title = qs('.title', card)?.textContent.trim() || 'cet ouvrage';
  const noCover = qs('.no-cover', cover); if (noCover) noCover.dataset.title = title;
  // Fichier de couverture absent du disque : afficher la couverture de remplacement plutôt qu'une image cassée.
  const img = qs(':scope > img', cover);
  const broken = () => { if (!img.isConnected) return; const fb = document.createElement('div'); fb.className = 'no-cover'; fb.textContent = 'Sans couverture'; fb.dataset.title = title; img.replaceWith(fb); };
  if (img) { if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) broken(); else img.addEventListener('error', broken, {once: true}); }
  // La couverture s'ouvre à la souris ; au clavier et pour les lecteurs d'écran, le titre
  // (bouton) ouvre la fiche. Pas de rôle « bouton » ici : la couverture contient d'autres
  // boutons (envie, actions), ce que WCAG 4.1.2 interdit.
  // Envie (v8.0) : le cœur devient le marque-page accroché à la couverture.
  const wish = qs('.v8-card-actions .v8-wish', card);
  if (wish) { wish.classList.add('cu-ribbon'); cover.append(wish); }
  // Série regroupée : une ligne discrète sous l'auteur
  const badge = qs('.series-stack-badge', card);
  if (badge) {
    const name = badge.textContent.replace(/^📚\s*/, '').replace(/\s*·\s*Série regroupée$/, '');
    const tag = document.createElement('span'); tag.className = 'cu-series-tag';
    tag.innerHTML = `${icon('series')}<span></span>`; tag.lastChild.textContent = name; tag.title = badge.title;
    qs('.author', body)?.after(tag);
  }
  const vol = qs('.charly-card-volume-label', card); if (vol) vol.textContent = vol.textContent.replace(/\s*·\s*parcourir la série$/, '').replace(/^Tome \?$/, 'Parcourir les tomes');
  // Actions de gestion regroupées dans un menu ⋯
  const coverBtns = qsa(':scope > .cover-upload-btn', cover);
  const adminRow = qs('.admin-row', body);
  if (coverBtns.length || adminRow) {
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'cu-card-menu-btn';
    btn.setAttribute('aria-label', `Actions pour ${title}`); btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false'); btn.innerHTML = icon('dots');
    const menu = document.createElement('div'); menu.className = 'cu-card-menu'; menu.hidden = true; menu.setAttribute('role', 'menu');
    if (adminRow) menu.append(adminRow);
    if (coverBtns.length) { if (adminRow) menu.append(document.createElement('hr')); coverBtns.forEach(b => menu.append(b)); }
    const danger = qs('.admin-row .danger, .admin-row button:last-child', menu); if (danger && /Masquer|Réafficher/.test(danger.textContent)) { menu.append(document.createElement('hr')); menu.append(danger); }
    menu.addEventListener('click', e => { if (e.target.closest('button')) setTimeout(() => closeCardMenu(menu), 0); e.stopPropagation(); });
    btn.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      if (!menu.hidden) return closeCardMenu(menu);
      closePopovers(menu); menu.hidden = false; card.classList.add('cu-menu-open'); btn.setAttribute('aria-expanded', 'true');
      // Ouvre vers le haut si la carte est en bas de l'écran
      const r = cover.getBoundingClientRect(); menu.style.top = ''; menu.style.bottom = '';
      if (r.bottom + 260 > innerHeight) { menu.style.top = 'auto'; menu.style.bottom = `calc(100% - ${cover.offsetHeight - 40}px)`; }
      else menu.style.top = `${cover.offsetHeight - 2}px`;
      qs('button', menu)?.focus();
    });
    cover.append(btn); card.append(menu);
  }
}
function decorateAll() { if (library) qsa(':scope > .book', library).forEach(decorateCard); }
if (library) new MutationObserver(decorateAll).observe(library, {childList: true});
decorateAll();

/* ---------- Fiche du livre : voile, focus ---------- */
const panel = $('suggestPanel'), panelScrim = $('cuPanelScrim');
let lastFocus = null;
if (panel) new MutationObserver(() => {
  const open = panel.classList.contains('open');
  if (panelScrim) panelScrim.hidden = !open;
  document.documentElement.style.overflow = open ? 'hidden' : '';
  if (open && !panel.contains(document.activeElement)) { lastFocus = document.activeElement; setTimeout(() => $('closeSuggest')?.focus({preventScroll: true}), 60); }
  if (!open && lastFocus?.isConnected) { lastFocus.focus({preventScroll: true}); lastFocus = null; }
}).observe(panel, {attributes: true, attributeFilter: ['class']});
panelScrim?.addEventListener('click', () => $('closeSuggest')?.click());

// Étagère séries / auteurs : fermeture au clic extérieur et Échap
const shelf = $('v61Shelf');
document.addEventListener('click', e => { if (shelf && !shelf.hidden && !shelf.contains(e.target) && !e.target.closest('#v6Series, #v61Authors, .cu-palette, .cu-tabbar')) shelf.hidden = true; });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && shelf && !shelf.hidden) shelf.hidden = true; });

/* ---------- Barre d'onglets mobile ---------- */
const tabbar = document.createElement('nav'); tabbar.className = 'cu-tabbar'; tabbar.setAttribute('aria-label', 'Navigation rapide');
const TABS = [
  {key: 'accueil', label: 'Accueil', ico: 'home', run: () => qs('.v3-nav[data-view="accueil"]')?.click()},
  {key: 'livre', label: 'Livres', ico: 'book', run: () => qs('.v3-nav[data-view="livre"]')?.click()},
  {key: 'bd', label: 'BD', ico: 'bd', run: () => qs('.v3-nav[data-view="bd"]')?.click()},
  {key: 'lectures', label: 'Mes lectures', ico: 'notebook', run: () => $('v8NavReadings')?.click()},
  {key: 'year', label: 'Mon année', ico: 'year', run: () => qs('.cr-side-entry')?.click()}
]
function syncTabbar() {
  const view = qs('.v3-nav.active')?.dataset.view;
  tabbar.replaceChildren();
  for (const t of TABS) {
    const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `${icon(t.ico)}<span>${t.label}</span>`;
    b.classList.toggle('active', t.key === view); if (t.key === view) b.setAttribute('aria-current', 'page');
    b.onclick = t.run; tabbar.append(b);
  }
}
document.body.append(tabbar); syncTabbar();
if (sidebar) new MutationObserver(syncTabbar).observe(sidebar, {attributes: true, attributeFilter: ['class'], subtree: true});

/* ---------- Palette de commandes ---------- */
const pal = document.createElement('dialog'); pal.className = 'cu-palette'; pal.setAttribute('aria-label', 'Palette de commandes');
pal.innerHTML = `<div class="cu-palette-search">${icon('search')}<input type="text" id="cuPaletteInput" placeholder="Aller à, chercher un livre, changer de lecteur…" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="cuPaletteList" aria-autocomplete="list"></div><div class="cu-palette-list" id="cuPaletteList" role="listbox"></div><div class="cu-palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> choisir</span><span><kbd>Entrée</kbd> ouvrir</span><span><kbd>Échap</kbd> fermer</span></div>`;
document.body.append(pal);
const palInput = qs('#cuPaletteInput', pal), palList = qs('#cuPaletteList', pal);
let palItems = [], palIndex = 0, palBooks = [], palSerial = 0, palTimer = 0;
const visible = el => el && !el.hidden && el.offsetParent !== null || (el && el.closest('.v3-sidebar') && !el.hidden && getComputedStyle(el).display !== 'none');
function commands() {
  const list = [];
  const add = (group, label, ico, run, hint = '') => list.push({group, label, ico, run, hint});
  qsa('.v3-sidebar .v3-nav[data-view]').filter(visible).forEach(b => add('Aller à', b.textContent.trim(), b.querySelector('use')?.getAttribute('href')?.slice(3) || 'book', () => b.click()));
  const year = qs('.cr-side-entry'); if (year) add('Aller à', 'Mon année', 'year', () => year.click());
  if ($('v8NavReadings')) add('Aller à', 'Mes lectures', 'notebook', () => $('v8NavReadings').click());
  const sw = qs('#v81Switch'); if (sw && !sw.hidden) { const g = qs('button[data-mode="gestion"]', sw); if (g) add('Gestion', 'Ouvrir l\u2019espace Gestion', 'tools', () => g.click()); }
  add('Aller à', 'Films & séries', 'film', () => { location.href = '/videos.html'; });
  const disco = [['v6Surprise', 'Une lecture au hasard', 'dice'], ['v6Series', 'Toutes les séries', 'series'], ['v61Authors', 'Tous les auteurs', 'pen'], ['v6Recommended', 'Séries recommandées', 'star']];
  disco.forEach(([id, label, ico]) => { if ($(id)) add('Explorer', label, ico, () => $(id).click()); });
  qsa('#profiles .profile').forEach(b => { const n = b.dataset.profile || b.textContent.trim(); if (n !== profile()) add('Changer de lecteur', n, 'reader', () => b.click(), 'Lecteur'); });
  [['clair', 'Ambiance claire', 'sun'], ['sombre', 'Ambiance sombre', 'moon'], ['sepia', 'Ambiance sépia', 'book']].forEach(([v, l, i]) => { if ((document.documentElement.dataset.charlytheme || 'clair') !== v) add('Affichage', l, i, () => setTheme(v)); });
  if (isAdmin() && !document.body.classList.contains('v81-catalog')) {
    if ($('chTrigger')) add('Gestion', 'Outils de la bibliothèque', 'tools', () => $('chTrigger').click());
    qsa('#adminActions button').filter(b => !b.hidden).forEach(b => add('Gestion', b.textContent.replace(/^[^\p{L}]+/u, '').trim(), 'tools', () => b.click()));
  }
  return list;
}
function drawPalette() {
  const q = norm(palInput.value.trim());
  const cmds = commands().filter(c => !q || norm(c.label + ' ' + c.group).includes(q));
  palItems = [];
  if (q) palItems.push({group: 'Catalogue', label: `Rechercher « ${palInput.value.trim()} »`, ico: 'search', run: () => { const s = $('search'); s.value = palInput.value.trim(); s.dispatchEvent(new Event('input', {bubbles: true})); window.charlyNav?.jump(); }});
  palBooks.forEach(b => palItems.push({group: 'Livres et BD', label: b.title, hint: b.author, cover: b.coverUrl || '', run: () => window.charlyNav?.openBook ? window.charlyNav.openBook(b) : null}));
  palItems.push(...cmds.slice(0, q ? 12 : 40));
  palIndex = Math.min(palIndex, Math.max(0, palItems.length - 1));
  palList.replaceChildren();
  if (!palItems.length) { palList.innerHTML = '<div class="cu-palette-empty">Aucune commande. Essaie un titre, un auteur ou « séries ».</div>'; return; }
  let group = '';
  palItems.forEach((it, i) => {
    if (it.group !== group) { group = it.group; const g = document.createElement('div'); g.className = 'cu-palette-group'; g.textContent = group; palList.append(g); }
    const b = document.createElement('button'); b.type = 'button'; b.className = 'cu-palette-item'; b.id = 'cuPal' + i; b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', String(i === palIndex));
    const lead = it.cover !== undefined ? (it.cover ? `<img src="${esc(it.cover)}" alt="">` : '<span class="cu-pal-nocover"></span>') : icon(it.ico);
    b.innerHTML = `${lead}<span></span>${it.hint ? '<small></small>' : ''}`;
    b.children[1].textContent = it.label; if (it.hint) b.lastChild.textContent = it.hint;
    b.onclick = () => runPal(i); b.onmousemove = () => { if (palIndex !== i) { palIndex = i; markPal(); } };
    palList.append(b);
  });
  palInput.setAttribute('aria-activedescendant', 'cuPal' + palIndex);
}
function markPal() { qsa('.cu-palette-item', palList).forEach((b, i) => b.setAttribute('aria-selected', String(i === palIndex))); qs(`#cuPal${palIndex}`, palList)?.scrollIntoView({block: 'nearest'}); palInput.setAttribute('aria-activedescendant', 'cuPal' + palIndex); }
function runPal(i) { const it = palItems[i]; if (!it) return; pal.close(); setNav(false); setTimeout(() => it.run(), 0); }
function searchBooks() {
  const q = palInput.value.trim(); const serial = ++palSerial;
  if (q.length < 2) { palBooks = []; drawPalette(); return; }
  const params = new URLSearchParams({q, profile: profile(), limit: '6', sort: 'title'});
  fetch('/api/books?' + params).then(r => r.ok ? r.json() : {items: []}).then(d => { if (serial !== palSerial || !pal.open) return; palBooks = (d.items || []).slice(0, 6); drawPalette(); }).catch(() => {});
}
palInput.addEventListener('input', () => { palIndex = 0; drawPalette(); clearTimeout(palTimer); palTimer = setTimeout(searchBooks, 160); });
palInput.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); palIndex = (palIndex + 1) % Math.max(1, palItems.length); markPal(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); palIndex = (palIndex - 1 + palItems.length) % Math.max(1, palItems.length); markPal(); }
  else if (e.key === 'Enter') { e.preventDefault(); runPal(palIndex); }
});
pal.addEventListener('click', e => { if (e.target === pal) pal.close(); });
function openPalette() {
  if (pal.open) return;
  if (document.querySelector('dialog[open]:not(.cu-palette), .v8-sheet.v8-open, .v8-shelf.v8-open, .v81-gestion.v81-open')) return;
  closePopovers(); palInput.value = ''; palBooks = []; palIndex = 0; drawPalette(); pal.showModal(); palInput.focus();
}
$('cuPaletteHint')?.addEventListener('click', e => { e.preventDefault(); openPalette(); });
if (navigator.platform && /Mac|iPhone|iPad/.test(navigator.platform)) { const k = qs('#cuPaletteHint kbd'); if (k) k.textContent = '⌘'; }


/* ---------- Harmonisation des modules (tableau de bord, carnet, fiche) ---------- */
// Les pictogrammes emoji des titres laissent la place à la typographie et aux icônes de la coque.
const LEAD_EMOJI = /^[\s\p{Extended_Pictographic}\u200d\uFE0F\u2600-\u27BF←→✦✧✓]+/u;
function stripLead(el) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const first = walker.nextNode(); if (!first) return;
  const v = first.nodeValue; const nv = v.replace(LEAD_EMOJI, '');
  if (nv !== v && nv.trim()) first.nodeValue = nv;
}
const CR_ICONS = [[/année/i, 'year'], [/recommand/i, 'spark'], [/crois/i, 'people'], [/famil/i, 'home'], [/débat/i, 'chat']];
function tidyModules(root = document) {
  qsa('.cr-tabs > button:not([data-cu-done])', root).forEach(b => {
    b.dataset.cuDone = '1'; stripLead(b);
    const hit = CR_ICONS.find(([re]) => re.test(b.textContent)); if (hit) b.insertAdjacentHTML('afterbegin', icon(hit[1]));
  });
  qsa('.cr-section-title, .cr-hero > h3, .cr-banner > h2, .suggest-section-title, .cf-tabs > button, .cf-head h2, #charlyTools > nav > button, .v61-shelf-heading > button, .v81-switch > button, .v81-head > h2', root).forEach(el => { if (el.dataset.cuText !== el.textContent) { stripLead(el); el.dataset.cuText = el.textContent; } });
  const yl = qs('.cr-year-label'); if (yl && yl.textContent === yl.textContent.toLocaleUpperCase('fr') && /\p{L}/u.test(yl.textContent)) yl.textContent = yl.textContent.charAt(0) + yl.textContent.slice(1).toLocaleLowerCase('fr');
  const close = qs('#cr-close'); if (close && /←/.test(close.textContent)) close.textContent = 'Retour au catalogue';
  const who = qs('#cr-active-profile'); if (who && /👤/.test(who.textContent)) who.textContent = who.textContent.replace(/👤\s*/, '').replace(/\s*▾$/, '');
}
let tidyQueued = false;
const tidyObs = new MutationObserver(() => { if (tidyQueued) return; tidyQueued = true; requestAnimationFrame(() => { tidyQueued = false; tidyModules(); }); });
for (const sel of ['.cr-dialog', '.cf-dialog', '#suggestBody', '#charlyTools', '#v61Shelf', '#cuSidebar']) { const el = qs(sel); if (el) tidyObs.observe(el, {childList: true, subtree: true}); }
tidyObs.observe(document.body, {childList: true});
tidyModules();

// Couverture absente du disque dans les autres écrans (accueil, fiche, Mes lectures, Mon année) :
// on masque l'image cassée, le fond de la vignette reste visible.
document.addEventListener('error', e => { const t = e.target; if (t && t.tagName === 'IMG' && !t.closest('#library')) t.dataset.cuBroken = '1'; }, true);

window.CharlyUI = {toast, openPalette, setTheme};
})();
