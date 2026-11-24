'use strict';
/* Charly v8.0 — Suivi de lecture unifié.

   Une seule source de vérité : la table charly_reading (une ligne par lecteur et par livre)
   et charly_reading_log (une ligne par lecture terminée, pour les relectures).

     status        envie | en_cours | lu | abandonne
     appreciation  adore (😍) | bien (👍) | moyen (😐) | pas_aime (👎) | NULL (pas d'avis)
     finished_at   date de la dernière lecture terminée (AAAA-MM-JJ) ou NULL = date inconnue

   Les anciennes tables `ratings` (lu + étoiles) et `charly_shelf` (carnet) sont migrées
   une seule fois puis conservées telles quelles, sans plus être modifiées : un retour
   en v7 reste possible. Deux vues de compatibilité exposent les données sous l'ancienne forme
   pour le code de lecture existant (statistiques, recommandations). */

const STATUSES = ['envie', 'en_cours', 'lu', 'abandonne'];
const APPRECIATIONS = ['adore', 'bien', 'moyen', 'pas_aime'];
const MIGRATION_KEY = 'reading_v8_migrated';

// Conversion décidée pour la v8 : ≥ 4 étoiles = 😍, 3 = 👍, 2 = 😐, 1 = 👎.
// 0 étoile signifiait « lu, sans note » dans la v7 : le livre reste lu, sans appréciation.
function appreciationFromStars(stars) {
  const n = Number(stars) || 0;
  if (n >= 4) return 'adore';
  if (n === 3) return 'bien';
  if (n === 2) return 'moyen';
  if (n === 1) return 'pas_aime';
  return null;
}
// Sens inverse, uniquement pour les vues de compatibilité (pondération des suggestions).
const STARS_SQL = "CASE appreciation WHEN 'adore' THEN 5 WHEN 'bien' THEN 3 WHEN 'moyen' THEN 2 WHEN 'pas_aime' THEN 1 ELSE 0 END";

const today = () => new Date().toISOString().slice(0, 10);
const dayOf = v => {
  const s = v == null ? '' : String(v).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};
