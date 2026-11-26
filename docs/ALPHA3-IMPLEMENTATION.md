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
- Une base sans `videos.sqlite` doit d'abord être ouverte une fois par sa version d'origine.
- Après migration, les comptes autres que l'administrateur doivent recevoir un secret : l'assistant de premier démarrage (lot 2h) devra guider cette étape.

## A3.6 — Sauvegarde et restauration (lot 2d) : testé

**Fichiers** : backup.js, scripts/backup.js, SAUVEGARDER.sh, RESTAURER.sh, scripts/backup.sh (délégation), diagnostic.js (dernière sauvegarde), migrations/index.js, docs/SAUVEGARDE.md, tests/backup.test.js.

**Stratégie de cohérence globale** : une connexion unique ouvre la bibliothèque, y attache la vidéothèque, ouvre une transaction de lecture et lit les deux bases dans une même requête ; l'API de sauvegarde SQLite copie ensuite chaque base depuis cette transaction. Vérifié expérimentalement puis par un test : une écriture faite pendant la sauvegarde n'apparaît dans aucune des deux copies. La sauvegarde à chaud est autorisée pour les sauvegardes manuelles et notée dans le manifeste ; l'arrêt de Charly est exigé avant une migration (contrôle du port).

**Format** : manifeste `charly-sauvegarde` version 1, avec version du logiciel, niveaux de schéma, date, mode, empreintes SHA-256. Ce format de sauvegarde a sa propre version, distincte de celle du logiciel et du schéma.

**Restauration** :
- vers un dossier neuf, sans écrasement ;
- ou sur l'installation, Charly arrêté : l'ancien dossier est renommé, jamais supprimé, et remis en place en cas d'échec ;
- vérification préalable systématique ;
- configuration jamais réinstallée automatiquement.

**Conservation** : aucune suppression automatique ; politique documentée ; le diagnostic signale l'absence de sauvegarde, une dernière sauvegarde de plus de 30 jours et les sauvegardes inutilisables.

**Limite** : le manifeste détecte les altérations accidentelles, pas un adversaire capable de le réécrire.

## A3.7 — Mise à jour sans effacement (lot 2f) : testé

**Fichiers** : update.js, package-integrity.js, scripts/update.js, METTRE_A_JOUR_SANS_EFFACER.sh, docs/MISE-A-JOUR.md, tests/update.test.js, tests/update-e2e.test.js, .github/workflows/ci.yml.

**Décision d'architecture** : la mise à jour est portée par la nouvelle version et appliquée à l'installation existante. Les installations v8, qui n'ont ni sauvegarde ni migration, peuvent ainsi être mises à jour. La bascule se fait par renommages dans le même dossier parent, donc de façon atomique sur un même système de fichiers. Elle est précédée d'un journal de reprise. L'ancienne version est conservée à côté pour le retour arrière.

**Disposition historique** : les dossiers de données, de sauvegardes, de cache ou d'export configurés à l'intérieur de l'installation (cas v7/v8 : `data/`, `sauvegardes/`) sont déplacés avec le code. Le `.env` est reporté. `config.json`, hors de l'installation, n'est jamais touché.

**Tests** :
- 11 tests unitaires : simulation, paquet altéré ou incomplet, rétrogradation, Charly démarré, réussite complète, retour arrière avec ou sans restauration, échec des dépendances, échec du diagnostic après migration avec restauration automatique, coupure à chacune des 4 étapes de la bascule, reprise manuelle, installation sans données.
- 1 test de bout en bout en CI : paquet tiré du commit, `SHA256SUMS`, vrai `npm ci`, migration v7.22 → v9, diagnostic réel, puis démarrage du serveur mis à jour sur les données migrées.

**Limites** :
- Le retour arrière après migration exige la restauration de la sauvegarde ; les modifications faites depuis sont perdues (documenté et signalé par la commande).
- `npm ci` nécessite Internet au moment de la mise à jour : les archives ne contiennent pas `node_modules`, conformément au cahier des charges.
- L'intégrité repose sur `SHA256SUMS`. L'archive elle-même doit être vérifiée par l'empreinte publiée (voir RC1.7).
- Testé sous Linux uniquement.

