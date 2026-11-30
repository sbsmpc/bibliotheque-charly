'use strict';
// Recherche de l'aide : cherche dans les titres et le texte de toutes les pages, sans rien envoyer ailleurs.
(() => {
  const form = document.querySelector('.aide-search');
  if (!form) return;
  const input = form.querySelector('input'), count = document.getElementById('aideCount'), list = document.getElementById('aideResults');
  const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // Petits mots ignorés : « mot de passe » cherche « mot » et « passe », puis préfère l'expression exacte.
  const STOP = new Set('de des du la le les un une et en au aux a l d un ou par pour sur dans ce qui que je'.split(' '));
  let index = null, timer = null;
  const load = () => index || (index = fetch(form.dataset.index).then(r => r.json()).then(rows => rows.map(r => ({ ...r, key: norm(r.title + ' ' + r.heading + ' ' + r.text), head: norm(r.heading) }))));
  function snippet(text, words) {
    const n = norm(text), at = Math.max(0, Math.min(...words.map(w => n.indexOf(w)).filter(i => i >= 0)) - 60);
    const s = (at ? '…' : '') + text.slice(at, at + 180) + (text.length > at + 180 ? '…' : '');
    const frag = document.createDocumentFragment();
    let rest = s;
    while (rest) {
      const nr = norm(rest);
      const hits = words.map(w => [nr.indexOf(w), w.length]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0]);
      if (!hits.length) { frag.append(rest); break; }
      const [i, len] = hits[0];
      frag.append(rest.slice(0, i));
      const m = document.createElement('mark'); m.textContent = rest.slice(i, i + len); frag.append(m);
      rest = rest.slice(i + len);
    }
    return frag;
  }
  async function search() {
    const phrase = norm(input.value).trim().replace(/\s+/g, ' ');
    const words = phrase.split(' ').filter(w => w.length > 1 && !STOP.has(w));
    list.replaceChildren();
    if (!words.length) { count.textContent = ''; return; }
    let rows;
    try { rows = await load(); } catch { count.textContent = 'Recherche indisponible.'; return; }
    const found = rows.filter(r => words.every(w => r.key.includes(w)))
      .map(r => ({ r, score: (r.key.includes(phrase) ? 5 : 0) + (r.head.includes(phrase) ? 10 : 0) + words.filter(w => r.head.includes(w)).length * 3 + words.filter(w => norm(r.title).includes(w)).length }))
      .sort((a, b) => b.score - a.score).slice(0, 20);
    count.textContent = found.length ? `${found.length} résultat${found.length > 1 ? 's' : ''}${found.length === 20 ? ' (les 20 premiers)' : ''}.` : 'Aucun résultat. Essayez un autre mot.';
    for (const { r } of found) {
      const li = document.createElement('li'), a = document.createElement('a');
      a.href = r.href; a.textContent = r.heading === r.title ? r.title : `${r.title} › ${r.heading}`;
      const small = document.createElement('small'); small.append(snippet(r.text, norm(r.text).includes(phrase) ? [phrase] : words));
      li.append(a, small); list.append(li);
    }
  }
  form.addEventListener('submit', e => { e.preventDefault(); search(); });
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 200); });
  const q = new URLSearchParams(location.search).get('q');
  if (q) { input.value = q; search(); }
})();
