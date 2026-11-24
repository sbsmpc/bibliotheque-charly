(() => {
const buttons=['charlyMissingSummaries','charlyUnifySeriesTitles'];
function panel(){let dlg=document.getElementById('charlyQualityDialog');if(dlg)return dlg;
 dlg=document.createElement('dialog');dlg.id='charlyQualityDialog';dlg.className='charly-quality-dialog';
 dlg.innerHTML='<div class="charly-quality-box"><header><h2 id="charlyQualityTitle"></h2><button type="button" id="charlyQualityClose">Fermer</button></header><p id="charlyQualityInfo"></p><div id="charlyQualityItems"></div><footer id="charlyQualityFooter"></footer></div>';
 document.body.appendChild(dlg);dlg.querySelector('#charlyQualityClose').onclick=()=>dlg.close();return dlg;
}
function profile(){return document.getElementById('profile')?.value||document.querySelector('#profileSelect')?.value||'Admin';}
async function request(url,options){const r=await fetch(url,options);const data=await r.json();if(!r.ok)throw Error(data.error||'Erreur serveur');return data;}
function el(tag,content){const node=document.createElement(tag);node.textContent=content||'';return node;}
async function summaries(page=0){const dlg=panel();dlg.showModal();dlg.querySelector('#charlyQualityTitle').textContent='Livres sans résumé détecté';const info=dlg.querySelector('#charlyQualityInfo'),list=dlg.querySelector('#charlyQualityItems'),foot=dlg.querySelector('#charlyQualityFooter');info.textContent='Analyse en cours…';list.replaceChildren();foot.replaceChildren();
 try{const d=await request('/api/admin/quality/missing-summaries?profile='+encodeURIComponent(profile())+'&page='+page);info.textContent=`${d.total} ouvrages à vérifier · ${d.note}`;
 d.items.forEach(b=>{const line=el('div',`${b.title} — ${b.author}`);line.className='charly-quality-row';list.appendChild(line);});
 if(page>0){const back=el('button','← Précédents');back.onclick=()=>summaries(page-1);foot.appendChild(back);}
 if((page+1)*d.pageSize<d.total){const next=el('button','Suivants →');next.onclick=()=>summaries(page+1);foot.appendChild(next);}
 }catch(e){info.textContent=e.message;}}
async function titles(){const dlg=panel();dlg.showModal();dlg.querySelector('#charlyQualityTitle').textContent='Uniformiser les titres de séries';const info=dlg.querySelector('#charlyQualityInfo'),list=dlg.querySelector('#charlyQualityItems'),foot=dlg.querySelector('#charlyQualityFooter');info.textContent='Préparation de l’aperçu…';list.replaceChildren();foot.replaceChildren();
 try{const d=await request('/api/admin/quality/series-titles?profile='+encodeURIComponent(profile()));info.textContent=`${d.total} titres à harmoniser. Sélectionne ceux à corriger. Les fichiers originaux ne seront pas renommés.${d.truncated?' Affichage limité à 500 ouvrages.':''}`;
 const selectAll=el('button','Tout sélectionner');foot.appendChild(selectAll);
 d.items.forEach(b=>{const line=document.createElement('label');line.className='charly-quality-row';const check=document.createElement('input');check.type='checkbox';check.value=b.id;check.checked=true;line.append(check,el('span',`${b.title}  →  ${b.proposed}`));list.appendChild(line);});
 selectAll.onclick=()=>list.querySelectorAll('input').forEach(i=>i.checked=true);
 const apply=el('button','Appliquer aux titres sélectionnés');foot.appendChild(apply);
 apply.onclick=async()=>{const ids=[...list.querySelectorAll('input:checked')].map(i=>i.value);if(!ids.length)return;
 if(!confirm(`Modifier les titres de ${ids.length} ouvrages dans Charly ? Les fichiers Calibre restent inchangés.`))return;
 apply.disabled=true;try{const result=await request('/api/admin/quality/series-titles/apply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile:profile(),ids})});alert(`${result.changed} titres mis à jour. Actualise le catalogue pour voir les changements.`);dlg.close();}catch(e){alert(e.message);}finally{apply.disabled=false;}};
 }catch(e){info.textContent=e.message;}}
function setup(){const admin=document.getElementById('adminActions');if(!admin)return;const buttons=admin.querySelectorAll('#charlyMissingSummaries,#charlyUnifySeriesTitles');buttons[0]?.addEventListener('click',()=>summaries());buttons[1]?.addEventListener('click',titles);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup);else setup();
})();