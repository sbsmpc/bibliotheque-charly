const { DatabaseSync } = require('node:sqlite');
const assert = require('assert');
// Substitut minimal de better-sqlite3 (API prepare/get/all/run/exec/transaction)
const raw = new DatabaseSync(':memory:');
const db = {
  exec: s => raw.exec(s),
  prepare: s => { const st = raw.prepare(s); return { get: (...a) => st.get(...a), all: (...a) => st.all(...a), run: (...a) => st.run(...a) }; },
  transaction: fn => (...a) => { raw.exec('BEGIN'); try { const r = fn(...a); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } }
};
db.exec(`CREATE TABLE books(id TEXT PRIMARY KEY,title,author,series DEFAULT '',series_index DEFAULT '',type DEFAULT 'livre',category DEFAULT 'tout public',bd_style DEFAULT 'autre',book_style DEFAULT '',hidden INTEGER DEFAULT 0);
CREATE TABLE ratings(profile TEXT NOT NULL,book_id TEXT NOT NULL,read INTEGER DEFAULT 0,rating INTEGER DEFAULT 0,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(profile,book_id));`);
const ins = db.prepare('INSERT INTO books(id,title,author,category,hidden) VALUES(?,?,?,?,?)');
ins.run('1','Harry Potter 1','Rowling','ado',0); ins.run('2','Astérix','Goscinny','tout public',0);
ins.run('3','Roman noir','X','adultes',0);      ins.run('4','Livre masqué','Y','ado',1);
// Données v7 existantes : un ancien « lu » noté 4★ par LecteurA, migré au démarrage de la v8.
db.prepare('INSERT INTO ratings(profile,book_id,read,rating) VALUES(?,?,1,4)').run('LecteurA','2');
const readingCore = require('../reading-core.js');
readingCore.installSchema(db);
const { schema,insertAccount } = require('../accounts');
db.exec(schema);
require('../privacy').installPrivacy(db);
insertAccount(db,{key:'Admin',name:'Admin',role:'admin',enabled:1});
insertAccount(db,{key:'LecteurA',name:'LecteurA',role:'adult',enabled:1});
insertAccount(db,{key:'LecteurB',name:'LecteurB',role:'adult',enabled:1});
insertAccount(db,{key:'JeuneA',name:'JeuneA',role:'child',enabled:1});
insertAccount(db,{key:'JeuneB',name:'JeuneB',role:'child',enabled:1});
const handlers = {};
const app = { get: (p, f) => handlers['GET ' + p] = f, post: (p, f) => handlers['POST ' + p] = f };
const restricted = ['JeuneA', 'JeuneB'];
const ctx = {
  getProfiles: () => ['LecteurA','LecteurB','JeuneA','JeuneB','Admin'],
  isChildProfile: p=>restricted.includes(p),
  isAdminProfile: p => p === 'Admin',
  isVisibleToProfile: (b, p) => p === 'Admin' || (!b.hidden && !(restricted.includes(p) && b.category === 'adultes'))
};
const reading = readingCore.mount(app, db, ctx);
require('../family-module.js')(app, db, { ...ctx, setReading: reading.setReading });
const stars = (p, id) => db.prepare('SELECT read, rating FROM charly_reading_stars WHERE profile=? AND book_id=?').get(p, id) || { read: 0, rating: 0 };
const call = (m, p, { query = {}, body = {} } = {}) => { let out; const res = { status(c) { this.c = c; return this; }, json(o) { out = { code: this.c || 200, ...o }; } }; handlers[m + ' ' + p]({ query, body }, res); return out; };
const shelf = pr => call('GET', '/api/family/shelf', { query: { profile: pr } });
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('✔', name); };

ok('♡ ajoute à « à lire »', () => { call('POST','/api/family/queue',{body:{profile:'LecteurB',bookId:'1',queued:true}}); assert.equal(shelf('LecteurB').aLire.length,1); });
ok('« Je commence » → en cours + date de début', () => { call('POST','/api/family/shelf',{body:{profile:'LecteurB',bookId:'1',status:'en_cours'}}); const s=shelf('LecteurB'); assert.equal(s.aLire.length,0); assert.equal(s.enCours.length,1); assert.ok(s.enCours[0].startedAt); });
ok('retirer le ♡ ne supprime pas un livre en cours', () => { call('POST','/api/family/queue',{body:{profile:'LecteurB',bookId:'1',queued:false}}); assert.equal(shelf('LecteurB').enCours.length,1); });
ok('« Terminé » → lu, finished_at, statut lu dans la vue de compatibilité', () => { call('POST','/api/family/shelf',{body:{profile:'LecteurB',bookId:'1',status:'lu'}}); const s=shelf('LecteurB'); assert.equal(s.lus.length,1); assert.ok(s.lus[0].finishedAt); assert.equal(stars('LecteurB','1').read,1); });
ok('l’appréciation existante est conservée quand on repasse en « lu »', () => { reading.setReading('LecteurB','1',{appreciation:'adore'}); call('POST','/api/family/shelf',{body:{profile:'LecteurB',bookId:'1',status:'lu',comment:'  Génial   !  '}}); const l=shelf('LecteurB').lus[0]; assert.equal(l.rating,5); assert.equal(l.appreciation,'adore'); assert.equal(l.comment,'Génial !'); });
ok('anciens « lus » v7 (4★) migrés en 😍', () => { const s=shelf('LecteurA'); assert.equal(s.lus.length,1); assert.equal(s.lus[0].appreciation,'adore'); });
ok('suggestions : LecteurA voit une appréciation partagée', () => { assert.deepEqual(call('GET','/api/family/tips',{query:{profile:'LecteurA'}}).tips,[]);
    db.exec("INSERT INTO charly_reading_shares(account_id,book_id,share_rating) SELECT id,'1',1 FROM charly_accounts WHERE legacy_key='LecteurB'");
    const t=call('GET','/api/family/tips',{query:{profile:'LecteurA'}}).tips; assert.deepEqual(t.map(x=>x.id),['1']); assert.equal(t[0].likedBy[0].profile,'LecteurB'); });
