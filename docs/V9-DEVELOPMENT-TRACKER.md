# Suivi du développement v9 (Alpha 2 → RC 1)

Branche locale : `feature/v9-alpha3-beta-rc`, créée depuis `2202c76` (dernier commit Alpha 2, 24/11/2026).
Rien n'est poussé, tagué ni publié sans autorisation explicite du mainteneur.

États : À faire · En cours · Implémenté · Testé · Validé · Bloqué · Reporté.
« Testé » = tests exécutés et réussis dans l'environnement indiqué. « Validé » = critères de sortie du lot vérifiés, y compris en CI.

## Décisions de cadrage (25/11/2026)

| Décision | Choix retenu | Source |
|---|---|---|
| Versions historiques garanties | Schéma 1 (v7.22.0), schéma 2 (v8.4.0 et v9.0.0-alpha.1), schéma 3 (v9.0.0-alpha.2). Tout autre schéma est refusé sans modification. Le schéma 1 exige une mise à niveau vers le schéma 2 (lot 2c) avant la migration Alpha 2. | Proposition validée tacitement sur le tableau de la feuille de route |
| Sessions | En mémoire ; un redémarrage déconnecte tout le monde (à documenter) | Idem |
| Exécution des tests HTTP/navigateur | CI GitHub sur la branche de travail (push autorisé ; ni main, ni tag) | Mainteneur, 25/11/2026 |

## Étape 0 — Mise en place

| ID | Tâche | Prio | État | Fichiers | Tests | Limites |
|---|---|---|---|---|---|---|
| 0.1 | Branche de travail | P1 | Implémenté | — | — | Locale uniquement |
| 0.2 | Tracker | P2 | Implémenté | docs/V9-DEVELOPMENT-TRACKER.md | — | — |
| 0.3 | Environnement de test complet | P0 | Validé | .github/workflows/alpha2.yml | CI run 45648830982 | Localement : tests sans dépendances npm seulement |

## Étape 1 — Consolidation Alpha 2

| ID | Tâche | Prio | État | Fichiers | Tests | Limites |
|---|---|---|---|---|---|---|
| 1a | Exécution réelle des tests | P0 | Validé | — | CI : 42/42 + navigateur 1/1 + audit 0 vulnérabilité | Un seul scénario navigateur |
| 1b | Registre d'audit (25 anomalies) | P0 | Validé | docs/ALPHA2-VALIDATION.md, tests/alpha2-objects.test.js | 22 testées, 2 partielles, D02 ouverte (→ 2d) | Voir réserves |
| 1c | Matrice des permissions | P0 | Validé | scripts/dev/route-inventory.js, docs/ALPHA2-PERMISSIONS-MATRIX.md, tests/route-policy.test.js, tests/alpha2-objects.test.js, server.js | route-policy 7/7, alpha2-objects 1/1 (CI) | Contrôles objet des routes admin non détaillés (rôle seul) |
| 1c.1 | Correctif : POST /api/rating sans contrôle de visibilité | P1 | Testé | server.js | alpha2-objects (CI) | — |
| 1d | Sessions et révocations | P1 | Validé | auth-gate.js, tests/auth-http.test.js | auth-http 2/2 (CI) | Sessions en mémoire (décision) |
| 1d.1 | Correctif : plafond de sessions sans éviction d'autres comptes | P2 | Testé | auth-gate.js | auth-http (CI run 45649549941) | — |
| 1e | Schémas historiques | P0 | Validé | migrations/schema-detect.js, migrations/schema-signatures.json, migrations/v9-alpha2.js, migrations/a21-startup-guard.js, scripts/schema-check.js, scripts/dev/*, tests/schema-detect.test.js, tests/fixtures/library-v7.22.sql, tests/a21.test.js | schema-detect : 12/12 ; a21 : 5/5 | Mise à niveau schéma 1 → 2 non implémentée (lot 2c) |
| 1f | Rapport ALPHA2-VALIDATION.md | P1 | Validé | docs/ALPHA2-VALIDATION.md | CI run 45649549941 : 43/43 | Réserves : D02, M06, navigateur, routes admin |

## Étapes 2 à 4

Lots 2a–2i (Alpha 3), 3a–3j (Beta 1) et RC 1 : À faire. Voir la feuille de route sur le tableau blanc et le cahier des charges de mission.

## Reprise

Étape 1 close (Alpha 2 consolidée sous réserves). Prochaines tâches :
1. lot 2a (configuration centralisée) et 2b (diagnostic, qui réutilisera scripts/schema-check.js) ;
2. puis le chemin critique 2c (migrations versionnées, dont schéma 1 → 2), 2d (sauvegarde, clôt D02) et 2f (mise à jour).
Chaque push sur la branche déclenche CI et Validation Alpha 2.
