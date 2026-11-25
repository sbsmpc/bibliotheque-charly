# Validation de l'Alpha 2 — rapport intermédiaire

**Statut : Alpha 2 consolidée, sous réserves documentées.** Aucune anomalie P0 ou P1 ouverte sur l'authentification, les permissions ou la confidentialité. Dernière exécution CI (`eac0f49`, run 45649549941) : 43 tests, 43 réussis, 0 échec, 0 ignoré ; navigateur 1/1 ; 0 vulnérabilité.

Réserves reportées, non bloquantes pour l'Alpha 3 :
- D02, sauvegarde cohérente → lot 2d ;
- M06, test Kindle avec appareil simulé → lot 3e ;
- couverture navigateur limitée à un scénario → lot 3f ;
- routes admin vérifiées pour le rôle seulement → lot 3c.

La barrière de démarrage reste active : une base migrée ne s'ouvre que sur une copie de test explicitement autorisée. Elle sera levée au lot 2c, avec la chaîne de migrations versionnées et des vérifications de schéma et de sécurité.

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
| Validation Alpha 2, run 45649549941 | `eac0f49` | Réussi : 43/43 (plafond de sessions et assertion M02 compris), navigateur 1/1, audit réussi |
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


## Lot 1b — Registre d'audit : état au 25/11/2026

Référence : docs/ALPHA2-AUDIT.md (25 anomalies, numéros de lignes de la v9.0.0-alpha.1). Le document d'origine n'est pas modifié ; l'état est suivi ici.
« Testé » signifie qu'un test automatisé, exécuté et réussi en CI, vérifie le comportement.

