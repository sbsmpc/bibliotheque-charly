'use strict';
const form = document.querySelector('form');
const status = document.querySelector('#status');
fetch('/auth/avatars').then(response => {
  if (!response.ok) throw Error();
  return response.json();
}).then(({accounts}) => {
  for (const {id,name} of accounts) {
    const button = document.createElement('button');
    button.textContent = name;
    button.setAttribute('aria-pressed','false');
    button.onclick = () => {
      for (const avatar of button.parentNode.children) avatar.setAttribute('aria-pressed',String(avatar === button));
      form.elements.id.value = id;
      form.hidden = false;
      form.elements.secret.value = '';
      form.elements.secret.focus();
    };
    document.querySelector('#avatars').append(button);
  }
}).catch(() => { status.textContent = 'Comptes indisponibles'; });
form.onsubmit = async event => {
  event.preventDefault();
  try {
    const response = await fetch(form.action,{method:'POST',body:new URLSearchParams(new FormData(form)),redirect:'manual'});
    if (response.type === 'opaqueredirect') {
      const channel=new BroadcastChannel('charly-session');
      channel.postMessage('changed');
      channel.close();
      return location.replace('/');
    }
    status.textContent = 'Connexion refusée';
  } catch { status.textContent = 'Connexion indisponible'; }
  form.elements.secret.value = '';
};
