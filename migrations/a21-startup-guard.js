'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { detect, describe } = require('./schema-detect');

module.exports = function guard(dir, Database, options = {}) {
  const fail = () => { throw Error('Démarrage interdit : paire Alpha 2 non validée'); };
  const marker = path.join(dir,'A2.1-MIGRATION.json');
  const library = path.join(dir,'library.sqlite');
  const video = path.join(dir,'videos.sqlite');
  if (!fs.existsSync(marker)) {
    if (!options.initializing) fail();
    for (const [file, sql] of [
      [library,"SELECT 1 FROM sqlite_master WHERE name='charly_accounts'"],
      [video,"SELECT 1 FROM pragma_table_info('videos') WHERE name='classification'"]
    ]) {
      if (!fs.existsSync(file)) continue;
      const db = new Database(file,{readonly:true,fileMustExist:true});
      try {
        if (db.prepare(sql).get()) fail();
        // Une base existante dont le schéma n'est pas reconnu n'est jamais ouverte en écriture.
        const found = detect(db, file === library ? 'library' : 'videos');
        if (found.status === 'unknown') throw Error('Démarrage interdit : ' + describe(found));
      } finally { db.close(); }
    }
    return false;
  }
  // The production entry point stays locked pending authorization validation.
  if (options.initializing || process.env.CHARLY_ALPHA2_TEST_COPY !== '1') fail();
  const permit=path.join(dir,'.alpha2-copie-de-test');
  if (!fs.existsSync(permit) || !fs.lstatSync(permit).isFile() || fs.readFileSync(permit,'utf8').trim()!==fs.realpathSync(dir)) fail();
  const state = JSON.parse(fs.readFileSync(marker,'utf8'));
  if (state.state !== 'complete' || !/^[0-9a-f-]{36}$/.test(state.pair || '')) fail();
  const l = new Database(library,{readonly:true,fileMustExist:true});
  try {
    if (l.prepare("SELECT value FROM charly_meta WHERE key='alpha2_accounts'").get()?.value !== 'complete') fail();
    if (l.prepare("SELECT value FROM charly_meta WHERE key='alpha2_pair'").get()?.value !== state.pair) fail();
    const admin = l.prepare("SELECT a.legacy_key,c.hash FROM charly_accounts a JOIN charly_credentials c ON c.account_id=a.id WHERE a.role='admin' AND a.enabled=1 AND a.tombstone=0 AND c.type='password'").all();
    if (admin.length !== 1 || admin[0].legacy_key !== state.admin || !/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{128}$/.test(admin[0].hash)) fail();
    const v = new Database(video,{readonly:true,fileMustExist:true});
    try {
      if (!v.prepare("SELECT 1 FROM pragma_table_info('videos') WHERE name='classification'").get() ||
          v.prepare('SELECT id FROM charly_video_migration').get()?.id !== state.pair) fail();
    }
    finally { v.close(); }
  } finally { l.close(); }
  return true;
};
