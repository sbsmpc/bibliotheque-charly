'use strict';
/* Charly v8.1 — Espace « Gestion » de l'administrateur.

   - GET  /api/admin/books          liste filtrable / triable / paginée (vue tableau)
   - POST /api/admin/books/bulk     modification d'un ou plusieurs livres, avec aperçu (preview:true)
   - GET  /api/admin/journal        dernières modifications (par lot)
   - POST /api/admin/undo           annule un lot (sans écraser une modification faite depuis)

   Chaque modification est enregistrée champ par champ dans charly_admin_journal avec l'ancienne
   valeur : un lot peut toujours être annulé, même après un redémarrage. */

const crypto = require('crypto');

const FIELDS = ['title', 'author', 'series', 'series_index', 'type', 'category', 'bd_style', 'book_style', 'hidden'];
// (9.2) Champs remplis par « Compléter depuis Internet » : annulables depuis le journal, pas modifiables ici.
const UNDO_ONLY = ['isbn'];
const LABELS = { title: 'titre', author: 'auteur', series: 'série', series_index: 'tome', type: 'type', category: 'catégorie',
  bd_style: 'style BD', book_style: 'genre', hidden: 'visibilité' };
const ISSUES = {
  no_style:    "((b.type='livre' AND trim(COALESCE(b.book_style,''))='') OR (b.type='bd' AND COALESCE(b.bd_style,'autre') IN ('','autre')))",
  no_isbn:     "trim(COALESCE(b.isbn,''))=''",
  no_cover:    "trim(COALESCE(b.cover_path,''))=''",
  no_summary:  "NOT EXISTS(SELECT 1 FROM charly_book_summaries s WHERE s.book_id=b.id AND trim(COALESCE(s.summary,''))!='')",
  no_index:    "trim(COALESCE(b.series,''))!='' AND trim(COALESCE(b.series_index,''))=''",
  hidden:      "b.hidden=1"
};
const SORTS = {
  title: 'b.title COLLATE NOCASE', author: 'b.author COLLATE NOCASE',
  series: ["b.series COLLATE NOCASE", "CASE WHEN trim(COALESCE(b.series_index,''))='' THEN 999999 ELSE CAST(REPLACE(b.series_index,',','.') AS REAL) END"],
  type: 'b.type', category: 'b.category COLLATE NOCASE',
  style: "CASE WHEN b.type='bd' THEN b.bd_style ELSE b.book_style END COLLATE NOCASE",
  added: "COALESCE(b.added_at,'')", isbn: "COALESCE(b.isbn,'')", hidden: 'b.hidden'
};

