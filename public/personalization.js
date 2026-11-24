/* Charly: préférences visuelles par profil, communes aux deux catalogues. */
(() => {
  'use strict';
  const allowed = {theme:['clair','sombre','sepia'], density:['confort','compact'], textSize:['normal','grand','tres-grand']};
  const defaults = {theme:'clair',density:'confort',textSize:'normal'};
  const video = location.pathname.includes('videos');
  const profile = () => video ? (document.getElementById('profile')?.value || 'Admin') : (localStorage.getItem('calibreProfile') || 'Admin');
  let current = '', serial = 0;
  const apply = p => {
    for (const [k, vals] of Object.entries(allowed)) document.documentElement.dataset['charly'+k] = vals.includes(p[k]) ? p[k] : defaults[k];
    for (const k of Object.keys(allowed)) { const el=document.getElementById('charly-'+k); if(el) el.value=allowed[k].includes(p[k])?p[k]:defaults[k]; }
  };
  const load = async () => {
    const name=profile(), ticket=++serial;
    if (name===current && ticket>1) return;
    current=name; apply(defaults);
    try {
      const r=await fetch('/api/ui-preferences?profile='+encodeURIComponent(name));
      if (!r.ok) throw new Error('Préférences indisponibles');
      const d=await r.json(); if(ticket===serial && name===profile()) apply(d.preferences||defaults);
    } catch(e) { console.warn('Charly:',e.message); }
  };
  const panel=document.createElement('aside'); panel.id='charly-ui-panel'; panel.hidden=true;
  panel.innerHTML='<h2>🎨 Mon interface</h2><p>Réglages enregistrés pour ce profil, dans les deux catalogues.</p>'+
    '<label>Ambiance <select id="charly-theme"><option value="clair">Claire</option><option value="sombre">Sombre</option><option value="sepia">Sépia</option></select></label>'+
    '<label>Affichage <select id="charly-density"><option value="confort">Confortable</option><option value="compact">Compact</option></select></label>'+
    '<label>Texte <select id="charly-textSize"><option value="normal">Normal</option><option value="grand">Grand</option><option value="tres-grand">Très grand</option></select></label>'+
    '<p id="charly-ui-status" role="status"></p><button id="charly-ui-close" type="button">Fermer</button>';
  const trigger=document.createElement('button');trigger.id='charly-ui-trigger';trigger.type='button';trigger.textContent='🎨 Personnaliser';
  document.body.append(panel,trigger);
  trigger.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden)load();};
  document.getElementById('charly-ui-close').onclick=()=>panel.hidden=true;
  for(const k of Object.keys(allowed)) document.getElementById('charly-'+k).onchange=async()=>{
    const p=Object.fromEntries(Object.keys(allowed).map(key=>[key,document.getElementById('charly-'+key).value]));
    apply(p);const name=profile();const status=document.getElementById('charly-ui-status');status.textContent='Enregistrement…';
    try {const r=await fetch('/api/ui-preferences',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile:name,preferences:p})});if(!r.ok)throw Error((await r.json()).error||'Erreur');status.textContent='✓ Enregistré';}
    catch(e){status.textContent='Erreur : '+e.message;}
  };
  if(video){document.getElementById('profile')?.addEventListener('change',()=>{current='';load();});}
  else {document.getElementById('profiles')?.addEventListener('click',()=>setTimeout(()=>{if(profile()!==current){current='';load();}},0));}
  load();
})();
