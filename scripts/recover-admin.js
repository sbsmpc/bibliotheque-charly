'use strict';
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { hashSecret } = require('../accounts');
async function main() {
  const [mode,dir] = process.argv.slice(2);
  if (mode!=='--instance-arretee' || !dir || process.stdin.isTTY) throw Error('Usage : transmettre le nouveau secret sur stdin avec --instance-arretee DATA_DIR');
  const marker=JSON.parse(fs.readFileSync(path.join(dir,'A2.1-MIGRATION.json'),'utf8'));
  if (marker.state!=='complete') throw Error('Migration incomplète');
  const secret=fs.readFileSync(0,'utf8').replace(/\r?\n$/,'');
  const hash=await hashSecret(secret,'password');
  const db=new Database(path.join(dir,'library.sqlite'),{fileMustExist:true});
  try {
    db.transaction(()=>{
      const admin=db.prepare("SELECT id,legacy_key FROM charly_accounts WHERE enabled=1 AND role='admin'").get();
      if (!admin || admin.legacy_key!==marker.admin) throw Error('Administrateur incohérent');
      if (!db.prepare("UPDATE charly_credentials SET hash=?,must_change=0,changed_at=CURRENT_TIMESTAMP WHERE account_id=? AND type='password'").run(hash,admin.id).changes) throw Error('Identifiant absent');
      db.prepare('DELETE FROM charly_login_attempts WHERE account_id=?').run(admin.id);
      db.prepare("INSERT INTO charly_security_events(type,target_id,result) VALUES('local_recovery',?,'ok')").run(admin.id);
    })();
    console.log('Secret administrateur mis à jour.');
  } finally { db.close(); }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
