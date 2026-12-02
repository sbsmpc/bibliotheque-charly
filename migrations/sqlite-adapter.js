'use strict';
// Les migrations utilisent le même accès SQLite que le serveur (node:sqlite, voir sqlite.js).
module.exports = { Database: require('../sqlite') };
