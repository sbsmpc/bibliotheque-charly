'use strict';
/* Charly v7.4 — Carnet de lecture famille.
   v8.0 : le suivi de lecture vit dans charly_reading (voir reading-core.js).
   La table charly_shelf n'est plus écrite ; les routes historiques restent compatibles. */

const STATUSES = ['a_lire', 'en_cours', 'lu', 'abandonne'];
const toV8 = st => st === 'a_lire' ? 'envie' : st;
const COLS = 'b.id,b.title,b.author,b.series,b.series_index,b.type,b.category,b.bd_style,b.book_style,b.hidden';

module.exports = function mountFamily(app, db, ctx) {
  db.exec(`CREATE TABLE IF NOT EXISTS charly_shelf(
    profile TEXT NOT NULL, book_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('a_lire','en_cours','lu')),
    comment TEXT NOT NULL DEFAULT '',
    started_at TEXT, finished_at TEXT,
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(profile, book_id));
    CREATE INDEX IF NOT EXISTS idx_charly_shelf_profile ON charly_shelf(profile, status);`);

  // Recommandations éditoriales : une suggestion est attribuée à un enfant précis.
  db.exec(`CREATE TABLE IF NOT EXISTS charly_parent_picks (
    child_profile TEXT NOT NULL, book_id TEXT NOT NULL, parent_profile TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(child_profile,book_id));
    CREATE INDEX IF NOT EXISTS idx_charly_parent_picks_child ON charly_parent_picks(child_profile,created_at);`);

  const str = v => (v == null ? '' : String(v));
  const fail = (res, code, msg) => res.status(code).json({ ok: false, error: msg });
  const knownProfile = p => ctx.getProfiles().includes(p);
  const bookFor = id => db.prepare(`SELECT ${COLS} FROM books b WHERE b.id=?`).get(id);
  const canSee = (book, profile) => book && !book.hidden && ctx.isVisibleToProfile(book, profile);
  const pub = b => ({ id: b.id, title: b.title, author: b.author, series: b.series, seriesIndex: b.series_index, type: b.type });

  // Liste complète du carnet (format historique : a_lire / en_cours / lu, note sur 5 dérivée de l'appréciation).
  function shelfOf(profile) {
    return db.prepare(`
      SELECT ${COLS}, s.status, s.appreciation, s.comment, s.started_at, s.finished_at, s.added_at, r.rating
      FROM charly_reading s JOIN books b ON b.id=s.book_id
      JOIN charly_reading_stars r ON r.profile=s.profile AND r.book_id=s.book_id
      WHERE s.profile=?`).all(profile)
      .filter(r => canSee(r, profile))
      .map(r => ({ ...pub(r), status: r.status === 'envie' ? 'a_lire' : r.status, appreciation: r.appreciation, comment: r.comment,
                   rating: r.rating, startedAt: r.started_at, finishedAt: r.finished_at, addedAt: r.added_at }));
  }

  app.get('/api/family/shelf', (req, res) => {
    const profile = str(req.query.profile);
    if (!knownProfile(profile)) return fail(res, 403, 'Profil inconnu');
    const items = shelfOf(profile);
    const by = s => items.filter(i => i.status === s);
    const sortDate = k => (a, b) => str(b[k]).localeCompare(str(a[k]));
    res.json({ ok: true, aLire: by('a_lire').sort(sortDate('addedAt')),
      enCours: by('en_cours').sort(sortDate('startedAt')), lus: by('lu').sort(sortDate('finishedAt')) });
  });

  // Changer le statut, ajouter un petit avis, ou retirer du carnet (status:null).
  app.post('/api/family/shelf', (req, res) => {
    const profile = str(req.body.profile), bookId = str(req.body.bookId);
    if (!knownProfile(profile)) return fail(res, 403, 'Profil inconnu');
    const book = bookFor(bookId);
    if (!canSee(book, profile)) return fail(res, 404, 'Livre introuvable');
    const status = req.body.status == null ? null : str(req.body.status);
    if (status !== null && !STATUSES.includes(status)) return fail(res, 400, 'Statut invalide');
    const comment = req.body.comment == null ? null : str(req.body.comment).replace(/\s+/g, ' ').trim().slice(0, 300);

    try {
      ctx.setReading(profile, bookId, { status: status === null ? null : toV8(status), comment: comment === null ? undefined : comment });
    } catch (e) { return fail(res, e.status || 500, e.message); }
    res.json({ ok: true });
  });

  // Écho du bouton ♡ : ajoute/retire de « à lire » sans jamais rétrograder un livre en cours ou lu.
  app.post('/api/family/queue', (req, res) => {
    const profile = str(req.body.profile), bookId = str(req.body.bookId);
    if (!knownProfile(profile)) return fail(res, 403, 'Profil inconnu');
    if (req.body.queued) {
      if (!canSee(bookFor(bookId), profile)) return fail(res, 404, 'Livre introuvable');
      ctx.setReading(profile, bookId, { status: 'envie', onlyIfAbsent: true });
    } else if (db.prepare("SELECT 1 FROM charly_reading WHERE profile=? AND book_id=? AND status='envie'").get(profile, bookId)) {
      ctx.setReading(profile, bookId, { status: null });
    }
    res.json({ ok: true });
  });

  // « Ils ont aimé » : livres notés ≥ 4 par les autres, que ce profil n'a ni lus ni mis de côté.
  app.get('/api/family/tips', (req, res) => {
    const profile = str(req.query.profile);
    if (!knownProfile(profile)) return fail(res, 403, 'Profil inconnu');
    const rows = db.prepare(`
      SELECT ${COLS}, a.display_name liked_by, r.rating, r.appreciation
      FROM ${require('./privacy').shared} JOIN books b ON b.id=r.book_id
      WHERE s.share_rating=1 AND r.rating>=4 AND r.profile!=? AND b.hidden=0
        AND NOT EXISTS(SELECT 1 FROM charly_reading m WHERE m.profile=? AND m.book_id=b.id)
      ORDER BY r.updated_at DESC`).all(profile, profile);
    const map = new Map();
    for (const r of rows) {
      if (!canSee(r, profile)) continue;
      const e = map.get(r.id) || { ...pub(r), likedBy: [], score: 0 };
      e.likedBy.push({ profile: r.liked_by, rating: r.rating, appreciation: r.appreciation });
      e.score += r.rating;
      map.set(r.id, e);
    }
    res.json({ ok: true, tips: [...map.values()].sort((a, b) => b.score - a.score).slice(0, 12) });
  });

  function sharedHistory(child) {
    return db.prepare(`SELECT ${COLS}, CASE WHEN s.share_status=1 AND r.status='lu' THEN r.status END status,
      CASE WHEN s.share_rating=1 THEN r.rating END rating,
      CASE WHEN s.share_rating=1 THEN r.appreciation END appreciation,
      CASE WHEN s.share_comment=1 THEN private_reading.comment END comment
      FROM ${require('./privacy').shared} JOIN books b ON b.id=r.book_id WHERE r.profile=?
      AND ((s.share_status=1 AND r.status='lu') OR s.share_rating=1 OR s.share_comment=1)
      ORDER BY b.title`).all(child).filter(row=>canSee(row,child)).map(row=>({
        ...pub(row),status:row.status,rating:row.rating,appreciation:row.appreciation,comment:row.comment
      }));
  }

  // Historique complet : lecture, dates et avis, consultable dans la vue familiale.
  app.get('/api/family/history', (req, res) => {
    const admin = str(req.query.profile), child = str(req.query.child);
    if (!ctx.isAdminProfile(admin)) return fail(res, 403, 'Profil administrateur requis');
    if (!ctx.isChildProfile?.(child)) return fail(res, 400, 'Profil enfant invalide');
    const items = sharedHistory(child);
    res.json({ ok: true, child, items });
  });

  // Le parent peut proposer un ouvrage existant, avec un mot personnel.
  app.post('/api/family/picks', (req, res) => {
    const parent = str(req.body.profile), child = str(req.body.child), id = str(req.body.bookId);
    if (!ctx.isAdminProfile(parent)) return fail(res, 403, 'Profil administrateur requis');
    if (!ctx.isChildProfile?.(child)) return fail(res, 400, 'Profil enfant invalide');
    if (!canSee(bookFor(id), child)) return fail(res, 404, 'Livre indisponible pour ce profil');
    const message = str(req.body.message).replace(/\s+/g,' ').trim().slice(0, 500);
    if (req.body.remove === true) {
      db.prepare('DELETE FROM charly_parent_picks WHERE child_profile=? AND book_id=?').run(child,id);
    } else {
      db.prepare(`INSERT INTO charly_parent_picks(child_profile,book_id,parent_profile,message)
        VALUES(?,?,?,?) ON CONFLICT(child_profile,book_id) DO UPDATE SET
        parent_profile=excluded.parent_profile,message=excluded.message,created_at=CURRENT_TIMESTAMP`).run(child,id,parent,message);
    }
    res.json({ ok: true });
  });

  app.get('/api/family/picks', (req, res) => {
    const viewer = str(req.query.profile), child = str(req.query.child || viewer);
    if (!knownProfile(viewer) || !knownProfile(child)) return fail(res, 403, 'Profil inconnu');
    if (viewer !== child && !ctx.isAdminProfile(viewer)) return fail(res, 403, 'Accès refusé');
    if (!ctx.isChildProfile?.(child)) return fail(res,403,'Profil enfant invalide');
    const rows = db.prepare(`SELECT ${COLS}, p.message, a.display_name AS parent_name,p.created_at
      FROM charly_parent_picks p JOIN books b ON b.id=p.book_id
      JOIN charly_accounts a ON a.legacy_key=p.parent_profile AND a.role='admin'
      WHERE p.child_profile=? ORDER BY p.created_at DESC`).all(child);
    res.json({ok:true,picks:rows.filter(r=>canSee(r,child)).map(r=>({
      ...pub(r),message:r.message,from:r.parent_name,date:r.created_at
    }))});
  });

  // Recherche dans la totalité du catalogue pour préparer une recommandation.
  app.get('/api/family/search', (req, res) => {
    const parent = str(req.query.profile), child = str(req.query.child);
    if (!ctx.isAdminProfile(parent)) return fail(res, 403, 'Profil administrateur requis');
    if (!ctx.isChildProfile?.(child)) return fail(res, 400, 'Profil enfant invalide');
    const q = str(req.query.q).trim().slice(0,100);
    if (q.length < 2) return res.json({ ok:true, books:[] });
    const rows = db.prepare(`SELECT ${COLS} FROM books b WHERE b.hidden=0
      AND (b.title LIKE ? OR b.author LIKE ? OR b.series LIKE ?) ORDER BY b.title`)
      .all(...Array(3).fill('%'+q.replace(/[\%_]/g,'')+'%'));
    res.json({ok:true,books:rows.filter(b => canSee(b,child)).slice(0,30).map(pub)});
  });

  // Tableau de bord parent : réservé aux profils administrateurs.
  // (v9.0.0-rc.3) Suivi de la famille, choix de la famille du 28/11/2026 : l'administrateur voit
  // ce que lisent les enfants (statut et dates : envie, en cours, lu). Les notes, appréciations et
  // commentaires restent privés, sauf partage explicite de l'enfant. Les comptes adultes ne sont
  // jamais concernés. L'enfant en est informé dans « Mes lectures ».
  app.get('/api/admin/family-overview', (req, res) => {
    const admin = str(req.query.profile);
    if (!ctx.isAdminProfile(admin)) return fail(res, 403, 'Action réservée à un profil administrateur');
    const year = new Date().getFullYear();
    const rows = db.prepare(`SELECT ${COLS}, r.status, r.started_at, r.finished_at, r.updated_at,
        CASE WHEN s.share_rating=1 THEN r.appreciation END appreciation,
        CASE WHEN s.share_rating=1 THEN st.rating END rating,
        CASE WHEN s.share_comment=1 THEN r.comment END comment
      FROM charly_reading r JOIN books b ON b.id=r.book_id
      JOIN charly_accounts a ON a.legacy_key=r.profile AND a.enabled=1 AND a.tombstone=0 AND a.role='child'
      LEFT JOIN charly_reading_shares s ON s.account_id=a.id AND s.book_id=r.book_id
      LEFT JOIN charly_reading_stars st ON st.profile=r.profile AND st.book_id=r.book_id
      WHERE r.profile=? ORDER BY COALESCE(r.finished_at, r.started_at, r.updated_at) DESC`);
    const children = ctx.getProfiles().filter(p => ctx.isChildProfile?.(p)).map(profile => {
      const items = rows.all(profile).filter(row => canSee(row, profile)).map(row => ({ ...pub(row), status: row.status,
        startedAt: row.started_at, finishedAt: row.finished_at, appreciation: row.appreciation || null, rating: row.rating || null, comment: row.comment || null }));
      const by = st => items.filter(i => i.status === st);
      const guided = db.prepare(`SELECT ${COLS},g.year,g.note FROM charly_guided g JOIN books b ON b.id=g.book_id
        JOIN charly_accounts a ON a.id=g.child_id WHERE a.legacy_key=? ORDER BY g.year,b.title`)
        .all(profile).filter(row => canSee(row, profile)).map(row => ({ ...pub(row), year: row.year, note: row.note }));
      return { profile,
        counts: { enCours: by('en_cours').length, lus: by('lu').length, envies: by('envie').length,
          lusCetteAnnee: by('lu').filter(i => String(i.finishedAt || '').startsWith(String(year))).length },
        enCours: by('en_cours').slice(0, 10), recents: by('lu').slice(0, 8), envies: by('envie').slice(0, 8), guided };
    });
    res.json({ ok: true, year, children });
  });

  app.get('/api/family/dashboard', (req, res) => {
    const admin = str(req.query.profile);
    if (!ctx.isAdminProfile(admin)) return fail(res, 403, 'Action réservée à un profil administrateur');
    const members = ctx.getProfiles().filter(p => ctx.isChildProfile?.(p)).map(profile => {
      const items = sharedHistory(profile);
      const guided=db.prepare(`SELECT ${COLS},g.year,g.note FROM charly_guided g JOIN books b ON b.id=g.book_id
        JOIN charly_accounts a ON a.id=g.child_id WHERE a.legacy_key=? ORDER BY g.year,b.title`)
        .all(profile).filter(row=>canSee(row,profile)).map(row=>({...pub(row),year:row.year,note:row.note}));
      return {profile,lus:items.filter(i=>i.status==='lu').length,derniers:items.slice(0,3),enCours:[],guided};
    });
    res.json({ ok: true, members });
  });
};
