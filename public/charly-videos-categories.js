/* Extrait de videos.html (v9 RC 1) : aucun script en ligne, pour la politique de sécurité du contenu (CSP). */
const categoryModal=$('category-modal');
$('manage-categories').onclick=()=>{if($('profile').value!==CHARLY_ADMIN)return alert('Administrateur uniquement');categoryModal.hidden=false;loadCategoryManager()};
$('category-close').onclick=()=>categoryModal.hidden=true;
categoryModal.addEventListener('click',e=>{if(e.target===categoryModal)categoryModal.hidden=true});
$('category-type').onchange=loadCategoryManager;
async function categoryAction(action,name,newName){try{await request('/api/videos/categories',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile:$('profile').value,type:$('category-type').value,action,name,newName})});await refresh();await loadCategoryManager();status('Catégories mises à jour.')}catch(e){alert(e.message)}}
async function loadCategoryManager(){try{const r=await request('/api/videos/categories');const rows=r.items.filter(c=>c.type===$('category-type').value);$('category-list').innerHTML=rows.map((c,i)=>`<div class="category-row"><span>${esc(c.name)}</span><button data-rename="${i}">Renommer</button><button data-delete="${i}">Supprimer</button></div>`).join('')||'<p>Aucune catégorie.</p>';
 $('category-list').querySelectorAll('[data-rename]').forEach(b=>b.onclick=()=>{const name=rows[Number(b.dataset.rename)].name;const n=prompt('Nouveau nom de la catégorie',name);if(n&&n.trim()!==name)categoryAction('rename',name,n.trim())});
 $('category-list').querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{const name=rows[Number(b.dataset.delete)].name;if(confirm('Supprimer « '+name+' » ? Les vidéos associées deviendront « Non classé ».'))categoryAction('delete',name)});
 }catch(e){alert(e.message)}}
$('category-add').onsubmit=e=>{e.preventDefault();const name=$('category-new').value.trim();if(!name)return;categoryAction('add',name).then(()=>$('category-new').value='')};
