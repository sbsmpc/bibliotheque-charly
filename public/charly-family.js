/* Charly v7.4 — Carnet de lecture famille.
   v8.0 : le carnet personnel est remplacé par « Mes lectures » (charly-v8.js).
   Ce fichier ne garde que le suivi de la famille, réservé aux administrateurs. */
(() => {
'use strict';
const $ = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const profile = () => (window.CharlyAuth?.key || '');
const J = { 'Content-Type': 'application/json' };
const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status); return r.json(); };
const post = async (u, b) => { const r = await fetch(u, { method: 'POST', headers: J, body: JSON.stringify({ profile: profile(), ...b }) }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status); return r.json(); };
const APPR = { adore: '😍', bien: '👍', moyen: '😐', pas_aime: '👎' };
const stars = (n, appr) => appr ? APPR[appr] || '' : (n ? '★'.repeat(n) : '');
const frDate = s => s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '';
let isAdmin = false, tab = 'enCours', data = null;

fetch('/api/config').then(r => r.json()).then(c => { isAdmin = (c.adminProfiles || []).includes(profile()); }).catch(() => {});

window.CharlyFamily = { openFamily: () => openFamily() };

// --- Fenêtre ---
const dlg = $('dialog', 'cf-dialog');
dlg.innerHTML = `<style>
.cf-dialog{border:0;border-radius:18px;padding:0;width:min(640px,94vw);max-height:90vh;background:var(--surface,#fff);color:var(--text,#222);box-shadow:0 20px 60px #0006}
.cf-dialog::backdrop{background:#0008}.cf-box{display:flex;flex-direction:column;max-height:90vh}
.cf-head{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-bottom:1px solid #8883}
.cf-head h2{margin:0;font-size:1.15rem}.cf-tabs{display:flex;gap:6px;padding:10px 14px;flex-wrap:wrap;border-bottom:1px solid #8883}
.cf-tabs button,.cf-btn{border:1px solid #8886;background:transparent;color:inherit;border-radius:999px;padding:6px 12px;cursor:pointer;font:inherit;font-size:.9rem}
.cf-tabs button[aria-pressed=true]{background:var(--accent,#3b6ef5);color:#fff;border-color:transparent}
.cf-list{overflow:auto;padding:10px 14px 18px;display:grid;gap:10px}.cf-item{display:grid;grid-template-columns:54px 1fr;gap:12px;padding:10px;border:1px solid #8883;border-radius:12px}
.cf-item img{width:54px;height:78px;object-fit:cover;border-radius:6px;background:#8883}.cf-item h3{margin:0;font-size:1rem}.cf-item small{opacity:.7}
.cf-row{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;align-items:center}.cf-star{background:none;border:0;cursor:pointer;font-size:1.2rem;color:#e0a100;padding:0 1px}
.cf-note{width:100%;box-sizing:border-box;border:1px solid #8886;border-radius:8px;padding:6px 8px;font:inherit;background:transparent;color:inherit;margin-top:6px}
.cf-empty{text-align:center;opacity:.7;padding:26px 8px}.cf-fab{position:fixed;right:16px;bottom:16px;z-index:50;border-radius:999px;padding:12px 18px;border:0;background:var(--accent,#3b6ef5);color:#fff;font:inherit;font-weight:600;box-shadow:0 6px 20px #0004;cursor:pointer}
.cf-card{padding:12px;border:1px solid #8883;border-radius:12px}.cf-card h3{margin:0 0 6px}.cf-kpi{display:flex;gap:14px;flex-wrap:wrap;margin:6px 0}.cf-kpi b{font-size:1.3rem;display:block}
</style><div class="cf-box"><div class="cf-head"><h2 id="cfTitle"></h2><button class="cf-btn" id="cfClose">Fermer</button></div><div class="cf-tabs" id="cfTabs"></div><div class="cf-list" id="cfList"></div></div>`;
document.body.append(dlg);
dlg.querySelector('#cfClose').onclick = () => dlg.close();
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
async function openFamily() { tab = 'famille'; await load(); if (!dlg.open) dlg.showModal(); }

async function load() {
  dlg.querySelector('#cfTitle').textContent = 'Suivi de la famille';
  try { data = await get(`/api/family/shelf?profile=${encodeURIComponent(profile())}`); } catch (e) { data = { aLire: [], enCours: [], lus: [] }; }
  draw();
}
function tabs() {
  const t = [['famille', '👨‍👩‍👧‍👦 Famille']];
  const box = dlg.querySelector('#cfTabs'); box.replaceChildren();
  for (const [k, label] of t) { const b = $('button', '', label); b.type = 'button'; b.setAttribute('aria-pressed', String(tab === k)); b.onclick = () => { tab = k; draw(); }; box.append(b); }
}
async function setStatus(id, status, extra) {
  await post('/api/family/shelf', { bookId: id, status, ...extra });
  await load();
}
async function rate(item, n) { await fetch('/api/rating', { method: 'POST', headers: J, body: JSON.stringify({ profile: profile(), bookId: item.id, read: 1, rating: n }) }); await load(); }

