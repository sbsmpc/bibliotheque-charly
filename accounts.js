'use strict';
const {randomUUID,randomBytes,scrypt,timingSafeEqual}=require('node:crypto');
const {promisify}=require('node:util');
const derive=promisify(scrypt);
const schema=`
CREATE TABLE charly_accounts(id TEXT PRIMARY KEY, legacy_key TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL CHECK(length(display_name) BETWEEN 1 AND 60), role TEXT NOT NULL CHECK(role IN ('admin','adult','child')), enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)), tombstone INTEGER NOT NULL DEFAULT 0 CHECK(tombstone IN (0,1)), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, CHECK(tombstone=0 OR enabled=0), CHECK(role!='admin' OR (enabled=1 AND tombstone=0)));
CREATE UNIQUE INDEX charly_one_admin ON charly_accounts(role) WHERE role='admin';
CREATE TRIGGER charly_admin_no_delete BEFORE DELETE ON charly_accounts WHEN OLD.role='admin' BEGIN SELECT RAISE(ABORT,'admin protected'); END;
CREATE TRIGGER charly_admin_no_demote BEFORE UPDATE ON charly_accounts WHEN OLD.role='admin' AND NEW.role!='admin' BEGIN SELECT RAISE(ABORT,'admin protected'); END;
CREATE TRIGGER charly_identity_immutable BEFORE UPDATE ON charly_accounts WHEN NEW.id!=OLD.id OR NEW.legacy_key!=OLD.legacy_key OR (OLD.tombstone=1 AND NEW.tombstone!=1) BEGIN SELECT RAISE(ABORT,'identity immutable'); END;
CREATE TRIGGER charly_no_delete BEFORE DELETE ON charly_accounts BEGIN SELECT RAISE(ABORT,'use tombstone'); END;
CREATE TABLE charly_credentials(account_id TEXT PRIMARY KEY REFERENCES charly_accounts(id), type TEXT NOT NULL CHECK(type IN ('password','pin')), hash TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 0 CHECK(must_change IN (0,1)), changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE charly_account_permissions(account_id TEXT NOT NULL REFERENCES charly_accounts(id), permission TEXT NOT NULL, value INTEGER NOT NULL CHECK(value IN (0,1)), PRIMARY KEY(account_id,permission));
CREATE TABLE charly_login_attempts(account_id TEXT PRIMARY KEY REFERENCES charly_accounts(id), failures INTEGER NOT NULL DEFAULT 0 CHECK(failures>=0), blocked_until INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE charly_privacy_settings(account_id TEXT PRIMARY KEY REFERENCES charly_accounts(id), share_preferences INTEGER NOT NULL DEFAULT 0 CHECK(share_preferences IN (0,1)));
CREATE TABLE charly_reading_shares(account_id TEXT NOT NULL REFERENCES charly_accounts(id), book_id TEXT NOT NULL, share_status INTEGER NOT NULL DEFAULT 0 CHECK(share_status IN (0,1)), share_rating INTEGER NOT NULL DEFAULT 0 CHECK(share_rating IN (0,1)), share_comment INTEGER NOT NULL DEFAULT 0 CHECK(share_comment IN (0,1)), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(account_id,book_id));
CREATE TABLE charly_security_events(id INTEGER PRIMARY KEY, actor_id TEXT REFERENCES charly_accounts(id), type TEXT NOT NULL, target_id TEXT REFERENCES charly_accounts(id), result TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
`;
function tx(db,fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
function insertAccount(db,{key,name,role,enabled=0}){const id=randomUUID();db.prepare('INSERT INTO charly_accounts(id,legacy_key,display_name,role,enabled) VALUES(?,?,?,?,?)').run(id,key,name,role,enabled);db.prepare('INSERT INTO charly_privacy_settings(account_id) VALUES(?)').run(id);return id}
function requireAdmin(db,id){if(!db.prepare("SELECT 1 FROM charly_accounts WHERE id=? AND role='admin' AND enabled=1").get(id))throw Error('Action interdite')}
function event(db,actor,type,target){db.prepare('INSERT INTO charly_security_events(actor_id,type,target_id,result) VALUES(?,?,?,?)').run(actor,type,target,'ok')}
function nameCheck(name){if(typeof name!=='string'||!name.trim()||name.length>60)throw Error('Nom invalide');return name.trim()}
function createAccount(db,actor,name,role){return tx(db,()=>{requireAdmin(db,actor);if(!['adult','child'].includes(role))throw Error('Rôle interdit');const key='account:'+randomUUID();const id=insertAccount(db,{key,name:nameCheck(name),role});event(db,actor,'create',id);return id})}
function renameAccount(db,actor,id,name){return tx(db,()=>{requireAdmin(db,actor);if(!db.prepare('UPDATE charly_accounts SET display_name=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tombstone=0').run(nameCheck(name),id).changes)throw Error('Compte absent');event(db,actor,'rename',id)})}
function retireAccount(db,actor,id){return tx(db,()=>{requireAdmin(db,actor);if(!db.prepare("UPDATE charly_accounts SET enabled=0,tombstone=1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND role!='admin' AND tombstone=0").run(id).changes)throw Error('Compte protégé ou absent');db.prepare('DELETE FROM charly_credentials WHERE account_id=?').run(id);event(db,actor,'retire',id)})}
async function hashSecret(secret,type){if(typeof secret!=='string'||secret.length>1024||(type==='pin'?!/^\d{6,}$/.test(secret):type!=='password'||secret.length<12))throw Error('Secret invalide');const salt=randomBytes(16).toString('hex');return 'scrypt-v1:'+salt+':'+(await derive(secret,salt,64)).toString('hex')}
async function verifySecret(secret,hash){if(typeof secret!=='string'||secret.length>1024||typeof hash!=='string'||!/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash))return false;const [,salt,digest]=hash.split(':');return timingSafeEqual(await derive(secret,salt,64),Buffer.from(digest,'hex'))}
async function configureAccount(db,actor,id,secret,role){
  requireAdmin(db,actor);
  if(!['adult','child'].includes(role))throw Error('Rôle interdit');
  const type=role==='child'?'pin':'password',hash=await hashSecret(secret,type);
  return tx(db,()=>{requireAdmin(db,actor);if(!db.prepare("UPDATE charly_accounts SET role=?,enabled=1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND role!='admin' AND tombstone=0").run(role,id).changes)throw Error('Compte protégé ou absent');db.prepare('INSERT INTO charly_credentials(account_id,type,hash) VALUES(?,?,?) ON CONFLICT(account_id) DO UPDATE SET type=excluded.type,hash=excluded.hash,changed_at=CURRENT_TIMESTAMP').run(id,type,hash);db.prepare('DELETE FROM charly_login_attempts WHERE account_id=?').run(id);event(db,actor,'configure',id)})
}
function disableAccount(db,actor,id){return tx(db,()=>{requireAdmin(db,actor);if(!db.prepare("UPDATE charly_accounts SET enabled=0 WHERE id=? AND role!='admin' AND tombstone=0").run(id).changes)throw Error('Compte protégé ou absent');event(db,actor,'disable',id)})}
module.exports={schema,tx,insertAccount,createAccount,renameAccount,retireAccount,hashSecret,verifySecret,configureAccount,disableAccount};
