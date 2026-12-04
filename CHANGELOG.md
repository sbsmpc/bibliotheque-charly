# Historique

## 9.2.0 — en cours

### Ajouté
- **Compléter depuis Internet** (Gestion, retour du 04/12) : l'outil « Résumés manquants » complète aussi les **ISBN** et les **auteurs manquants**, depuis Google Books et Open Library. On coche ce qu'on veut compléter ; seuls les champs vides sont remplis, et seulement quand la correspondance est sûre (titre et auteur pour un ISBN, une édition française préférée ; accord de toutes les fiches pour un auteur). Après la recherche, la liste de ce qui a été ajouté et sa source ; un lot s'annule en une fois (résumés retirés, ISBN et auteurs remis, sauf ceux retouchés depuis), et apparaît dans le journal.
- Quand Google Books refuse les requêtes sans clé (quota épuisé, 429), la recherche continue avec **Open Library** (ISBN, auteur, résumé de l'œuvre) au lieu de s'arrêter. Cela valait déjà pour les résumés de la 9.1, qui ne trouvaient alors plus rien.
- **Corrigé (résumés depuis 9.1)** : un titre seulement *contenu* dans celui de la fiche trouvée suffisait (« Fondation » recevait le résumé ou l'ISBN de « Prélude à Fondation »). Le titre doit maintenant être identique ; seul le sous-titre de la fiche trouvée est ignoré.
- Résumés **en français** seulement, ISBN d'une **édition française** seulement ; livres traduits retrouvés par le titre de leur édition française (Open Library) ; recherche tolérante aux apostrophes et traits d'union ; numéro parasite en fin de titre (« (7630) ») ignoré. Pour chaque livre sans résultat, la raison est affichée.

## 9.1.1 — 2 décembre 2026

### Corrigé (bloquant)
- **Page de connexion introuvable (« Not Found ») après la mise à jour 9.1.0**, quand Charly est installé sous un dossier caché, comme `~/.local/share/bibliotheque-charly/` (l'emplacement de l'installateur). Express 5 refuse par défaut d'envoyer un fichier dont le chemin traverse un dossier caché ; la page de connexion, son script et les images de l'aide sont désormais envoyés depuis leur dossier (`{ root }`). Les tests n'avaient pas ce cas : un test lance maintenant Charly depuis un dossier caché, et un autre interdit tout envoi de fichier sans `{ root }`.
- Windows : « Charly répond-il ? » réessaie une fois (une connexion fermée entre-temps faisait croire Charly arrêté et le relançait) ; reconnaissance du processus avec un chemin accentué (sortie PowerShell en UTF-8).

## 9.1.0 — 1er décembre 2026

### Corrections de dernière minute
- **Compte enfant** : seuls les genres qu'il peut voir sont proposés (un genre non autorisé donnait « 0 ouvrage » sans explication) ; quand rien ne correspond, le message l'invite à demander à ses parents au lieu de « lancer le scan ».
- **Node.js 22.13 au minimum**, vérifié par l'installateur, la mise à jour et le diagnostic (SQLite intégré).
- Tests : environnement hermétique (variables du terminal, couleurs), délais bornés, routes qui ne répondent pas nommées.

### Windows et macOS (carte 9.2)
- **SQLite intégré à Node.js** (`node:sqlite`) à la place du module natif better-sqlite3, qu'il fallait compiler (Visual Studio sous Windows) : Charly s'installe désormais sans compilateur sur les trois systèmes. `sqlite.js` garde l'API et les réglages (clés étrangères, guillemets doubles refusés, attente de 5 s, cache 16 Mo) ; un test a comparé ces réglages avec better-sqlite3 avant son retrait. Node.js 22.13 au minimum.
- **Résumés lus dans les livres sans Python** (`book-summary.js`, OPF et EPUB en Node seul).
- **Protection des fichiers** (file-safety) : sous Linux, inchangée (/proc) ; sous macOS et Windows, le fichier ouvert est vérifié par son identité (volume, numéro), avant et après écriture.
- **Reconnaissance du processus de Charly** avant tout arrêt : macOS (ps, lsof) et Windows (ligne de commande), au lieu d'« accepter dans le doute » ; Charly est lancé avec le chemin complet de server.js.
- **Corrigé (macOS)** : désinstallation et mise à jour comparent les chemins résolus (/var → /private/var) ; des données rangées dans le dossier du programme auraient pu ne pas être reconnues.
- **Corrigé (important)** : une seconde copie de Charly (essai, tests) pilotait le service systemd de l'installation principale ; « arrêter » ou « démarrer » cette copie arrêtait ou démarrait le Charly de la famille. Le service n'est plus utilisé que s'il désigne le même dossier d'installation.
- **Lanceurs Windows** à double-cliquer : `INSTALLER.cmd`, `CHARLY.cmd`, `DIAGNOSTIC.cmd`, `SAUVEGARDER.cmd`, `METTRE_A_JOUR_SANS_EFFACER.cmd`.
- **Corrigé (Windows)** : npm lancé par l'interpréteur (Node refuse de lancer `npm.cmd` directement : l'installation échouait) ; arrêt propre demandé localement (`POST /auth/arret`, code du fichier d'exécution) ; fins de ligne Unix imposées.
- CI « Windows et macOS » : la suite complète sur de vraies machines (Windows : 192 réussis, 0 échec ; macOS : 195, 0 échec), plus une vraie installation Windows par `INSTALLER.cmd`. K-19 : un test sauté sous Windows, à comprendre.

### AppImage (carte 9.2)
- `Bibliotheque_Charly_vX.Y.Z_x86_64.AppImage` : tout Charly en un fichier, Node.js compris. Double-clic, page « Bienvenue dans Charly » (administrateur, bibliothèque Calibre, menu des applications), puis Charly s'ouvre. Arrêt : `--arreter`.
- La page du premier démarrage n'accepte la création qu'avec un code à usage unique transmis au navigateur (après #), vérifie l'hôte et l'origine, et tourne sur son propre port, distinct de celui de Charly.
- Jamais sur une installation classique : l'AppImage ouvre le Charly qui tourne, ou explique comment le démarrer ; elle refuse des données sans configuration. Mise à jour : remplacer le fichier ; données converties après une sauvegarde vérifiée. La mise à jour depuis la Gestion explique cette marche à suivre.
- Runtime AppImage (type2-runtime) épinglé par empreinte ; Node.js 22 officiel, avec sa licence. Essayée en CI dans des conteneurs Fedora 41 et Debian 12 sans réseau et sans Node.js.

### Installation hors ligne (carte 9.2)
- Chaque publication propose une seconde archive, `…_linux-x64_hors-ligne.zip`, qui contient déjà les composants (préparés pour Linux 64 bits et Node.js 22). Installation, mise à jour par le terminal et mise à jour en un clic n'ont alors besoin d'aucune connexion Internet.
- Les composants ne sont utilisés que s'ils correspondent à l'ordinateur et à la version, et que leur empreinte est intacte ; le module SQLite est essayé avant d'être gardé. Sinon, retour à `npm ci`, avec la raison affichée.
- Vérifié en CI : installation avec npm rendu inutilisable, et dans des conteneurs Fedora 41 et Debian 12 **sans réseau** (`scripts/dev/essai-hors-ligne.sh`).

### Aide et site de documentation (carte 9.2)
- **Aide intégrée** : bouton **?** en haut de Charly, et lien depuis l'écran de connexion. L'aide est lisible sans être connecté (`/aide`), avec une recherche dans toutes les pages, un sommaire par page, un affichage sombre et une version imprimable.
- Deux nouvelles pages : **Utiliser Charly au quotidien** (docs/GUIDE.md), pour toute la famille, et **Gérer la bibliothèque** (docs/GESTION.md), pour l'administrateur.
- **Site de documentation** : `npm run docs` (ou `node scripts/docs-site.js`) écrit les mêmes pages en HTML statique ; le workflow « Documentation » vérifie les liens à chaque changement, joint le site construit, et peut le mettre en ligne sur GitHub Pages à la demande, une fois le dépôt public.

### Mise à jour en un clic (carte 9.2)
- Gestion › Mise à jour de Charly : déposer l'archive d'une version (et son empreinte), lire la simulation, mettre à jour en un clic. Charly s'arrête une à deux minutes, fait une sauvegarde, installe la nouvelle version à côté, bascule et redémarre (`scripts/maj-auto.js`, lancé hors du service par systemd-run). La page suit les étapes et se recharge. « Revenir à la version précédente » refait le chemin inverse, en restaurant la sauvegarde si les données avaient été converties. Nécessite que la version installée soit au moins la 9.1 (le programme vient de l'archive déposée).

### Essais
- `./ESSAYER.sh <installation>` : lance cette version sur une copie de vos vraies données, sur le port 3031, sans toucher à l'installation habituelle (docs/ESSAI.md).

### Classement (maquette validée le 28/11)
- Âge conseillé : les catégories deviennent une échelle dans l'ordre — Tout âge, Enfants, Ado, 16 ans et +, Adultes (« 16 ans et + » et « Adultes » restent distincts). Un compte enfant a un niveau, « Peut voir les livres jusqu'à », au lieu d'une liste à cocher. Gestion › Harmoniser › Âges, genres et thèmes : aperçu par enfant (livres visibles avant et après), application, annulation.
- Genre unique et thèmes : une seule liste de genres pour les livres et les BD (Fantastique, Policier, Humour, Aventure, Documentaire, Science-fiction, Classiques, Romance, Historique, Nouvelles). Les anciennes valeurs proches sont regroupées (enseignement, éducatif, philosophie… → Documentaire) ; celles qui décrivent un sujet deviennent des thèmes (Dragons, Sorcellerie, Girly…). La correspondance est proposée, modifiable ligne par ligne, avec l'effet sur chaque enfant (aucun livre déjà visible ne disparaît) ; application et annulation complètes.
- À éviter : un compte enfant ne se règle plus par une liste de « styles autorisés » mais par quelques genres et thèmes à éviter ; il voit tous les livres de son âge, sauf ceux-là. Charly propose de garder à l'écart ce que le compte ne voyait pas (aucun livre déjà visible n'est caché), aperçu par enfant, réglage enfant par enfant, annulation.
- Thèmes dans le catalogue : filtre « Tous les thèmes » à côté du genre, recherche par thème, étiquettes cliquables sur la fiche d'un livre (l'administrateur les modifie depuis la fiche). Une fois le genre unique appliqué, le filtre de genre est le même pour les livres et les BD, et les âges s'affichent avec leurs nouveaux noms.

