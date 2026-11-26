#!/usr/bin/env node
'use strict';
// Diagnostic de Bibliothèque Charly : vérifie l'installation sans rien modifier.
// Usage : node scripts/doctor.js [--json] [--sans-port]
// Code de sortie : 0 = aucun problème bloquant, 1 = au moins un problème bloquant.
const { runDiagnostic, format } = require('../diagnostic');

(async () => {
  const report = await runDiagnostic({ port: !process.argv.includes('--sans-port') });
  if (process.argv.includes('--json')) process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  else console.log(format(report));
  process.exitCode = report.ok ? 0 : 1;
})().catch(error => {
  console.error('Le diagnostic a échoué : ' + error.message);
  process.exitCode = 2;
});
