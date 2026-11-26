# Beta 1 — implémentation

Branche : `feature/v9-alpha3-beta-rc`. Point de départ : Alpha 3 validée (tag local `v9.0.0-alpha.3`, commit `4ae7488`).

## B1.1 — Inventaire fonctionnel (lot 3a) : validé

Voir docs/BETA1-INVENTAIRE.md.

- Aucune route ni aucun écran de la v8.4 n'a été retiré.
- 8 routes sont désormais réservées à l'administrateur, comme le demande l'audit M08.
- Le test Chromium `e2e/navigation-roles` vérifie qu'un enfant, un adulte et l'administrateur peuvent naviguer partout sans rencontrer de refus (403) ni d'erreur serveur (5xx).

Bilan des 35 fonctionnalités recensées :

| État | Nombre |
|---|---|
| Testées | 17 |
| Partiellement testées | 14 |
| Non testées | 4 |

## B1.11 (préparation) — Données synthétiques (lot 3b) : testé

**Fichiers** : scripts/dev/generate-library.js, scripts/dev/build-dataset.js, server.js (indexation), tests/generate-library.test.js, tests/indexation.test.js.

**Générateur** : produit une bibliothèque Calibre conforme à ce que lit l'indexation, c'est-à-dire des dossiers `Auteur/Titre (id)/` contenant :
- les fichiers EPUB, CBZ ou PDF ;
- `metadata.opf` avec titre, auteur, série, numéro, ISBN et résumé ;
- `cover.jpg` pour 20 % des livres.

Il produit aussi un `metadata.db`, réduit aux tables `books` et `identifiers` lues par Charly, et une vidéothèque (films, séries avec saisons et épisodes, dessins animés, documentaires).

La génération est reproductible par graine. Elle inclut volontairement des accents, des apostrophes, des auteurs multiples, des noms très longs et des tomes décimaux.

| Taille | Durée de génération | Taille sur disque |
|---|---|---|
| 1 000 livres et 300 vidéos | 0,09 s | — |
| 7 000 livres et 700 vidéos | 0,46 s | 94 Mo |
| 20 000 livres et 2 000 vidéos | 1,3 s | 268 Mo |
| 50 000 livres et 5 000 vidéos | 7,7 s | 668 Mo |

Ces durées ont été mesurées dans l'environnement de développement (Linux 6.18, Node.js 22.23.5).

**Constructeur de jeu de données** : il fait passer la bibliothèque générée par le vrai parcours de l'application, dans cet ordre :
1. création des bases par `init-db` ;
2. passage au schéma 3 par la migration vérifiée ;
3. création de 5 comptes (administrateur, 2 adultes, 2 enfants) ;
4. indexation Calibre par le serveur de production, avec mesure de la durée ;
5. analyse des vidéos par l'API ;
6. ajout d'une activité fictive : lectures, relectures, appréciations, commentaires, partages, objectifs, suggestions parentales, notes et classifications vidéo.

**Anomalies trouvées et corrigées (indexation)** :
- **P1** : si le disque est démonté mais que son point de montage reste présent et vide, tout le catalogue était masqué. L'indexation refuse désormais ce cas avec un message clair, et le catalogue est conservé.
- **P2** : une disparition massive (plus de la moitié des livres connus, et au moins 20) ne masque plus rien. Elle est seulement signalée dans le journal. Les disparitions isolées restent masquées puis réapparaissent comme avant.

**Tests** :
- en local : le générateur (reproductibilité, conformité, cas difficiles) ;
- en CI, sur Ubuntu, Fedora 41 et Debian 12 : l'indexation réelle de 1 000 livres et 300 vidéos.

Le test d'indexation vérifie les points suivants :
- comptes exacts (livres, BD, séries, tomes décimaux, ISBN, couvertures, identifiants Calibre, auteurs multiples, épisodes) ;
- réindexation idempotente ;
- livre déplacé : même identifiant, lectures conservées ;
- livre supprimé : masqué sans être effacé, puis réapparu ;
- disque démonté ;
- disparition massive.

Run CI de référence : 45711831430, 110 tests réussis sur 110.

**Constats reportés au lot 3g** :
- `GET /api/videos` tronque la liste à 5 000 éléments, sans pagination (corrigé au lot 3g) ;
- les identifiants des livres dérivent du chemin absolu, mais le rattachement par identifiant Calibre préserve les livres déplacés.

## B1.2 à B1.5 — Consolidation par domaine (lot 3c) : testé

**Fichiers** : tests/consolidation.test.js, tests/fixtures/dataset-server.js (vrai serveur sur un jeu synthétique, connexions par membre de la famille), scripts/dev/build-dataset.js (âges fictifs).

Le test porte sur un jeu de 400 livres et 120 vidéos, passé par le vrai parcours. Une série et un livre y sont rendus « adultes ».

