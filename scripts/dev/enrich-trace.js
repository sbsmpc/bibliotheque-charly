'use strict';
/* Recherche réelle pour UN livre, avec le détail de chaque étape (Google Books, Open Library).
   N'écrit rien nulle part. Usage :
     node scripts/dev/enrich-trace.js "Titre complet" "Auteur" ["Série"] ["ISBN"]
   Exemple :
     node scripts/dev/enrich-trace.js "Astérix et Obélix - 02 - La Serpe d'or" "René Goscinny" "Astérix et Obélix" */
const externalNet = require('../../external-net').create({ enabled: true });
const enrich = require('../../enrich');
const { ownTitle } = require('../../summaries');

const [title, author = '', series = '', isbn = ''] = process.argv.slice(2);
if (!title) { console.error('Usage : node scripts/dev/enrich-trace.js "Titre" "Auteur" ["Série"] ["ISBN"]'); process.exit(2); }
const ALLOWED = ['www.googleapis.com', 'openlibrary.org', 'covers.openlibrary.org'];
const fetchJson = async url => {
  const t = Date.now();
  try {
    const r = await externalNet.fetchJson(url, { allowed: ALLOWED, timeout: url.includes('openlibrary.org') ? 25000 : 8000 });
    const n = Array.isArray(r.data?.items) ? `${r.data.items.length} fiche(s)` : Array.isArray(r.data?.docs) ? `${r.data.docs.length} fiche(s)` : '';
    console.log(`  ${r.status} en ${((Date.now() - t) / 1000).toFixed(1)} s ${n}  ${decodeURIComponent(url)}`);
    for (const d of (r.data?.docs || []).slice(0, 5)) console.log(`      · « ${d.title} » — ${(d.author_name || []).join(', ')} — ${(d.isbn || []).length} ISBN` + (d.editions?.docs?.[0] ? ` — édition : « ${d.editions.docs[0].title} » ${(d.editions.docs[0].language || []).join(',')} ${(d.editions.docs[0].isbn || []).join(' ')}` : ''));
    for (const v of (r.data?.items || []).slice(0, 5).map(i => i.volumeInfo || {})) console.log(`      · « ${v.title} » — ${(v.authors || []).join(', ')} — ${v.language || ''}`);
    return r;
  } catch (e) { console.log(`  ÉCHEC en ${((Date.now() - t) / 1000).toFixed(1)} s : ${e.message}${e.cause ? ' (cause : ' + (e.cause.code || '') + ' ' + (e.cause.message || e.cause) + ')' : ''}  ${decodeURIComponent(url)}`); throw e; }
};
(async () => {
  const book = { title, author, series, isbn };
  console.log(`Livre : « ${title} » — titre cherché : « ${ownTitle(book)} » — auteur : « ${author} »`);
  const want = enrich.wantedFields(book, ['summary', 'isbn', 'author']);
  console.log('Champs cherchés :', Object.keys(want).filter(k => want[k]).join(', ') || 'aucun');
  const r = await enrich.lookup(book, fetchJson, want, {});
  console.log('\nTrace :', r.trace.join(' · ') || '—');
  console.log('Résultat :', JSON.stringify({ isbn: r.isbn, author: r.author, summary: r.summary ? r.summary.slice(0, 120) + '…' : undefined, sources: r.sources }, null, 2));
})().catch(e => { console.error('Erreur :', e.message); process.exit(1); });