ok('suggestions : pas de livre déjà lu, ni masqué, ni « adultes » pour un profil restreint', () => { reading.setReading('LecteurA','3',{status:'lu',appreciation:'adore'}); reading.setReading('LecteurA','4',{status:'lu',appreciation:'adore'}); const t=call('GET','/api/family/tips',{query:{profile:'JeuneA'}}).tips.map(x=>x.id); assert.ok(!t.includes('3')); assert.ok(!t.includes('4')); });
ok('retour « plus tard » → n’est plus compté comme lu', () => { call('POST','/api/family/shelf',{body:{profile:'LecteurB',bookId:'1',status:'a_lire'}}); assert.equal(stars('LecteurB','1').read,0); assert.equal(shelf('LecteurB').aLire.length,1); });
ok('tableau de bord : refusé à un enfant', () => assert.equal(call('GET','/api/family/dashboard',{query:{profile:'LecteurB'}}).code,403));
ok('tableau de bord : deux enfants et aucun agrégat privé', () => { const d=call('GET','/api/family/dashboard',{query:{profile:'Admin'}}); assert.equal(d.members.length,2); assert.ok(d.members.every(v=>v.lus===0)); });
ok('validations : statut invalide 400, profil inconnu 403, livre masqué 404', () => { assert.equal(call('POST','/api/family/shelf',{body:{profile:'LecteurB',bookId:'1',status:'nimportequoi'}}).code,400); assert.equal(call('POST','/api/family/shelf',{body:{profile:'Pirate',bookId:'1',status:'lu'}}).code,403); assert.equal(call('POST','/api/family/shelf',{body:{profile:'LecteurB',bookId:'4',status:'lu'}}).code,404); });
ok('un profil restreint ne peut pas ajouter un livre « adultes »', () => assert.equal(call('POST','/api/family/shelf',{body:{profile:'JeuneA',bookId:'3',status:'a_lire'}}).code,404));
ok('parent : historique d’un adulte refusé et projection enfant initialement vide', () => {
    assert.equal(call('GET','/api/family/history',{query:{profile:'Admin',child:'LecteurA'}}).code,400);
    assert.deepEqual(call('GET','/api/family/history',{query:{profile:'Admin',child:'JeuneA'}}).items,[]);
  });
ok('enfant : historique des autres profils interdit', () => { assert.equal(call('GET','/api/family/history',{query:{profile:'LecteurB',child:'LecteurA'}}).code,403); });
ok('parent : recherche dans tout le catalogue avec restrictions', () => { const r=call('GET','/api/family/search',{query:{profile:'Admin',child:'JeuneA',q:'Roman'}}); assert.equal(r.books.length,0); });
ok('parent : recommandation personnalisée', () => { const r=call('POST','/api/family/picks',{body:{profile:'Admin',child:'JeuneA',bookId:'1',message:'Tu aimeras cette aventure'}}); assert.equal(r.code,200); const v=call('GET','/api/family/picks',{query:{profile:'JeuneA'}}); assert.equal(v.picks[0].message,'Tu aimeras cette aventure'); });
ok('enfant : ne peut pas recommander en se prétendant parent', () => { assert.equal(call('POST','/api/family/picks',{body:{profile:'LecteurB',child:'JeuneA',bookId:'1'}}).code,403); });
ok('recommandation : livre adulte refusé au profil restreint', () => { assert.equal(call('POST','/api/family/picks',{body:{profile:'Admin',child:'JeuneA',bookId:'3'}}).code,404); });
ok('recommandation : suppression ciblée', () => { call('POST','/api/family/picks',{body:{profile:'Admin',child:'JeuneA',bookId:'1',remove:true}}); assert.equal(call('GET','/api/family/picks',{query:{profile:'JeuneA'}}).picks.length,0); });
console.log(`\n${n}/${n} tests passés`);
