'use strict';
/* Charly v8.2 — Page d'accueil en rangées.
   GET /api/home?profile=&type=   → rangées prêtes à afficher (chaque livre est visible pour ce profil) :
     continuer   lectures en cours, puis tome suivant non lu des séries commencées
     conseils    livres conseillés par un parent (non lus)
     envies      mes envies récentes
     parceQue    « Parce que tu as aimé … » (un ou deux livres 😍 / 👍 récents)
     nouveautes  derniers ajouts non lus (un livre par série)
     famille     coups de cœur des autres lecteurs, non lus
     hasard      une sélection aléatoire de livres non lus, renouvelée à chaque visite */

const COLS = 'b.id,b.title,b.author,b.series,b.series_index,b.type,b.category,b.bd_style,b.book_style,b.hidden,b.cover_path,b.added_at,b.isbn';

module.exports = function mountHome(app, db, ctx) {
  const s = v => (v == null ? '' : String(v));
  const collator = new Intl.Collator('fr', { numeric: true });
  const norm = v => s(v).trim().toLocaleLowerCase('fr');
  const vol = b => { const n = Number(s(b.series_index).replace(',', '.')); return s(b.series_index) !== '' && Number.isFinite(n) ? n : 999999; };
  const styleOf = b => b.type === 'bd' ? b.bd_style : b.book_style;
  const pub = (b, extra) => ({ id: b.id, title: b.title, author: b.author, series: b.series || '', seriesIndex: b.series_index || '', type: b.type,
    style: styleOf(b) || '', coverUrl: b.cover_path ? `/cover/${encodeURIComponent(b.id)}` : '',
    reading: b.r_status ? { status: b.r_status, appreciation: b.r_appreciation || null } : null, ...(extra || {}) });

  app.get('/api/home', (req, res) => {
    const p = s(req.query.profile);
    if (!ctx.getProfiles().includes(p)) return res.status(403).json({ ok: false, error: 'Profil inconnu' });
    const type = ['livre', 'bd'].includes(s(req.query.type)) ? s(req.query.type) : '';
    try {
      // Tout le catalogue visible pour ce profil, avec son suivi (≈ 7 000 lignes : quelques millisecondes).
      const all = db.prepare(`SELECT ${COLS}, r.status r_status, r.appreciation r_appreciation, r.updated_at r_updated, r.finished_at r_finished, r.added_at r_added
          FROM books b LEFT JOIN charly_reading r ON r.book_id=b.id AND r.profile=? WHERE b.hidden=0`).all(p)
        .filter(ctx.visibilityFor ? ctx.visibilityFor(p) : b => ctx.isVisibleToProfile(b, p));
      // Doublons d'ISBN : une seule fiche (comme le catalogue).
      const seenIsbn = new Set();
      const books = all.filter(b => { const k = s(b.isbn).trim(); if (!k) return true; if (seenIsbn.has(k)) return false; seenIsbn.add(k); return true; });
      const inType = b => !type || b.type === type;
      const byId = new Map(books.map(b => [b.id, b]));
      const used = new Set();
      const take = (list, n, extra) => {
        const out = [];
        for (const b of list) { if (out.length >= n) break; if (used.has(b.id)) continue; used.add(b.id); out.push(pub(b, extra ? extra(b) : null)); }
        return out;
      };
      const unread = b => !b.r_status;
      const bySeries = new Map();
      for (const b of books) if (s(b.series).trim()) { const k = norm(b.series); if (!bySeries.has(k)) bySeries.set(k, []); bySeries.get(k).push(b); }
      for (const list of bySeries.values()) list.sort((a, c) => vol(a) - vol(c) || collator.compare(s(a.title), s(c.title)));
      const oneBySeries = list => { const seen = new Set(); return list.filter(b => { const k = norm(b.series); if (!k) return true; if (seen.has(k)) return false; seen.add(k); return true; }); };

      // 1. Continuer : en cours, puis tome suivant des séries commencées (lecture la plus récente d'abord)
      const enCours = books.filter(b => b.r_status === 'en_cours' && inType(b)).sort((a, c) => s(c.r_updated).localeCompare(s(a.r_updated)));
      const nextVolumes = [];
      const lastRead = new Map();
      for (const b of books) if (b.r_status === 'lu' && s(b.series).trim()) {
        const k = norm(b.series), when = s(b.r_finished || b.r_updated);
        if (!lastRead.has(k) || when > lastRead.get(k).when) lastRead.set(k, { when, b });
      }
      for (const [k, { when, b }] of [...lastRead].sort((x, y) => y[1].when.localeCompare(x[1].when))) {
        const list = bySeries.get(k) || [];
        const next = list.find(x => vol(x) > vol(b) && unread(x)) || (vol(b) === 999999 ? list.find(unread) : null);
        if (next && inType(next) && !enCours.includes(next)) nextVolumes.push({ next, after: b, when });
      }
      const continuer = take(enCours, 20, () => ({ reason: 'En cours' }))
        .concat(take(nextVolumes.map(x => x.next), 20 - Math.min(20, enCours.length), b => {
          const x = nextVolumes.find(v => v.next.id === b.id);
          return { reason: `Suite de ${x.after.series}` };
        }));

      // 2. Conseillés par les parents (non lus) : conseils personnels + sélection annuelle
      const picks = db.prepare('SELECT book_id, parent_profile, message FROM charly_parent_picks WHERE child_profile=? ORDER BY created_at DESC').all(p);
      const year = new Date().getFullYear();
      const plan = db.prepare("SELECT g.book_id,'Lecture guidée' AS added_by FROM charly_guided g JOIN charly_accounts a ON a.id=g.child_id WHERE a.legacy_key=? AND g.year=? ORDER BY g.book_id").all(p,year);
      const conseilsSrc = [];
      for (const x of picks) { const b = byId.get(x.book_id); if (b && b.r_status !== 'lu' && inType(b)) conseilsSrc.push([b, `💌 ${x.parent_profile}${x.message ? ' : ' + x.message : ''}`]); }
      for (const x of plan) { const b = byId.get(x.book_id); if (b && b.r_status !== 'lu' && inType(b) && !conseilsSrc.some(c => c[0] === b)) conseilsSrc.push([b, `📅 Choisi par ${x.added_by} pour ${year}`]); }
      const conseils = take(conseilsSrc.map(c => c[0]), 20, b => ({ reason: conseilsSrc.find(c => c[0] === b)[1] }));

      // 3. Mes envies
      const envies = take(books.filter(b => b.r_status === 'envie' && inType(b)).sort((a, c) => s(c.r_added).localeCompare(s(a.r_added))), 20);

      // 4. Parce que tu as aimé … (jusqu'à deux livres sources, de séries ou d'auteurs différents)
      const liked = books.filter(b => b.r_status === 'lu' && ['adore', 'bien'].includes(b.r_appreciation))
        .sort((a, c) => (a.r_appreciation === 'adore' ? 0 : 1) - (c.r_appreciation === 'adore' ? 0 : 1) || s(c.r_finished || c.r_updated).localeCompare(s(a.r_finished || a.r_updated)));
      const parceQue = [];
      const usedSources = new Set(), triedSources = new Set();
      // Index des non-lus par auteur et par genre : un score ≥ 3 exige l'un des deux
      // (lot 3g : évite de parcourir tout le catalogue pour chaque livre aimé).
      const byAuthor = new Map(), byStyle = new Map(), order = new Map(books.map((b, i) => [b, i]));
      const push = (map, k, b) => { if (!map.has(k)) map.set(k, []); map.get(k).push(b); };
      for (const b of books) if (unread(b) && inType(b)) { push(byAuthor, b.type + '|' + norm(b.author), b); const st = norm(styleOf(b)); if (st && st !== 'autre') push(byStyle, b.type + '|' + st, b); }
      for (const src of liked) {
        if (parceQue.length >= 2) break;
        const key = norm(src.series) || norm(src.author);
        if (usedSources.has(key)) continue;
        const st = norm(styleOf(src));
        const tryKey = key + '|' + src.type + '|' + norm(src.author) + '|' + st + '|' + src.category;
        if (triedSources.has(tryKey)) continue;
        triedSources.add(tryKey);
        const near = new Set([...(byAuthor.get(src.type + '|' + norm(src.author)) || []), ...(st && st !== 'autre' ? byStyle.get(src.type + '|' + st) || [] : [])]);
        const cands = [...near].filter(b => b.id !== src.id && norm(b.series) !== norm(src.series))
          .map(b => ({ b, score: (norm(b.author) === norm(src.author) ? 5 : 0) + (st && st !== 'autre' && norm(styleOf(b)) === st ? 3 : 0) + (b.category === src.category ? 1 : 0) }))
          .filter(x => x.score >= 3)
          .sort((a, c) => c.score - a.score || s(c.b.added_at).localeCompare(s(a.b.added_at)) || order.get(a.b) - order.get(c.b));
        // On ne « réserve » les livres que si la rangée est assez fournie pour être affichée.
        const pool = oneBySeries(cands.map(x => x.b)).filter(b => !used.has(b.id));
        if (pool.length < 3) continue;
        const items = take(pool, 14, b => ({ reason: norm(b.author) === norm(src.author) ? 'Même auteur' : 'Même genre' }));
        usedSources.add(key); parceQue.push({ source: pub(src), items });
      }

      // 5. Pépites de la famille (calculées avant les nouveautés : signal plus fort)
      const loved = db.prepare(`SELECT r.book_id,a.display_name AS name,r.profile FROM ${require('./privacy').shared}
        WHERE r.profile!=? AND r.appreciation='adore' AND s.share_rating=1 ORDER BY a.display_name`).all(p)
        .filter(x => ctx.getProfiles().includes(x.profile));
      const lovedBy = new Map();
      for (const x of loved) { if (!lovedBy.has(x.book_id)) lovedBy.set(x.book_id, []); lovedBy.get(x.book_id).push(x.name); }
      const famille = take(oneBySeries([...lovedBy.keys()].map(id => byId.get(id)).filter(b => b && unread(b) && inType(b))), 20,
        b => ({ reason: '😍 ' + lovedBy.get(b.id).join(', ') }));

      // 6. Nouveautés non lues (un livre par série)
      const nouveautes = take(oneBySeries(books.filter(b => unread(b) && inType(b) && b.added_at).sort((a, c) => s(c.added_at).localeCompare(s(a.added_at)))), 20,
        b => ({ reason: 'Ajouté le ' + new Date(b.added_at).toLocaleDateString('fr-FR') }));

      // 7. Au hasard : premiers tomes ou livres isolés, non lus
      const pool = books.filter(b => unread(b) && inType(b) && (!s(b.series).trim() || vol(b) <= 1));
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      const hasard = take(pool, 14);

      res.json({ ok: true, profile: p, type, counts: { visible: books.length, unread: books.filter(unread).length },
        rows: { continuer, conseils, envies, parceQue, nouveautes, famille, hasard } });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
  });
};
