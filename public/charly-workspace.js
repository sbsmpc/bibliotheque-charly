/* Charly Workspace: navigation rapide et pile de lecture locale par profil. */
(()=>{
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key=()=>`charly-reading-list:${localStorage.getItem('calibreProfile')||'Admin'}`;
// v8.0 : les envies sont enregistrées sur le serveur (charly-v8.js) ; plus de liste locale au navigateur.
const readQueue=()=>[];
const shelf=document.createElement('section');shelf.id='cwWorkspace';shelf.className='cw-workspace';
shelf.innerHTML=`<div class="cw-heading"><div><span class="cw-eyebrow">CHARLY · ESPACE LECTURE</span><h2>Choisir sa prochaine lecture</h2><p>Explorer, retrouver, organiser — sans perdre le fil.</p></div><div class="cw-shortcuts"><button type="button" id="cwFocus">⌕ Recherche <kbd>/</kbd></button><button type="button" id="cwTop">↑ Haut</button></div></div><div class="cw-tabs" role="group" aria-label="Espace de travail"><button data-cw="discover" class="cw-active">✦ Découvrir</button><button data-cw="queue">♡ Mes envies <span id="cwQueueCount" hidden>0</span></button><button data-cw="browse">▦ Explorer</button></div><div id="cwContent" class="cw-content" aria-live="polite"></div><div class="cw-status"><span id="cwCurrentProfile"></span><span id="cwScrollStatus"></span></div>`;
const sidebar=document.querySelector('.v3-sidebar');
const anchor=$('v3SearchHead')||document.querySelector('.v3-search-head');
if(sidebar)sidebar.insertBefore(shelf,sidebar.querySelector('.v3-side-bottom'));else if(anchor)anchor.before(shelf);else document.querySelector('main')?.prepend(shelf);

function placeReadingPanels(){
 const sidebar=document.querySelector('.v3-sidebar');const anchor=document.querySelector('.v3-search-head');
 const discovery=$('v6Discovery');if(!sidebar||!anchor||!discovery)return;
 // v8.3 : la barre latérale devient un tiroir sur mobile, les panneaux y restent.
 const bottom=sidebar.querySelector('.v3-side-bottom');sidebar.insertBefore(discovery,bottom);sidebar.insertBefore(shelf,bottom)
}
placeReadingPanels();window.addEventListener('resize',placeReadingPanels);

const content=$('cwContent');
let active='discover', discoverData=null, discoverProfile='', loading=false;
function profile(){return localStorage.getItem('calibreProfile')||'Admin'}
function setTab(t){active=t;shelf.querySelectorAll('[data-cw]').forEach(b=>{b.classList.toggle('cw-active',b.dataset.cw===t);b.setAttribute('aria-pressed',String(b.dataset.cw===t))});draw()}
function jumpToCatalog(){document.querySelector('.v3-search-head')?.scrollIntoView({behavior:'smooth',block:'start'})}
function applyFilter(field,value){const el=$(field);if(!el)return;el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));jumpToCatalog()}
function search(q){const el=$('search');if(!el)return;el.value=q;el.dispatchEvent(new Event('input',{bubbles:true}));jumpToCatalog()}
function drawQueue(){const c=$('cwQueueCount');if(c)c.hidden=true;}
function drawDiscover(){content.innerHTML=`<div class="cw-actions"><button data-action="unread">○ Non lus</button><button data-action="recent">✧ Nouveautés</button><button data-action="series">▤ Séries</button><button data-action="authors">✎ Auteurs</button><button data-action="surprise">⚄ Surprise</button></div><div class="cw-tip"><strong>Une bibliothèque à explorer, pas à faire défiler sans fin.</strong><span>Garde les livres qui te tentent avec ♡ : tu les retrouves dans « Mes lectures ». Utilise les raccourcis pour changer de perspective sans perdre tes filtres.</span></div>`;content.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>{switch(b.dataset.action){case'unread':if(window.charlyNav){const typed=document.body.classList.contains('reader-mode')?($('typeFilter')?.value||'livre'):'unread';window.charlyNav.setView(typed)}else applyFilter('readFilter','unread');break;case'recent':applyFilter('sortMode','added_desc');break;case'series':$('v6Series')?.click();break;case'authors':$('v61Authors')?.click();break;case'surprise':$('v6Surprise')?.click();break;}})}
function drawBrowse(){content.innerHTML=`<div class="cw-browse"><label>Type<select id="cwType"><option value="">Livres et BD</option><option value="livre">Livres</option><option value="bd">BD</option></select></label><label>Lecture<select id="cwRead"><option value="unread">Non lus</option><option value="">Tous</option><option value="read">Lus</option></select></label><label>Format<select id="cwFormat"><option value="">Tous</option><option value="mobi">MOBI</option><option value="epub">EPUB</option><option value="pdf">PDF</option><option value="autres">Autres</option></select></label><label>Affichage<select id="cwDensity"><option value="grid">Couvertures</option><option value="compact">Compact</option></select></label></div><div class="cw-actions"><button id="cwExploreSeries">Explorer toutes les séries</button><button id="cwExploreAuthors">Explorer tous les auteurs</button></div>`;for(const [a,b] of [['cwType','typeFilter'],['cwRead','readFilter'],['cwFormat','fileFormatFilter']]){$(a).value=$(b)?.value||'';$(a).onchange=()=>{if(b==='typeFilter'&&window.charlyNav){window.charlyNav.setType($(a).value);return}applyFilter(b,$(a).value)}}
if(document.body.classList.contains('reader-mode'))$('cwType').querySelector('option[value=""]')?.remove();$('cwDensity').value=localStorage.getItem('charly-density')||'grid';$('cwDensity').onchange=()=>{localStorage.setItem('charly-density',$('cwDensity').value);applyDensity()};$('cwExploreSeries').onclick=()=>$('v6Series')?.click();$('cwExploreAuthors').onclick=()=>$('v61Authors')?.click()}
function draw(){if(active==='queue')drawQueue();else if(active==='browse')drawBrowse();else drawDiscover()}
function applyDensity(){document.body.classList.toggle('cw-compact',localStorage.getItem('charly-density')==='compact')}
function addQueueButtons(){} // v8.0 : le cœur ♡ fait partie des cartes
let scheduled=false;const observer=new MutationObserver(()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;addQueueButtons()})});if($('library'))observer.observe($('library'),{childList:true,subtree:false});
const profileObserver=new MutationObserver(()=>{const p=profile();if($('cwCurrentProfile').dataset.profile!==p){$('cwCurrentProfile').dataset.profile=p;$('cwCurrentProfile').textContent=`Profil : ${p}`;drawQueue();addQueueButtons()}});if($('profiles'))profileObserver.observe($('profiles'),{childList:true});
$('cwCurrentProfile').dataset.profile=profile();$('cwCurrentProfile').textContent=`Profil : ${profile()}`;
shelf.querySelectorAll('[data-cw]').forEach(b=>b.onclick=()=>b.dataset.cw==='queue'?window.CharlyV8?.openShelf('envies'):setTab(b.dataset.cw));$('cwFocus').onclick=()=>{$('search')?.focus();jumpToCatalog()};$('cwTop').onclick=()=>window.scrollTo({top:0,behavior:'smooth'});
document.addEventListener('keydown',e=>{if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)&&!document.querySelector('dialog[open]')){e.preventDefault();$('search')?.focus();jumpToCatalog()}if(e.key==='Escape'&&document.activeElement===$('search'))$('search').blur()});
const sentinel=document.createElement('div');sentinel.className='cw-sentinel';$('loadMore')?.parentNode?.append(sentinel);let autoBusy=false;const io=new IntersectionObserver(entries=>{if(!entries[0].isIntersecting||autoBusy||document.hidden)return;const btn=$('loadMore');if(!btn||btn.hidden||btn.disabled)return;autoBusy=true;btn.click();setTimeout(()=>autoBusy=false,1500)},{rootMargin:'400px'});io.observe(sentinel);
applyDensity();draw();addQueueButtons();
})();
