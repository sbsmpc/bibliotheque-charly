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
      SELECT ${COLS}, r.profile liked_by, r.rating, r.appreciation
      FROM charly_reading_stars r JOIN books b ON b.id=r.book_id
      WHERE r.rating>=4 AND r.profile!=? AND b.hidden=0
        AND NOT EXISTS(SELECT 1 FROM charly_reading m WHERE m.profile=? AND m.book_id=b.id)
      ORDER BY r.updated_at DESC LIMIT 400`).all(profile, profile);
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

  // Historique complet : lecture, dates et avis, consultable dans la vue familiale.
  app.get('/api/family/history', (req, res) => {
    const admin = str(req.query.profile), child = str(req.query.child);
    if (!ctx.isAdminProfile(admin)) return fail(res, 403, 'Profil administrateur requis');
    if (!knownProfile(child) || ctx.isAdminProfile(child)) return fail(res, 400, 'Profil enfant invalide');
    const items = shelfOf(child).sort((a,b) => str(b.finishedAt || b.startedAt || b.addedAt).localeCompare(str(a.finishedAt || a.startedAt || a.addedAt)));
    res.json({ ok: true, child, items });
  });

  // Le parent peut proposer un ouvrage existant, avec un mot personnel.
  app.post('/api/family/picks', (req, res) => {
    const parent = str(req.body.profile), child = str(req.body.child), id = str(req.body.bookId);
    if (!ctx.isAdminProfile(parent)) return fail(res, 403, 'Profil administrateur requis');
    if (!knownProfile(child) || ctx.isAdminProfile(child)) return fail(res, 400, 'Profil enfant invalide');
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
    const rows = db.prepare(`SELECT ${COLS}, p.message, p.parent_profile, p.created_at,
      CASE r.status WHEN 'envie' THEN 'a_lire' ELSE r.status END reading_status,
      COALESCE(r.rating,0) rating, r.appreciation
      FROM charly_parent_picks p JOIN books b ON b.id=p.book_id
      LEFT JOIN charly_reading_stars r ON r.profile=p.child_profile AND r.book_id=p.book_id
      WHERE p.child_profile=? ORDER BY p.created_at DESC`).all(child);
    res.json({ ok: true, picks: rows.filter(r => canSee(r,child)).map(r => ({ ...pub(r),
      message:r.message, from:r.parent_profile, date:r.created_at,
      status:r.reading_status || null, rating:r.rating, appreciation:r.appreciation || null })) });
  });

  // Recherche dans la totalité du catalogue pour préparer une recommandation.
  app.get('/api/family/search', (req, res) => {
    const parent = str(req.query.profile), child = str(req.query.child);
    if (!ctx.isAdminProfile(parent)) return fail(res, 403, 'Profil administrateur requis');
    if (!knownProfile(child) || ctx.isAdminProfile(child)) return fail(res, 400, 'Profil enfant invalide');
    const q = str(req.query.q).trim().slice(0,100);
    if (q.length < 2) return res.json({ ok:true, books:[] });
    const rows = db.prepare(`SELECT ${COLS} FROM books b WHERE b.hidden=0
      AND (b.title LIKE ? OR b.author LIKE ? OR b.series LIKE ?) ORDER BY b.title LIMIT 150`)
      .all(...Array(3).fill('%'+q.replace(/[\%_]/g,'')+'%'));
    res.json({ok:true,books:rows.filter(b => canSee(b,child)).slice(0,30).map(pub)});
  });

  // Tableau de bord parent : réservé aux profils administrateurs.
  app.get('/api/family/dashboard', (req, res) => {
    const admin = str(req.query.profile);
    if (!ctx.isAdminProfile(admin)) return fail(res, 403, 'Action réservée à un profil administrateur');
    const since = db.prepare("SELECT datetime('now','-30 days') d").get().d;
    const year = new Date().getFullYear() + '-01-01';
    const members = ctx.getProfiles().filter(p => !ctx.isAdminProfile(p)).map(p => {
      const items = shelfOf(p), lus = items.filter(i => i.status === 'lu');
      const log = db.prepare('SELECT finished_at FROM charly_reading_log WHERE profile=?').all(p).map(l => str(l.finished_at));
      return {
        profile: p,
        aLire: items.filter(i => i.status === 'a_lire').length,
        enCours: items.filter(i => i.status === 'en_cours').map(i => ({ id: i.id, title: i.title, since: i.startedAt })),
        lus: lus.length,
        lusCetteAnnee: log.filter(d => d >= year).length,
        lus30j: log.filter(d => d >= since.slice(0, 10)).length,
        coupsDeCoeur: lus.filter(i => i.appreciation === 'adore').length,
        noteMoyenne: null,
        derniers: lus.sort((a, b) => str(b.finishedAt).localeCompare(str(a.finishedAt))).slice(0, 3)
          .map(i => ({ id: i.id, title: i.title, rating: i.rating, appreciation: i.appreciation, comment: i.comment })),
      };
    });
    res.json({ ok: true, members });
  });
};