## A3.2 / A3.4 — Installateur guidé (lot 2e) : testé

**Fichiers** : installer.js, scripts/install.js, INSTALLER.sh (réécrit), docs/INSTALLATION.md (réécrit), tests/installer.test.js.

**Parcours** : prérequis (diagnostic), dossiers d'installation, des données, des sauvegardes et des exports, détection et choix de la bibliothèque Calibre, vidéothèque facultative, port, compte administrateur, plan et confirmation, installation, diagnostic, démarrage et ouverture du navigateur facultatifs, résumé.

**Mode non interactif** : fichier de réponses JSON. Le mot de passe est transmis par l'entrée standard ou par un fichier de droits 600. Il est refusé dans le fichier de réponses et n'existe pas comme argument de commande. `--simulation` affiche le plan sans rien écrire.

**Détection** : six situations pour les données (vierge, compatible, migration, partielle, endommagée, inconnue) et quatre pour le dossier d'installation (vierge, sur place, Charly existant, autre contenu). Les seules situations acceptées sont vierge, migration après sauvegarde, et compatible (réutilisation telle quelle).

**Décisions** :
- La configuration est écrite dans `config.json` (droits 600), jamais écrasée. Il n'est plus nécessaire d'éditer `.env`.
- Le compte administrateur est créé par la chaîne de migrations vérifiée : une installation neuve démarre donc avec la marque `v9_upgrade_verified`.
- L'installateur ne dépend plus de python3 ni de sqlite3.
- Aucune installation système, aucun droit root.

**Tests** :
- 8 tests locaux : recherche Calibre, six situations, plan, installation neuve avec vérification du mot de passe administrateur, échec sans résidu, reprise v7.22, réutilisation d'une base Charly 9, mode non interactif.
- 1 test réel en CI : paquet du commit, `npm ci`, installation, démarrage, puis connexion HTTP de l'administrateur (run 45656449445).

**Limites** :
- Testé sous Linux uniquement.
- L'ouverture du navigateur n'a pas été vérifiée sur un bureau réel : l'environnement de test n'a pas d'interface graphique.

## A3.8 — Gestion du démarrage (lot 2g) : testé