### Résumés
- Gestion › Harmoniser › Résumés manquants : livres sans résumé regroupés par auteur ; « Compléter les résumés de cet auteur » ou « Compléter les 500 premiers » cherche sur Internet (Google Books par ISBN puis titre et auteur, Open Library par ISBN). Un résumé n'est retenu que si titre et auteur correspondent. Recherche en tâche de fond avec progression, arrêt, quota du service respecté ; chaque recherche est un lot annulable. Rien n'est envoyé quand les services Internet sont désactivés (docs/SERVICES-EXTERNES.md).

### Solidité
- Sessions conservées au redémarrage (K-11) : un redémarrage de Charly (mise à jour, service relancé) ne déconnecte plus la famille. Le fichier `sessions.json` du dossier de cache ne contient que des empreintes : ni jeton, ni empreinte de mot de passe. Les règles d'expiration ne changent pas (8 h au plus, 30 min d'inactivité) ; une session révoquée le reste.

- Archives signées (K-09) : la publication ajoute une attestation de provenance GitHub à l'archive (sans clé à garder) ; vérification par `gh attestation verify` ou `node scripts/verifier-archive.js <archive>`, qui contrôle aussi l'empreinte. Active dès que le dépôt est public : GitHub ne la propose pas aux dépôts privés hors offre Enterprise.

