(() => {
const buttons=['charlyMissingSummaries','charlyUnifySeriesTitles'];
function panel(){let dlg=document.getElementById('charlyQualityDialog');if(dlg)return dlg;
 dlg=document.createElement('dialog');dlg.id='charlyQualityDialog';dlg.className='charly-quality-dialog';
 dlg.innerHTML='<div class="charly-quality-box"><header><h2 id="charlyQualityTitle"></h2><button type="button" id="charlyQualityClose">Fermer</button></header><p id="charlyQualityInfo"></p><div id="charlyQualityItems"></div><footer id="charlyQualityFooter"></footer></div>';
 document.body.appendChild(dlg);dlg.querySelector('#charlyQualityClose').onclick=()=>dlg.close();return dlg;
}
function profile(){return window.CharlyAuth?.key || '';}
async function request(url,options){const r=await fetch(url,options);const data=await r.json();if(!r.ok)throw Error(data.error||'Erreur serveur');return data;}
function el(tag,content){const node=document.createElement(tag);node.textContent=content||'';return node;}
async function summaries(page=0){const dlg=panel();dlg.showModal();dlg.querySelector('#charlyQualityTitle').textContent='Livres sans résumé détecté';const info=dlg.querySelector('#charlyQualityInfo'),list=dlg.querySelector('#charlyQualityItems'),foot=dlg.querySelector('#charlyQualityFooter');info.textContent='Analyse en cours…';list.replaceChildren();foot.replaceChildren();
 try{const d=await request('/api/admin/quality/missing-summaries?profile='+encodeURIComponent(profile())+'&page='+page);info.textContent=`${d.total} ouvrages à vérifier · ${d.note}`;
 d.items.forEach(b=>{const line=el('div',`${b.title} — ${b.author}`);line.className='charly-quality-row';list.appendChild(line);});
 if(page>0){const back=el('button','← Précédents');back.onclick=()=>summaries(page-1);foot.appendChild(back);}
 if((page+1)*d.pageSize<d.total){const next=el('button','Suivants →');next.onclick=()=>summaries(page+1);foot.appendChild(next);}
 }catch(e){info.textContent=e.message;}}
// (v9.0.0-rc.3) Titres complets « Série - 02 - Sous-titre », série par série, sans plafond.
// Annulable depuis Gestion › Journal.
async function titles(){const dlg=panel();dlg.showModal();dlg.querySelector('#charlyQualityTitle').textContent='Uniformiser les titres de séries';const info=dlg.querySelector('#charlyQualityInfo'),list=dlg.querySelector('#charlyQualityItems'),foot=dlg.querySelector('#charlyQualityFooter');info.textContent='Préparation de l’aperçu…';list.replaceChildren();foot.replaceChildren();
 try{const d=await request('/api/admin/quality/series-titles?profile='+encodeURIComponent(profile()));
 if(!d.total){info.textContent='Tous les titres de séries sont déjà au format « Série - 01 - Titre ».';return;}
 info.textContent=`${d.total} titres dans ${d.series.length} séries passeront au format « Série - 01 - Titre ». Décoche les séries à laisser telles quelles. Calibre et les fichiers ne changent pas ; l’opération s’annule depuis Gestion › Journal.`;
 const count=el('strong');const refresh=()=>{const n=[...list.querySelectorAll('input:checked')].reduce((t,i)=>t+Number(i.dataset.count),0);count.textContent=`${n} titre${n>1?'s':''} sélectionné${n>1?'s':''}`;apply.disabled=!n;};
 for(const g of d.series){const line=document.createElement('label');line.className='charly-quality-row';const check=document.createElement('input');check.type='checkbox';check.value=g.series;check.dataset.count=g.count;check.checked=true;check.onchange=refresh;
  const text=document.createElement('span');text.append(el('strong',`${g.series} (${g.count})`));for(const x of g.examples)text.append(document.createElement('br'),el('small',`${x.from}  →  ${x.to}`));line.append(check,text);list.appendChild(line);}
 const all=el('button','Tout cocher'),none=el('button','Tout décocher'),apply=el('button','Appliquer');
 all.onclick=()=>{list.querySelectorAll('input').forEach(i=>i.checked=true);refresh();};none.onclick=()=>{list.querySelectorAll('input').forEach(i=>i.checked=false);refresh();};
 foot.append(all,none,count,apply);refresh();
 apply.onclick=async()=>{const series=[...list.querySelectorAll('input:checked')].map(i=>i.value);if(!series.length)return;
  apply.disabled=true;info.textContent='Modification en cours…';
  try{const r=await request('/api/admin/quality/series-titles/apply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile:profile(),series})});
   list.replaceChildren();foot.replaceChildren();info.textContent=`✓ ${r.changed} titres mis à jour. Pour revenir en arrière : Gestion › Journal › Annuler.`;
   const reload=el('button','Recharger le catalogue');reload.onclick=()=>location.reload();foot.append(reload);
  }catch(e){info.textContent=e.message;apply.disabled=false;}};
 }catch(e){info.textContent=e.message;}}
function setup(){const admin=document.getElementById('adminActions');if(!admin)return;const buttons=admin.querySelectorAll('#charlyMissingSummaries,#charlyUnifySeriesTitles');buttons[0]?.addEventListener('click',()=>window.CharlyAdmin?.open?window.CharlyAdmin.open('summaries'):summaries());buttons[1]?.addEventListener('click',()=>window.CharlyAdmin?.open?window.CharlyAdmin.open('series-titles'):titles());}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup);else setup();
})();