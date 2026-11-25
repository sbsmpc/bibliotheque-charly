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
| Exécution des tests HTTP/navigateur | En attente : l'environnement de développement n'a pas accès au registre npm | Décision mainteneur requise |

## Étape 0 — Mise en place

| ID | Tâche | Prio | État | Fichiers | Tests | Limites |
|---|---|---|---|---|---|---|
| 0.1 | Branche de travail | P1 | Implémenté | — | — | Locale uniquement |
| 0.2 | Tracker | P2 | Implémenté | docs/V9-DEVELOPMENT-TRACKER.md | — | — |
| 0.3 | Environnement de test complet | P0 | Bloqué | — | — | Pas d'accès npm : express, better-sqlite3, fast-xml-parser absents. Voir ALPHA2-VALIDATION.md |

## Étape 1 — Consolidation Alpha 2

| ID | Tâche | Prio | État | Fichiers | Tests | Limites |
|---|---|---|---|---|---|---|
| 1a | Exécution réelle des tests | P0 | En cours | — | 32/37 réussis ; 5 non exécutables (modules absents) | HTTP, intégration et navigateur à exécuter en CI |
| 1b | Registre d'audit (25 anomalies) | P0 | À faire | docs/ALPHA2-AUDIT.md | — | — |
| 1c | Matrice des permissions | P0 | Implémenté | scripts/dev/route-inventory.js, docs/ALPHA2-PERMISSIONS-MATRIX.md, tests/route-policy.test.js, tests/alpha2-objects.test.js, server.js | route-policy : 7/7 réussis. alpha2-objects : écrit, non exécuté | Contrôles objet des routes admin non détaillés (rôle seul) |
| 1c.1 | Correctif : POST /api/rating sans contrôle de visibilité | P1 | Implémenté | server.js | alpha2-objects (non exécuté) | — |
| 1d | Sessions et révocations | P1 | À faire | auth-gate.js | — | Revue partielle faite (voir ALPHA2-VALIDATION.md) |
| 1e | Schémas historiques | P0 | Testé | migrations/schema-detect.js, migrations/schema-signatures.json, migrations/v9-alpha2.js, migrations/a21-startup-guard.js, scripts/schema-check.js, scripts/dev/*, tests/schema-detect.test.js, tests/fixtures/library-v7.22.sql, tests/a21.test.js | schema-detect : 12/12 ; a21 : 5/5 | Mise à niveau schéma 1 → 2 non implémentée (lot 2c) |
| 1f | Rapport ALPHA2-VALIDATION.md | P1 | En cours | docs/ALPHA2-VALIDATION.md | — | Mis à jour à chaque lot |

## Étapes 2 à 4

Lots 2a–2i (Alpha 3), 3a–3j (Beta 1) et RC 1 : À faire. Voir la feuille de route sur le tableau blanc et le cahier des charges de mission.

## Reprise

Prochaine tâche : selon la décision sur l'exécution des tests,
1. faire tourner en CI `alpha2-http`, `alpha2-objects`, `alpha2-integration`, `auth-http` et les tests navigateur, puis corriger les échecs ;
2. lot 1b (registre d'audit), puis 1d (sessions) ;
3. en parallèle : lots 2a (configuration) et 2b (diagnostic, qui réutilisera scripts/schema-check.js).
