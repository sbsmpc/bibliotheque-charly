/* Charly v8.0 — Fiche livre, suivi de lecture (Envie / En cours / Lu / Abandonné) et « Mes lectures ».
   Chargé avant le script principal : il ne crée son interface qu'au premier usage.
   Le script principal expose window.charlyHost (état, filtres, fonctions d'administration). */
(() => {
'use strict';

const STATUS = {
  envie:     { icon: '♡',  label: 'Envie',     long: 'Dans mes envies' },
  en_cours:  { icon: '📖', label: 'En cours',  long: 'En cours de lecture' },
  lu:        { icon: '✓',  label: 'Lu',        long: 'Lu' },
  abandonne: { icon: '⏸', label: 'Abandonné', long: 'Abandonné' }
};
const APPR = {
  adore:    { emoji: '😍', label: 'Coup de cœur' },
  bien:     { emoji: '👍', label: 'Bien aimé' },
  moyen:    { emoji: '😐', label: 'Moyen' },
  pas_aime: { emoji: '👎', label: 'Pas aimé' }
};
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

const host = () => window.charlyHost || {};
const profile = () => host().state?.profile || (window.CharlyAuth?.key || '');
const isAdmin = () => { try { return !!host().isAdmin?.(); } catch { return false; } };
const cache = new Map();   // bookId -> reading (statut courant du profil)
const books = new Map();   // bookId -> objet livre du catalogue (pour l'édition admin)

// ---------- utilitaires ----------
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
function btn(text, cls, onclick, attrs) { return el('button', cls, text, { type: 'button', onclick, ...(attrs || {}) }); }
async function api(url, body, method = 'POST') {
  const r = await fetch(url, body ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: profile(), ...body }) } : undefined);
  let data = {};
  try { data = await r.json(); } catch {}
  if (!r.ok || data.ok === false) throw new Error(data.error || `Erreur ${r.status}`);
  return data;
}
const q = (path, params) => path + '?' + new URLSearchParams({ profile: profile(), ...(params || {}) });
const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const todayIso = () => iso(new Date());
const yesterdayIso = () => { const d = new Date(); d.setDate(d.getDate() - 1); return iso(d); };
function frDate(v, withDay = true) {
  const s = String(v || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const [y, m, d] = s.split('-').map(Number);
  return (withDay ? d + ' ' : '') + MONTHS[m - 1] + ' ' + y;
}
function cover(item, cls) {
  const box = el('div', cls || 'v8-thumb');
  const url = item.coverUrl || (item.cover_path ? `/cover/${encodeURIComponent(item.id)}` : '');
  if (url) { const img = el('img', '', null, { src: url, alt: '', loading: 'lazy', decoding: 'async' }); img.onerror = () => { img.remove(); box.classList.add('v8-nocover'); box.textContent = '📘'; }; box.append(img); }
  else { box.classList.add('v8-nocover'); box.textContent = item.type === 'bd' ? '🎨' : '📘'; }
  return box;
}

// ---------- notifications discrètes (avec Annuler) ----------
let toastTimer = null;
function toast(message, undo) {
  let t = document.getElementById('v8Toast');
  if (!t) { t = el('div', 'v8-toast', null, { id: 'v8Toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
  t.replaceChildren(el('span', '', message));
  if (undo) t.append(btn('Annuler', 'v8-toast-undo', async () => { t.classList.remove('v8-show'); try { await undo(); } catch (e) { toast(e.message); } }));
  t.classList.add('v8-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('v8-show'), undo ? 6000 : 3200);
}

// ---------- écriture du suivi ----------
async function save(bookId, patch, opts = {}) {
  const before = cache.get(String(bookId));
  const { reading } = await api('/api/me/reading', { bookId, ...patch });
  cache.set(String(bookId), reading);
  syncCards(bookId, reading, before);
  window.dispatchEvent(new CustomEvent('charly:reading-changed', { detail: { bookId, reading, profile: profile() } }));
  if (opts.message) {
    // Annulation simple : seulement quand l'état précédent n'avait aucun historique de lecture.
    const canUndo = opts.undo !== false && (!before || !(before.reads || []).length) && !(reading.reads || []).length;
    toast(opts.message, canUndo ? () => save(bookId, { status: before?.status || null }) : null);
  }
  return reading;
}
const readingOf = book => cache.get(String(book.id)) || book.reading || { status: null, appreciation: null };

// ---------- cartes du catalogue ----------
function badgeText(r) {
  if (!r || !r.status) return '';
  const a = r.appreciation && APPR[r.appreciation] ? ' ' + APPR[r.appreciation].emoji : '';
  return STATUS[r.status].icon + ' ' + STATUS[r.status].label + a;
}
function fillCard(card, book) {
  fillParts({ badge: card.querySelector('.v8-badge'), wish: card.querySelector('.v8-wish'), main: card.querySelector('.v8-main') }, book);
}
function fillParts({ badge, wish, main }, book) {
  const r = readingOf(book);
  if (badge) { badge.textContent = badgeText(r); badge.dataset.status = r.status || ''; badge.hidden = !r.status; }
  if (wish) {
    const on = r.status === 'envie';
    wish.setAttribute('aria-pressed', String(on));
    wish.textContent = on ? '♥' : '♡';
    wish.title = on ? 'Retirer de mes envies' : 'Ajouter à mes envies';
    wish.hidden = r.status && r.status !== 'envie';
  }
  if (main) {
    main.dataset.status = r.status || '';
    main.textContent = r.status === 'lu' ? `✓ Lu${r.appreciation ? ' ' + APPR[r.appreciation].emoji : ''}`
      : r.status === 'en_cours' ? '📖 En cours · Terminé ?'
      : r.status === 'abandonne' ? '⏸ Abandonné' : '✓ Je l’ai lu';
    main.title = r.status ? 'Ouvrir mon suivi' : 'Indiquer que je l’ai lu';
  }
}
function syncCards(bookId, reading, before) {
  const id = String(bookId);
  document.querySelectorAll('[data-book-id]').forEach(card => {
    if (card.dataset.bookId !== id) return;
    const book = books.get(id) || { id };
    book.reading = reading;
    book.read = reading.status === 'lu' ? 1 : 0;
    book.rating = { adore: 5, bien: 3, moyen: 2, pas_aime: 1 }[reading.appreciation] || 0;
    fillCard(card, book);
  });
  // Filtre « À découvrir » : un livre qui devient lu sort de la liste, sans faire sauter la page.
  const h = host();
  if (reading.status === 'lu' && (!before || before.status !== 'lu') && h.els?.readFilter?.value === 'unread') {
    document.querySelectorAll('#library [data-book-id]').forEach(card => {
      if (card.dataset.bookId !== id) return;
      card.classList.add('v8-leaving');
      setTimeout(() => { card.remove(); h.removeBook?.(id); }, 380);
    });
  }
}
/* Appelé par createBookCard : badge sur la couverture + rangée d'actions, et ouverture de la fiche. */
function decorateCard(card, book, coverEl, row) {
  books.set(String(book.id), book);
  if (book.reading) cache.set(String(book.id), { ...(cache.get(String(book.id)) || {}), ...book.reading });
  const badge = el('span', 'v8-badge', null, { 'aria-hidden': 'true' });
  coverEl.append(badge);
  const wish = btn('♡', 'v8-wish', async e => {
    e.stopPropagation();
    const r = readingOf(book);
    try {
      if (r.status === 'envie') await save(book.id, { status: null }, { message: `Retiré de tes envies : ${book.title}` });
      else await save(book.id, { status: 'envie' }, { message: `♥ Ajouté à tes envies : ${book.title}` });
    } catch (err) { toast(err.message); }
  }, { 'aria-label': 'Envie' });
  const main = btn('', 'v8-main', e => { e.stopPropagation(); openBook(book, { finish: !readingOf(book).status || readingOf(book).status === 'en_cours' }); });
  row.replaceChildren(main, wish);
  row.classList.add('v8-card-actions');
  fillParts({ badge, wish, main }, book);   // la carte n'est pas encore assemblée à ce stade
}

// ---------- fiche livre ----------
let sheet = null, sheetStack = [], sheetPushed = false, current = null, lastFocus = null;
let ignorePop = 0;   // retours d'historique déclenchés par nous-mêmes (fermeture par bouton)
const goBack = () => { ignorePop++; history.back(); };
function buildSheet() {
  if (sheet) return sheet;
  const scrim = el('div', 'v8-scrim', null, { onclick: () => closeBook() });
  const box = el('aside', 'v8-sheet', null, { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'v8SheetTitle', tabindex: '-1' });
  const bar = el('div', 'v8-sheet-bar');
  const back = btn('‹ Retour', 'v8-ghost', () => { const prev = sheetStack.pop(); if (prev) renderBook(prev, {}, true); }, { id: 'v8SheetBack' });
  bar.append(back, el('span', 'v8-grow'), btn('✕', 'v8-close', () => closeBook(), { 'aria-label': 'Fermer la fiche' }));
  const body = el('div', 'v8-sheet-body', null, { id: 'v8SheetBody' });
  box.append(bar, body);
  document.body.append(scrim, box);
  box.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); closeBook(); }
    if (e.key === 'Tab') { // garder le focus dans la fiche
      const f = [...box.querySelectorAll('button:not([disabled]),input,textarea,select,a[href]')].filter(x => x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  sheet = { scrim, box, body, back };
  return sheet;
}
function openBook(bookOrId, opts = {}) {
  const book = typeof bookOrId === 'object' ? bookOrId : { id: String(bookOrId) };
  const s = buildSheet();
  if (!s.box.classList.contains('v8-open')) {
    lastFocus = document.activeElement;
    sheetStack = [];
    s.box.classList.add('v8-open'); s.scrim.classList.add('v8-open');
    document.documentElement.classList.add('v8-noscroll');
    // Le bouton Précédent du navigateur / de la tablette ferme la fiche.
    if (!sheetPushed) { history.pushState({ v8sheet: true }, '', location.href); sheetPushed = true; }
  } else if (current && String(current.id) !== String(book.id) && !opts.replace) sheetStack.push(current);
  renderBook(book, opts);
}
function closeBook(fromHistory) {
  if (!sheet || !sheet.box.classList.contains('v8-open')) return;
  sheet.box.classList.remove('v8-open'); sheet.scrim.classList.remove('v8-open');
  if (!document.querySelector('.v8-shelf.v8-open')) document.documentElement.classList.remove('v8-noscroll');
  current = null; sheetStack = [];
  if (sheetPushed && !fromHistory) { sheetPushed = false; goBack(); } else sheetPushed = false;
  try { lastFocus?.focus?.({ preventScroll: true }); } catch {}
}
// Échap ferme la fiche même si le focus a quitté le panneau (bouton redessiné, clic sur le fond…).
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented || !sheet?.box.classList.contains('v8-open')) return;
  if (document.querySelector('dialog[open]') || sheet.box.contains(document.activeElement)) return;
  closeBook();
});
window.addEventListener('popstate', () => {
  if (ignorePop) { ignorePop--; return; }
  if (sheetPushed && sheet?.box.classList.contains('v8-open')) { sheetPushed = false; closeBook(true); return; }
  if (shelfPushed && shelf?.box.classList.contains('v8-open')) { shelfPushed = false; closeShelf(true); }
});

async function renderBook(book, opts = {}, fromBack) {
  const s = buildSheet();
  current = book;
  s.back.hidden = !sheetStack.length;
  s.body.replaceChildren(el('div', 'v8-loading', 'Chargement de la fiche…'));
  s.box.scrollTop = 0; s.body.scrollTop = 0;
  let d;
  try { d = await api(q(`/api/books/${encodeURIComponent(book.id)}/detail`)); }
  catch (e) { s.body.replaceChildren(el('p', 'v8-error', 'Fiche indisponible : ' + e.message)); return; }
  if (current !== book) return;
  cache.set(String(book.id), d.reading);
  const b = d.book;
  const wrap = el('div', 'v8-sheet-content');

  // En-tête
  const hero = el('section', 'v8-hero');
  const heroText = el('div', 'v8-hero-text');
  heroText.append(el('h2', '', b.title, { id: 'v8SheetTitle' }));
  heroText.append(btn(b.author || 'Auteur inconnu', 'v8-link v8-author', () => { closeBook(); host().searchFor?.(b.author || ''); }, { title: `Tous les livres de ${b.author}` }));
  if (d.series) {
    const sr = el('div', 'v8-series-line');
    sr.append(el('span', '', '📚 '), btn(d.series.name, 'v8-link', () => { closeBook(); host().openSeriesPanel?.(d.series.name); }, { title: 'Voir toute la série' }));
    if (d.series.position >= 0) sr.append(el('span', 'v8-muted', ` · tome ${b.seriesIndex || d.series.position + 1} · ${d.series.position + 1}/${d.series.total}`));
    heroText.append(sr);
    if (d.series.read) heroText.append(el('div', 'v8-progress', null, { style: `--p:${Math.round(d.series.read / d.series.total * 100)}%`, title: `${d.series.read} lu(s) sur ${d.series.total}` }), el('small', 'v8-muted', `${d.series.read} lu${d.series.read > 1 ? 's' : ''} sur ${d.series.total}`));
  }
  const chips = el('div', 'v8-chips');
  const chip = (text, fn, title) => chips.append(fn ? btn(text, 'v8-chip v8-chip-link', () => { closeBook(); fn(); }, { title }) : el('span', 'v8-chip', text));
  chip(b.type === 'bd' ? '🎨 BD' : '📖 Livre');
  if (b.style && b.style !== 'autre') chip(host().genreLabel?.(b.style) || b.style, () => host().filterStyle?.(b.type, b.style), 'Voir ce genre');
  if (b.category) chip(host().ageLabel?.(b.category) || b.category, () => host().filterCategory?.(b.category), 'Voir cet âge');
  (b.formats || []).forEach(f => chip(String(f).toUpperCase()));
  if (b.addedAt && !Number.isNaN(Date.parse(b.addedAt))) chip('Ajouté le ' + new Date(b.addedAt).toLocaleDateString('fr-FR'));
  heroText.append(chips);
  // (v9.1) Thèmes : étiquettes cliquables ; l'administrateur les modifie ici.
  const themesBox = el('div', 'v8-chips v8-themes', null, { role: 'group', 'aria-label': 'Thèmes' });
  heroText.append(themesBox);
  const drawThemes = list => {
    themesBox.replaceChildren();
    for (const t of list) themesBox.append(btn('🏷 ' + t, 'v8-chip v8-chip-link', () => { closeBook(); host().filterTheme?.(t); }, { title: 'Voir ce thème' }));
    if (isAdmin()) themesBox.append(btn(list.length ? '✎ Thèmes' : '＋ Ajouter un thème', 'v8-chip v8-chip-link', () => {
      const input = el('input', 'v8-input', null, { type: 'text', value: list.join(', '), 'aria-label': 'Thèmes, séparés par des virgules', placeholder: 'Dragons, Sorcellerie…' });
      const save = btn('Enregistrer', 'v8-btn', async () => {
        try { const r = await api('/api/admin/books/' + encodeURIComponent(b.id) + '/themes', { themes: input.value.split(',').map(x => x.trim()).filter(Boolean) }); drawThemes(r.themes); toast('✓ Thèmes enregistrés'); host().refreshThemes?.(); }
        catch (e) { toast(e.message); }
      });
      themesBox.replaceChildren(input, save, btn('Annuler', 'v8-btn', () => drawThemes(list)));
      input.focus();
    }));
  };
  api(q(`/api/books/${encodeURIComponent(b.id)}/themes`)).then(r => { if (current === book) drawThemes(r.themes || []); }).catch(() => {});
  hero.append(cover(b, 'v8-hero-cover'), heroText);
  wrap.append(hero);

  // Mon suivi
  const track = el('section', 'v8-track', null, { 'aria-label': 'Mon suivi de lecture' });
  wrap.append(track);
  const draw = (finishMode) => drawTrack(track, b, cache.get(String(b.id)), finishMode, draw);
  draw(!!opts.finish && (cache.get(String(b.id))?.status !== 'lu'));

  // Résumé
  const sum = el('section', 'v8-section');
  sum.append(el('h3', '', 'Résumé'));
  const p = el('p', 'v8-summary', b.summary || 'Recherche du résumé…');
  sum.append(p);
  wrap.append(sum);
  if (!b.summary) {
    fetch(q(`/api/books/${encodeURIComponent(b.id)}/summary`)).then(r => r.ok ? r.json() : null)
      .then(r => { if (p.isConnected) { p.textContent = r?.summary || 'Pas encore de résumé pour ce livre.'; p.classList.toggle('v8-muted', !r?.summary); } })
      .catch(() => { if (p.isConnected) { p.textContent = 'Résumé indisponible pour le moment.'; p.classList.add('v8-muted'); } });
  }

  // Tomes voisins
  if (d.series && (d.series.prev || d.series.next)) {
    const vol = el('section', 'v8-section v8-volumes');
    vol.append(el('h3', '', 'Dans la série'));
    const row = el('div', 'v8-volume-row');
    const go = (it, label) => { const x = btn('', 'v8-volume', () => openBook(it)); x.append(cover(it, 'v8-thumb v8-thumb-s'), el('span', '', label), el('strong', '', it.title)); return x; };
    if (d.series.prev) row.append(go(d.series.prev, '‹ Tome précédent'));
    if (d.series.next) row.append(go(d.series.next, 'Tome suivant ›'));
    vol.append(row);
    if (d.series.nextUnread && (!d.series.next || d.series.nextUnread.id !== d.series.next.id))
      vol.append(btn(`Prochain tome non lu : ${d.series.nextUnread.title}`, 'v8-link v8-small', () => openBook(d.series.nextUnread)));
    wrap.append(vol);
  }

  const sharing=el('section','v8-section');
  sharing.append(el('h3','','Partage avec la famille'));
  const fields={};
  for (const [key,text] of Object.entries({status:'Livre lu',rating:'Appréciation',comment:'Commentaire'})) {
    const control=el('input');
    control.type='checkbox';
    // Désactivé jusqu'au chargement des réglages enregistrés : sinon ce chargement écraserait
    // un choix déjà fait (et pourrait rétablir un partage que l'on vient de retirer).
    control.disabled=true;
    fields[key]=control;
    const label=el('label','',text+' ');
    label.append(control);
    sharing.append(label);
  }
  const saveShare=btn('Enregistrer le partage','v8-link',async()=>{
    try {
      await api('/api/me/shares/'+encodeURIComponent(b.id),Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.checked])),'PUT');
      toast('Partage enregistré.');
    } catch (error) { toast(error.message); }
  });
  saveShare.disabled=true;
  sharing.append(saveShare);
  wrap.append(sharing);
  api('/api/me/shares').then(({items})=>{
    const saved=items.find(item=>item.bookId===b.id);
    for (const [key,input] of Object.entries(fields)) { input.checked=Boolean(saved?.[key]); input.disabled=false; }
    saveShare.disabled=false;
  }).catch(()=>{ sharing.append(el('p','v8-muted','Réglages de partage indisponibles pour le moment : rouvrez la fiche pour réessayer.')); });
  // Avis de la famille
  if (d.family.length) {
    const fam = el('section', 'v8-section');
    fam.append(el('h3', '', 'Dans la famille'));
    const list = el('ul', 'v8-family');
    for (const f of d.family) {
      const li = el('li');
      li.append(el('strong','',f.profile));
      const notes=[f.status==='lu'?'l’a lu':'',f.appreciation?APPR[f.appreciation]?.label:''].filter(Boolean);
      if (notes.length) li.append(el('span','v8-muted',' · '+notes.join(' · ')));
      if (f.comment) li.append(el('q', '', f.comment));
      list.append(li);
    }
    fam.append(list);
    wrap.append(fam);
  }

  // Suggestions
  const sim = el('section', 'v8-section');
  sim.append(el('h3', '', 'Dans le même esprit'));
  const simRow = el('div', 'v8-similar', null, { role: 'list' });
  simRow.append(el('span', 'v8-muted', 'Recherche…'));
  sim.append(simRow);
  wrap.append(sim);
  fetch(q(`/api/books/${encodeURIComponent(b.id)}/recommendations`, { limit: 10 })).then(r => r.ok ? r.json() : { items: [] }).then(r => {
    if (!simRow.isConnected) return;
    simRow.replaceChildren();
    const items = (r.items || []).filter(x => !d.series || x.series !== d.series.name).slice(0, 10);
    if (!items.length) { sim.remove(); return; }
    for (const it of items) {
      const t = btn('', 'v8-sim', () => openBook(it), { role: 'listitem', title: it.title });
      t.append(cover(it, 'v8-thumb'), el('span', 'v8-sim-title', it.title), el('span', 'v8-muted v8-small', it.author || ''));
      if (it.reasons?.length) t.append(el('span', 'v8-reason', it.reasons[0]));
      simRow.append(t);
    }
  }).catch(() => sim.remove());

  // Administration
  if (isAdmin()) {
    const adm = el('section', 'v8-section v8-admin');
    const catalogBook = books.get(String(b.id));
    adm.append(el('h3', '', 'Administration'));
    const row = el('div', 'v8-row');
    if (catalogBook && host().openEdit) row.append(btn('✎ Modifier la fiche', 'v8-btn', () => { closeBook(); host().openEdit(catalogBook); }));
    row.append(el('span', 'v8-muted v8-small', `ISBN : ${b.isbn || 'absent'}${b.hidden ? ' · masqué' : ''}`));
    adm.append(row);
    wrap.append(adm);
  }

  s.body.replaceChildren(wrap);
  if (!fromBack) s.box.focus({ preventScroll: true });
  if (opts.finish) track.scrollIntoView({ block: 'nearest' });
}