function card(item) {
  const el = $('div', 'cf-item'); const img = $('img'); img.loading = 'lazy'; img.alt = ''; img.src = `/cover/${encodeURIComponent(item.id)}`;
  const body = $('div'); body.append($('h3', '', item.title), $('small', '', [item.author, item.series && `${item.series} ${item.seriesIndex || ''}`.trim()].filter(Boolean).join(' · ')));
  const row = $('div', 'cf-row'); const btn = (txt, fn) => { const b = $('button', 'cf-btn', txt); b.type = 'button'; b.onclick = fn; row.append(b); };
  if (item.status === 'a_lire') { btn('▶ Je commence', () => setStatus(item.id, 'en_cours')); btn('Retirer', () => setStatus(item.id, null)); }
  if (item.status === 'en_cours') { btn('✓ Terminé', () => setStatus(item.id, 'lu')); btn('↩ Plus tard', () => setStatus(item.id, 'a_lire')); row.append($('small', '', `Commencé le ${frDate(item.startedAt)}`)); }
  if (item.status === 'lu') {
    for (let n = 1; n <= 5; n++) { const s = $('button', 'cf-star', n <= item.rating ? '★' : '☆'); s.type = 'button'; s.setAttribute('aria-label', `${n} étoile${n > 1 ? 's' : ''}`); s.onclick = () => rate(item, n === item.rating ? 0 : n); row.append(s); }
    row.append($('small', '', item.finishedAt ? `Fini le ${frDate(item.finishedAt)}` : ''));
    const note = $('input', 'cf-note'); note.maxLength = 300; note.placeholder = 'Mon avis en une phrase…'; note.value = item.comment || '';
    note.onchange = () => post('/api/family/shelf', { bookId: item.id, status: 'lu', comment: note.value }).catch(() => {});
    body.append(row, note); el.append(img, body); return el;
  }
  body.append(row); el.append(img, body); return el;
}
function empty(msg) { return $('p', 'cf-empty', msg); }

