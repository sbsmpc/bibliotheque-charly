'use strict';
// Adaptateur minimal : expose sur node:sqlite le sous-ensemble de l'API better-sqlite3
// utilisé par les modules de schéma (prepare, exec, transaction, close).
// Permet aux migrations de réutiliser le code applicatif sans dépendance native.
const { DatabaseSync } = require('node:sqlite');

class Database {
  constructor(file, { readonly = false } = {}) {
    this.raw = new DatabaseSync(file, { readOnly: readonly });
    this.depth = 0;
  }
  prepare(sql) { return this.raw.prepare(sql); }
  exec(sql) { this.raw.exec(sql); return this; }
  close() { this.raw.close(); }
  get inTransaction() { return this.depth > 0; }
  // Comme better-sqlite3 : renvoie une fonction ; les appels imbriqués utilisent des points de sauvegarde.
  transaction(fn) {
    return (...args) => {
      const name = 'charly_sp_' + this.depth;
      this.raw.exec(this.depth ? `SAVEPOINT ${name}` : 'BEGIN IMMEDIATE');
      this.depth++;
      try {
        const result = fn(...args);
        this.depth--;
        this.raw.exec(this.depth ? `RELEASE ${name}` : 'COMMIT');
        return result;
      } catch (error) {
        this.depth--;
        this.raw.exec(this.depth ? `ROLLBACK TO ${name}; RELEASE ${name}` : 'ROLLBACK');
        throw error;
      }
    };
  }
}
module.exports = { Database };
