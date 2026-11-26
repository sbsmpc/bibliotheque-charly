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

## Étape 2 — Alpha 3

| ID | Tâche | Prio | État | Fichiers | Tests | Limites |
|---|---|---|---|---|---|---|
| 2a | Configuration centralisée | P1 | Validé | config.js, server.js, video-module.js, docs/CONFIGURATION.md | config 8/8 (CI) | logLevel non appliqué (3h) ; externalMetadata appliqué (3d) |
| 2b | Diagnostic | P1 | Validé | diagnostic.js, scripts/doctor.js, DIAGNOSTIC.sh | diagnostic 7/7 (CI) | Page admin au lot 2h |
| 2.x | Correctif UI : partage écrasé par le chargement | P1 | Testé | public/charly-v8.js | e2e Chromium (CI) | — |
| 2c | Migrations versionnées (dont schéma 1 → 2) | P0 | Validé | migrations/index.js, migrations/sqlite-adapter.js, migrations/a21-startup-guard.js, scripts/migrate.js, docs/MIGRATION.md | migrations 8/8 (CI) ; essai réel v7.22 : 620/620 | — |
| 2d | Sauvegarde / restauration (clôt D02) | P0 | Validé | backup.js, scripts/backup.js, SAUVEGARDER.sh, RESTAURER.sh, docs/SAUVEGARDE.md | backup 8/8 (CI) | Manifeste non signé (altérations accidentelles seulement) |
| 2e | Installateur guidé | P1 | Validé | installer.js, scripts/install.js, INSTALLER.sh, docs/INSTALLATION.md | installer 8/8 + installation réelle 1/1 (CI run 45656449445 : 95/95) | Linux ; navigateur non vérifié sur bureau réel |
| 2f | Mise à jour sans effacement | P0 | Validé | update.js, package-integrity.js, scripts/update.js, METTRE_A_JOUR_SANS_EFFACER.sh, docs/MISE-A-JOUR.md | update 11/11 + e2e réel 1/1 (CI run 45654283393 : 86/86) | Linux uniquement ; retour arrière après migration = restauration |
| 2g | Démarrage, arrêt propre, service systemd utilisateur | P2 | Validé | control.js, scripts/charly.js, CHARLY.sh, server.js, docs/DEMARRAGE.md | control 5/5 + serveur réel 1/1 (CI run 45667538305 : 101/101) | Service non activé sur un bureau réel ; Linux seulement |
| 2h | Assistant de premier démarrage, diagnostic admin | P1 | Validé | setup-routes.js, recent-errors.js, public/charly-setup.js, public/charly-setup.css | setup 3/3, HTTP 1/1, Chromium 1/1 (CI run 45703674010 : 105/105) | Accessibilité vérifiée manuellement (outil au lot 3f) |
| 2i | Désinstallation, documentation, portabilité, validation Alpha 3 | P1 | Validé | uninstall.js, DESINSTALLER.sh, .github/workflows/portability.yml, docs/*.md | uninstall 3/3 ; CI 108/108 sur Ubuntu, Fedora 41, Debian 12 ; navigateur 2/2 | Voir KNOWN-ISSUES.md |

## Étape 3 — Beta 1

| ID | Tâche | Prio | État | Fichiers | Tests | Limites |
|---|---|---|---|---|---|---|
| 3a | Inventaire fonctionnel v8.4 → v9 | P1 | Validé | docs/BETA1-INVENTAIRE.md, tests/e2e/navigation-roles.test.js | e2e navigation des 3 rôles sans 403 ni 5xx (CI run 45710079532 : navigateur 3/3) | 4 fonctionnalités sans test (→ 3c) |
| 3b | Données synthétiques 1k → 50k livres | P1 | Validé | scripts/dev/generate-library.js, scripts/dev/build-dataset.js, server.js | generate-library 1/1, indexation réelle 1/1 (CI run 45711831430 : 110/110, Fedora et Debian compris) | metadata.db réduit aux tables lues par Charly |
| 3b.1 | Correctif : point de montage vide → tout le catalogue masqué | P1 | Testé | server.js | indexation (CI) | — |
| 3b.2 | Correctif : disparition massive masquée | P2 | Testé | server.js | indexation (CI) | Seuil : >50 % et ≥20 livres |
| 3c | Consolidation par domaine + tests négatifs | P1 | Validé | tests/consolidation.test.js, tests/fixtures/dataset-server.js, scripts/dev/build-dataset.js | consolidation 1/1 (CI run 45713715479 : 111/111, Fedora et Debian compris) | Routes admin : rôle seulement (K-05) |
| 3d | Requêtes externes (SSRF, délais, tailles, désactivation) | P1 | Testé | external-net.js, server.js, video-module.js, docs/SERVICES-EXTERNES.md | external-net 10/10, external-http 1/1 (CI run 45760240430 : 122/122, Fedora et Debian compris) | Services réels non contactés (K-14) ; contrôle DNS avant requête (K-13) |
| 3e | Export et Kindle (appareil simulé) | P2 | Testé | kindle.js, file-safety.js, server.js, tests/kindle*.test.js | kindle 6/6, kindle-http 1/1 (CI run 45761896424 : 129/129, Fedora et Debian compris) | Pas d'appareil réel (K-03) |
| 3e.1 | Correctif : racine atteinte par un lien (/home → /var/home, Fedora Silverblue) → export, Kindle, couvertures et ouverture des livres impossibles | P1 | Testé | file-safety.js | kindle (Silverblue) | — |
| 3e.2 | Correctif : noms incompatibles FAT, « déjà présent » compté comme erreur, messages avec chemins locaux | P2 | Testé | kindle.js, server.js | kindle, kindle-http | — |
| 3f | Interface, accessibilité, responsive | P2 | Testé | public/charly-tokens.css, charly-ui.css, charly-ui.js, charly-auth.js, charly-reading.js, videos.html, tests/e2e/accessibility.test.js, docs/ACCESSIBILITE.md | accessibility 1/1 (CI run 45767393097 : axe sans violation, 3 rôles, 3 largeurs, 3 ambiances) | Vérifications manuelles restantes (K-04) ; pas de CSP (K-15) |
| 3g | Performances mesurées | P2 | Testé | scripts/dev/bench.js, .github/workflows/performance.yml, docs/PERFORMANCES.md | bench 1k/7k/20k/50k (run 45769400693) ; videos-pagination 1/1 (CI) | Catalogue linéaire (K-16) ; mémoire (K-17) |
| 3g.1 | Correctif : accueil lent sur grand catalogue (une requête SQL par livre) | P2 | Testé | server.js, home-module.js | home (unitaire), bench : 7 000 livres 412 → 80 ms, 50 000 livres 3,0 → 0,7 s | — |
| 3g.2 | Correctif : liste des vidéos coupée à 5 000 sans le signaler | P2 | Testé | video-module.js, public/videos.html | videos-pagination (CI) | — |
| 3h | Robustesse | P2 | Testé | http-errors.js, logger.js, permissions.js, server.js, home-module.js, video-module.js, docs/DEPANNAGE.md | robustness 5/5, robustness-http 1/1 (CI run 45771657779 : 136/136) | Disque plein non reproduit (K-18) |
| 3i | CI complète | P2 | Validé | .github/workflows/*.yml, scripts/package.js, .gitattributes | package 3/3 ; job « archive » : construction, vérification, installation réelle depuis l'archive (CI run 45774457221 : 139/139) | Tests d'archive sautés dans les conteneurs Fedora/Debian (zip absent) |
| 3j | Gel fonctionnel, KNOWN-ISSUES | P1 | Validé | docs/KNOWN-ISSUES.md, docs/BETA1-VALIDATION.md, package.json (9.0.0-beta.1), CHANGELOG.md | 0 P0, 0 P1 ouverts ; 6 P2, 10 P3 | Vérifications manuelles avant RC 1 (K-01, K-03, K-04, K-14) |

## Étape 4 — RC 1

| ID | Tâche | Prio | État | Fichiers | Tests | Limites |
|---|---|---|---|---|---|---|
| 4a | Audit de sécurité OWASP et confidentialité | P0 | Testé | docs/RC1-SECURITY-AUDIT.md, security-headers.js, auth-gate.js, admin-module.js, server.js, public/*.html, public/charly-app.js, public/charly-videos-*.js | security-headers 3/3, robustness-http, navigateur sans violation CSP (CI runs 45779982983 : 142/142, 45779983057 : 4/4) | Styles en ligne tolérés par la CSP |
| 4a.1 | Correctif : pas de CSP, 6 scripts en ligne (F-01, K-15) | P2 | Testé | security-headers.js, public/ | idem | — |
| 4a.2 | Correctif : clés héritées dans les tris et filtres (F-02) | P3 | Testé | server.js, admin-module.js | robustness-http | — |
| 4a.3 | Correctif : deux insertions HTML sans échappement (F-03) | P3 | Testé | public/charly-app.js | revue | — |
| 4b | Nettoyage du dépôt et de l'historique | P1 | Validé | docs/RC1-SECURITY-AUDIT.md, .gitattributes, .gitignore | historique : 0 secret, 0 nom de profil réel, 0 titre réel sur 300 ; 3 fichiers périmés retirés | Aucune réécriture nécessaire |
| 4c | Licences, THIRD_PARTY_NOTICES | P1 | Testé | THIRD_PARTY_NOTICES.md, scripts/dev/notices.js | licences 3/3 (145 paquets compatibles AGPL-3.0-only, notice à jour, polices OFL) | Licence de 2 paquets relevée hors package-lock |
| 4d | Documentation publique, communauté (SECURITY, CONTRIBUTING, CODE_OF_CONDUCT) | P1 | Validé | README.md, SECURITY.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md, ROADMAP.md, .github/ISSUE_TEMPLATE/, .github/PULL_REQUEST_TEMPLATE.md | docs-links 1/1 | Signalement privé GitHub à activer par le mainteneur |
| 4e | Démo isolée | P2 | Validé | DEMO.sh, scripts/demo.js | demo 1/1 ; lancée depuis l'archive en CI | — |
| 4f | Archive v9.0.0-rc.1 + SHA-256, validation depuis l'archive | P0 | Validé | scripts/package.js, .github/workflows/ci.yml, tests/update-e2e.test.js, tests/installer.test.js | archive reproductible (CI = local), installation, mise à jour 7.22 et démonstration depuis l'archive (run 45783541885) | — |
| 4h | Capture de l'accueil (README), fusion dans develop et main | P1 | Validé | docs/images/accueil.png, scripts/dev/capture.js, .github/workflows/capture.yml | capture CI (run 45793270457, SHA-256 vérifiée à la récupération) | Tags non poussés (envoi refusé par l'environnement : à faire par le mainteneur) ; publication GitHub non créée |
| 4j | Version 9.0.0-rc.2 (correctifs 4i), notes de version, préparation du passage en public | P1 | Testé | package.json, CHANGELOG.md, docs/RELEASE-NOTES-9.0.0-rc.2.md, docs/RELEASE-CHECKLIST.md | CI | Publication et passage en public par le mainteneur |
| 4i | Correctifs de la migration réelle 8.3.1 → 9 (nom de paquet historique, variables du terminal, occupant du port et services, messages parasites) | P1 | Testé | install-guard.js, update.js, scripts/update.js, control.js, installer.js, *.sh, docs/MISE-A-JOUR.md, docs/DEPANNAGE.md | update 16/16, install-guard 2/2, control (dont service) | — |
| 4g | Notes de version, RELEASE-CHECKLIST, RC1-VALIDATION | P0 | Validé | docs/RELEASE-NOTES-9.0.0-rc.1.md, docs/RELEASE-CHECKLIST.md, docs/RC1-VALIDATION.md | 23 étapes réussies | Publication par le mainteneur |

## Reprise

Étape 1 close ; lots 2a et 2b testés. **Alpha 3 validée** (docs/ALPHA3-VALIDATION.md, commit 4ae7488, tag local v9.0.0-alpha.3). **RC 1 publiée** (préversion v9.0.0-rc.1, 26/11/2026). **RC 2** préparée : correctifs de la première migration réelle. Reste, par le mainteneur : préversion v9.0.0-rc.2, réglages GitHub, puis passage en public (docs/RELEASE-CHECKLIST.md, étape 5).
Chaque push sur la branche déclenche CI et Validation Alpha 2.
