(()=>{'use strict';
const el=document.createElement('section');el.id='charlyTools';el.innerHTML=`<header><strong>Outils de la bibliothèque</strong><button id="chClose">Fermer</button></header><nav><button data-tab="covers">🖼 Couvertures manquantes</button><button data-tab="series">📚 Tomes manquants</button><button data-gestion="authors-merge">✍️ Unifier les auteurs ↗</button><button data-gestion="authors-categories">👤 Auteurs ↗</button><button data-gestion="sync">🔄 Calibre ↗</button></nav><div id="chBody"></div>`;document.body.append(el);
const trigger=document.createElement('button');trigger.id='chTrigger';trigger.textContent='🧰 Outils';document.body.append(trigger);
const $=id=>document.getElementById(id),profile=()=>(window.CharlyAuth?.key || '');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// (v9.0.0-rc.3) Chaque changement d'onglet ouvre une « génération ». Une réponse arrivée après un
// changement d'onglet est ignorée : sans cela, l'onglet lent (Tomes manquants, ouvert par défaut)
// finissait après l'onglet demandé et l'écrasait, d'où « Profils lecteurs » qui affichait les séries.
let generation=0;const STALE=Symbol('onglet quitté');
const api=async(url,opts)=>{const g=generation;const r=await fetch(url,opts);const data=await r.json();if(g!==generation)throw STALE;if(!r.ok)throw Error(data.error||'Erreur serveur');return data};
const post=(url,obj)=>api(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...obj,profile:profile()})});
const error=e=>e===STALE||$('chBody').insertAdjacentHTML('afterbegin',`<p class="chError">${esc(e.message)}</p>`);
let tab='series';window.CharlyTools={open(t){if(t)tab=t;el.classList.add('open');load()}};trigger.onclick=()=>{el.classList.toggle('open');if(el.classList.contains('open'))load()};$('chClose').onclick=()=>el.classList.remove('open');
el.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;load()});
// (v9.0.0-rc.3) Unifier les auteurs et Catégories par auteur sont des vues de la Gestion.
el.querySelectorAll('[data-gestion]').forEach(b=>b.onclick=()=>{el.classList.remove('open');window.CharlyAdmin?.open(b.dataset.gestion)});
async function load(){generation++;el.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));$('chBody').innerHTML='<p>Chargement…</p>';try{if(tab==='covers')await covers();else if(tab==='series')await series();else if(tab==='authors')await authors();else if(tab==='profiles')await profiles();else if(tab==='merge')await mergeAuthors();else await syncCalibre()}catch(e){if(e===STALE)return;$('chBody').innerHTML='';error(e)}}
async function series(q=''){const d=await api('/api/charly/series-audit?q='+encodeURIComponent(q));$('chBody').innerHTML=`<h2>Vérifier mes séries</h2><p>Les trous de numérotation sont détectés localement. Une série n'est déclarée complète que si tu renseignes le nombre total de tomes.</p><input id="chSearch" placeholder="Rechercher une série" value="${esc(q)}"><label><input type="checkbox" id="chOnlyMissing"> Seulement les séries incomplètes</label><p>${d.total} séries indexées</p><div id="chResults"></div>`;
let timer;$('chSearch').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>series($('chSearch').value),280)};
const render=()=>{const only=$('chOnlyMissing').checked;const rows=d.series.filter(x=>!only||x.missing.length||x.unnumbered).slice(0,200);$('chResults').innerHTML=rows.map((s,i)=>`<article class="chItem"><h3>${esc(s.name)}</h3><small>${s.total} fichiers · tomes identifiés : ${esc(s.owned.join(', ')||'aucun')}</small><p>${s.missing.length?'⚠ Manquants : '+esc(s.missing.join(', ')):s.expected!==null?'✓ Aucun manque détecté':'Numérotation sans trou connu (fin de série non vérifiée)'}${s.duplicates.length?' · Doublons : '+esc(s.duplicates.join(', ')):''}${s.unnumbered?' · '+s.unnumbered+' sans numéro':''}</p>${s.items.filter(b=>!Number(String(b.series_index||'').replace(',','.'))).map(b=>`<div class="chVolume"><small>${esc(b.title)} — tome non renseigné</small> <input type="number" min="1" step="0.1" data-volume="${esc(b.id)}" placeholder="N° tome"> <button data-fix="${esc(b.id)}">Corriger</button></div>`).join('')}<label>Total attendu <input type="number" min="0" max="1000" data-expected="${i}" value="${s.expected??''}" placeholder="Inconnu"></label><button data-save="${i}">Enregistrer</button></article>`).join('')||'<p>Aucune série.</p>';const subset=rows;$('chResults').querySelectorAll('[data-fix]').forEach(b=>b.onclick=async()=>{const id=b.dataset.fix,v=[...$('chResults').querySelectorAll('[data-volume]')].find(x=>x.dataset.volume===id)?.value;try{await post('/api/charly/series-audit/volume',{id,volume:v});await series($('chSearch').value)}catch(e){error(e)}});$('chResults').querySelectorAll('[data-save]').forEach(b=>b.onclick=async()=>{const s=subset[+b.dataset.save],v=$('chResults').querySelector(`[data-expected="${b.dataset.save}"]`).value;if(!v)return alert('Indique le nombre de tomes attendu');try{await post('/api/charly/series-audit/expected',{series:s.name,expected:Number(v)});await series($('chSearch').value)}catch(e){error(e)}})};
$('chOnlyMissing').onchange=render;render();}
async function covers(q=''){
 const d=await api('/api/charly/missing-covers?q='+encodeURIComponent(q));
 $('chBody').innerHTML=`<h2>Couvertures manquantes</h2><p>${d.total} couverture(s) absente(s), y compris les fichiers dont le chemin est devenu invalide. Recherche exclusivement par ISBN (Calibre metadata.db ou metadata.opf). Les livres sans ISBN sont signalés.</p><input id="chCoverSearch" placeholder="Rechercher un titre ou un auteur" value="${esc(q)}"><div id="chResults"></div>`;
 let timer;$('chCoverSearch').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>covers($('chCoverSearch').value),300)};
 $('chResults').innerHTML=d.books.map((b,i)=>`<article class="chItem"><strong>${esc(b.title)}</strong> · ${esc(b.author)} · <small>ISBN : ${esc(b.isbn||'absent')}</small> ${b.series?' · '+esc(b.series)+' #'+esc(b.series_index):''}<div><button data-cover="${i}" ${b.isbn?'':'disabled title="ISBN absent dans Calibre"'}>Chercher par ISBN</button> <small id="chCoverResult${i}"></small></div></article>`).join('')||'<p>Aucune couverture manquante.</p>';
 $('chResults').querySelectorAll('[data-cover]').forEach(btn=>btn.onclick=async()=>{
 const i=Number(btn.dataset.cover),b=d.books[i],result=$('chCoverResult'+i);btn.disabled=true;result.textContent='Recherche en cours…';
 try{const r=await post('/api/books/'+encodeURIComponent(b.id)+'/cover-auto',{});result.textContent=r.found?'✓ Couverture enregistrée':(r.message||'Aucune correspondance fiable');}
 catch(e){result.textContent='Erreur : '+e.message;}finally{btn.disabled=false;}
 });
}
async function authors(q=''){const d=await api('/api/charly/authors?q='+encodeURIComponent(q));$('chBody').innerHTML=`<h2>Catégories par auteur</h2><p>Les catégories associées à l'auteur sont des recommandations. La mise à jour des livres existants est facultative.</p><input id="chAuthorSearch" placeholder="Chercher un auteur" value="${esc(q)}"><div id="chResults"></div>`;let timer;$('chAuthorSearch').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>authors($('chAuthorSearch').value),300)};$('chResults').innerHTML=d.authors.map((a,i)=>`<article class="chItem"><h3>${esc(a.author)} <small>(${a.total})</small></h3><div>${d.categories.map(c=>`<label class="chCheck"><input type="checkbox" data-author="${i}" value="${esc(c)}" ${a.categories.includes(c)?'checked':''}>${esc(c)}</label>`).join('')}</div><label class="chCheck"><input type="checkbox" id="chApply${i}"> Appliquer aux livres existants (une seule catégorie)</label><button data-save="${i}">Enregistrer</button></article>`).join('')||'<p>Aucun auteur.</p>';$('chResults').querySelectorAll('[data-save]').forEach(b=>b.onclick=async()=>{const i=+b.dataset.save;const categories=[...$('chResults').querySelectorAll(`input[data-author="${i}"]:checked`)].map(x=>x.value);try{await post('/api/charly/authors',{author:d.authors[i].author,categories,applyToBooks:$('chApply'+i).checked});b.textContent='✓ Enregistré'}catch(e){error(e)}})}
function profiles(){
  const button=document.createElement('button');
  button.textContent='Gérer les comptes';
  button.onclick=()=>window.CharlyAccounts?.open();
  $('chBody').replaceChildren(button);
}

