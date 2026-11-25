# Alpha 3 — implémentation

Branche : `feature/v9-alpha3-beta-rc`. Base : Alpha 2 consolidée (voir ALPHA2-VALIDATION.md).

## A3.1 — Configuration centralisée (lot 2a) : testé

**Fichiers** : config.js, server.js, video-module.js, scripts/backup.sh, .env.example, docs/CONFIGURATION.md, tests/config.test.js.

**Décisions** :
- Ordre de priorité : défaut < fichier `config.json` < variables d'environnement. Les variables historiques (`PORT`, `CALIBRE_ROOT`, `VIDEO_ROOT`, `EXPORT_ROOT`, `CHARLY_DATA_DIR`) et le fichier `.env` restent pris en charge sans changement : les installations existantes et l'installateur actuel continuent de fonctionner.
- Emplacements par défaut selon les conventions de chaque système (XDG sous Linux, Application Support sous macOS, AppData sous Windows). Exception de compatibilité : si `<installation>/data/library.sqlite` existe, ce dossier reste le dossier des données.
- Séparations imposées : les sauvegardes ne peuvent pas être dans les données ; les données ne peuvent pas être dans la bibliothèque Calibre ni dans la vidéothèque.
- Paramètres inconnus refusés, pour qu'une faute de frappe ne passe pas inaperçue. Une configuration invalide arrête le démarrage (code 78) avec un message et une solution.
- L'adresse d'écoute reste fixée à 127.0.0.1 et n'est volontairement pas configurable : tout mode réseau exige une décision et une architecture de sécurité dédiées (cahier des charges B1.10).
- Plus aucun chemin propre au développeur dans le code : les seuls chemins absolus restants sont des valeurs par défaut génériques (dossier personnel, points de montage).

**Limites** : `logLevel` et `externalMetadata` sont validés mais pas encore appliqués (lots 3d et 3h).

## A3.3 / A3.11 — Diagnostic (lot 2b) : testé (cœur et commande ; page d'administration au lot 2h)

**Fichiers** : diagnostic.js, scripts/doctor.js, DIAGNOSTIC.sh, script npm `doctor`, tests/diagnostic.test.js.

**Vérifications** :
- versions de Node.js et de npm ;
- modules natifs better-sqlite3 et sharp ;
- moteur node:sqlite ;
- configuration ;
- dossiers des données, des sauvegardes et des exports (écriture) ;
- bibliothèque Calibre (présence de `metadata.db`) et vidéothèque (facultative) ;
- disques externes absents ;
- espace disque (minimum 500 Mo) ;
- création d'une base SQLite en mode WAL ;
- intégrité (`quick_check`) et version des bases (schema-detect) ;
- disponibilité du port sur 127.0.0.1.

**Garanties** :
- Lecture seule : le diagnostic se contente de créer puis supprimer un fichier d'essai, ce qu'un test vérifie.
- Aucune requête réseau sortante.
- Aucune donnée de lecteur lue.
- Chaque problème est accompagné d'une solution.

Vérifié manuellement sur une copie de la base réelle v7.22, placée dans un chemin contenant un espace, un accent et une apostrophe.

## A3.5 — Migrations versionnées (lot 2c) : testé

**Fichiers** : migrations/index.js, migrations/sqlite-adapter.js, migrations/a21-startup-guard.js, admin-module.js, scripts/migrate.js, docs/MIGRATION.md, tests/migrations.test.js.

**Chaîne** : schéma 1 (v7.22) → 2 (v8.4 / alpha.1) → 3 (alpha.2 et suivantes).
- L'étape 1 → 2 réutilise le code de schéma de l'application, `reading-core.installSchema` et `admin-module.installJournalSchema`, dans une seule transaction. La conversion des lectures v7 est donc exactement celle de Charly 8.
- L'étape 2 → 3 est la migration Alpha 2 existante, avec son marqueur de reprise.

**Garanties testées** :
- mode simulation sans écriture ;
- prérequis vérifiés avant toute écriture ;
- sauvegarde vérifiée avant la première écriture ;
- niveau contrôlé après chaque étape ;
- historique enregistré dans `charly_meta.schema_history` ;
- idempotence ;
- refus des rétrogradations, des schémas inconnus et des paires incohérentes ;
- message d'échec indiquant la sauvegarde à restaurer.

**Barrière de démarrage (décision)** : elle n'est pas supprimée, elle est conditionnée. Une base au schéma 3 démarre en production uniquement si :
- elle a été migrée par la chaîne versionnée ;
- les vérifications explicites sont passées : schéma 3 reconnu pour les deux bases, intégrité, administrateur unique, paire cohérente ;
- la marque `v9_upgrade_verified`, liée à l'identifiant de paire, est présente.

Les bases migrées par les outils Alpha 2 (copies de test) restent soumises à l'autorisation de copie de test. Le test d'intégration Alpha 2 (« refus de prise en production ») reste valable.

**Essai réel** : copie d'une base de production v7.22. Résultats :
- 620 lectures reprises sur 620 attendues ;
- tables historiques identiques (empreintes) ;
- 1 administrateur actif, 5 comptes désactivés en attente de secret ;
- 0 partage ;
- barrière ouverte, sauvegarde vérifiée ;
- durée inférieure à 1 s.

Copie supprimée après l'essai.

**Limites** :
- La sauvegarde préalable utilise encore l'outil Alpha 2 (scripts/a21.js), qui exige l'arrêt de Charly sans pouvoir le vérifier. Elle sera remplacée au lot 2d.
- Une base sans `videos.sqlite` doit d'abord être ouverte une fois par sa version d'origine.
- Après migration, les comptes autres que l'administrateur doivent recevoir un secret : l'assistant de premier démarrage (lot 2h) devra guider cette étape.

## Correctif découvert en route

**Interface de partage (P1, confidentialité).** Dans la fiche d'un livre, les cases « Partage avec la famille » étaient actives avant le chargement des réglages enregistrés. Ce chargement écrasait ensuite le choix de l'utilisateur : une révocation pouvait être annulée silencieusement avant l'enregistrement. Le test navigateur l'a révélé par un échec intermittent (CI, run 45650573764).

Correction : les cases restent inactives jusqu'au chargement, et un message s'affiche en cas d'échec (public/charly-v8.js). Le test navigateur réussit depuis (run 45650809320).

## Résultats

| Commande | Commit | Résultat |
|---|---|---|
| CI + Validation Alpha 2, runs 45650809349 / 45650809320 | `8cec99e` | 58 tests, 58 réussis, 0 échec, 0 ignoré ; navigateur 1/1 ; audit réussi |
| `node --test tests/*.test.js` en local (root, sans modules npm) | `8cec99e` | 46 réussis ; 5 suites non exécutables (modules absents) ; 1 ignoré (test de droits sans objet en root) |
