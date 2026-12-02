'use strict';
// Accès SQLite de Charly (9.2) : le module SQLite intégré à Node.js (node:sqlite), présenté avec la
// petite partie de l'API better-sqlite3 dont Charly se sert. Plus de module natif à compiler :
// Charly s'installe de la même façon sous Linux, Windows et macOS, sans compilateur.
//
// Comportements gardés à l'identique de better-sqlite3 :
// - clés étrangères vérifiées ; chaînes entre guillemets doubles refusées ;
// - attente de 5 s quand la base est occupée (busy_timeout), cache de 16 Mo ;
// - lignes rendues comme des objets ordinaires ;
// - transaction(fn) rend une fonction ; les appels imbriqués passent par des points de sauvegarde ;
// - options { readonly, fileMustExist }.
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const plain = row => (row === undefined ? undefined : { ...row });

// Noms des paramètres nommés (@x, :x, $x) d'une requête, hors chaînes et commentaires.
function namedParams(sql) {
  const code = sql.replace(/'(?:[^']|'')*'/g, "''").replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  return new Set([...code.matchAll(/[:@$]([A-Za-z_]\w*)/g)].map(m => m[1]));
}
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v);

class Statement {
  constructor(stmt, sql) { this.stmt = stmt; this.sql = sql; this.names = null; }
  // Comme better-sqlite3 : les clés de l'objet qui ne servent pas à la requête sont ignorées.
  bind(params) {
    if (!params.length || !isPlainObject(params[0])) return params;
    this.names ||= namedParams(this.sql);
    const used = {};
    for (const [k, v] of Object.entries(params[0])) if (this.names.has(k)) used[k] = v;
    return [used, ...params.slice(1)];
  }
  get(...params) { return plain(this.stmt.get(...this.bind(params))); }
  all(...params) { return this.stmt.all(...this.bind(params)).map(plain); }
  run(...params) { return this.stmt.run(...this.bind(params)); }
  *iterate(...params) { for (const row of this.stmt.iterate(...this.bind(params))) yield plain(row); }
  get source() { return this.stmt.sourceSQL; }
}

class Database {
  constructor(file, { readonly = false, fileMustExist = false, timeout = 5000 } = {}) {
    if ((fileMustExist || readonly) && file !== ':memory:' && !fs.existsSync(file)) {
      const error = new Error(`unable to open database file: ${file}`);
      error.code = 'SQLITE_CANTOPEN';
      throw error;
    }
    this.name = file;
    this.readonly = readonly;
    this.db = new DatabaseSync(file, { readOnly: readonly, enableForeignKeyConstraints: true, enableDoubleQuotedStringLiterals: false });
    this.db.exec(`PRAGMA busy_timeout = ${Number(timeout) | 0}; PRAGMA cache_size = -16000`);
    this.depth = 0;
    this.open = true;
  }
  prepare(sql) { return new Statement(this.db.prepare(sql), sql); }
  exec(sql) { this.db.exec(sql); return this; }
  // pragma('journal_mode = WAL') → lignes ; { simple: true } → première valeur de la première ligne.
  pragma(text, { simple = false } = {}) {
    const rows = this.db.prepare('PRAGMA ' + text).all().map(plain);
    return simple ? (rows[0] ? Object.values(rows[0])[0] : undefined) : rows;
  }
  close() { if (this.open) { this.db.close(); this.open = false; } return this; }
  get inTransaction() { return this.depth > 0; }
  // Connexion node:sqlite brute (contrôles de schéma qui acceptent DatabaseSync).
  get raw() { return this.db; }
  transaction(fn) {
    return (...args) => {
      const name = 'charly_sp_' + this.depth;
      this.db.exec(this.depth ? `SAVEPOINT ${name}` : 'BEGIN');
      this.depth++;
      try {
        const result = fn(...args);
        this.depth--;
        this.db.exec(this.depth ? `RELEASE ${name}` : 'COMMIT');
        return result;
      } catch (error) {
        this.depth--;
        this.db.exec(this.depth ? `ROLLBACK TO ${name}; RELEASE ${name}` : 'ROLLBACK');
        throw error;
      }
    };
  }
}

module.exports = Database;
module.exports.Database = Database;
