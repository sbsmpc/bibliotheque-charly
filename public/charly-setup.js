'use strict';
// Charly v9 — assistant de premier démarrage et diagnostic, réservés à l'administrateur.
// Fonctionne hors ligne. Chaque étape peut être passée et reprise ; l'avancement est enregistré côté serveur.
(() => {
  const actor = window.CharlyAuth;
  // Indique aux autres fenêtres d'accueil si l'assistant va s'ouvrir (elles attendent cette réponse).
  let decide = () => {};
  window.CharlySetupDecision = actor?.role === 'admin' ? new Promise(resolve => { decide = resolve; }) : Promise.resolve(false);
  if (!actor || actor.role !== 'admin') return;

  const el = (tag, attrs = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') node.textContent = v;
      else if (k === 'class') node.className = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
    }
    node.append(...children.filter(Boolean));
    return node;
  };
  async function api(url, method = 'GET', body) {
    const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw Error(r.status === 400 ? 'Valeur refusée : vérifiez la saisie (mot de passe : 12 caractères minimum ; PIN enfant : 6 chiffres minimum).' : `Action refusée (${r.status}).`);
    return r.status === 204 ? null : r.json();
  }
  const field = (labelText, control, cls) => el('label', cls ? { class: cls } : {}, labelText, control);

  // ---------- fenêtre commune ----------
  const dialog = el('dialog', { class: 'setup-dialog', 'aria-labelledby': 'setup-title' });
  const title = el('h2', { id: 'setup-title' });
  const progress = el('p', { class: 'setup-progress' });
  const bar = el('ol', { class: 'setup-steps', 'aria-hidden': 'true' });
  const body = el('div', { class: 'setup-body' });
  const status = el('p', { class: 'setup-status', role: 'status', 'aria-live': 'polite' });
  const foot = el('div', { class: 'setup-foot' });
  dialog.append(el('div', { class: 'setup-wrap' }, el('div', { class: 'setup-head' }, title, progress, bar), body, foot));
  const say = (text, kind) => { status.textContent = text || ''; status.dataset.kind = kind || ''; };
  const busy = async (button, action) => {
    button.disabled = true; say('');
    try { await action(); } catch (error) { say(error.message, 'erreur'); } finally { button.disabled = false; }
  };

  // ---------- assistant ----------
  const NAMES = { bienvenue: 'Bienvenue', comptes: 'Les comptes de la famille', enfants: 'Ce que les enfants peuvent voir',
    bibliotheque: 'Votre bibliothèque', videotheque: 'La vidéothèque (facultative)', confidentialite: 'Lectures privées et partage', sauvegardes: 'Les sauvegardes' };
  let state = null, index = 0;

  async function refresh() { state = await api('/api/admin/setup'); }

  const renderers = {
    bienvenue() {
      return [el('img', { class: 'setup-illustration', src: '/charly-landscape.svg', alt: '' }),
        el('p', { text: 'Charly réunit les livres, bandes dessinées, mangas et vidéos de la famille, sur cet ordinateur, sans compte en ligne ni abonnement.' }),
        el('p', { text: 'Cet assistant vous guide en quelques étapes : créer les comptes, choisir ce que voient les enfants, indexer votre bibliothèque et comprendre la confidentialité des lectures.' }),
        el('p', { text: 'Chaque étape peut être passée et reprise plus tard depuis le bouton « Assistant ».' })];
    },
    async comptes() {
      const { profiles } = await api('/api/charly/profiles');
      const out = [el('p', { text: 'Chaque membre de la famille a son propre compte : il se connecte en touchant son avatar, puis avec son mot de passe (adultes) ou son PIN d\'au moins 6 chiffres (enfants).' })];
      const pending = profiles.filter(p => p.role !== 'admin' && !p.enabled);
      if (pending.length) out.push(el('p', { text: `${pending.length} compte(s) attendent un mot de passe ou un PIN pour être activés :` }));
      for (const p of pending) {
        const role = el('select', {}, new Option('Adulte', 'adult', false, p.role === 'adult'), new Option('Enfant', 'child', false, p.role === 'child'));
        const secret = el('input', { type: 'password', autocomplete: 'new-password' });
        const go = el('button', { type: 'button', text: 'Activer ce compte' });
        go.addEventListener('click', () => busy(go, async () => {
          await api(`/api/admin/accounts/${encodeURIComponent(p.id)}/reset-secret`, 'POST', { role: role.value, secret: secret.value });
          secret.value = ''; say(`Compte « ${p.name} » activé.`); await show();
        }));
        out.push(el('div', { class: 'setup-card' }, el('h3', { text: p.name }), el('div', { class: 'setup-row' }, field('Rôle', role), field('Mot de passe ou PIN', secret), go)));
      }
      const name = el('input', { type: 'text', maxlength: '60', autocomplete: 'off' });
      const role = el('select', {}, new Option('Adulte', 'adult'), new Option('Enfant', 'child'));
      const add = el('button', { type: 'button', text: 'Créer le compte' });
      add.addEventListener('click', () => busy(add, async () => {
        await api('/api/admin/accounts', 'POST', { name: name.value, role: role.value });
        say(`Compte « ${name.value} » créé : définissez maintenant son mot de passe ou son PIN.`); name.value = ''; await show();
      }));
      out.push(el('div', { class: 'setup-card' }, el('h3', { text: 'Ajouter un membre de la famille' }), el('div', { class: 'setup-row' }, field('Prénom ou surnom', name), field('Rôle', role), add)));
      const active = profiles.filter(p => p.enabled).map(p => p.name);
      out.push(el('p', { text: 'Comptes actifs : ' + (active.join(', ') || 'aucun') + '.' }));
      return out;
    },
    async enfants() {
      const { profiles, categories, styles } = await api('/api/charly/profiles');
      const kids = profiles.filter(p => p.role === 'child');
      const out = [el('p', { text: 'Pour chaque enfant, choisissez les catégories et les styles autorisés. Sans choix, un enfant ne voit rien : rien n\'est autorisé par défaut. Les vidéos non classifiées restent toujours interdites aux enfants.' })];
      if (!kids.length) out.push(el('p', { text: 'Aucun compte enfant pour l\'instant : vous pourrez y revenir après en avoir créé un.' }));
      for (const k of kids) {
        const multi = (items, chosen) => { const s = el('select', { multiple: true, size: String(Math.min(6, items.length || 1)) }); for (const i of items) s.append(new Option(i, i, false, chosen.includes(i))); return s; };
        const cat = multi(categories, k.categories || []), sty = multi(styles, k.styles || []);
        const flags = Object.entries({ video_12: 'Vidéos 12+', video_16: 'Vidéos 16+', export: 'Exporter des livres', kindle: 'Envoyer vers la liseuse' })
          .map(([key, text]) => { const c = el('input', { type: 'checkbox' }); c.checked = Boolean(k.permissions?.[key]); return [key, c, field(text, c, 'setup-check')]; });
        const save = el('button', { type: 'button', text: 'Enregistrer' });
        save.addEventListener('click', () => busy(save, async () => {
          const pick = s => Array.from(s.selectedOptions, o => o.value);
          await api(`/api/admin/accounts/${encodeURIComponent(k.id)}`, 'PATCH', { categories: pick(cat), styles: pick(sty), permissions: Object.fromEntries(flags.map(([key, c]) => [key, c.checked])) });
          say(`Réglages de « ${k.name} » enregistrés.`);
        }));
        out.push(el('div', { class: 'setup-card' }, el('h3', { text: k.name }),
          el('div', { class: 'setup-row' }, field('Catégories autorisées', cat), field('Styles autorisés', sty)),
          el('div', { class: 'setup-row' }, ...flags.map(f => f[2]), save)));
      }
      return out;
    },
    bibliotheque() {
      const l = state.context.library;
      const out = [el('p', { text: `Dossier Calibre : ${l.calibreRoot}` }),
        el('p', { text: l.found ? `Bibliothèque Calibre trouvée. ${l.books || 0} livre(s) déjà indexé(s).` : 'Aucune bibliothèque Calibre (metadata.db) dans ce dossier. Vérifiez le disque, ou modifiez « calibreRoot » dans la configuration (docs/CONFIGURATION.md).' }),
        el('p', { text: 'L\'indexation lit votre bibliothèque Calibre sans jamais la modifier.' })];
      if (l.found) {
        const go = el('button', { type: 'button', class: 'setup-primary', text: 'Lancer l\'indexation' });
        go.addEventListener('click', () => busy(go, async () => { say('Indexation en cours…'); const r = await api('/api/scan', 'POST', {}); say(`Indexation terminée : ${r.count} livre(s).`); await refresh(); }));
        out.push(go);
      }
      return out;
    },
    videotheque() {
      const v = state.context.videos;
      const out = [el('p', { text: `Dossier des vidéos : ${v.videoRoot}` }),
        el('p', { text: v.connected ? `${v.count ?? 0} vidéo(s) déjà répertoriée(s).` : 'Dossier introuvable : disque débranché, ou vidéothèque non utilisée. Vous pouvez passer cette étape. Un disque absent n\'efface jamais le catalogue.' })];
      if (v.connected) {
        const go = el('button', { type: 'button', class: 'setup-primary', text: 'Répertorier les vidéos' });
        go.addEventListener('click', () => busy(go, async () => { say('Analyse en cours…'); await api('/api/videos/scan', 'POST', {}); await refresh(); say(`Terminé : ${state.context.videos.count ?? 0} vidéo(s).`); }));
        out.push(go, el('p', { text: 'Pensez ensuite à classer les vidéos (tout public, 12+, 16+, 18+) : celles qui ne sont pas classées restent invisibles pour les enfants.' }));
      }
      return out;
    },
    confidentialite() {
      return [el('p', { text: 'Le carnet de lecture de chacun est privé : livres lus, appréciations, commentaires, objectifs et statistiques. Personne d\'autre ne les voit, pas même l\'administrateur.' }),
        el('p', { text: 'Chacun peut partager volontairement, livre par livre, le fait de l\'avoir lu, son appréciation ou son commentaire. Un partage se retire à tout moment et disparaît aussitôt pour toute la famille.' }),
        el('p', { text: 'Les activités familiales (lectures à voix haute, soirées débat, suggestions des parents, lectures guidées) sont distinctes des carnets privés.' }),
        el('p', { text: 'Rien n\'est envoyé sur Internet, sauf si vous lancez une recherche de couverture ou d\'affiche.' })];
    },
    sauvegardes() {
      const b = state.context.backup;
      return [el('p', { text: `Dossier des sauvegardes : ${b.backupDir}` }),
        el('p', { text: b.last ? `Dernière sauvegarde valide : ${new Date(b.last).toLocaleString('fr-FR')}.` : 'Aucune sauvegarde pour l\'instant.' }),
        el('p', { text: 'Pour sauvegarder, lancez ./SAUVEGARDER.sh dans le dossier du programme ; Charly peut rester ouvert. Copiez régulièrement une sauvegarde sur un autre disque.' }),
        el('p', { text: 'Les livres et vidéos originaux ne sont pas copiés : sauvegardez-les avec vos outils habituels.' })];
    }
  };

  async function mark(step, value) { await api(`/api/admin/setup/${step}`, 'PUT', { status: value }); state.steps[step] = value; }

  async function show() {
    if (!state) await refresh();
    const step = state.order[index];
    title.textContent = NAMES[step];
    progress.textContent = `Étape ${index + 1} sur ${state.order.length}`;
    bar.replaceChildren(...state.order.map((s, i) => el('li', { 'data-state': state.steps[s] || '', 'aria-current': i === index ? 'step' : false })));
    body.replaceChildren(...await renderers[step](), status);
    const prev = el('button', { type: 'button', text: 'Précédent', disabled: index === 0 });
    prev.addEventListener('click', () => { index--; say(''); show(); });
    const skip = el('button', { type: 'button', text: 'Passer cette étape' });
    skip.addEventListener('click', () => busy(skip, async () => { await mark(step, 'passé'); next(); }));
    const done = el('button', { type: 'button', class: 'setup-primary', text: index === state.order.length - 1 ? 'Terminer' : 'Étape suivante' });
    done.addEventListener('click', () => busy(done, async () => { await mark(step, 'fait'); next(); }));
    const later = el('button', { type: 'button', text: 'Reprendre plus tard' });
    later.addEventListener('click', () => dialog.close());
    foot.replaceChildren(prev, later, el('span', { class: 'setup-spacer' }), skip, done);
    if (!dialog.open) dialog.showModal();
  }
  function next() {
    if (index < state.order.length - 1) { index++; say(''); show(); }
    else { dialog.close(); }
  }

  async function openSetup({ automatic = false } = {}) {
    await refresh();
    let postponed = false;
    try { postponed = Boolean(sessionStorage.getItem('charly-assistant-reporte')); } catch {}
    if (automatic && (state.done || postponed)) { decide(false); return; }
    if (automatic) decide(true);
    const first = state.order.findIndex(s => !state.steps[s]);
    index = first < 0 ? 0 : first;
    await show();
  }
  dialog.addEventListener('close', () => { try { sessionStorage.setItem('charly-assistant-reporte', '1'); } catch {} });

  // ---------- diagnostic ----------
  async function openDiagnostic() {
    title.textContent = 'Diagnostic de l\'installation';
    progress.textContent = 'Lecture seule : aucune donnée de lecture n\'est consultée.';
    bar.replaceChildren();
    body.replaceChildren(el('p', { text: 'Analyse en cours…' }), status);
    if (!dialog.open) dialog.showModal();
    try {
      const d = await api('/api/admin/diagnostic');
      const icon = { ok: '✓', avertissement: '!', erreur: '✗', 'ignoré': '–' };
      const list = el('ul', { class: 'setup-list' }, ...d.results.map(r => el('li', { 'data-status': r.status },
        el('span', { class: 'setup-icon', 'aria-hidden': 'true', text: icon[r.status] || '?' }),
        el('span', {}, el('strong', { text: r.label + ' : ' }), r.detail, el('span', { class: 'visually-hidden', text: ` (${r.status})` })),
        r.solution && r.status !== 'ok' ? el('span', { class: 'setup-solution', text: 'Que faire : ' + r.solution }) : null)));
      const c = d.catalogue;
      body.replaceChildren(
        el('p', { text: `Charly ${d.charly} · Node.js ${d.node} · ${d.platform}` }),
        el('p', { text: `Catalogue : ${c.books ?? '?'} livre(s), ${c.videos ?? '?'} vidéo(s), ${c.accounts.total ?? '?'} compte(s) dont ${c.accounts.pending ?? 0} en attente d'activation.` }),
        list,
        el('h3', { text: 'Erreurs récentes du serveur' }),
        d.recentErrors.length ? el('ul', {}, ...d.recentErrors.slice(0, 10).map(e => el('li', { text: `${new Date(e.at).toLocaleString('fr-FR')} — ${e.method} ${e.route} (${e.status})` }))) : el('p', { text: 'Aucune depuis le dernier démarrage.' }),
        el('p', {}, el('a', { href: '/api/admin/diagnostic/export', download: '', text: 'Télécharger le diagnostic anonymisé' }),
          ' — chemins et identifiants remplacés ; rien n\'est envoyé automatiquement. Joignez-le à un signalement de problème si vous le souhaitez.'),
        status);
    } catch (error) { say(error.message, 'erreur'); }
    const close = el('button', { type: 'button', class: 'setup-primary', text: 'Fermer' });
    close.addEventListener('click', () => dialog.close());
    foot.replaceChildren(el('span', { class: 'setup-spacer' }), close);
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.body.append(dialog);
    const nav = document.querySelector('nav[aria-label="Session Charly"]');
    for (const [text, action] of [['Assistant', () => openSetup()], ['Diagnostic', openDiagnostic]]) {
      const b = el('button', { type: 'button', text });
      b.addEventListener('click', () => action().catch(e => say(e.message, 'erreur')));
      nav?.append(b);
    }
    openSetup({ automatic: true }).catch(() => decide(false));
  });
  window.CharlySetup = { open: openSetup, diagnostic: openDiagnostic };
})();
