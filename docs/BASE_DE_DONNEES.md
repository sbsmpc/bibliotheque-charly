# Bases de données

Charly utilise deux bases SQLite, en mode WAL, dans le dossier des données (`dataDir`, voir docs/CONFIGURATION.md) :

| Fichier | Contenu |
|---|---|
| `library.sqlite` | Catalogue des livres, comptes et empreintes de secrets, permissions, lectures, appréciations, commentaires, partages, objectifs, activités familiales, réglages, journal d'administration |
| `videos.sqlite` | Catalogue des vidéos, classifications, visibilité, évaluations et visionnages |

Le code est la source de vérité du schéma : chaque module crée ses tables avec `CREATE TABLE IF NOT EXISTS` et des ajouts de colonnes. Aucun fichier SQL de référence n'est maintenu à part, pour éviter qu'il diverge du code.

## Versions de schéma

Le **niveau de schéma** est distinct de la version du logiciel, de celle des migrations et de celle du format de sauvegarde.

| Niveau | Versions de Charly | Principales différences |
|---|---|---|
| 1 | 7.22.0 | Profils simples, étoiles (`ratings`) et carnet (`charly_shelf`) |
| 2 | 8.4.0, 9.0.0-alpha.1 | Suivi de lecture unifié (`charly_reading`, `charly_reading_log`), `charly_meta`, journal d'administration |
| 3 | 9.0.0-alpha.2 et suivantes | Comptes individuels (UUID), secrets, permissions, partages, journal de sécurité, lectures guidées, classification vidéo |

- Les signatures exactes (tables et colonnes) sont dans `migrations/schema-signatures.json`, générées depuis le code de chaque version.
- `node scripts/schema-check.js <dossier>` indique le niveau d'un dossier de données.
- La chaîne de migrations (`migrations/index.js`, docs/MIGRATION.md) fait passer une base d'un niveau au suivant après une sauvegarde vérifiée. Les tables historiques ne sont jamais supprimées.
- Un test échoue si le schéma du code change sans qu'un nouveau niveau soit déclaré.

## Clés de `charly_meta` utilisées par la v9

| Clé | Rôle |
|---|---|
| `reading_v8_migrated` et suivantes | Conversion des lectures v7, faite une seule fois |
| `alpha2_accounts`, `alpha2_pair` | Migration vers les comptes individuels |
| `v9_upgrade_verified` | Paire vérifiée par la chaîne de migrations : condition de démarrage en production |
| `schema_history` | Historique des étapes de migration appliquées |
| `first_run` | Avancement de l'assistant de premier démarrage |

## Sauvegarde

Ne copiez pas les fichiers `.sqlite` à la main pendant que Charly tourne : utilisez `./SAUVEGARDER.sh` (docs/SAUVEGARDE.md), qui prend un instantané cohérent des deux bases.

Ne publiez jamais une base ou un export (`.dump`) : ils contiennent des données personnelles. Le dépôt exclut les fichiers `*.sql` et `*.sqlite`, sauf les fixtures de test, qui ne contiennent que du DDL ou des données fictives.