**Fichiers** : control.js, scripts/charly.js, CHARLY.sh, server.js (arrêt propre, fichier d'exécution), docs/DEMARRAGE.md, tests/control.test.js, tests/control-server.test.js.

**Fonctions** :
- commandes `demarrer`, `arreter`, `redemarrer`, `etat`, `journal` et `ouvrir` ;
- service systemd utilisateur facultatif, avec ou sans démarrage automatique ;
- lanceur de bureau facultatif.

Tout fonctionne sans droits root.

**Sécurité de l'arrêt** :
- Le serveur enregistre son PID dans `<cacheDir>/charly.json`. Sous Linux, un signal n'est envoyé qu'après vérification, via `/proc`, que le processus est `server.js` lancé depuis ce dossier d'installation.
- Un autre programme qui occupe le port n'est jamais arrêté.
- À la réception de SIGTERM ou SIGINT, le serveur ne prend plus de nouvelles requêtes et ferme la base. En CI, le journal WAL est bien vidé à l'arrêt.

**Défauts trouvés par les tests** : `systemd-analyze verify` refusait la ligne `Documentation=` dès que le chemin contenait des espaces ou des apostrophes. Cette ligne facultative a été retirée. Le fichier de service est désormais validé avec des chemins contenant espaces, apostrophes, guillemets et `%`.

**Tests** :
- 5 tests locaux avec un faux serveur respectant le même contrat ;
- 1 test sur le vrai serveur en CI : état, arrêt par la commande, base refermée.

CI run 45667538305 : 101/101.

**Non vérifié** :
- activation réelle du service dans une session de bureau : pas de session systemd utilisateur dans l'environnement de test ;
- affichage du lanceur dans un menu ;
- Windows et macOS.

## A3.10 / A3.11 — Assistant de premier démarrage et diagnostic (lot 2h) : testé

**Fichiers** : setup-routes.js, recent-errors.js, server.js, route-policy.json, public/charly-setup.js, public/charly-setup.css, public/index.html, public/charly-reading.js, tests/setup.test.js, tests/setup-http.test.js, tests/e2e/setup.test.js.

**Assistant** : réservé à l'administrateur, utilisable hors ligne. Il s'ouvre au premier chargement tant qu'il n'est pas terminé, et reste disponible ensuite par le bouton « Assistant ». Ses 7 étapes peuvent être passées et reprises ; leur état est enregistré dans `charly_meta.first_run`.
1. Bienvenue.
2. Comptes de la famille : activation des comptes en attente par mot de passe ou PIN (cas des bases migrées), création de comptes.
3. Réglages des enfants : catégories, styles, vidéos 12+ et 16+, export, Kindle.
4. Indexation Calibre.
5. Vidéothèque.
6. Confidentialité et partage volontaire.
7. Sauvegardes.

**Diagnostic** : bouton « Diagnostic ». Il affiche :
- les résultats du diagnostic, avec les solutions ;
- les compteurs du catalogue et des comptes ;
- les erreurs serveur récentes : méthode, forme de la route, code et heure seulement, jamais de contenu.

L'**export anonymisé** remplace les chemins par des marqueurs (`<données>`, `<calibre>`, `~`…), ainsi que le compte système et les UUID. Il ne contient ni nom de compte ni donnée de lecture, et n'est jamais envoyé automatiquement.

**Sécurité** : les 4 nouvelles routes sont réservées à l'administrateur (`route-policy.json`). Le nouveau middleware d'observation des erreurs 500 a été ajouté à la liste figée après revue.

**Défauts trouvés par le test navigateur** : au chargement, la fenêtre « Mon année de lecture » s'ouvrait par-dessus l'assistant et bloquait les clics. Désormais, l'assistant annonce s'il s'ouvre, et la page d'accueil attend cette décision. Rien ne change pour les autres comptes.

**Tests** :
- 3 tests locaux : anonymisation, relevé d'erreurs ;
- 1 test HTTP : refus pour les enfants et adultes, persistance, absence de commentaire privé, de nom et de chemin dans l'export ;
- 1 parcours Chromium : assistant, création et activation d'un compte, diagnostic, fermeture au clavier.

CI run 45703674010 : 105/105, navigateur 2/2.

**Limites** :
- L'audit d'accessibilité est manuel : libellés, `role=status`, focus visible, `prefers-reduced-motion`. Il n'y a pas encore d'outil automatique (lot 3f).
- Les comptes restent gérés aussi par la fenêtre « Compte » existante, qui n'a pas été refondue.

## Correctif découvert en route

**Interface de partage (P1, confidentialité).** Dans la fiche d'un livre, les cases « Partage avec la famille » étaient actives avant le chargement des réglages enregistrés. Ce chargement écrasait ensuite le choix de l'utilisateur : une révocation pouvait être annulée silencieusement avant l'enregistrement. Le test navigateur l'a révélé par un échec intermittent (CI, run 45650573764).

Correction : les cases restent inactives jusqu'au chargement, et un message s'affiche en cas d'échec (public/charly-v8.js). Le test navigateur réussit depuis (run 45650809320).

## Résultats

| Commande | Commit | Résultat |
|---|---|---|
| CI + Validation Alpha 2, runs 45650809349 / 45650809320 | `8cec99e` | 58 tests, 58 réussis, 0 échec, 0 ignoré ; navigateur 1/1 ; audit réussi |
| `node --test tests/*.test.js` en local (root, sans modules npm) | `8cec99e` | 46 réussis ; 5 suites non exécutables (modules absents) ; 1 ignoré (test de droits sans objet en root) |
