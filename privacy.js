'use strict';

const shared = `charly_reading_stars r
  JOIN charly_reading private_reading ON private_reading.profile=r.profile AND private_reading.book_id=r.book_id
  JOIN charly_accounts a ON a.legacy_key=r.profile AND a.enabled=1 AND a.tombstone=0
  JOIN charly_reading_shares s ON s.account_id=a.id AND s.book_id=r.book_id`;
function installPrivacy(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS charly_guided (
    child_id TEXT NOT NULL REFERENCES charly_accounts(id), book_id TEXT NOT NULL,
    year INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', PRIMARY KEY(child_id,book_id,year)
  )`);
}
function mountPrivacy(app,db,ctx) {
  const book = db.prepare('SELECT * FROM books WHERE id=?');
  const own = db.prepare('SELECT book_id AS bookId,share_status AS status,share_rating AS rating,share_comment AS comment FROM charly_reading_shares WHERE account_id=?');
  const save = db.prepare(`INSERT INTO charly_reading_shares(account_id,book_id,share_status,share_rating,share_comment) VALUES(?,?,?,?,?)
    ON CONFLICT(account_id,book_id) DO UPDATE SET share_status=excluded.share_status,share_rating=excluded.share_rating,
    share_comment=excluded.share_comment,updated_at=CURRENT_TIMESTAMP`);
  app.get('/api/me/shares',(req,res) => {
    res.json({items:own.all(req.actor.id).filter(row=>ctx.canSee(book.get(row.bookId),req.actor.legacy_key))});
  });
  app.put('/api/me/shares/:bookId',(req,res) => {
    const {bookId}=req.params;
    const {status,rating,comment}=req.body;
    if ([status,rating,comment].some(value=>typeof value!=='boolean')) return res.sendStatus(400);
    if ((status || rating || comment) && !ctx.canSee(book.get(bookId),req.actor.legacy_key)) return res.sendStatus(404);
    save.run(req.actor.id,bookId,Number(status),Number(rating),Number(comment));
    res.json({ok:true});
  });
  app.post('/api/me/import-legacy-list',(req,res) => {
    const {key,bookIds}=req.body, profile=req.actor.legacy_key;
    if (key !== profile) return res.sendStatus(403);
    if (!Array.isArray(bookIds) || bookIds.length>1000 || bookIds.some(id=>typeof id!=='string' || id.length>300)) return res.sendStatus(400);
    const ids=[...new Set(bookIds)];
    if (ids.some(id=>!ctx.canSee(book.get(id),profile))) return res.sendStatus(404);
    db.transaction(()=>{ for (const id of ids) ctx.setReading(profile,id,{status:'envie',onlyIfAbsent:true}); })();
    res.json({ok:true,accepted:ids.length});
  });
  app.post('/api/family/guided',(req,res) => {
    const {child,bookId,year,note,remove}=req.body;
    const account=typeof child==='string' && ctx.accountFor(child);
    if (account?.role!=='child') return res.sendStatus(403);
    if (typeof bookId!=='string' || !Number.isInteger(year) || year<1900 || year>2200 || typeof (note ?? '')!=='string') return res.sendStatus(400);
    if (!ctx.canSee(book.get(bookId),child)) return res.sendStatus(404);
    if (remove === true) db.prepare('DELETE FROM charly_guided WHERE child_id=? AND book_id=? AND year=?').run(account.id,bookId,year);
    else db.prepare(`INSERT INTO charly_guided(child_id,book_id,year,note) VALUES(?,?,?,?)
      ON CONFLICT(child_id,book_id,year) DO UPDATE SET note=excluded.note`).run(account.id,bookId,year,(note ?? '').trim().slice(0,300));
    res.json({ok:true});
  });
}
module.exports = { shared, installPrivacy, mountPrivacy };