async function mergeAuthors(){
 const d=await api('/api/charly/author-unification');
 $('chBody').innerHTML=`<h2>Unifier les auteurs</h2><p>${d.totalAuthors} auteurs distincts · ${d.groups.length} groupes de variantes possibles. Vérifie chaque regroupement : les homonymes et noms composés peuvent être ambigus.</p><div id="chResults"></div>`;
 $('chResults').innerHTML=d.groups.slice(0,200).map((g,i)=>`<article class="chItem"><h3>Groupe ${i+1}</h3><label>Nom retenu <select data-canonical="${i}">${g.map(a=>`<option value="${esc(a.author)}">${esc(a.author)} (${a.total} livres)</option>`).join('')}</select></label><div>${g.map((a,j)=>`<label class="chCheck"><input type="checkbox" data-variant="${i}" value="${esc(a.author)}" ${j?'checked':''}>${esc(a.author)}</label>`).join('')}</div><button data-merge="${i}">Fusionner les variantes cochées</button></article>`).join('')||'<p>Aucune variante détectée.</p>';
 $('chResults').querySelectorAll('[data-merge]').forEach(b=>b.onclick=async()=>{
  const i=+b.dataset.merge,target=$('chResults').querySelector(`[data-canonical="${i}"]`).value;
  const sources=[...$('chResults').querySelectorAll(`input[data-variant="${i}"]:checked`)].map(x=>x.value).filter(x=>x!==target);
  if(!sources.length)return alert('Coche au moins une variante différente du nom retenu.');
  if(!confirm(`Remplacer ${sources.join(', ')} par ${target} dans les fiches Charly ?`))return;
  try{const result=await post('/api/charly/author-unification',{target,sources});await mergeAuthors();$('chBody').insertAdjacentHTML('afterbegin',`<p>✓ ${result.changed} livres actualisés, sans rechargement de page.</p>`)}catch(e){error(e)}
 });
}
async function syncCalibre(){
 const d=await api('/api/charly/sync-status');
 $('chBody').innerHTML=`<h2>Synchronisation Calibre</h2><p>Livres Charly : <b>${d.total}</b> · liés par identifiant Calibre : <b>${d.linkedCalibre}</b> · dossiers introuvables : <b>${d.missingFolders}</b> · couvertures manquantes : <b>${d.missingCovers}</b>.</p><p>Le scan préserve les identifiants Charly déjà associés à Calibre, les notes et les personnalisations. Il ne supprime pas les anciennes fiches.</p><button id="chRunSync">Actualiser depuis Calibre</button><p id="chSyncMessage"></p>`;
 $('chRunSync').onclick=async()=>{const b=$('chRunSync');b.disabled=true;$('chSyncMessage').textContent='Analyse des dossiers en cours…';try{const r=await post('/api/scan',{});$('chSyncMessage').textContent=`✓ ${r.count} dossiers analysés. Actualise la liste des livres pour voir les changements.`;}catch(e){$('chSyncMessage').textContent=e.message}finally{b.disabled=false}};
}
})();