function drawTrack(track, b, r, finishMode, redraw) {
  r = r || { status: null, reads: [] };
  track.replaceChildren(el('h3', '', 'Mon suivi'));
  const seg = el('div', 'v8-seg', null, { role: 'group', 'aria-label': 'Statut de lecture' });
  for (const [key, st] of Object.entries(STATUS)) {
    const on = r.status === key;
    seg.append(btn(`${st.icon} ${st.label}`, 'v8-seg-btn', async () => {
      try {
        if (on) {
          if ((r.reads || []).length && !confirm('Retirer ce livre de tes lectures ? Les dates de lecture seront effacées.')) return;
          await save(b.id, { status: null }, { message: `${b.title} retiré de ton suivi`, undo: !(r.reads || []).length });
          return redraw(false);
        }
        if (key === 'lu' && r.status !== 'lu') return redraw(true);   // demander la date d'abord
        await save(b.id, { status: key }, { message: { envie: '♥ Ajouté à tes envies', en_cours: '📖 Bonne lecture !', abandonne: '⏸ Marqué comme abandonné', lu: '✓ Marqué comme lu' }[key] });
        redraw(false);
        track.querySelector(`.v8-seg-btn[data-status="${key}"]`)?.focus();   // garder le focus dans la fiche
      } catch (e) { toast(e.message); }
    }, { 'aria-pressed': String(on), 'data-status': key }));
  }
  track.append(seg);

  if (finishMode) {
    const panel = el('div', 'v8-finish');
    panel.append(el('p', 'v8-strong', (r.reads || []).length ? 'Quand as-tu terminé cette relecture ?' : 'Quand l’as-tu terminé ?'));
    const row = el('div', 'v8-row');
    const done = async (finishedAt, label) => {
      try { await save(b.id, { status: 'lu', finishedAt, reread: r.status === 'lu' }, { message: `✓ Lu${label ? ' · ' + label : ''}`, undo: false }); redraw(false); }
      catch (e) { toast(e.message); }
    };
    row.append(btn('Aujourd’hui', 'v8-btn v8-primary', () => done(todayIso(), 'aujourd’hui')));
    row.append(btn('Hier', 'v8-btn', () => done(yesterdayIso(), 'hier')));
    const date = el('input', 'v8-date', null, { type: 'date', max: todayIso(), 'aria-label': 'Choisir la date de fin de lecture' });
    date.addEventListener('change', () => date.value && done(date.value, frDate(date.value)));
    row.append(date);
    row.append(btn('Je ne sais plus', 'v8-btn', () => done(null, 'date inconnue')));
    panel.append(row, btn('Annuler', 'v8-link v8-small', () => redraw(false)));
    track.append(panel);
    setTimeout(() => panel.querySelector('.v8-primary')?.focus(), 30);
    return;
  }

  if (r.status === 'en_cours' && r.startedAt) track.append(el('p', 'v8-muted v8-small', 'Commencé le ' + frDate(r.startedAt)));
  if (r.status === 'envie' && r.addedAt) track.append(el('p', 'v8-muted v8-small', 'Ajouté à tes envies le ' + frDate(r.addedAt)));

  // Dates de lecture (avec relectures)
  const reads = r.reads || [];
  if (reads.length) {
    const list = el('ul', 'v8-reads');
    reads.forEach((rd, i) => {
      const li = el('li');
      li.append(el('span', '', (reads.length > 1 ? `Lecture ${reads.length - i} · ` : 'Terminé ') + (rd.finishedAt ? 'le ' + frDate(rd.finishedAt) : '· date inconnue')));
      if (rd.approx) li.append(el('small', 'v8-muted v8-approx', 'date d’enregistrement dans Charly, à corriger si besoin', { title: 'Date reprise de la version 7 : le jour où le livre a été coché « Lu », pas forcément le jour de la lecture.' }));
      const edit = el('input', 'v8-date v8-date-s', null, { type: 'date', max: todayIso(), value: rd.finishedAt || '', 'aria-label': 'Modifier la date' });
      edit.addEventListener('change', async () => {
        try { const { reading } = await api('/api/me/reading/log', { id: rd.id, finishedAt: edit.value || null }); cache.set(String(b.id), reading); syncCards(b.id, reading); redraw(false); toast('Date enregistrée'); }
        catch (e) { toast(e.message); }
      });
      li.append(edit);
      if (reads.length > 1) li.append(btn('✕', 'v8-ghost v8-small', async () => {
        try { const { reading } = await api('/api/me/reading/log', { id: rd.id, remove: true }); cache.set(String(b.id), reading); syncCards(b.id, reading); redraw(false); }
        catch (e) { toast(e.message); }
      }, { 'aria-label': 'Supprimer cette lecture', title: 'Supprimer cette lecture' }));
      list.append(li);
    });
    track.append(list);
    if (r.status === 'lu') track.append(btn('↻ Je l’ai relu', 'v8-link v8-small', () => redraw(true)));
  }

  // Appréciation et avis
  if (r.status === 'lu' || r.status === 'abandonne' || reads.length) {
    track.append(el('p', 'v8-strong', 'Qu’en as-tu pensé ?'));
    const ap = el('div', 'v8-appr', null, { role: 'group', 'aria-label': 'Appréciation' });
    for (const [key, a] of Object.entries(APPR)) {
      const on = r.appreciation === key;
      const x = btn('', 'v8-appr-btn', async () => {
        try { await save(b.id, { appreciation: on ? null : key }); redraw(false); }
        catch (e) { toast(e.message); }
      }, { 'aria-pressed': String(on), title: a.label });
      x.append(el('span', 'v8-emoji', a.emoji), el('span', '', a.label));
      ap.append(x);
    }
    track.append(ap);
    const note = el('textarea', 'v8-note', null, { rows: '2', maxlength: '1000', placeholder: 'Mon avis en quelques mots (facultatif)…', 'aria-label': 'Mon avis' });
    note.value = r.comment || '';
    note.addEventListener('change', async () => { try { await save(b.id, { comment: note.value }); toast('Avis enregistré'); } catch (e) { toast(e.message); } });
    track.append(note);
  }
}