| Domaine | Vérifié |
|---|---|
| Découverte | Série interdite absente pour un enfant ; compteurs par auteur calculés sans le livre interdit ; mode invalide refusé |
| Préférences d'interface | Valeurs par défaut ; enregistrement propre au lecteur ; valeur invalide → 400 ; profil étranger → 403 |
| Recommandations par livre | Livre interdit → 404 ; aucune recommandation interdite |
| Dates de lecture | Date future et date inexistante refusées ; correction d'une date ; lecture d'autrui → 404 |
| Vidéos | Édition et édition groupée réservées à l'admin ; titre vide et type inconnu refusés ; **modifications manuelles et classification conservées par une nouvelle analyse** |
| Restrictions enfant | 12+ visible pour Léa (14 ans, permission) ; 16+ refusé ; **12+ refusé à Tom (8 ans) même avec la permission** ; non classifié interdit à tous les enfants et visible pour l'admin |

**Constat** : une vidéo 12+ ou 16+ exige, pour un enfant, à la fois la permission et un âge connu suffisant. Sans date de naissance, elle est refusée. Ce comportement est conforme au cahier des charges, mais il n'était documenté nulle part ; il l'est désormais ici et dans l'inventaire.

Run CI de référence : 45713715479, 111 tests réussis sur 111.

## B1.6 — Requêtes externes (lot 3d) : testé

**Fichiers** : external-net.js (nouveau), server.js, video-module.js, docs/SERVICES-EXTERNES.md, tests/external-net.test.js, tests/external-http.test.js.

Avant ce lot, quatre fonctions faisaient leurs propres requêtes. Les recherches JSON n'avaient ni hôte autorisé, ni taille maximale ; les redirections étaient suivies sans contrôle ; une vérification d'image (Open Library par ISBN) suivait toute redirection. Le réglage `externalMetadata` n'avait aucun effet.

Toutes les requêtes passent désormais par `external-net.js` :

| Contrôle | Comportement | Test |
|---|---|---|
| Désactivation (`externalMetadata=false`) | Aucune requête ; 503 avec un message clair ; analyse locale des métadonnées conservée ; aucune vidéo marquée « affiche cherchée » | external-net, external-http (vrai serveur) |
| Adresse | HTTPS, sans identifiant ni port, hôte de la liste fermée | external-net (8 adresses refusées) |
| Réseau local | IP littérales privées, réservées ou de lien local refusées ; nom résolu vers une adresse privée refusé | external-net (19 adresses, rebinding) |
| Redirections | 3 au plus, chacune revalidée (hôte, HTTPS, réseau local) | external-net (7 cas) |
| Délai | 7 à 10 s (JSON), 12 s (image) | external-net (abandon) |
| Taille | 2 Mo (JSON), 3 Mo (image), annoncée ou réelle | external-net |
| Concurrence | 4 requêtes simultanées au plus | external-net |
| Données envoyées | ISBN, titre, auteur ; en-têtes `User-Agent` et `Accept` seulement | external-net, docs/SERVICES-EXTERNES.md |

Les droits passent avant le réglage : un enfant reçoit toujours 403.

Run CI de référence : 45760240430, 122 tests réussis sur 122.

**Correction induite** : les couvertures Open Library sont servies après redirection vers `*.archive.org` ; cet hôte est autorisé comme cible de redirection d'image. Ce comportement n'a pas été observé en conditions réelles (K-14).

## B1.7 — Export et Kindle (lot 3e) : testé

**Fichiers** : kindle.js (nouveau : détection, inventaire, noms FAT, messages), file-safety.js, server.js, tests/kindle.test.js, tests/kindle-http.test.js.

La liseuse est simulée par un dossier `Kindle/documents` et un fichier de montage fictif. Le serveur ne lit ce fichier que si `NODE_ENV=test` et `CHARLY_TEST_MOUNTS` sont tous deux définis ; sinon, il lit `/proc/mounts`.

| Cas | Résultat attendu | Test |
|---|---|---|
| Détection | FAT/exFAT seulement, sous un préfixe autorisé, nom contenant « kindle », `documents` réel (ni lien, ni fichier) ; lien qui sort du préfixe refusé ; lecture seule repérée | kindle |
| Inventaire | Lecture seule ; `.sdr` (notes, positions), fichiers cachés, liens et dossiers trop profonds ignorés ; rien n'est modifié | kindle, kindle-http |
| Inventaire filtré | Un livre « adultes » présent sur la liseuse est vu par Papa, pas par Tom (même avec la permission) | kindle-http |
| Envoi | Copie sous `documents/<auteur>/<nom>` ; second envoi « déjà présent » sans écrasement des annotations ; livre sans MOBI signalé ; livre interdit → 404 sans rien écrire ; sélection invalide → 400 | kindle-http |
| Liseuse en lecture seule / débranchée | 409 avec un message clair ; état « non connectée » | kindle-http |
| Export | Copie, second export ignoré (« Déjà présent »), livre interdit → 404, enfant sans permission → 403 | kindle-http |