function validDate(v) {
  const s = dayOf(v);
  if (!s) return false;
  const d = new Date(s + 'T12:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && s <= today() && s >= '1900-01-01';
}

function installSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS charly_meta(key TEXT PRIMARY KEY, value TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS charly_reading(
      profile TEXT NOT NULL, book_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('envie','en_cours','lu','abandonne')),
      appreciation TEXT CHECK(appreciation IS NULL OR appreciation IN ('adore','bien','moyen','pas_aime')),
      comment TEXT NOT NULL DEFAULT '',
      started_at TEXT, finished_at TEXT,
      added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(profile, book_id));
    CREATE INDEX IF NOT EXISTS idx_charly_reading_status ON charly_reading(profile, status);
    CREATE INDEX IF NOT EXISTS idx_charly_reading_book ON charly_reading(book_id);
    CREATE TABLE IF NOT EXISTS charly_reading_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile TEXT NOT NULL, book_id TEXT NOT NULL,
      finished_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_charly_reading_log ON charly_reading_log(profile, book_id);
    DROP VIEW IF EXISTS charly_reading_stars;
    CREATE VIEW charly_reading_stars AS
      SELECT profile, book_id,
             CASE WHEN status='lu' THEN 1 ELSE 0 END AS read,
             ${STARS_SQL} AS rating,
             status, appreciation, finished_at, updated_at
      FROM charly_reading;
    DROP VIEW IF EXISTS charly_shelf_v8;
    CREATE VIEW charly_shelf_v8 AS
      SELECT profile, book_id, CASE status WHEN 'envie' THEN 'a_lire' ELSE status END AS status,
             comment, started_at, finished_at, added_at, updated_at
      FROM charly_reading;
  `);
  // v8.0.1 : une date « approximative » = date d'enregistrement v7, pas une date de lecture saisie.
  if (!db.prepare('PRAGMA table_info(charly_reading_log)').all().some(c => c.name === 'approx'))
    db.exec('ALTER TABLE charly_reading_log ADD COLUMN approx INTEGER NOT NULL DEFAULT 0');
  migrate(db);
  restoreLegacyDates(db);
  recoverLegacyInterlude(db);
}

/* v8.0.1 — correctif : la v8.0 migrait les anciens « lus » sans date, ce qui vidait « Mon année ».
   On leur rend la date qu'affichait la v7 (date d'enregistrement dans Charly), marquée approximative.
   Ne touche que les lectures créées par la migration et restées sans date. */
function restoreLegacyDates(db) {
  const KEY = 'reading_v8_dates_restored';
  if (db.prepare('SELECT 1 FROM charly_meta WHERE key=?').get(KEY)) return;
  const migratedAt = db.prepare('SELECT updated_at FROM charly_meta WHERE key=?').get(MIGRATION_KEY)?.updated_at;
  let restored = 0;
  db.transaction(() => {
    if (migratedAt && tableExists(db, 'ratings')) {
      const rows = db.prepare(`SELECT l.id, l.profile, l.book_id, r.updated_at FROM charly_reading_log l
        JOIN ratings r ON r.profile=l.profile AND r.book_id=l.book_id
        WHERE l.finished_at IS NULL AND l.created_at <= ? AND r.updated_at IS NOT NULL`).all(migratedAt);
      const upd = db.prepare('UPDATE charly_reading_log SET finished_at=?, approx=1 WHERE id=?');
      const refresh = db.prepare(`UPDATE charly_reading SET finished_at=(SELECT MAX(finished_at) FROM charly_reading_log WHERE profile=? AND book_id=?)
        WHERE profile=? AND book_id=?`);
      for (const r of rows) {
        const d = dayOf(r.updated_at);
        if (!d) continue;
        upd.run(d, r.id); refresh.run(r.profile, r.book_id, r.profile, r.book_id); restored++;
      }
    }
    db.prepare('INSERT INTO charly_meta(key,value) VALUES(?,?)').run(KEY, String(restored));
  })();
  if (restored) console.log(`Charly v8.0.1 : ${restored} dates de lecture v7 rétablies`);
}

/* v8.3 — rattrapage d'une période passée sur un serveur v7.
   La v8 ne modifie jamais `ratings` ni `charly_shelf`. Toute ligne de ces tables modifiée après la
   migration v8 vient donc d'un serveur v7 réinstallé entre-temps (c'est ce qu'a provoqué, le
   23/11/2026, une v8.3 construite par erreur à partir de la v7.22). On reporte ces lectures dans le
   suivi v8, sans jamais rien effacer ni rétrograder :
     - un livre coché « lu » ou noté devient « Lu » (date = jour de l'enregistrement, approximative),
       et une note en étoiles donne l'appréciation correspondante ;
     - le carnet v7 (« à lire », « en cours », « lu » avec date) complète le suivi ;
     - un livre décoché ou retiré pendant la période v7 n'est PAS retiré du suivi v8 : il est seulement compté.
   Le traitement retient l'horodatage le plus récent déjà repris : il peut tourner à chaque démarrage. */
const INTERLUDE_KEY = 'reading_v7_interlude_until';
const stampOf = v => v == null ? '' : String(v).trim().replace('T', ' ').slice(0, 19);
function recoverLegacyInterlude(db) {
  const migratedAt = stampOf(db.prepare('SELECT updated_at FROM charly_meta WHERE key=?').get(MIGRATION_KEY)?.updated_at);
  if (!migratedAt) return null;
  const done = stampOf(db.prepare('SELECT value FROM charly_meta WHERE key=?').get(INTERLUDE_KEY)?.value);
  const since = done > migratedAt ? done : migratedAt;
  const report = { lus: 0, appreciations: 0, envies: 0, enCours: 0, datesCompletees: 0, commentaires: 0, decochesIgnores: 0 };
  let until = since;
  const getCur = db.prepare('SELECT * FROM charly_reading WHERE profile=? AND book_id=?');
  const insert = db.prepare(`INSERT INTO charly_reading(profile,book_id,status,appreciation,comment,started_at,finished_at,added_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?)`);
  const setLu = db.prepare(`UPDATE charly_reading SET status='lu', appreciation=COALESCE(?,appreciation), updated_at=? WHERE profile=? AND book_id=?`);
  const setAppr = db.prepare('UPDATE charly_reading SET appreciation=?, updated_at=? WHERE profile=? AND book_id=?');
  const setEnCours = db.prepare("UPDATE charly_reading SET status='en_cours', started_at=COALESCE(started_at,?), updated_at=? WHERE profile=? AND book_id=?");
  const setComment = db.prepare("UPDATE charly_reading SET comment=? WHERE profile=? AND book_id=? AND comment=''");
  const log = db.prepare('INSERT INTO charly_reading_log(profile,book_id,finished_at,approx) VALUES(?,?,?,?)');
  const vagueLog = db.prepare('SELECT id FROM charly_reading_log WHERE profile=? AND book_id=? AND (finished_at IS NULL OR approx=1) ORDER BY id DESC LIMIT 1');
  const sameLog = db.prepare('SELECT 1 FROM charly_reading_log WHERE profile=? AND book_id=? AND finished_at=?');
  const fixLog = db.prepare('UPDATE charly_reading_log SET finished_at=?, approx=0 WHERE id=?');
  const refresh = db.prepare(`UPDATE charly_reading SET finished_at=(SELECT MAX(finished_at) FROM charly_reading_log WHERE profile=? AND book_id=?)
    WHERE profile=? AND book_id=?`);
  const markLu = (p, b, appreciation, day, approx, stamp) => {
    const cur = getCur.get(p, b);
    if (!cur) insert.run(p, b, 'lu', appreciation, '', null, day, stamp, stamp);
    else setLu.run(appreciation, stamp, p, b);
    log.run(p, b, day, approx); refresh.run(p, b, p, b); report.lus++;
  };
  db.transaction(() => {
    if (tableExists(db, 'ratings')) {
      for (const r of db.prepare('SELECT profile,book_id,read,rating,updated_at FROM ratings').all()) {
        const stamp = stampOf(r.updated_at);
        if (!stamp || stamp <= since) continue;
        if (stamp > until) until = stamp;
        const appreciation = appreciationFromStars(r.rating);
        const cur = getCur.get(r.profile, r.book_id);
        if (!r.read && !appreciation) { if (cur && cur.status === 'lu') report.decochesIgnores++; continue; }
        if (!cur || cur.status !== 'lu') markLu(r.profile, r.book_id, appreciation, dayOf(stamp), 1, stamp);
        else if (appreciation && appreciation !== cur.appreciation) { setAppr.run(appreciation, stamp, r.profile, r.book_id); report.appreciations++; }
      }
    }
    if (tableExists(db, 'charly_shelf')) {
      for (const s of db.prepare('SELECT * FROM charly_shelf').all()) {
        const stamp = stampOf(s.updated_at || s.added_at);
        if (!stamp || stamp <= since) continue;
        if (stamp > until) until = stamp;
        const status = s.status === 'a_lire' ? 'envie' : s.status;
        let cur = getCur.get(s.profile, s.book_id);
        if (status === 'lu') {
          const day = dayOf(s.finished_at);
          if (!cur || cur.status !== 'lu') markLu(s.profile, s.book_id, null, day, day ? 0 : 1, stamp);
          else if (day && !sameLog.get(s.profile, s.book_id, day)) {
            const vague = vagueLog.get(s.profile, s.book_id);
            if (vague) { fixLog.run(day, vague.id); refresh.run(s.profile, s.book_id, s.profile, s.book_id); report.datesCompletees++; }
          }
        } else if (status === 'en_cours') {
          if (!cur) { insert.run(s.profile, s.book_id, 'en_cours', null, s.comment || '', s.started_at || stamp, null, stamp, stamp); report.enCours++; }
          else if (cur.status === 'envie') { setEnCours.run(s.started_at || stamp, stamp, s.profile, s.book_id); report.enCours++; }
        } else if (status === 'envie' && !cur) {
          insert.run(s.profile, s.book_id, 'envie', null, s.comment || '', null, null, stamp, stamp); report.envies++;
        }
        if (s.comment && setComment.run(s.comment, s.profile, s.book_id).changes) report.commentaires++;
      }
    }
    db.prepare('INSERT INTO charly_meta(key,value,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=CURRENT_TIMESTAMP').run(INTERLUDE_KEY, until);
  })();
  const total = report.lus + report.appreciations + report.envies + report.enCours + report.datesCompletees + report.commentaires;
  if (total || report.decochesIgnores) console.log('Charly v8.3 : lectures enregistrées par un serveur v7 reprises dans le suivi', report);
  return report;
}

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function migrate(db) {
  if (db.prepare('SELECT 1 FROM charly_meta WHERE key=?').get(MIGRATION_KEY)) return null;
  const report = { fromRatings: 0, fromShelf: 0, adore: 0, bien: 0, moyen: 0, pas_aime: 0, sansAvis: 0, envies: 0, enCours: 0, datesConnues: 0 };
  const upsert = db.prepare(`INSERT INTO charly_reading(profile,book_id,status,appreciation,comment,started_at,finished_at,added_at,updated_at)
    VALUES(@profile,@book_id,@status,@appreciation,@comment,@started_at,@finished_at,@added_at,@updated_at)
    ON CONFLICT(profile,book_id) DO UPDATE SET
      status=excluded.status, appreciation=COALESCE(charly_reading.appreciation, excluded.appreciation),
      comment=CASE WHEN excluded.comment!='' THEN excluded.comment ELSE charly_reading.comment END,
      started_at=COALESCE(excluded.started_at, charly_reading.started_at),
      finished_at=COALESCE(excluded.finished_at, charly_reading.finished_at),
      added_at=MIN(charly_reading.added_at, excluded.added_at)`);
  db.transaction(() => {
    const rows = new Map();
    const key = (p, b) => p + '\u0000' + b;
    if (tableExists(db, 'ratings')) {
      for (const r of db.prepare('SELECT profile,book_id,read,rating,updated_at FROM ratings').all()) {
        const appreciation = appreciationFromStars(r.rating);
        // Une note sans case « lu » cochée signifie quand même que le livre a été lu.
        if (!r.read && !appreciation) continue;
        const stamp = r.updated_at || new Date().toISOString().replace('T', ' ').slice(0, 19);
        rows.set(key(r.profile, r.book_id), { profile: r.profile, book_id: r.book_id, status: 'lu', appreciation,
          comment: '', started_at: null, finished_at: dayOf(stamp), approx: 1, added_at: stamp, updated_at: stamp });
        report.fromRatings++;
      }
    }
    if (tableExists(db, 'charly_shelf')) {
      for (const s of db.prepare('SELECT * FROM charly_shelf').all()) {
        const k = key(s.profile, s.book_id), cur = rows.get(k);
        const status = s.status === 'a_lire' ? 'envie' : s.status;
        const base = cur || { profile: s.profile, book_id: s.book_id, appreciation: null, comment: '', started_at: null, finished_at: null,
          added_at: s.added_at, updated_at: s.updated_at };
        // Un livre déjà marqué lu ne redescend jamais en « envie » ou « en cours ».
        base.status = cur && cur.status === 'lu' ? 'lu' : status;
        if (s.comment) base.comment = s.comment;
        if (s.started_at) base.started_at = s.started_at;
        if (base.status === 'lu' && dayOf(s.finished_at)) { base.finished_at = dayOf(s.finished_at); base.approx = 0; }
        if (s.added_at && (!base.added_at || s.added_at < base.added_at)) base.added_at = s.added_at;
        rows.set(k, base);
        report.fromShelf++;
      }
    }
    const log = db.prepare('INSERT INTO charly_reading_log(profile,book_id,finished_at,approx) VALUES(?,?,?,?)');
    for (const r of rows.values()) {
      upsert.run({ profile: r.profile, book_id: r.book_id, status: r.status, appreciation: r.appreciation, comment: r.comment, started_at: r.started_at, finished_at: r.finished_at, added_at: r.added_at, updated_at: r.updated_at });
      if (r.status === 'lu') {
        log.run(r.profile, r.book_id, r.finished_at, r.approx ? 1 : 0);
        if (r.finished_at && !r.approx) report.datesConnues++;
        report[r.appreciation || 'sansAvis']++;
      } else if (r.status === 'envie') report.envies++;
      else if (r.status === 'en_cours') report.enCours++;
    }
    db.prepare('INSERT INTO charly_meta(key,value) VALUES(?,?)').run(MIGRATION_KEY, JSON.stringify(report));
  })();
  console.log('Charly v8 : suivi de lecture migré', report);
  return report;
}

function mount(app, db, ctx) {
  const s = v => (v == null ? '' : String(v));
  const fail = (res, code, error) => res.status(code).json({ ok: false, error });
  const known = p => ctx.getProfiles().includes(p);
  const COLS = 'b.id,b.title,b.author,b.series,b.series_index,b.type,b.category,b.bd_style,b.book_style,b.hidden,b.cover_path,b.added_at,b.formats';
  const bookFor = id => db.prepare(`SELECT ${COLS} FROM books b WHERE b.id=?`).get(id);
  const canSee = (book, profile) => !!book && ctx.isVisibleToProfile(book, profile) && (!book.hidden || ctx.isAdminProfile(profile));
  const pub = b => ({ id: b.id, title: b.title, author: b.author, series: b.series || '', seriesIndex: b.series_index || '',
    type: b.type, category: b.category, style: b.type === 'bd' ? (b.bd_style || '') : (b.book_style || ''),
    coverUrl: b.cover_path ? `/cover/${encodeURIComponent(b.id)}` : '' });

  const hasShares=db.prepare("SELECT 1 FROM sqlite_master WHERE name='charly_reading_shares'").get();
  const getEntry = (profile, bookId) => db.prepare('SELECT * FROM charly_reading WHERE profile=? AND book_id=?').get(profile, bookId);
  const getLog = (profile, bookId) => db.prepare('SELECT id, finished_at, approx FROM charly_reading_log WHERE profile=? AND book_id=? ORDER BY COALESCE(finished_at,\'0000\') DESC, id DESC').all(profile, bookId);
  function refreshFinished(profile, bookId) {
    db.prepare(`UPDATE charly_reading SET finished_at=(SELECT MAX(finished_at) FROM charly_reading_log WHERE profile=? AND book_id=?), updated_at=CURRENT_TIMESTAMP
      WHERE profile=? AND book_id=?`).run(profile, bookId, profile, bookId);
  }
  function entryView(profile, bookId) {
    const e = getEntry(profile, bookId);
    const reads = getLog(profile, bookId).map(r => ({ id: r.id, finishedAt: r.finished_at, approx: !!r.approx }));
    if (!e) return { status: null, appreciation: null, comment: '', startedAt: null, finishedAt: null, reads };
    return { status: e.status, appreciation: e.appreciation, comment: e.comment, startedAt: dayOf(e.started_at), finishedAt: e.finished_at,
      addedAt: e.added_at, reads };
  }

  /* Point d'écriture unique. patch :
       status        'envie' | 'en_cours' | 'lu' | 'abandonne' | null (retire le livre du suivi, historique compris)
       appreciation  valeur | null (efface) | undefined (inchangée)
       finishedAt    'AAAA-MM-JJ' | null (date inconnue) | undefined (aujourd'hui pour une nouvelle lecture, inchangée sinon)
       reread        true : ajoute une nouvelle lecture terminée à un livre déjà lu
       comment       texte court | undefined
       onlyIfAbsent  true : n'écrit rien si le livre est déjà suivi (import des anciennes envies) */
  function setReading(profile, bookId, patch) {
    const p = patch || {};
    if (p.status !== null && p.status !== undefined && !STATUSES.includes(p.status)) throw Object.assign(new Error('Statut invalide'), { status: 400 });
    if (p.appreciation != null && !APPRECIATIONS.includes(p.appreciation)) throw Object.assign(new Error('Appréciation invalide'), { status: 400 });
    if (p.finishedAt != null && !validDate(p.finishedAt)) throw Object.assign(new Error('Date de lecture invalide'), { status: 400 });
    const comment = p.comment === undefined ? undefined : s(p.comment).replace(/\s+/g, ' ').trim().slice(0, 1000);
    db.transaction(() => {
      const cur = getEntry(profile, bookId);
      if (p.onlyIfAbsent && cur) return;
      if (p.status === null) {
        if (hasShares) db.prepare('DELETE FROM charly_reading_shares WHERE account_id=(SELECT id FROM charly_accounts WHERE legacy_key=?) AND book_id=?').run(profile,bookId);
        db.prepare('DELETE FROM charly_reading WHERE profile=? AND book_id=?').run(profile, bookId);
        db.prepare('DELETE FROM charly_reading_log WHERE profile=? AND book_id=?').run(profile, bookId);
        return;
      }
      const status = p.status || (cur ? cur.status : null);
      if (!status) throw Object.assign(new Error('Statut manquant'), { status: 400 });
      if (!cur) {
        db.prepare(`INSERT INTO charly_reading(profile,book_id,status,appreciation,comment,started_at)
          VALUES(?,?,?,?,?,CASE WHEN ?='en_cours' THEN date('now') END)`)
          .run(profile, bookId, status, p.appreciation ?? null, comment ?? '', status);
      } else {
        db.prepare(`UPDATE charly_reading SET status=?,
            appreciation=CASE WHEN ? THEN ? ELSE appreciation END,
            comment=COALESCE(?, comment),
            started_at=CASE WHEN ?='en_cours' AND status!='en_cours' THEN date('now') ELSE started_at END,
            updated_at=CURRENT_TIMESTAMP
          WHERE profile=? AND book_id=?`)
          .run(status, p.appreciation !== undefined ? 1 : 0, p.appreciation ?? null, comment ?? null, status, profile, bookId);
      }
      const reads = getLog(profile, bookId);
      const wanted = p.finishedAt === undefined ? today() : p.finishedAt;
      if (status === 'lu') {
        const becomesRead = !cur || cur.status !== 'lu';
        if (p.reread) {
          db.prepare('INSERT INTO charly_reading_log(profile,book_id,finished_at) VALUES(?,?,?)').run(profile, bookId, wanted);
        } else if (becomesRead) {
          // Fin d'une (re)lecture. Un aller-retour hésitant le même jour ne crée pas de doublon.
          if (!reads.length || reads[0].finished_at !== wanted)
            db.prepare('INSERT INTO charly_reading_log(profile,book_id,finished_at) VALUES(?,?,?)').run(profile, bookId, wanted);
        } else if (p.finishedAt !== undefined && reads.length) {
          db.prepare('UPDATE charly_reading_log SET finished_at=?, approx=0 WHERE id=?').run(p.finishedAt, reads[0].id);
        }
      }
      refreshFinished(profile, bookId);
    })();
    return entryView(profile, bookId);
  }

  function guard(req, res, source) {
    const viewer = s(source.profile), target = s(source.target || viewer);
    if (!known(viewer) || !known(target)) { fail(res, 403, 'Profil inconnu'); return null; }
    if (viewer !== target) { fail(res, 403, 'Accès refusé'); return null; }
    return target;
  }

  // Statut d'un livre pour le lecteur courant.
  app.get('/api/me/reading/:bookId', (req, res) => {
    const target = guard(req, res, req.query); if (!target) return;
    const id = s(req.params.bookId);
    if (!canSee(bookFor(id),target)) return fail(res,404,'Livre introuvable');
    res.json({ ok: true, reading: entryView(target,id) });
  });

  app.post('/api/me/reading', (req, res) => {
    const target = guard(req, res, req.body); if (!target) return;
    const bookId = s(req.body.bookId);
    const book = bookFor(bookId);
    if (req.body.status !== null && !canSee(book, target)) return fail(res, 404, 'Livre introuvable');
    try {
      const reading = setReading(target, bookId, {
        status: req.body.status === undefined ? undefined : req.body.status,
        appreciation: req.body.appreciation, finishedAt: req.body.finishedAt,
        comment: req.body.comment, reread: req.body.reread === true, onlyIfAbsent: req.body.onlyIfAbsent === true });
      res.json({ ok: true, reading });
    } catch (e) { fail(res, e.status || 500, e.message); }
  });

  // Corriger ou supprimer une lecture précise (relectures).
  app.post('/api/me/reading/log', (req, res) => {
    const target = guard(req, res, req.body); if (!target) return;
    const id = Number(req.body.id);
    const row = db.prepare('SELECT * FROM charly_reading_log WHERE id=? AND profile=?').get(id, target);
    if (!row || req.body.remove !== true && !canSee(bookFor(row.book_id),target)) return fail(res, 404, 'Lecture introuvable');
    if (req.body.finishedAt != null && !validDate(req.body.finishedAt)) return fail(res, 400, 'Date de lecture invalide');
    db.transaction(() => {
      if (req.body.remove === true) {
        db.prepare('DELETE FROM charly_reading_log WHERE id=?').run(id);
        const left = db.prepare('SELECT COUNT(*) n FROM charly_reading_log WHERE profile=? AND book_id=?').get(target, row.book_id).n;
        // Plus aucune lecture terminée : le livre redevient simplement « en cours ».
        if (!left) db.prepare("UPDATE charly_reading SET status='en_cours', updated_at=CURRENT_TIMESTAMP WHERE profile=? AND book_id=? AND status='lu'").run(target, row.book_id);
      } else {
        db.prepare('UPDATE charly_reading_log SET finished_at=?, approx=0 WHERE id=?').run(req.body.finishedAt ?? null, id);
      }
      refreshFinished(target, row.book_id);
    })();
    res.json({ ok: true, reading: canSee(bookFor(row.book_id),target) ? entryView(target,row.book_id) : null });
  });

  // Page « Mes lectures ».
  app.get('/api/me/readings', (req, res) => {
    const target = guard(req, res, req.query); if (!target) return;
    const rows = db.prepare(`SELECT ${COLS}, r.status, r.appreciation, r.comment, r.started_at, r.finished_at, r.added_at r_added, r.updated_at r_updated,
        (SELECT COUNT(*) FROM charly_reading_log l WHERE l.profile=r.profile AND l.book_id=r.book_id) reads
      FROM charly_reading r JOIN books b ON b.id=r.book_id WHERE r.profile=?`).all(target)
      .filter(r => canSee(r, target));
    const item = r => ({ ...pub(r), status: r.status, appreciation: r.appreciation, comment: r.comment,
      startedAt: dayOf(r.started_at), finishedAt: r.finished_at, addedAt: r.r_added, updatedAt: r.r_updated, reads: r.reads });
    const by = st => rows.filter(r => r.status === st).map(item);
    const desc = k => (a, b) => s(b[k]).localeCompare(s(a[k]));
    const lus = by('lu').sort((a, b) => s(b.finishedAt || '0000').localeCompare(s(a.finishedAt || '0000')) || s(b.updatedAt).localeCompare(s(a.updatedAt)));

    // Statistiques à partir de l'historique (les relectures comptent).
    const year = String(new Date().getFullYear());
    const log = db.prepare(`SELECT l.finished_at, b.type, b.author, b.bd_style, b.book_style, b.hidden, b.category, r.appreciation
      FROM charly_reading_log l JOIN books b ON b.id=l.book_id
      LEFT JOIN charly_reading r ON r.profile=l.profile AND r.book_id=l.book_id WHERE l.profile=?`).all(target)
      .filter(r => canSee(r, target));
    const perYear = {}, perMonth = Array(12).fill(0), styles = new Map(), authors = new Map();
    for (const l of log) {
      const y = l.finished_at ? l.finished_at.slice(0, 4) : 'inconnue';
      perYear[y] = (perYear[y] || 0) + 1;
      if (l.finished_at && l.finished_at.startsWith(year)) perMonth[Number(l.finished_at.slice(5, 7)) - 1]++;
      const st = l.type === 'bd' ? l.bd_style : l.book_style;
      if (st && st !== 'autre') styles.set(st, (styles.get(st) || 0) + 1);
      if (l.author) authors.set(l.author, (authors.get(l.author) || 0) + 1);
    }
    const top = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => ({ name, count }));
    res.json({ ok: true, profile: target,
      envies: by('envie').sort(desc('addedAt')),
      enCours: by('en_cours').sort(desc('startedAt')),
      lus,
      abandonnes: by('abandonne').sort(desc('updatedAt')),
      stats: { year: Number(year), thisYear: perYear[year] || 0, perYear, perMonth, total: log.length,
        loved: lus.filter(i => i.appreciation === 'adore').length, undated: perYear.inconnue || 0,
        topStyles: top(styles), topAuthors: top(authors) } });
  });

  // Fiche livre complète.
  app.get('/api/books/:id/detail', (req, res) => {
    const viewer = s(req.query.profile);
    if (!known(viewer)) return fail(res, 403, 'Profil inconnu');
    const id = s(req.params.id);
    const book = db.prepare('SELECT * FROM books WHERE id=?').get(id);
    if (!canSee(book, viewer)) return fail(res, 404, 'Livre introuvable');
    const parse = v => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
    let series = null;
    if (s(book.series).trim()) {
      const vol = b => { const n = Number(s(b.series_index).replace(',', '.')); return Number.isFinite(n) && s(b.series_index) !== '' ? n : 999999; };
      const items = db.prepare(`SELECT ${COLS}, r.status FROM books b LEFT JOIN charly_reading r ON r.book_id=b.id AND r.profile=?
          WHERE b.series=? AND b.hidden=0`).all(viewer, book.series)
        .filter(b => canSee(b, viewer))
        .sort((a, b) => vol(a) - vol(b) || s(a.title).localeCompare(s(b.title), 'fr', { numeric: true }));
      const pos = items.findIndex(b => b.id === id);
      series = { name: book.series, total: items.length, position: pos, read: items.filter(b => b.status === 'lu').length,
        prev: pos > 0 ? pub(items[pos - 1]) : null, next: pos >= 0 && pos < items.length - 1 ? pub(items[pos + 1]) : null,
        nextUnread: (items.slice(pos + 1).find(b => b.status !== 'lu') && pub(items.slice(pos + 1).find(b => b.status !== 'lu'))) || null,
        volumes: items.map(b => ({ id: b.id, index: b.series_index, title: b.title, status: b.status || null })) };
    }
    // Avis de la famille : seulement les lectures commencées ou terminées.
    const family = db.prepare(`SELECT a.display_name AS profile,
      CASE WHEN s.share_status=1 AND r.status='lu' THEN r.status END status,
      CASE WHEN s.share_rating=1 THEN r.appreciation END appreciation,
      CASE WHEN s.share_comment=1 THEN private_reading.comment END comment
      FROM ${require('./privacy').shared}
      WHERE r.book_id=? AND r.profile!=? AND (s.share_rating=1 OR s.share_comment=1 OR (s.share_status=1 AND r.status='lu'))
      ORDER BY a.display_name`).all(id,viewer);
    const summary = db.prepare('SELECT summary FROM charly_book_summaries WHERE book_id=? ORDER BY updated_at DESC LIMIT 1').get(id);
    res.json({ ok: true, book: { ...pub(book), formats: parse(book.formats), files: parse(book.files), addedAt: book.added_at, isbn: book.isbn || '',
      hidden: !!book.hidden, summary: summary ? summary.summary : null }, series, reading: entryView(viewer, id), family });
  });

  return { setReading, entryView, appreciationFromStars };
}

module.exports = { installSchema, mount, migrate, recoverLegacyInterlude, appreciationFromStars, STATUSES, APPRECIATIONS };
