'use strict';
// (9.2) Écran de connexion traduit selon la langue choisie dans Charly (même navigateur). Petit
// dictionnaire à part : la page de connexion ne charge pas les fichiers de l'application.
const LANG = (() => { try { return localStorage.getItem('charly-lang') || 'fr'; } catch { return 'fr'; } })();
const EN = { 'Bibliothèque Charly': 'Charly Library', 'Connexion Charly': 'Charly sign-in', 'Choisir un compte': 'Choose an account',
  'Mot de passe ou PIN': 'Password or PIN', 'Connexion': 'Sign in', 'Besoin d’aide pour vous connecter ?': 'Need help signing in?',
  'Comptes indisponibles': 'Accounts unavailable', 'Connexion refusée': 'Sign-in refused', 'Connexion indisponible': 'Sign-in unavailable' };
const tr = s => (LANG === 'en' && EN[s]) || s;
if (LANG === 'en') {
  document.documentElement.lang = 'en';
  document.title = tr(document.title);
  for (const el of document.querySelectorAll('h1, label, button, a')) el.textContent = tr(el.textContent);
  const avatars = document.querySelector('#avatars'); avatars.setAttribute('aria-label', tr(avatars.getAttribute('aria-label')));
}
const form = document.querySelector('form');
const status = document.querySelector('#status');
fetch('/auth/avatars').then(response => {
  if (!response.ok) throw Error();
  return response.json();
}).then(({accounts}) => {
  for (const {id,name} of accounts) {
    const button = document.createElement('button');
    button.textContent = name;
    button.translate = false;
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
}).catch(() => { status.textContent = tr('Comptes indisponibles'); });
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
    status.textContent = tr('Connexion refusée');
  } catch { status.textContent = tr('Connexion indisponible'); }
  form.elements.secret.value = '';
};