**Correctifs** :
- **P1 (3e.1)** : la vérification des chemins refusait toute racine atteinte par un lien symbolique (« Racine non canonique »). Sur Fedora Silverblue et Kinoite, `/home` est un lien vers `/var/home` : export, Kindle, couvertures personnalisées et ouverture des livres échouaient tous. La racine est maintenant résolue ; les liens restent interdits sous la racine. Le test reproduit le cas et échoue avec l'ancien code.
- **P2 (3e.2)** : noms de fichiers rendus compatibles FAT32/exFAT (`: ? * " < > |`, point final, noms réservés, longueur) ; un livre déjà présent est compté « déjà présent » et non « erreur » (le compteur de l'interface restait à 0) ; les erreurs ne montrent plus de chemin local (espace insuffisant, lecture seule, liseuse débranchée).

Run CI de référence : 45761896424, 129 tests réussis sur 129.

**Constat** : l'export ne concerne que PDF, CBZ et CBR, comme en v8.4 ; l'EPUB passe par le Kindle (MOBI). L'inventaire l'indiquait à tort.

## B1.8 — Interface, accessibilité, petits écrans (lot 3f) : testé

**Fichiers** : tests/e2e/accessibility.test.js, docs/ACCESSIBILITE.md, public/charly-tokens.css, public/charly-ui.css, public/charly-ui.js, public/charly-auth.js, public/charly-reading.js, public/videos.html, .github/workflows/alpha2.yml.

Audit axe-core (WCAG 2.0/2.1/2.2, niveaux A et AA) pour 3 rôles et 11 écrans à 1280 px, en ambiances claire, sombre et sépia. À 360 et 320 px (zoom 400 %), le test vérifie qu'il n'y a pas de défilement horizontal, que le focus clavier ne sort pas de l'écran et que chaque vue reste accessible.

Premier audit : environ 45 constats, ramenés à 0 en cinq itérations. Détail des corrections : docs/ACCESSIBILITE.md. Les plus importantes :
- contraste du texte tertiaire insuffisant dans les trois ambiances (jusqu'à 2,5:1) ;
- sur téléphone, le menu fermé restait atteignable au clavier, hors de l'écran ;
- la barre de session (Compte, Assistant, Diagnostic) sortait de l'écran et passait sous la barre d'onglets ;
- débordement horizontal à 320 px.

Run CI de référence : 45767393097 (navigateur 4/4) ; tests unitaires et HTTP 129/129.

**Constat pour la RC 1** : le serveur n'envoie aucun en-tête Content-Security-Policy (K-15).

## B1.9 — Performances (lot 3g) : testé

**Fichiers** : scripts/dev/bench.js, .github/workflows/performance.yml, docs/PERFORMANCES.md, server.js (`visibilityFor`), home-module.js, video-module.js, public/videos.html, tests/videos-pagination.test.js, tests/fixtures/dataset-server.js.

Mesures sur 1 000, 7 000, 20 000 et 50 000 livres (150 à 7 000 vidéos) : génération, indexation, réindexation, analyse vidéo, mémoire, taille des bases, temps de réponse de 8 routes pour un adulte et un enfant. Résultats complets : docs/PERFORMANCES.md.

**Correctifs** :
- **3g.1** : l'accueil exécutait une requête SQL par livre pour la visibilité. Il passe de 412 à 80 ms pour 7 000 livres, et de 3,0 à 0,7 s pour 50 000. Le même prédicat sert à l'inventaire Kindle, aux recommandations et aux séries.
- **3g.2** : `GET /api/videos` se pagine (`offset`, `limit`, `total`, `hasMore`). La page Vidéos charge toutes les pages ; elle s'arrêtait auparavant à 5 000 vidéos, sans le signaler.

Runs de référence : performances 45769400693 ; CI 45769423098 (unitaires et HTTP), 45769423301 (navigateur).

## B1.10 — Robustesse (lot 3h) : testé

**Fichiers** : http-errors.js (nouveau), logger.js (nouveau), permissions.js, server.js, home-module.js, video-module.js, docs/DEPANNAGE.md, docs/CONFIGURATION.md, tests/robustness.test.js, tests/robustness-http.test.js.

| Cas | Avant | Après | Test |
|---|---|---|---|
| Erreur interne (SQLite, fichiers, bogue) | 34 routes renvoyaient le message brut (SQL, chemins) | Message générique avec une référence ; détail et pile dans le journal sous la même référence | robustness, robustness-http |
| Erreur prévue (droits, validation, service externe) | Souvent en 500 | Statut prévu (400, 403, 404, 409, 502, 503) et message conservé | robustness |
| Promesse rejetée dans une route asynchrone | Arrêt du serveur (Node 22, Express 4) | Transmise au gestionnaire d'erreurs | robustness |
| JSON invalide, corps > 2 Mo | 400 / 413 | 400 / 413 en JSON, sans trace | robustness-http |
| Base verrouillée par un autre programme | Message SQLite affiché | Attente de 5 s, puis erreur avec référence ; lectures possibles ; écriture réussie une fois le verrou levé | robustness-http |
| Arrêt brutal juste après une écriture | Non testé | Écriture conservée, `integrity_check` correct au redémarrage | robustness-http |
| `logLevel` | Sans effet (K-06) | Appliqué ; lignes horodatées hors journal systemd | robustness, robustness-http |
| Disque absent lors d'une réindexation | 500 | 409 avec le message « rebranchez le disque » | indexation |

Run CI de référence : 45771657779, 136 tests réussis sur 136 ; navigateur 45771657714.
