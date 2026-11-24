(function(){
  let busy=false;
  async function send(bookIds,profile){
    if(busy)return;
    busy=true;
    try{
      const status=await fetch('/api/kindle/status').then(r=>r.json());
      if(!status.connected)throw Error('Branche et monte ton Kindle avant de transférer.');
      if(!status.writable)throw Error('Le dossier Kindle est en lecture seule.');
      if(!confirm(`Envoyer ${bookIds.length} livre(s) MOBI vers ${status.name} ?`))return;
      const res=await fetch('/api/kindle/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile,bookIds})});
      const data=await res.json();
      if(!res.ok)throw Error(data.error||'Transfert impossible');
      const counts={sent:0,exists:0,unsupported:0,error:0};
      for(const item of data.results)counts[item.status]=(counts[item.status]||0)+1;
      const errors=data.results.filter(r=>r.status==='error'||r.status==='unsupported').map(r=>r.message).slice(0,5);
      alert(`Kindle : ${counts.sent} transféré(s), ${counts.exists} déjà présent(s), ${counts.unsupported} sans MOBI, ${counts.error} erreur(s).${errors.length?'\n'+errors.join('\n'):''}\nÉjecte proprement la liseuse avant de la débrancher.`);
    }catch(e){alert('Kindle : '+e.message);}finally{busy=false;}
  }
  window.CharlyKindle={send};

  const tab=document.getElementById('kindleLibraryTab');
  const panel=document.getElementById('kindleLibraryPanel');
  const items=document.getElementById('kindleLibraryItems');
  const info=document.getElementById('kindleLibraryInfo');
  let active=false;
  function toggle(on){
    if(active===on&&!on)return;
    active=on;panel.hidden=!on;document.body.classList.toggle('kindle-mode',on);
    for(const selector of ['#library','.result-line','.load-more-wrap','#readerTypeTabs','#exportBar']) {
      const el=document.querySelector(selector);if(el)el.style.display=on?'none':'';
    }
    if(on)refresh();
    window.charlyNav?.sync();
  }
  async function refresh(){
    info.textContent='Lecture du contenu Kindle…';items.replaceChildren();
    try {
      const profile=localStorage.getItem('calibreProfile')||'Admin';
      const response=await fetch('/api/kindle/books?profile='+encodeURIComponent(profile));
      const data=await response.json();
      if(!response.ok)throw Error(data.error||'Erreur de lecture');
      if(!data.connected){info.textContent='Aucun Kindle USB détecté. Branche et monte la liseuse.';return;}
      info.textContent=`${data.count} livre(s) sur ${data.name} · ${data.matched} correspondance(s) dans Charly`;
      const fragment=document.createDocumentFragment();
      for(const book of data.items){
        const row=document.createElement('div');row.className='kindle-library-row';
        const title=document.createElement('strong');title.textContent=book.libraryTitle||book.title;
        const meta=document.createElement('small');meta.textContent=`${book.format} · ${book.relativePath}`;
        const match=document.createElement('span');match.className=book.bookId?'kindle-match':'kindle-unmatched';
        match.textContent=book.bookId?`✓ Dans Charly (${book.match})`:'Non identifié dans Charly';
        row.append(title,meta,match);fragment.append(row);
      }
      items.append(fragment);
    }catch(e){info.textContent='Impossible de lire le Kindle : '+e.message;}
  }
  // L'ouverture passe par la navigation commune (data-view="kindle") ; ce module expose seulement l'état.
  Object.assign(window.CharlyKindle,{setActive:toggle,isActive:()=>active});
  if(tab&&!window.charlyNav)tab.addEventListener('click',()=>toggle(true));
  document.getElementById('kindleRefresh')?.addEventListener('click',refresh);
  document.getElementById('profiles')?.addEventListener('click',()=>{if(active)refresh();});
})();