async function draw() {
  tabs(); const list = dlg.querySelector('#cfList'); list.replaceChildren();
  if (tab === 'tips') {
    try {
      const { tips } = await get(`/api/family/tips?profile=${encodeURIComponent(profile())}`);
      if (!tips.length) return list.append(empty('Pas encore de suggestion : note des livres (4★ et plus) dans la famille pour en voir ici.'));
      for (const t of tips) {
        const el = card({ ...t, status: 'tip' }); const row = el.querySelector('.cf-row') || $('div', 'cf-row');
        row.append($('small', '', t.likedBy.map(l => `${l.profile} ${stars(l.rating, l.appreciation)}`).join(' · ')));
        const add = $('button', 'cf-btn', '♡ À lire'); add.type = 'button'; add.onclick = async () => { await post('/api/family/shelf', { bookId: t.id, status: 'a_lire' }); add.textContent = 'Ajouté ✓'; add.disabled = true; };
        row.append(add); el.lastChild.append(row); list.append(el);
      }
    } catch (e) { list.append(empty('Suggestions indisponibles.')); }
    return;
  }
  if (tab === 'mesConseils') {
    try {
      const { picks } = await get(`/api/family/picks?profile=${encodeURIComponent(profile())}`);
      if (!picks.length) return list.append(empty('Aucune recommandation personnalisée pour le moment.'));
      for (const p of picks) {
        const c = card({ ...p, status:'tip' });
        const details = $('div','cf-row');
        details.append($('small','',`💌 ${p.from} : ${p.message || 'Je pense que ce livre te plaira.'}`));
        details.append($('small','',p.status === 'lu' ? `✓ Lu ${stars(p.rating, p.appreciation)}` : p.status === 'en_cours' ? '📖 En cours' : p.status === 'a_lire' ? '♡ Dans ma pile' : 'Pas encore commencé'));
        if (!p.status) { const b = $('button','cf-btn','♡ Ajouter à ma pile'); b.onclick = async () => { await setStatus(p.id,'a_lire'); tab='mesConseils'; draw(); }; details.append(b); }
        c.lastChild.append(details); list.append(c);
      }
    } catch(e) { list.append(empty('Impossible de charger les recommandations.')); }
    return;
  }
  if (tab === 'famille') {
    try {
      const { members } = await get(`/api/family/dashboard?profile=${encodeURIComponent(profile())}`);
      if (!members.length) return list.append(empty('Aucun profil familial.'));
      for (const m of members) {
        const c = $('div','cf-card'); c.append($('h3','',m.profile));
        const k = $('div','cf-kpi');
        for (const [v,l] of [[m.lus,'lectures terminées partagées'],[m.guided?.length || 0,'lectures guidées']]) {
          const d=$('div'); d.append($('b','',v),$('small','',l)); k.append(d);
        }
        c.append(k);
        for (const g of m.guided || []) {
          const row=$('div','cf-row');
          const remove=$('button','cf-btn','Retirer');
          remove.onclick=async()=>{await post('/api/family/guided',{child:m.profile,bookId:g.id,year:g.year,remove:true});draw();};
          row.append($('span','',`${g.title} · ${g.year}`),remove);
          c.append(row);
        }
        const actions=$('div','cf-row');
        const history=$('button','cf-btn','📚 Historique et avis');
        history.onclick=()=>showHistory(m.profile);
        const recommend=$('button','cf-btn','💌 Recommander un livre');
        recommend.onclick=()=>showRecommendation(m.profile);
        actions.append(history,recommend);c.append(actions);list.append(c);
      }
    } catch(e) { list.append(empty('Vue famille indisponible : '+e.message)); }
    return;
  }
  const items = data[tab] || [];
  if (!items.length) return list.append(empty({ enCours: 'Rien en cours. Choisis un livre dans « À lire » et appuie sur « Je commence ».', aLire: 'Ta pile est vide. Utilise ♡ sur une fiche pour l’ajouter.', lus: 'Aucun livre terminé pour l’instant.' }[tab]));
  items.forEach(i => list.append(card(i)));
}
async function showHistory(child) {
  const list=dlg.querySelector('#cfList');list.replaceChildren();
  const back=$('button','cf-btn','← Retour à la famille');back.onclick=()=>{tab='famille';draw();};list.append(back,$('h3','',`Historique de ${child}`));
  try {
    const {items}=await get(`/api/family/history?profile=${encodeURIComponent(profile())}&child=${encodeURIComponent(child)}`);
    if (!items.length) return list.append(empty('Aucune lecture enregistrée.'));
    for (const i of items) {
      const c=$('div','cf-card');
      c.append($('strong','',i.title),$('div','',`${i.author || ''} · ${i.status === 'lu' ? '✓ Terminé' : i.status ? 'Lecture partagée' : 'Avis partagé'}${i.appreciation ? ' · '+stars(0, i.appreciation) : ''}`));
      if(i.startedAt) c.append($('small','',`Début : ${frDate(i.startedAt)}  `));
      if(i.finishedAt) c.append($('small','',`Fin : ${frDate(i.finishedAt)}`));
      if(i.comment) c.append($('p','',`« ${i.comment} »`));
      list.append(c);
    }
  } catch(e) {list.append(empty('Historique indisponible : '+e.message));}
}
async function showRecommendation(child) {
  const list=dlg.querySelector('#cfList');list.replaceChildren();
  const back=$('button','cf-btn','← Retour à la famille');back.onclick=()=>{tab='famille';draw();};
  list.append(back,$('h3','',`Recommandations pour ${child}`));
  const input=$('input','cf-note');input.placeholder='Chercher un titre, auteur ou série (2 caractères minimum)…';
  input.setAttribute('aria-label','Rechercher un livre');list.append(input);
  const results=$('div');list.append(results);
  let seq=0;
  input.oninput=async()=>{
    const token=++seq;results.replaceChildren();if(input.value.trim().length<2)return;
    try {
      const {books}=await get(`/api/family/search?profile=${encodeURIComponent(profile())}&child=${encodeURIComponent(child)}&q=${encodeURIComponent(input.value)}`);
      if(token!==seq)return;
      if(!books.length) return results.append(empty('Aucun ouvrage accessible à ce profil.'));
      for(const b of books){
        const c=$('div','cf-card');c.append($('strong','',b.title),$('div','',b.author || ''));
        const msg=$('input','cf-note');msg.placeholder='Pourquoi ce livre pourrait lui plaire ?';msg.maxLength=500;
        const send=$('button','cf-btn','💌 Conseiller ce livre');
        send.onclick=async()=>{try{await post('/api/family/picks',{child,bookId:b.id,message:msg.value});send.textContent='✓ Conseil enregistré';send.disabled=true;}catch(e){send.textContent='Erreur : '+e.message;}};
        const year=$('input','cf-note');
        year.type='number';year.min='1900';year.max='2200';year.value=new Date().getFullYear();
        year.setAttribute('aria-label','Année de guidage');
        const guided=$('button','cf-btn','Ajouter aux lectures guidées');
        guided.onclick=async()=>{
          try {await post('/api/family/guided',{child,bookId:b.id,year:Number(year.value),note:msg.value});guided.textContent='Lecture guidée enregistrée';}
          catch(error) {guided.textContent=error.message;}
        };
        c.append(msg,send,year,guided);results.append(c);
      }
    }catch(e){if(token===seq)results.append(empty(e.message));}
  };
  const existing=$('div');list.append($('h3','', 'Conseils déjà envoyés'),existing);
  try {
    const {picks}=await get(`/api/family/picks?profile=${encodeURIComponent(profile())}&child=${encodeURIComponent(child)}`);
    if(!picks.length) existing.append(empty('Aucun conseil pour le moment.'));
    for(const p of picks){
      const c=$('div','cf-card');c.append($('strong','',p.title),$('p','',p.message || 'Sans message'));
      const remove=$('button','cf-btn','Retirer ce conseil');remove.onclick=async()=>{await post('/api/family/picks',{child,bookId:p.id,remove:true});c.remove();};c.append(remove);existing.append(c);
    }
  }catch(e){existing.append(empty(e.message));}
}

})();
