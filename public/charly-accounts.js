'use strict';
(() => {
  const actor=window.CharlyAuth;
  if (!actor) return;
  const node=(tag,text)=>{
    const el=document.createElement(tag);
    if (text) el.textContent=text;
    return el;
  };
  const label=(text,control)=>{
    const el=node('label',text+' ');
    el.append(control);
    return el;
  };
  const input=(type,value='')=>Object.assign(node('input'),{type,value});
  const select=(items,value,multiple=false)=>{
    const control=Object.assign(node('select'),{multiple});
    for (const [key,name] of items) {
      const option=new Option(name,key);
      option.selected=multiple?value.includes(key):value===key;
      control.append(option);
    }
    return control;
  };
  async function request(url,method='GET',body) {
    const response=await fetch(url,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
    if (!response.ok) throw Error('Action refusée ('+response.status+')');
    return response.json();
  }
  function button(text,action) {
    const control=Object.assign(node('button',text),{type:'button'});
    control.onclick=async()=>{
      control.disabled=true;
      try { await action(); }
      catch(error) { status.textContent=error.message; }
      finally { control.disabled=false; }
    };
    return control;
  }
  const dialog=node('dialog');
  dialog.style.cssText='max-width:min(44rem,92vw);max-height:85vh;overflow:auto';
  const title=node('h2','Compte Charly'), content=node('div'), status=node('p');
  status.setAttribute('role','status');
  dialog.append(title,content,status,button('Fermer',()=>dialog.close()));
  document.addEventListener('DOMContentLoaded',()=>{
    document.body.append(dialog);
    document.querySelector('nav[aria-label="Session Charly"]')?.append(button('Compte',show));
  });
  window.CharlyAccounts={open:()=>show().catch(error=>{status.textContent=error.message;})};
  async function show() {
    content.replaceChildren();
    status.textContent='';
    if (!dialog.open) dialog.showModal();
    const current=input('password'), next=input('password');
    current.autocomplete='current-password'; next.autocomplete='new-password';
    content.append(label('Secret actuel',current),label('Nouveau secret',next),button('Modifier mon secret',async()=>{
      await request('/api/auth/change-secret','POST',{currentSecret:current.value,secret:next.value});
      current.value=next.value='';
      status.textContent='Secret modifié.';
    }));
    if (actor.role!=='admin') return;
    const {profiles,categories,styles,ageLevels,avoidApplied}=await request('/api/charly/profiles');
    // (v9.1) Âge conseillé appliqué : un niveau « Peut voir jusqu'à » au lieu d'une liste de catégories.
    const ages=ageLevels?.applied, ageLabel=c=>ageLevels?.labels?.[c] || c;
    const name=input('text');
    const roles=[['adult','Adulte'],['child','Enfant']];
    const role=select(roles,'adult');
    content.append(node('h3','Gestion des comptes'),label('Nom',name),label('Rôle',role),button('Créer',async()=>{
      await request('/api/admin/accounts','POST',{name:name.value,role:role.value});
      await show();
    }));
    for (const account of profiles) {
      const group=node('fieldset');
      group.append(node('legend',account.name+' · '+(account.enabled?'actif':'désactivé')));
      const accountName=input('text',account.name);
      const birth=input('date',account.birthDate || '');
      const level=(account.categories || []).reduce((best,c)=>categories.indexOf(c)>categories.indexOf(best)?c:best,(account.categories || [])[0] || '');
      const category=ages?select([['','Aucun livre'],...categories.map(x=>[x,ageLabel(x)])],level):select(categories.map(x=>[x,x]),account.categories || [],true);
      const categoriesValue=()=>ages?(category.value?categories.slice(0,categories.indexOf(category.value)+1):[]):selected(category);
      const style=select(styles.map(x=>[x,x]),account.styles || [],true);
      const fields=Object.fromEntries(Object.entries({export:'Export',kindle:'Transfert Kindle',kindle_inventory:'Inventaire Kindle',video_12:'Vidéo 12+',video_16:'Vidéo 16+'}).map(([key,text])=>{
        const control=input('checkbox');
        control.checked=account.permissions[key] ?? (['export','kindle','kindle_inventory'].includes(key) && account.role!=='child');
        group.append(label(text,control));
        return [key,control];
      }));
      const url='/api/admin/accounts/'+encodeURIComponent(account.id);
      const selected=control=>Array.from(control.selectedOptions,option=>option.value);
      group.append(label('Nom',accountName),label('Date de naissance',birth),label(ages?'Peut voir les livres jusqu’à':'Catégories',category),...(avoidApplied?[node('p','Genres et thèmes à éviter : Gestion › Harmoniser › Âges, genres et thèmes.')]:[label('Styles',style)]),
        button('Enregistrer',async()=>{
          await request(url,'PATCH',{name:accountName.value,birthDate:birth.value,categories:categoriesValue(),styles:selected(style),
            permissions:Object.fromEntries(Object.entries(fields).map(([key,control])=>[key,control.checked]))});
          await show();
        }));
      if (account.role!=='admin') {
        const reset=input('password'), targetRole=select(roles,account.role);
        reset.autocomplete='new-password';
        group.append(label('Rôle',targetRole),label('Nouveau mot de passe ou PIN',reset),
          button('Définir le secret et activer',async()=>{
            await request(url+'/reset-secret','POST',{secret:reset.value,role:targetRole.value});
            reset.value='';
            await show();
          }),
          button('Désactiver',async()=>{await request(url,'PATCH',{enabled:false});await show();}),
          button('Retirer le compte',async()=>{
            if (!confirm('Retirer définitivement ce compte ?')) return;
            await request('/api/charly/profiles/'+encodeURIComponent(account.id),'DELETE');
            await show();
          }));
      }
      content.append(group);
    }
  }
})();
