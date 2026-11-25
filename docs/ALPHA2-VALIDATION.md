# Validation de l'Alpha 2 — rapport intermédiaire

**Statut : en cours.** Tous les tests automatisés existants réussissent en CI (voir « Exécution en CI »). Restent à traiter avant validation : registre d'audit (1b), sessions (1d) et couverture navigateur (un seul scénario).

## Commit de départ

- Dernier commit Alpha 2 : `2202c76` (« Implémente le candidat Bibliothèque Charly Alpha 2 », 24/11/2026), branche `feature/v9-alpha2`. Il succède à `34b308b`, qui n'est pas utilisé comme base.
- Dernier tag : `v9.0.0-alpha.1` (`de86d81`). Aucun tag Alpha 2.
- CI GitHub sur `2202c76` : workflow « CI » réussi (npm ci, check, test, audit). Le workflow « Validation Alpha 2 » (tests navigateur Playwright, audit) n'était déclenché que sur pull request ou à la main : **il n'a jamais été exécuté**. Il est désormais déclenché aussi par les push sur `feature/v9-**`.

## Environnement d'exécution

Linux 6.18, Node.js v22.23.5, sans accès au registre npm. Les modules `express`, `better-sqlite3`, `fast-xml-parser` et `express-fileupload` sont absents ; `sharp` et `playwright` sont disponibles globalement.

## Tests exécutés (25/11/2026)

| Commande | Commit testé | Résultat |
|---|---|---|
| `npm run check` (bash scripts/check.sh) | branche de travail | Réussi |
| `node --test tests/*.test.js` | `2202c76` (avant modification) | 17 tests : 13 réussis, 4 échecs, 0 ignoré. Les 4 échecs sont tous « Cannot find module » (environnement) |
| `node --test tests/*.test.js` | branche de travail (avant commit) | 37 tests : 32 réussis, 5 échecs, 0 ignoré. Les 5 échecs sont tous « Cannot find module » : alpha2-http, alpha2-integration, alpha2-objects (better-sqlite3), auth-http (express), xml (fast-xml-parser) |

Remarque : `node --test` compte comme un seul test un fichier qui n'utilise pas `test()` (admin, family, home, interlude, reading).

## Exécution en CI GitHub (25/11/2026)

Branche `feature/v9-alpha3-beta-rc` poussée avec l'autorisation du mainteneur ; `main` non modifiée, aucun tag.

| Workflow / run | Commit | Résultat |
|---|---|---|
| CI, run 45648624549 | `f25b747` | Échec : 30/31. `library-v7.22.sql` n'avait pas été versionnée (règle `*.sql` du .gitignore) |
| CI, run 45648830891 | `5384330` | Réussi |
| Validation Alpha 2, run 45648830982 | `5384330` | Réussi : `npm ci` (0 vulnérabilité), `npm run check`, `npm test` **42 tests, 42 réussis, 0 échec, 0 ignoré** (dont alpha2-http, alpha2-objects, alpha2-integration, auth-http, xml), Playwright Chromium **1 test, 1 réussi**, `npm audit --audit-level=low` réussi |

Environnement CI : ubuntu-latest, Node.js 22, Chrome for Testing 159 (Playwright chromium v1255).
Limite : le test navigateur ne comporte qu'un scénario (connexion, navigation livres/vidéos, changement de compte, retour arrière).

## Tests non exécutés localement et raisons

| Suite | Raison |
|---|---|
| tests/alpha2-http.test.js, tests/alpha2-objects.test.js, tests/alpha2-integration.test.js | better-sqlite3 indisponible |
| tests/auth-http.test.js | express indisponible |
| tests/xml.test.js | fast-xml-parser indisponible |
| tests/e2e/alpha2.test.js (Playwright) | Le serveur ne peut pas démarrer sans ses dépendances |
| npm audit | Pas d'accès au registre |

## Lot 1e — Schémas historiques (testé)

**Constat.** La migration Alpha 2 n'identifiait pas la version d'origine d'une base. Elle vérifiait seulement la présence de quelques tables et colonnes, et les tests de migration utilisaient des tables simplifiées qui ne correspondent à aucune version réelle.

**Variantes réellement présentes.** Elles ont été extraites du code de chaque version par `scripts/dev/extract-schema.js` :

| Niveau de schéma | Versions du logiciel | Source | Bibliothèque | Vidéothèque |
|---|---|---|---|---|
| 1 | 7.22.0 | archive Bibliotheque_Charly_v7_22.zip | 15 tables | 4 tables |
| 2 | 8.4.0 et 9.0.0-alpha.1 (schémas identiques) | 33e6730, de86d81 | 19 tables (+ charly_meta, charly_reading, charly_reading_log, charly_admin_journal) | 4 tables |
| 3 | 9.0.0-alpha.2 | 2202c76, après migration | 27 tables (comptes, identifiants, permissions, partages, journal de sécurité, guidage) | 5 tables (+ classification, charly_video_migration) |

**Vérification sur des bases réelles.**
- Une base de production v7.22 (fournie dans le projet) correspond exactement à la signature du niveau 1. Seul son schéma a été lu, aucune donnée n'a été copiée. `tests/fixtures/library-v7.22.sql` ne contient que le DDL.
- Les fixtures `library-alpha1.sql` et `videos-alpha1.sql` correspondent exactement au niveau 2.
- Une base réellement migrée par `migrate()` correspond au niveau 3. La table `charly_guided` n'est créée qu'au premier démarrage du serveur (privacy.js) : elle est déclarée facultative.

