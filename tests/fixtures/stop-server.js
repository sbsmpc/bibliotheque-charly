'use strict';
// Arrêt propre d'un serveur lancé par un test : signal sous Linux et macOS ; sous Windows (pas de
// signal entre processus), demande d'arrêt avec le code du fichier d'exécution, comme ./CHARLY.sh.
const control = require('../../control');

async function stopServer(child, { cacheDir, port } = {}) {
  if (child.exitCode !== null || child.signalCode) return;
  const exited = new Promise(r => child.once('exit', r));
  const asked = process.platform === 'win32' && cacheDir && port && await control.requestStop(control.readRuntime(cacheDir), port);
  if (!asked) child.kill('SIGTERM');
  const late = setTimeout(() => child.kill('SIGKILL'), 8000);
  await exited;
  clearTimeout(late);
}
module.exports = { stopServer };