// ---------- Mes lectures ----------
let shelf = null, shelfPushed = false, shelfTab = 'enCours', shelfData = null, shelfFilter = { q: '', appr: '' };
const TABS = [
  ['envies', '♡ Envies'], ['enCours', '📖 En cours'], ['lus', '✓ Lus'], ['abandonnes', '⏸ Abandonnés'],
  ['conseils', '💌 Conseillés pour moi'], ['famille', '✨ Pépites de la famille']
];
function buildShelf() {
  if (shelf) return shelf;
  const box = el('section', 'v8-shelf', null, { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'v8ShelfTitle', tabindex: '-1' });
  const head = el('header', 'v8-shelf-head');
  const titles = el('div');
  titles.append(el('h2', '', 'Mes lectures', { id: 'v8ShelfTitle' }), el('small', 'v8-muted', '', { id: 'v8ShelfProfile' }));
  head.append(titles, el('span', 'v8-grow'));
  head.append(btn('👪 Suivi de la famille', 'v8-btn', () => { closeShelf(); window.CharlyAdmin?.open ? window.CharlyAdmin.open('family') : window.CharlyFamily?.openFamily?.(); }, { id: 'v8FamilyBtn', hidden: true }));
  head.append(btn('✕ Fermer', 'v8-btn', () => closeShelf()));
  const stats = el('div', 'v8-stats', null, { id: 'v8Stats' });
  const tabs = el('nav', 'v8-tabs', null, { role: 'tablist', 'aria-label': 'Mes lectures' });
  const tools = el('div', 'v8-shelf-tools', null, { id: 'v8ShelfTools' });
  const content = el('div', 'v8-shelf-content', null, { id: 'v8ShelfContent', role: 'tabpanel' });
  // (v9.0.0-rc.3) Transparence : un enfant sait ce que ses parents voient (Gestion › Suivi de la famille).
  const notice = el('p', 'v8-muted v8-family-notice', '👀 Tes parents voient les livres que tu lis : en cours, terminés et envies. Tes avis et tes commentaires restent à toi, sauf si tu choisis de les partager.', { id: 'v8FamilyNotice', hidden: window.CharlyAuth?.role !== 'child' });
  box.append(head, notice, stats, tabs, tools, content);
  box.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet?.box.classList.contains('v8-open')) closeShelf(); });
  document.body.append(box);
  shelf = { box, stats, tabs, tools, content };
  window.addEventListener('charly:reading-changed', () => { if (shelf.box.classList.contains('v8-open')) loadShelf(true); });
  return shelf;
}
function openShelf(tab) {
  const s = buildShelf();
  if (tab) shelfTab = tab;
  if (!s.box.classList.contains('v8-open')) {
    s.box.classList.add('v8-open');
    document.documentElement.classList.add('v8-noscroll');
    if (!shelfPushed) { history.pushState({ v8shelf: true }, '', location.pathname + location.search + '#lectures'); shelfPushed = true; }
  }
  document.getElementById('v8ShelfProfile').textContent = profile();
  document.getElementById('v8FamilyBtn').hidden = !(isAdmin() && (window.CharlyAdmin?.open || window.CharlyFamily?.openFamily));
  loadShelf();
  s.box.focus({ preventScroll: true });
}
function closeShelf(fromHistory) {
  if (!shelf || !shelf.box.classList.contains('v8-open')) return;
  shelf.box.classList.remove('v8-open');
  if (!sheet?.box.classList.contains('v8-open')) document.documentElement.classList.remove('v8-noscroll');
  if (shelfPushed && !fromHistory) { shelfPushed = false; goBack(); }
  else { shelfPushed = false; if (location.hash === '#lectures') history.replaceState(null, '', location.pathname + location.search); }
}
let shelfSeq = 0;
async function loadShelf(quiet) {
  const s = shelf, seq = ++shelfSeq;
  if (!quiet) s.content.replaceChildren(el('div', 'v8-loading', 'Chargement…'));
  try { shelfData = await api(q('/api/me/readings')); } catch (e) { s.content.replaceChildren(el('p', 'v8-error', e.message)); return; }
  if (seq !== shelfSeq) return;
  for (const k of ['envies', 'enCours', 'lus', 'abandonnes']) for (const it of shelfData[k]) cache.set(String(it.id), { ...(cache.get(String(it.id)) || {}), status: it.status, appreciation: it.appreciation, finishedAt: it.finishedAt });
  drawStats();
  drawShelf();
}
function drawStats() {
  const st = shelfData.stats, s = shelf.stats;
  s.replaceChildren();
  const kpi = (n, label, tab) => { const k = btn('', 'v8-kpi', tab ? () => { shelfTab = tab; drawShelf(); } : null, { disabled: !tab }); k.append(el('b', '', String(n)), el('span', '', label)); s.append(k); };
  kpi(st.thisYear, `lu${st.thisYear > 1 ? 's' : ''} en ${st.year}`, 'lus');
  kpi(shelfData.enCours.length, 'en cours', 'enCours');
  kpi(shelfData.envies.length, `envie${shelfData.envies.length > 1 ? 's' : ''}`, 'envies');
  kpi(st.loved, `coup${st.loved > 1 ? 's' : ''} de cœur`, 'lus');
  kpi(st.total, 'lectures au total', 'lus');
}
function drawShelf() {
  const s = shelf;
  s.tabs.replaceChildren();
  for (const [k, label] of TABS) {
    const n = Array.isArray(shelfData[k]) ? ` · ${shelfData[k].length}` : '';
    s.tabs.append(btn(label + n, 'v8-tab', () => { shelfTab = k; drawShelf(); }, { role: 'tab', 'aria-selected': String(shelfTab === k) }));
  }
  s.tools.replaceChildren();
  s.content.replaceChildren();
  if (shelfTab === 'conseils') return drawPicks();
  if (shelfTab === 'famille') return drawTips();
  let items = shelfData[shelfTab] || [];
  // Outils : recherche + filtre par appréciation pour les livres lus
  const search = el('input', 'v8-search', null, { type: 'search', placeholder: 'Filtrer par titre, auteur ou série…', value: shelfFilter.q, 'aria-label': 'Filtrer' });
  search.addEventListener('input', () => { shelfFilter.q = search.value; drawList(); });
  s.tools.append(search);
  if (shelfTab === 'lus') {
    const chips = el('div', 'v8-row');
    for (const [k, label] of [['', 'Tous'], ...Object.entries(APPR).map(([k, a]) => [k, a.emoji + ' ' + a.label]), ['none', 'Sans avis']]) {
      chips.append(btn(label, 'v8-chip v8-chip-link', () => { shelfFilter.appr = k; drawShelf(); }, { 'aria-pressed': String(shelfFilter.appr === k) }));
    }
    s.tools.append(chips);
  }
  const list = el('div');
  s.content.append(list);
  if (shelfTab === 'lus' && !shelfFilter.q && !shelfFilter.appr) s.content.prepend(drawYearChart());
  function drawList() {
    const needle = shelfFilter.q.trim().toLocaleLowerCase('fr');
    let rows = items.filter(i => !needle || [i.title, i.author, i.series].join(' ').toLocaleLowerCase('fr').includes(needle));
    if (shelfTab === 'lus' && shelfFilter.appr) rows = rows.filter(i => shelfFilter.appr === 'none' ? !i.appreciation : i.appreciation === shelfFilter.appr);
    list.replaceChildren();
    if (!rows.length) {
      list.append(el('p', 'v8-empty', items.length ? 'Aucun livre ne correspond.' : {
        envies: 'Pas encore d’envie. Touche ♡ sur une couverture pour garder un livre de côté.',
        enCours: 'Aucune lecture en cours. Ouvre une fiche et choisis « 📖 En cours ».',
        lus: 'Aucun livre lu pour l’instant.', abandonnes: 'Aucun livre abandonné.' }[shelfTab]));
      return;
    }
    if (shelfTab === 'lus') {
      const groups = new Map();
      for (const i of rows) { const y = i.finishedAt ? i.finishedAt.slice(0, 4) : 'inconnue'; if (!groups.has(y)) groups.set(y, []); groups.get(y).push(i); }
      const keys = [...groups.keys()].sort((a, b) => a === 'inconnue' ? 1 : b === 'inconnue' ? -1 : b.localeCompare(a));
      for (const y of keys) {
        const g = groups.get(y);
        const h = el('h3', 'v8-group', y === 'inconnue' ? `Date inconnue · ${g.length}` : `${y} · ${g.length}`);
        list.append(h);
        if (y === 'inconnue') list.append(el('p', 'v8-muted v8-small', 'Ajoute la date de fin directement sur chaque livre (même approximative) : elle alimente tes statistiques annuelles.'));
        const grid = el('div', 'v8-grid');
        g.forEach(i => grid.append(tile(i, y === 'inconnue')));
        list.append(grid);
      }
    } else {
      const grid = el('div', 'v8-grid');
      rows.forEach(i => grid.append(tile(i)));
      list.append(grid);
    }
  }
  drawList();
}
function drawYearChart() {
  const st = shelfData.stats;
  const box = el('section', 'v8-chart');
  const max = Math.max(1, ...st.perMonth);
  const bars = el('div', 'v8-bars', null, { role: 'img', 'aria-label': `Lectures terminées par mois en ${st.year}` });
  st.perMonth.forEach((n, i) => { const c = el('div', 'v8-bar'); c.append(el('span', 'v8-bar-n', n ? String(n) : ''), el('i', '', null, { style: `height:${Math.round(n / max * 100)}%` }), el('small', '', MONTHS[i].replace('.', ''))); bars.append(c); });
  const side = el('div', 'v8-chart-side');
  if (st.topStyles.length) { side.append(el('strong', '', 'Genres favoris')); const r = el('div', 'v8-row'); st.topStyles.forEach(x => r.append(el('span', 'v8-chip', `${x.name} · ${x.count}`))); side.append(r); }
  if (st.topAuthors.length) { side.append(el('strong', '', 'Auteurs les plus lus')); const r = el('div', 'v8-row'); st.topAuthors.forEach(x => r.append(el('span', 'v8-chip', `${x.name} · ${x.count}`))); side.append(r); }
  box.append(el('h3', '', `Mon année ${st.year}`), bars, side);
  if (st.undated) box.append(el('p', 'v8-muted v8-small', `${st.undated} lecture${st.undated > 1 ? 's' : ''} sans date ne ${st.undated > 1 ? 'sont' : 'est'} pas comptée${st.undated > 1 ? 's' : ''} dans les mois.`));
  return box;
}
function tile(i, undated) {
  const t = el('article', 'v8-tile');
  const open = btn('', 'v8-tile-open', () => openBook(i), { title: 'Ouvrir la fiche' });
  open.append(cover(i, 'v8-thumb'));
  const txt = el('div', 'v8-tile-text');
  txt.append(el('strong', '', i.title), el('span', 'v8-muted', i.author || ''));
  if (i.series) txt.append(el('span', 'v8-muted v8-small', `📚 ${i.series}${i.seriesIndex ? ' · ' + i.seriesIndex : ''}`));
  const meta = i.status === 'lu' ? [(i.appreciation ? APPR[i.appreciation].emoji + ' ' : '') + (i.finishedAt ? frDate(i.finishedAt) : ''), i.reads > 1 ? `lu ${i.reads} fois` : ''].filter(Boolean).join(' · ')
    : i.status === 'en_cours' ? (i.startedAt ? 'depuis le ' + frDate(i.startedAt) : '')
    : i.status === 'envie' ? (i.addedAt ? 'ajouté le ' + frDate(i.addedAt) : '') : '';
  if (meta) txt.append(el('span', 'v8-small', meta));
  if (i.comment) txt.append(el('q', 'v8-small', i.comment));
  open.append(txt);
  t.append(open);
  const actions = el('div', 'v8-tile-actions');
  if (i.status === 'envie') actions.append(btn('📖 Je commence', 'v8-btn v8-small', () => save(i.id, { status: 'en_cours' }, { message: '📖 Bonne lecture !' }).catch(e => toast(e.message))));
  if (i.status === 'en_cours') actions.append(btn('✓ Terminé', 'v8-btn v8-primary v8-small', () => openBook(i, { finish: true })));
  if (undated) {
    const d = el('input', 'v8-date v8-date-s', null, { type: 'date', max: todayIso(), 'aria-label': `Date de fin de lecture de ${i.title}` });
    d.addEventListener('change', () => d.value && save(i.id, { status: 'lu', finishedAt: d.value }).then(() => toast(`Daté : ${frDate(d.value)}`)).catch(e => toast(e.message)));
    actions.append(d);
  }
  if (actions.childNodes.length) t.append(actions);
  return t;
}
async function drawPicks() {
  const c = shelf.content;
  c.append(el('div', 'v8-loading', 'Chargement…'));
  try {
    const { picks } = await api(q('/api/family/picks'));
    c.replaceChildren();
    if (!picks.length) return c.append(el('p', 'v8-empty', 'Aucun livre conseillé pour le moment.'));
    const grid = el('div', 'v8-grid');
    for (const p of picks) {
      const t = tile({ ...p, status: null });
      t.querySelector('.v8-tile-text').append(el('span', 'v8-small', `💌 ${p.from} : ${p.message || 'Je pense que ce livre te plaira.'}`));
      grid.append(t);
    }
    c.append(grid);
  } catch (e) { c.replaceChildren(el('p', 'v8-error', e.message)); }
}
async function drawTips() {
  const c = shelf.content;
  c.append(el('div', 'v8-loading', 'Chargement…'));
  try {
    const { tips } = await api(q('/api/family/tips'));
    c.replaceChildren(el('p', 'v8-muted', 'Les coups de cœur des autres lecteurs de la maison que tu n’as pas encore lus.'));
    if (!tips.length) return c.append(el('p', 'v8-empty', 'Pas encore de pépite : elles apparaissent quand quelqu’un met 😍 à un livre.'));
    const grid = el('div', 'v8-grid');
    for (const t of tips) {
      const x = tile({ ...t, status: null });
      x.querySelector('.v8-tile-text').append(el('span', 'v8-small', t.likedBy.map(l => `${l.profile} ${APPR[l.appreciation]?.emoji || '😍'}`).join(' · ')));
      const add = btn('♡ Envie', 'v8-btn v8-small', async () => { try { await save(t.id, { status: 'envie' }, { message: '♥ Ajouté à tes envies' }); add.textContent = '♥ Ajouté'; add.disabled = true; } catch (e) { toast(e.message); } });
      const a = el('div', 'v8-tile-actions'); a.append(add); x.append(a);
      grid.append(x);
    }
    c.append(grid);
  } catch (e) { c.replaceChildren(el('p', 'v8-error', e.message)); }
}