// Schéma du journal d'administration, isolé pour être appliqué aussi par les migrations (migrations/index.js).
function installJournalSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS charly_admin_journal(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      profile TEXT NOT NULL, label TEXT NOT NULL DEFAULT '',
      book_id TEXT NOT NULL, field TEXT NOT NULL, old_value TEXT, new_value TEXT,
      undone_at TEXT);
    CREATE INDEX IF NOT EXISTS idx_charly_admin_journal_batch ON charly_admin_journal(batch_id);
    CREATE INDEX IF NOT EXISTS idx_charly_admin_journal_date ON charly_admin_journal(created_at);`);
}

module.exports = function mountAdmin(app, db, ctx) {
  installJournalSchema(db);

  const s = v => (v == null ? '' : String(v));
  const fail = (res, code, error) => res.status(code).json({ ok: false, error });
  const admin = p => ctx.isAdminProfile(s(p));
  const parse = v => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };

  // ---------- validation d'une valeur ----------
  function clean(field, value) {
    const v = s(value).replace(/\s+/g, ' ').trim();
    switch (field) {
      case 'title': if (!v || v.length > 300) throw bad('Titre obligatoire (300 caractères au plus)'); return v;
      case 'author': if (!v || v.length > 200) throw bad('Auteur obligatoire (200 caractères au plus)'); return v;
      case 'series': if (v.length > 200) throw bad('Série trop longue'); return v;
      case 'series_index': if (v.length > 20) throw bad('Numéro de tome trop long'); return v.replace(',', '.');
      case 'type': if (!['livre', 'bd'].includes(v)) throw bad('Type invalide'); return v;
      case 'category': { const c = ctx.getCategories().find(x => x.toLocaleLowerCase('fr') === v.toLocaleLowerCase('fr')); if (!c) throw bad('Catégorie inconnue : ' + v); return c; }
      case 'bd_style': if (!ctx.BD_STYLES.includes(v)) throw bad('Style BD inconnu : ' + v); return v;
      case 'book_style':
        if (v && (v.length > 80 || !/^[\p{L}\p{N}][\p{L}\p{N} .&'’+\-()/:]*$/u.test(v))) throw bad('Genre invalide : ' + v);
        return v.toLocaleLowerCase('fr');
      case 'hidden': return (value === true || value === 1 || v === '1' || v === 'true') ? '1' : '0';
      default: throw bad('Champ non modifiable : ' + field);
    }
  }
  function bad(msg) { return Object.assign(new Error(msg), { status: 400 }); }

  // ---------- liste ----------
  function buildWhere(qs) {
    const where = [], params = {};
    const q = ctx.normalize(qs.q || '');
    if (q) { q.split(/\s+/).filter(Boolean).slice(0, 6).forEach((w, i) => { where.push(`b.search_key LIKE @q${i}`); params['q' + i] = `%${w}%`; }); }
    if (['livre', 'bd'].includes(s(qs.type))) { where.push('b.type=@type'); params.type = s(qs.type); }
    if (s(qs.category)) { where.push('b.category=@category'); params.category = s(qs.category); }
    if (s(qs.style)) { where.push("(CASE WHEN b.type='bd' THEN b.bd_style ELSE b.book_style END)=@style"); params.style = s(qs.style); }
    if (s(qs.series)) { where.push('b.series=@series'); params.series = s(qs.series); }
    if (s(qs.author)) { where.push('b.author=@author'); params.author = s(qs.author); }
    if (s(qs.hidden) === '0') where.push('b.hidden=0');
    if (s(qs.hidden) === '1') where.push('b.hidden=1');
    // Object.hasOwn : « constructor » ou « __proto__ » ne doivent pas atteindre le SQL (audit RC 1).
    if (Object.hasOwn(ISSUES, s(qs.issue))) where.push(ISSUES[s(qs.issue)]);
    return { sql: where.length ? 'WHERE ' + where.join(' AND ') : '', params };
  }

  app.get('/api/admin/books', (req, res) => {
    if (!admin(req.query.profile)) return fail(res, 403, 'Action réservée à un profil administrateur');
    try {
      const { sql, params } = buildWhere(req.query);
      if (req.query.idsOnly === '1') {
        const ids = db.prepare(`SELECT b.id FROM books b ${sql} LIMIT 20000`).all(params).map(r => r.id);
        return res.json({ ok: true, ids });
      }
      const dir = s(req.query.dir) === 'desc' ? 'DESC' : 'ASC';
      const order = [].concat(Object.hasOwn(SORTS, s(req.query.sort)) ? SORTS[s(req.query.sort)] : SORTS.title).map(x => x + ' ' + dir).join(', ');
      const limit = Math.min(Math.max(parseInt(req.query.limit || '200', 10) || 200, 1), 500);
      const offset = Math.max(parseInt(req.query.offset || '0', 10) || 0, 0);
      const total = db.prepare(`SELECT COUNT(*) n FROM books b ${sql}`).get(params).n;
      const rows = db.prepare(`SELECT b.id,b.title,b.author,b.series,b.series_index,b.type,b.category,b.bd_style,b.book_style,
          b.formats,b.cover_path,b.hidden,b.isbn,b.added_at,b.calibre_id
        FROM books b ${sql} ORDER BY ${order}, b.id LIMIT @limit OFFSET @offset`).all({ ...params, limit, offset });
      const out = { ok: true, total, items: rows.map(b => ({ id: b.id, title: b.title, author: b.author, series: b.series || '', series_index: b.series_index || '',
        type: b.type, category: b.category, bd_style: b.bd_style || 'autre', book_style: b.book_style || '', formats: parse(b.formats),
        hidden: b.hidden ? 1 : 0, isbn: b.isbn || '', added_at: b.added_at, calibre_id: b.calibre_id,
        coverUrl: b.cover_path ? `/cover/${encodeURIComponent(b.id)}` : '' })) };
      if (req.query.withCounts === '1') {
        out.issues = {};
        for (const [k, cond] of Object.entries(ISSUES)) out.issues[k] = db.prepare(`SELECT COUNT(*) n FROM books b WHERE ${cond}${k === 'hidden' ? '' : ' AND b.hidden=0'}`).get().n;
        out.options = {
          categories: ctx.getCategories(), bdStyles: ctx.BD_STYLES,
          bookStyles: db.prepare("SELECT DISTINCT book_style v FROM books WHERE trim(COALESCE(book_style,''))!='' ORDER BY book_style COLLATE NOCASE").all().map(r => r.v),
          // v8.2 : valeurs les plus utilisées en premier (raccourcis 1 à 9 du tri rapide)
          usage: {
            book_style: db.prepare("SELECT book_style v, COUNT(*) n FROM books WHERE type='livre' AND trim(COALESCE(book_style,''))!='' GROUP BY book_style ORDER BY n DESC").all(),
            bd_style: db.prepare("SELECT bd_style v, COUNT(*) n FROM books WHERE type='bd' AND COALESCE(bd_style,'autre')!='autre' GROUP BY bd_style ORDER BY n DESC").all(),
            category: db.prepare("SELECT category v, COUNT(*) n FROM books GROUP BY category ORDER BY n DESC").all()
          }
        };
      }
      res.json(out);
    } catch (e) { fail(res, 500, e.message); }
  });

  // ---------- modification (un ou plusieurs livres) ----------
  /* body : { profile, ids:[…], changes:{ champ: valeur, … }, preview:true|false, label }
     Un champ absent n'est pas modifié. Le genre (book_style) ne s'applique qu'aux livres,
     le style BD (bd_style) qu'aux BD : ils sont ignorés pour l'autre type et signalés dans l'aperçu. */
  app.post('/api/admin/books/bulk', (req, res) => {
    const profile = s(req.body.profile);
    if (!admin(profile)) return fail(res, 403, 'Action réservée à un profil administrateur');
    const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(s).filter(Boolean))];
    if (!ids.length) return fail(res, 400, 'Aucun livre sélectionné');
    if (ids.length > 20000) return fail(res, 400, 'Sélection trop grande');
    const raw = req.body.changes && typeof req.body.changes === 'object' ? req.body.changes : {};
    const changes = {};
    try { for (const [k, v] of Object.entries(raw)) { if (!FIELDS.includes(k)) throw bad('Champ non modifiable : ' + k); changes[k] = clean(k, v); } }
    catch (e) { return fail(res, e.status || 400, e.message); }
    if (!Object.keys(changes).length) return fail(res, 400, 'Aucune modification demandée');

    const get = db.prepare(`SELECT id,title,author,series,series_index,type,category,bd_style,book_style,hidden FROM books WHERE id=?`);
    const plan = [];   // { id, title, field, from, to }
    const perField = {};
    const skipped = { missing: 0, wrongType: 0 };
    for (const id of ids) {
      const b = get.get(id);
      if (!b) { skipped.missing++; continue; }
      const futureType = changes.type || b.type;
      for (const [field, to] of Object.entries(changes)) {
        if (field === 'book_style' && futureType !== 'livre') { skipped.wrongType++; continue; }
        if (field === 'bd_style' && futureType !== 'bd') { skipped.wrongType++; continue; }
        const from = field === 'hidden' ? (b.hidden ? '1' : '0') : s(b[field]);
        const pf = perField[field] || (perField[field] = { to, changes: 0, unchanged: 0, from: {} });
        if (from === to) { pf.unchanged++; continue; }
        pf.changes++;
        pf.from[from] = (pf.from[from] || 0) + 1;
        plan.push({ id, title: b.title, field, from, to });
      }
    }
    const bookCount = new Set(plan.map(p => p.id)).size;
    const summary = { ok: true, selected: ids.length, books: bookCount, edits: plan.length, perField, skipped,
      sample: plan.slice(0, 8).map(p => ({ title: p.title, field: LABELS[p.field], from: p.from, to: p.to })) };
    for (const pf of Object.values(perField)) pf.from = Object.entries(pf.from).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([value, count]) => ({ value, count }));
    if (req.body.preview === true || !plan.length) return res.json({ ...summary, preview: true });

    const batchId = crypto.randomUUID();
    const label = s(req.body.label).slice(0, 200) || describe(changes, bookCount);
    const log = db.prepare('INSERT INTO charly_admin_journal(batch_id,profile,label,book_id,field,old_value,new_value) VALUES(?,?,?,?,?,?,?)');
    try {
      db.transaction(() => {
        const touched = new Set();
        for (const p of plan) {
          db.prepare(`UPDATE books SET ${p.field}=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(p.field === 'hidden' ? Number(p.to) : p.to, p.id);
          log.run(batchId, profile, label, p.id, p.field, p.from, p.to);
          touched.add(p.id);
        }
        for (const id of touched) ctx.rebuildBookSearchKey(id);
      })();
    } catch (e) { return fail(res, 500, e.message); }
    res.json({ ...summary, preview: false, batchId, label });
  });

  function describe(changes, n) {
    const parts = Object.entries(changes).map(([k, v]) => k === 'hidden' ? (v === '1' ? 'masqués' : 'affichés') : `${LABELS[k]} → ${v || '(vide)'}`);
    return `${n} livre${n > 1 ? 's' : ''} : ${parts.join(', ')}`;
  }

  // ---------- journal & annulation ----------
  app.get('/api/admin/journal', (req, res) => {
    if (!admin(req.query.profile)) return fail(res, 403, 'Action réservée à un profil administrateur');
    const rows = db.prepare(`SELECT batch_id, MIN(created_at) created_at, MIN(profile) profile, MIN(label) label,
        COUNT(DISTINCT book_id) books, COUNT(*) edits, MAX(undone_at) undone_at
      FROM charly_admin_journal GROUP BY batch_id ORDER BY MAX(id) DESC LIMIT 100`).all();
    res.json({ ok: true, batches: rows.map(r => ({ batchId: r.batch_id, createdAt: r.created_at, profile: r.profile, label: r.label,
      books: r.books, edits: r.edits, undoneAt: r.undone_at })) });
  });

  app.post('/api/admin/undo', (req, res) => {
    const profile = s(req.body.profile);
    if (!admin(profile)) return fail(res, 403, 'Action réservée à un profil administrateur');
    const batchId = s(req.body.batchId);
    const rows = db.prepare('SELECT * FROM charly_admin_journal WHERE batch_id=? AND undone_at IS NULL ORDER BY id DESC').all(batchId);
    if (!rows.length) return fail(res, 404, 'Rien à annuler pour ce lot');
    let restored = 0, conflicts = 0;
    db.transaction(() => {
      const touched = new Set();
      for (const r of rows) {
        if (!FIELDS.includes(r.field) && !UNDO_ONLY.includes(r.field)) continue;
        const cur = db.prepare(`SELECT ${r.field} v FROM books WHERE id=?`).get(r.book_id);
        if (!cur) { conflicts++; continue; }
        const now = r.field === 'hidden' ? (cur.v ? '1' : '0') : s(cur.v);
        // Valeur modifiée depuis par quelqu'un d'autre (ou par la synchronisation) : on ne l'écrase pas.
        if (now !== s(r.new_value)) { conflicts++; continue; }
        db.prepare(`UPDATE books SET ${r.field}=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(r.field === 'hidden' ? Number(r.old_value) : r.old_value, r.book_id);
        touched.add(r.book_id); restored++;
      }
      db.prepare("UPDATE charly_admin_journal SET undone_at=CURRENT_TIMESTAMP WHERE batch_id=? AND undone_at IS NULL").run(batchId);
      for (const id of touched) ctx.rebuildBookSearchKey(id);
    })();
    res.json({ ok: true, restored, conflicts });
  });
};
module.exports.FIELDS = FIELDS;
module.exports.installJournalSchema = installJournalSchema;
