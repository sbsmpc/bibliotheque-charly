'use strict';
(() => {
  // The older views read identity synchronously while parsing their inline scripts.
  const request = new XMLHttpRequest();
  request.open('GET','/api/auth/me',false);
  request.send();
  if (request.status!==200) {
    document.documentElement.style.visibility='hidden';
    location.replace('/auth/login');
    return;
  }
  const actor=Object.freeze(JSON.parse(request.responseText));
  window.CharlyAuth=actor;
  const channel=new BroadcastChannel('charly-session');
  const originalFetch=window.fetch.bind(window);
  const leave=path=>{
    document.documentElement.style.visibility='hidden';
    location.replace(path);
  };
  window.fetch=async (input,init) => {
    const response=await originalFetch(input,init);
    if (new URL(response.url || location.href,location.href).origin===location.origin && response.status===401) leave('/auth/login');
    return response;
  };
  async function revalidate() {
    if (document.hidden) return;
    try {
      const response=await originalFetch('/api/auth/me',{headers:{'X-Charly-Passive':'1'}});
      if (!response.ok) return leave('/auth/login');
      if ((await response.json()).id!==actor.id) return leave(location.pathname+location.search);
      document.documentElement.style.visibility='';
    } catch { leave('/auth/login'); }
  }
  channel.onmessage=()=>{document.documentElement.style.visibility='hidden';revalidate();};
  window.addEventListener('pageshow',revalidate);
  window.addEventListener('pagehide',()=>{document.documentElement.style.visibility='hidden';});
  document.addEventListener('visibilitychange',()=> {
    if (document.hidden) document.documentElement.style.visibility='hidden';
    else revalidate();
  });
  setInterval(revalidate,30_000);
  document.addEventListener('DOMContentLoaded',()=>{
    const bar=document.createElement('nav');
    bar.setAttribute('aria-label','Session Charly');
    bar.className='charly-session';
    // Barre fixe : elle passe à la ligne et reste au-dessus de la barre d'onglets mobile,
    // pour qu'aucun bouton ne reçoive le focus hors de l'écran ou caché (WCAG 2.4.11).
    const style=document.createElement('style');
    style.textContent='.charly-session{position:fixed;z-index:60;left:.65rem;bottom:.65rem;max-width:calc(100vw - 1.3rem);box-sizing:border-box;background:#18283c;color:#fff;border-radius:.6rem;padding:.4rem .6rem;display:flex;flex-wrap:wrap;gap:.4rem .6rem;align-items:center;font:.875rem system-ui}'+
      '.charly-session a,.charly-session button{min-height:24px}'+
      '@media (max-width:900px){body:has(.cu-tabbar) .charly-session{bottom:calc(72px + env(safe-area-inset-bottom))}}';
    document.head.append(style);
    const name=document.createElement('span');
    name.textContent=actor.name;
    const change=document.createElement('a');
    change.textContent='Changer de compte';
    change.style.color='inherit';
    change.href='/auth/login';
    const logout=document.createElement('button');
    logout.type='button';
    logout.textContent='Déconnexion';
    logout.onclick=async ()=>{
      await originalFetch('/auth/logout',{method:'POST',redirect:'manual'});
      channel.postMessage('changed');
      leave('/auth/login');
    };
    bar.append(name,change,logout);
    document.body.append(bar);
  });
})();