// ---------- reprise des anciennes envies enregistrées dans le navigateur (v7) ----------
let importing = false;
async function importLocalWishes() {
  const who = window.CharlyAuth?.key;
  if (!who || importing) return;
  const key = 'charly-reading-list:' + who;
  const snapshot = localStorage.getItem(key);
  if (!snapshot) return;
  let list;
  try { list = JSON.parse(snapshot); } catch { return; }
  if (!Array.isArray(list) || !list.length) return;
  importing = true;
  try {
    if (!confirm('Importer votre ancienne liste de lecture dans ce compte ?')) return;
    const bookIds = [...new Set(list.filter(book=>book?.id!=null).map(book=>String(book.id)))];
    const response = await fetch('/api/me/import-legacy-list',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({key:who,bookIds})});
    if (response.ok && localStorage.getItem(key)===snapshot) localStorage.removeItem(key);
    else if (!response.ok) toast('Liste conservée : import indisponible.');
  } finally { importing = false; }
}

function onProfileChange() {
  cache.clear();
  closeBook(); closeShelf();
  importLocalWishes();
}

function boot() {
  // Accès à « Mes lectures » : barre latérale + bouton flottant.
  const nav = document.getElementById('v8NavReadings');
  if (nav) nav.addEventListener('click', () => openShelf());
  const fab = btn('📖 Mes lectures', 'cf-fab v8-fab', () => openShelf(), { id: 'v8Fab' });
  document.body.append(fab);
  if (location.hash === '#lectures') { history.replaceState(null, '', location.pathname + location.search); setTimeout(() => openShelf(), 300); }
  importLocalWishes();
  window.addEventListener('charly:profile-changed', onProfileChange);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

window.CharlyV8 = { openBook, closeBook, openShelf, closeShelf, decorateCard, save, onProfileChange, toast, STATUS, APPR };
})();