**Comportement.**
- `migrations/schema-detect.js` rattache une base au niveau le plus élevé dont elle contient toutes les tables et colonnes. Toute table ou colonne étrangère à l'ensemble des niveaux rend la base « inconnue ».
- `migrate()` refuse, **avant toute écriture**, les cas suivants : schéma inconnu, base trop ancienne, bibliothèque et vidéothèque de versions incompatibles, base v7.22. Un test vérifie que les fichiers restent identiques octet pour octet et qu'aucun marqueur n'est créé.
- La barrière de démarrage refuse d'initialiser une base existante au schéma inconnu. La barrière Alpha 2, qui bloque les bases migrées hors copie de test, est conservée sans changement.
- `node scripts/schema-check.js <dossier>` affiche un diagnostic lisible, en lecture seule. Il a été vérifié sur une copie de la base réelle placée dans un chemin contenant un espace, un accent et une apostrophe.
- Un test échoue si le schéma du code change sans qu'un nouveau niveau de signature soit créé.

**Limites.**
- La mise à niveau du schéma 1 vers le schéma 2 n'est pas implémentée (lot 2c). Elle ne se limite pas à du DDL : le démarrage de la v8.4 convertit aussi les anciennes appréciations v7.
- Les versions antérieures à 7.22.0 ne sont pas prises en charge.

## Lot 1c — Permissions (implémenté, partiellement testé)

- **Inventaire.** 106 routes dans le code et 106 règles dans `route-policy.json`, sans écart ni doublon : 59 admin, 43 session, 2 kindle, 1 kindle_inventory, 1 export. S'y ajoutent 5 routes publiques de connexion et 6 middlewares hors politique, revus un par un. La matrice générée est dans `docs/ALPHA2-PERMISSIONS-MATRIX.md`.
- **Garde-fous statiques** (`tests/route-policy.test.js`, 7/7 réussis) :
  - concordance entre code et politique ;
  - règle `admin` obligatoire sous `/api/admin/` ;
  - liste figée des middlewares ;
  - session et politique installées avant toute route et avant les fichiers statiques ;
  - routes publiques limitées à la connexion ;
  - matrice documentée identique au code.
- **Couverture.** 12 routes non admin n'étaient citées par aucun test. Elles sont toutes couvertes par `tests/alpha2-objects.test.js`, qui traite les objets d'autrui, masqués ou interdits, ainsi que la révocation de partage. Ce test réussit en CI. Les 33 routes admin ne sont vérifiées que pour le rôle (boucle « enfant → 403 »).
- **Revue de code des routes session non couvertes :**
  - `/api/reading/compare` et `/api/reading/recommendations` : projection des partages explicites, révocation immédiate, visibilité vérifiée pour les deux lecteurs. Aucune anomalie.
  - `/api/series/:series/books`, `/api/reading/family-aloud`, `/api/reading/debates` et `/api/reading/debates/rating` : filtrage par visibilité présent. Aucune anomalie.
  - `/api/reading/search` : la politique laisse passer `target`. Le gestionnaire ne l'accepte que pour un administrateur visant un enfant, et ne renvoie que le catalogue visible de cet enfant, sans aucune donnée privée. Comportement conforme.
- **Anomalie corrigée (P1).** `POST /api/rating`, l'ancienne route de notation toujours utilisée par `public/charly-family.js`, enregistrait une lecture sans vérifier que le livre existe et qu'il est visible pour le lecteur. Un enfant pouvait ainsi écrire dans son carnet une lecture de livre interdit ou masqué. La route applique désormais la même règle que `/api/me/reading` (404). Correctif vérifié en CI.

## Revue partielle des sessions (lot 1d, à poursuivre)

Constats issus du code, sans test exécuté :
- Une session est rejetée si le compte est désactivé, si son empreinte de secret change ou si son rôle change.
- La désactivation et toute modification de compte appellent `revoke`. Un compte désactivé ne peut pas être réactivé par simple modification (403) : il faut un nouveau secret, ce qui invalide toute ancienne session.

Points à traiter :
- plafond de 100 sessions avec éviction de la plus ancienne ;
- code mort `hashPassword`/`verifyPassword` dans auth-gate.js, toujours utilisé par la fixture de test pour `operator.hash` ;
- `reset-secret` accepte un changement de rôle (à confronter à la règle « aucune promotion automatique »).

## Anomalies

| ID | Prio | Description | État |
|---|---|---|---|
| V-01 | P0 | Tests HTTP, d'intégration et navigateur jamais exécutés pour l'Alpha 2 | Corrigé : exécutés et réussis en CI (run 45648830982) ; couverture navigateur à étendre (P2) |
| V-02 | P0 | Migration sans identification de la version source | Corrigé, testé |
| V-03 | P1 | POST /api/rating : écriture sans contrôle de visibilité | Corrigé, testé en CI |
| V-04 | P1 | Base v7.22 (cas réel du projet) non migrable vers l'Alpha 2 | Refus propre en place ; mise à niveau prévue au lot 2c |
| V-05 | P2 | Tests de migration fondés sur des tables fictives | Corrigé : fixtures au DDL réel |
| V-06 | P2 | Fixture DDL exclue du dépôt par la règle `*.sql` | Corrigé : ajout explicite du seul fichier DDL |