- Accessibilité de la Gestion (K-04) : l'audit automatique couvre désormais ses 13 pages sur trois largeurs. Corrigés : tri du tableau annoncé sur l'en-tête de colonne, livres masqués lisibles (contraste), groupe des thèmes de la fiche nommé.
- Routes d'administration (K-05) : un test envoie à chacune des 88 routes des identifiants inexistants ou malveillants et des corps mal formés ; aucune erreur serveur. Corrigé : « Sauvegarder maintenant » deux fois dans la même seconde renvoyait une erreur.
- Corrigé : les raccourcis vers les pages de la Gestion (bouton « Suivi de la famille » de Mes lectures, « Vérifier les livres » et « Résumés manquants » du catalogue, liens du panneau d'outils) ouvraient encore les anciens outils ou ne faisaient rien, car l'interface de la Gestion était écrasée au chargement (défaut présent depuis la 9.0.0-rc.3).

### Dépendances
- Express 5 (5.3) ; better-sqlite3 retiré au profit du SQLite intégré à Node.js (voir « Windows et macOS ») ; licences des composants tiers régénérées. Les dépendances se mettent désormais à jour par le workflow « Dépendances » (branche `deps/…`), qui installe, régénère `package-lock.json`, teste et enregistre le résultat.

### Code
- Découpage de `charly-app.js`, étape 1 : les fonctions du catalogue sans effet de bord (regroupement des séries, ligne d'informations, requête du catalogue, échappement) passent dans `public/charly-core.js`, testé directement par Node. Au passage, les cartes affichent les nouveaux noms des âges et des genres.
- Découpage, étape 2 : le panneau d'une série et les suggestions d'un livre passent dans `public/charly-series-panel.js` (190 lignes). `charly-app.js` passe de 1 908 à 1 665 lignes.
- Découpage, étape 3 : les fenêtres d'édition de l'administrateur (fiche, série, genres d'un auteur) passent dans `public/charly-edit-dialogs.js`. `charly-app.js` : 1 465 lignes.

### Données
- Schéma 4 : table `charly_book_themes` (thèmes des livres), créée seulement quand le genre unique est appliqué. La 9.1 ouvre une base 9.0 (schéma 3) telle quelle, sans migration. Après application, revenir à la 9.0 demande de restaurer une sauvegarde, sauf si le genre unique a été annulé (la table est alors retirée).

## 9.0.0-rc.4 — 30 novembre 2026 (candidate)

Notes de version : docs/RELEASE-NOTES-9.0.0-rc.4.md.

### Corrections
- Raccourcis vers les pages de la Gestion (bouton « Suivi de la famille » de Mes lectures, « Vérifier les livres » et « Résumés manquants » du catalogue, liens « ↗ » du panneau d'outils) : ils ouvraient les anciens outils ou ne faisaient rien, car l'interface de la Gestion était remplacée au chargement par une ligne datant de la 8.4.
- « Sauvegarder maintenant » deux fois dans la même seconde renvoyait une erreur : Charly attend désormais la seconde suivante.

## 9.0.0-rc.3 — 28 novembre 2026 (candidate)

Notes de version : docs/RELEASE-NOTES-9.0.0-rc.3.md.

### Nouveautés
- Gestion › Famille › Suivi de la famille : pour chaque enfant, livres en cours, terminés (avec dates) et envies, chiffres de l'année, lectures guidées. Choix de la famille : les lectures des enfants sont visibles de l'administrateur ; leurs avis et commentaires restent privés sauf partage ; les adultes ne sont jamais suivis. Les enfants en sont informés dans « Mes lectures ». L'ancien suivi, vide tant que l'enfant ne partageait rien livre par livre, est remplacé.
- Sauvegardes automatiques : une par jour, vérifiée, à chaud ; rotation 7 jours + 4 semaines (seules les sauvegardes automatiques sont supprimées). État, erreur et « Sauvegarder maintenant » dans Gestion › Outils ; rappel à l'administrateur après 3 jours sans sauvegarde. Réglage `autoBackup` (docs/SAUVEGARDE.md).

### Corrections
- « Préférences enfants » (Gestion › Outils) réglait en réalité les préférences de l'administrateur lui-même. Nouvelle page Gestion › Famille › Préférences des enfants : une carte par enfant (catégorie de départ, genre préféré, séries recommandées choisies dans la bibliothèque), dans les limites de son compte.
- Panneau d'une série (« Toutes les séries », ou « Voir toute la série » depuis une fiche) : « Impossible de charger cette série » s'affichait pour toutes les séries. Le panneau appelait une fonction qui n'existe que dans la fiche d'un livre. Ce défaut existait depuis la v8.4 ; un test navigateur reproduit désormais ce parcours.
- Gestion › Outils › « Profils lecteurs » ouvre la gestion des comptes (âges, catégories, styles) ; il affichait l'onglet des séries.
- Panneau d'outils : un onglet lent (Tomes manquants, ouvert par défaut) pouvait finir après l'onglet demandé et l'écraser. Les réponses d'un onglet quitté sont désormais ignorées.

### Changements
- « Vérifier les métadonnées » refait (Gestion › Harmoniser) : analyse locale, sans Internet, rangée par type de problème — auteur « Nom, Prénom », série écrite dans le titre, majuscules, espaces en trop, auteur absent, tomes en double, doublons. Chaque correction proposée est modifiable puis appliquée en un clic, inscrite au journal (annulable) ; une fiche modifiée entre-temps n'est pas écrasée. L'ancienne vérification affichait trois nombres et renvoyait vers chaque fiche.
- « Synchroniser avec Calibre » devient une page de la Gestion : « Voir ce qui va changer » liste les livres nouveaux, revenus, aux fichiers changés et à masquer, sans rien écrire ; « Synchroniser maintenant » applique et affiche le même bilan. La page rappelle ce que la synchronisation ne touche jamais et la date de la dernière (automatique toutes les 30 minutes ou manuelle).
- Gestion › Harmoniser : « Unifier les auteurs », « Catégories par auteur » et « Titres de séries » s'ouvrent dans la page de la Gestion, plus dans une fenêtre par-dessus. Recherche, cases à cocher, message d'état lu par les lecteurs d'écran, « Annuler » dans le message de confirmation. La fusion d'auteurs et la catégorie appliquée aux livres d'un auteur sont désormais inscrites dans le journal et s'annulent de là.
- « Uniformiser les titres de séries » : titres complets « Série - 02 - Sous-titre » (choix du 27/11). Le numéro et la série déjà saisis, sous toutes leurs formes (« XIII - 08 … », « Tome 8 : … », « Magyk 4 … »), ne sont plus répétés. Aperçu série par série, sans plafond (l'ancien plafond de 500 livres laissait croire que l'outil ne faisait rien). L'opération est enregistrée dans le journal de la Gestion et s'annule de là. Calibre et les fichiers ne changent pas.
- « Vidéothèque » retirée de la liste des outils : ce n'est pas un outil. Elle reste accessible par le menu « Aller à ».

## 9.0.0-rc.2 — 26 novembre 2026 (candidate)

Notes de version : docs/RELEASE-NOTES-9.0.0-rc.2.md.


Retours de la première migration réelle d'une bibliothèque familiale (8.3.1 → 9.0.0-rc.1, 26 novembre 2026 : toutes les lectures conservées).

### Mise à jour
- Les installations 8.x dont le paquet porte un ancien nom sont reconnues d'après leur description.
- Un dossier de données ou de sauvegardes imposé par une variable du terminal (reste d'une session de test) bloque la mise à jour, sauf confirmation `--utiliser-variables` ; les autres réglages venus du terminal sont signalés.
- « Charly est en cours d'exécution » dit désormais quel processus et quel service occupent le port, et comment l'arrêter.
- La simulation signale un service systemd qui relancerait une ancienne installation au démarrage.

### Démarrage
- Plus de message « .env not found » ni d'avertissement « SQLite is an experimental feature » : le `.env` historique n'est chargé que s'il existe.
- Le service systemd créé par une version précédente de Charly est remplacé (l'ancien gardé en `.precedent`) ; un service modifié à la main ne l'est jamais.

## 9.0.0-rc.1 — 26 novembre 2026 (préversion publiée)

Préparation de la distribution publique. Notes de version : docs/RELEASE-NOTES-9.0.0-rc.1.md.

### Sécurité
- Politique de sécurité du contenu (CSP) : aucun script en ligne, aucune évaluation de code ; en-têtes contre l'affichage dans un cadre, Permissions-Policy.
- Paramètres de tri et de filtre : les noms hérités (`constructor`, `__proto__`) n'atteignent plus la base.
- Audit OWASP et confidentialité : docs/RC1-SECURITY-AUDIT.md.

### Distribution
- Licences vérifiées et THIRD_PARTY_NOTICES.md (145 composants compatibles AGPL-3.0-only).
- Archive `Bibliotheque_Charly_v<version>.zip` reproductible, avec SHA256SUMS et empreinte ; installée et mise à jour depuis l'archive en CI.
- `./DEMO.sh` : démonstration isolée avec une famille et des livres fictifs.
- Documentation publique : SECURITY, CONTRIBUTING, CODE_OF_CONDUCT, ROADMAP, modèles de tickets ; capture de l'accueil dans le README (données fictives, `scripts/dev/capture.js`).

## 9.0.0-beta.1 — 26 novembre 2026 (point de contrôle local, non publié)

Consolidation, ergonomie, accessibilité, performances et robustesse. Validation : docs/BETA1-VALIDATION.md.

### Sécurité et confidentialité
- Requêtes vers Internet (couvertures, métadonnées, affiches) centralisées : HTTPS seulement, hôtes autorisés, redirections revalidées, adresses du réseau local refusées, délais et tailles bornés.
- Le réglage `externalMetadata` coupe désormais toute requête vers Internet ; les fonctions locales restent disponibles.
- Nouvelle page docs/SERVICES-EXTERNES.md : services contactés et données envoyées.

### Export et Kindle
- Correction : une bibliothèque atteinte par un lien (`/home` → `/var/home` sur Fedora Silverblue) empêchait export, Kindle, couvertures et ouverture des livres.
- Noms de fichiers compatibles avec la liseuse (FAT32/exFAT) ; « déjà présent » correctement compté ; messages d'erreur clairs, sans chemin local ; liseuse en lecture seule signalée.

### Accessibilité
- Contrastes portés à 4,5:1 au moins dans les ambiances claire, sombre et sépia.
- Sur téléphone : menu fermé hors du parcours clavier, barre de session toujours visible, plus de défilement horizontal à 320 px.
- Cibles d'au moins 24 px, listes des vidéos nommées, couverture de livre sans rôle imbriqué.
- Audit automatique (axe-core, WCAG 2.2 AA) à chaque envoi : docs/ACCESSIBILITE.md.

### Performances
- Accueil 4 à 5 fois plus rapide sur les grands catalogues (7 000 livres : 0,4 → 0,08 s).
- Vidéothèque : plus de coupure silencieuse au-delà de 5 000 vidéos.
- Mesures reproductibles de 1 000 à 50 000 livres : docs/PERFORMANCES.md.

### Robustesse
- Les erreurs imprévues n'affichent plus de détails techniques : un message avec une référence, retrouvable dans le journal.
- Une erreur dans une route asynchrone n'arrête plus le serveur.
- Réglage `logLevel` appliqué ; lignes du journal horodatées.
- Base verrouillée, arrêt brutal, requêtes mal formées : comportement vérifié par des tests.

### Indexation
- Un point de montage vide ou un disque absent ne masque plus tout le catalogue ; une disparition massive est ignorée et signalée.

## 9.0.0-alpha.3 — 25 novembre 2026 (point de contrôle local, non publié)

Installation, configuration, migration, sauvegarde et mise à jour accessibles à des non-techniciens.

### Installation et démarrage
- Installateur guidé `./INSTALLER.sh` : interactif ou non interactif, mode simulation, détection de la bibliothèque Calibre, détection de six situations existantes, aucun mot de passe en clair, aucun droit root.
- `./CHARLY.sh` : démarrer, arrêter (proprement), redémarrer, état, journal, ouvrir ; service systemd utilisateur et lanceur de bureau facultatifs.
- Assistant de premier démarrage (administrateur) : comptes de la famille, réglages des enfants, indexation, vidéothèque, confidentialité, sauvegardes.
- `./DESINSTALLER.sh` : retire le programme, conserve toujours données, sauvegardes et réglages.

### Configuration et diagnostic
- Configuration centralisée `config.json`, avec la priorité défaut < fichier < variables. Les variables et le `.env` historiques restent pris en charge.
- `./DIAGNOSTIC.sh` et diagnostic dans l'administration, avec un export anonymisé jamais envoyé automatiquement.

### Données
- Identification des schémas historiques (7.22, 8.4 / 9.0.0-alpha.1, 9.0.0-alpha.2) et refus des schémas inconnus.
- Chaîne de migrations versionnées 7.22 → 9 : simulation, sauvegarde préalable vérifiée, idempotence. Vérifiée sur une copie de base réelle : 620 lectures sur 620.
- Sauvegarde cohérente des deux bases (instantané commun, manifeste SHA-256) et restauration sans écrasement.
- Mise à jour sans effacement `./METTRE_A_JOUR_SANS_EFFACER.sh` : paquet vérifié, ancienne version conservée, retour arrière, reprise après interruption.

### Sécurité et corrections
- `POST /api/rating` vérifie désormais la visibilité du livre (un enfant pouvait enregistrer une lecture de livre interdit).
- Plafond de sessions par compte : une connexion ne peut plus déconnecter les autres comptes.
- Interface de partage : un chargement tardif pouvait annuler une révocation de partage.
- Barrière de démarrage conditionnée à une migration vérifiée.

### Qualité
- 108 tests réussis sur Ubuntu, Fedora 41 et Debian 12, plus 2 parcours Chromium (docs/ALPHA3-VALIDATION.md).

## 9.0.0-alpha.2 — 24 novembre 2026 (non publié)

Comptes individuels (connexion par avatar, mot de passe ou PIN), permissions par rôle, confidentialité des carnets, partage volontaire, classification vidéo, sécurité des fichiers. Voir docs/ALPHA2-*.md et docs/ALPHA2-VALIDATION.md.

## 9.0.0-alpha.1 — 24 novembre 2026

Première alpha privée de la génération 9.

### Sécurité
- Authentification opérateur par mot de passe scrypt.
- Sessions, cookies protégés et révocation.
- Contrôle Host et Origin.
- Limitation des tentatives de connexion.

### Données
- Sauvegarde SQLite à chaud.
- Restauration dans un environnement indépendant.
- Conservation de l'empreinte opérateur.

### Qualité
- 99 contrôles réussis localement.
- Tests HTTP et XML automatisés.
- fast-xml-parser 5.12.1.
- Dépendances verrouillées.
- Aucune vulnérabilité détectée lors de l'audit npm.
- Modernisation des workflows GitHub Actions.

### Limites
- Comptes individuels non disponibles.
- Migration réelle et tests d'intégration à compléter.
- Version non stable, réservée aux essais privés.

## 8.4.0 — préparation GitHub
Configuration générique, écoute locale, initialisation des bases, scripts de prérequis et installation, documentation et CI. Licence AGPL-3.0-only validée et intégrée.

## 8.3.1
Configuration par environnement, installation autonome documentée, Kindle et correction des variantes de noms de séries.
## 8.3
Refonte de la coque, menus, palette, ambiances et mobile.
## 8.2
Accueil en rangées et recommandations.
## 8.1
Gestion, modifications groupées et journal.
## 8.0 / 8.0.1
Suivi de lecture unifié et correction des dates migrées.
## 7.x
Espace lecture, accompagnement familial, années de lecture, débats, envies et recommandations, améliorations des séries et profils.
## 6.x
Refonte ergonomique.
## 5.x
Profils, catégories, métadonnées, ISBN et Kindle.

Les notes d'origine anonymisées sont conservées dans [docs/historique](docs/historique/). Les générations antérieures ne sont pas reconstituées faute de notes dans l'archive de référence.