| ID | Gravité | Correction constatée dans le code (2202c76 et suivants) | Test | État | Risque résiduel |
|---|---|---|---|---|---|
| A01 | Critique | Sessions liées à l'UUID du compte (auth-gate.js), jeton opaque, expiration 30 min / 8 h | auth-http, alpha2-http | Testé | Faible |
| A02 | Critique | Acteur imposé par la politique ; `profile`/`target` étrangers → 403 (permissions.js) | alpha2-http (`/api/books?profile=Admin`), alpha2-objects | Testé | Faible |
| A03 | Critique | Plus de repli administrateur en mode migré : rôles lus dans charly_accounts ; `CHARLY_ADMIN` sert seulement à l'amorçage non migré | alpha2-http (boucle enfant → 403) | Testé | Faible |
| A04 | Critique | Identité client issue de `/api/auth/me` (CharlyAuth) ; changement de compte avec secret et rechargement | e2e Chromium (changement de compte, retour arrière) | Testé | Moyen : un seul scénario navigateur |
| A05 | Haute | Annuaire minimal (id, nom) pour les autres comptes | alpha2-http (avatars), alpha2-objects (profils) | Testé | Faible |
| A06 | Haute | Admin unique (index unique, triggers anti-suppression et anti-rétrogradation) ; visibilité fondée sur le rôle, jamais sur l'âge | a21 (admin unique, désactivation refusée) | Testé | Faible. `ageGroup` (16 ans) ne sert plus qu'en mode non migré |
| A07 | Haute | Clé historique immuable, renommage du seul nom affiché, retrait par tombstone, clé jamais réutilisée | a21 | Testé | Faible |
| A08 | Haute | `isVisibleToProfile` / `addBookVisibility` appliqués au catalogue, couvertures, résumés, séries, découverte, export, Kindle | alpha2-http, alpha2-objects | Testé | Moyen : toutes les routes admin ne sont vérifiées que pour le rôle |
| F01 | Critique | Carnet propriétaire uniquement (garde `viewer !== target` → 403) | alpha2-http, alpha2-objects | Testé | Faible |
| F02 | Haute | Projection des partages explicites (privacy.js), désactivés par défaut | alpha2-http (partage puis révocation) | Testé | Faible |
| F03 | Haute | Comparaisons via partages ; objectifs propres ; guidage séparé (charly_guided) | alpha2-objects (compare + révocation), alpha2-http (guidage n'altère pas les objectifs) | Testé | Faible |
| F04 | Haute | Suggestions parentales réservées aux vrais comptes enfants | alpha2-http (`/api/family/picks` vers un adulte → 400), family | Testé | Faible |
| F05 | Haute | Recommandations : seules les appréciations partagées d'autrui | alpha2-objects (partage puis révocation) | Testé | Faible |
| M01 | Critique | Visibilité et masquage vidéo appliqués avant réponse, affiches comprises | alpha2-http (affiche 18+ → 404, vidéo masquée absente) | Testé | Faible |
| M02 | Haute | DTO vidéo sans chemin relatif ; notes propres ; classification distincte du genre | alpha2-http, alpha2-objects | Testé | Faible. Le nom de fichier reste exposé pour les vidéos visibles |
| M03 | Critique | `/cover/:id` vérifie la visibilité avant toute lecture de fichier | alpha2-http (HEAD couverture interdite → 404) | Testé | Faible |
| M04 | Critique | Export : contrôle de chaque livre et de la permission | alpha2-http (export mixte → 404, rien d'écrit) | Testé | Faible |
| M05 | Haute | Copie confinée, liens symboliques refusés, création exclusive | file-safety | Testé | Faible |
| M06 | Haute | Inventaire Kindle filtré par visibilité ; permission dédiée | alpha2-objects (enfant sans permission → 403) | Partiellement testé | Moyen : pas de test avec appareil simulé (lot 3e) |
| M07 | Haute | Téléversement et téléchargement de couverture réservés à l'admin ; HTTPS, hôtes approuvés, taille bornée | file-safety (images), politique admin | Testé | Faible |
| M08 | Haute | Agrégats filtrés avant GROUP BY (`/api/discovery`) ; auteurs, séries et vérification de métadonnées réservés à l'admin | route-policy, alpha2-http (total catalogue enfant = 1) | Testé | Faible. Messages d'erreur 500 renvoyant `e.message` (P3, lot 3h) |
| M09 | Moyenne | Affiches : flux borné, délai, validation MIME et décodage | file-safety | Testé | Faible |
| D01 | Haute | Import des listes historiques limité à sa propre clé, idempotent | alpha2-http | Testé | Faible |
| D02 | Haute | scripts/a21.js : instantanés avec manifeste. scripts/backup.sh historique : instantanés successifs sans arrêt garanti, dépend de la commande sqlite3 | a21 (manifeste, restauration) | **Ouvert** | Moyen : à remplacer par la sauvegarde cohérente du lot 2d |
| T01 | Haute | Serveur réel testé en HTTP ; navigateur automatisé en CI | CI run 45648830982 | Testé | Moyen : couverture navigateur à étendre (lot 3f) |

Bilan : 22 anomalies testées, 2 partiellement couvertes (M06, et A04/A08 dont la couverture est à étendre), 1 ouverte (D02, planifiée au lot 2d). Aucune anomalie P0 ouverte.

## Lot 1d — Sessions (implémenté)

| Exigence | Implémentation | Test |
|---|---|---|
| Expiration 30 min d'inactivité, 8 h absolue | auth-gate.js `current()` | auth-http (horloge contrôlée) |
| Limitation persistante des tentatives | charly_login_attempts, blocage progressif | auth-http (redémarrage pendant le blocage) |
| Tentatives concurrentes | un seul essai simultané par compte, 2 au total, 30 par minute | auth-http |
| Rotation du jeton | nouveau jeton à chaque connexion et changement de secret | alpha2-http |
| Révocation : secret, rôle, permissions, désactivation | contrôle de l'empreinte et du rôle à chaque requête ; `revoke` sur toute modification de compte | alpha2-http, auth-http |
| Révocation définitive après désactivation | réactivation impossible par simple modification (403) ; un nouveau secret est exigé | alpha2-http |
| Plafond de sessions | **Corrigé** : 5 par compte, 200 au total. Une connexion n'évince plus la session d'un autre compte | auth-http (nouveau test) |
| Sessions en mémoire | un redémarrage déconnecte tout le monde (décision de cadrage) | — |

`hashPassword`/`verifyPassword` (auth-gate.js) ne sont pas du code mort : ils produisent et vérifient le format de `operator.hash`, fichier d'entrée de la migration (scripts/operator.js). Un commentaire le précise désormais.
Le changement de rôle par `reset-secret` est limité à adulte ou enfant, ne peut jamais donner le rôle admin, et résulte d'une action explicite de l'administrateur : il est conforme à « aucune promotion automatique ».

## Revue initiale des sessions (historique)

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
| V-07 | P2 | Plafond global de sessions : éviction des sessions d'autres comptes | Corrigé, testé en CI (run 45649549941) |
| V-06 | P2 | Fixture DDL exclue du dépôt par la règle `*.sql` | Corrigé : ajout explicite du seul fichier DDL |
