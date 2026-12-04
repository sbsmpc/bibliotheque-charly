# Gérer la bibliothèque

Cette page est pour l'**administrateur** de la famille, celui qui range les étagères. Tout se passe dans la **Gestion** : le bouton 🛠 Gestion, en haut du catalogue, n'apparaît que pour les comptes administrateurs.

Trois règles valent pour tous les outils :

- **Calibre et vos fichiers ne sont jamais modifiés.** Charly garde ses propres corrections à côté.
- **Tout s'annule.** Chaque modification forme un lot dans le **Journal des modifications** ; « Annuler » remet les anciennes valeurs.
- **Charly montre avant de faire.** Les outils qui touchent beaucoup de livres affichent d'abord un aperçu.

## Le tableau des livres

La première vue de la Gestion est un tableau de tous les livres : titre, auteur, série, tome, type, catégorie, genre, ISBN, visibilité. Cliquez sur une case pour la modifier, cochez plusieurs lignes pour les modifier ensemble. Les filtres et la recherche, en haut, réduisent la liste.

**⚡ Tri rapide au clavier** passe les livres un par un : un chiffre choisit la valeur, S passe au suivant, la flèche gauche revient en arrière. Parfait pour classer cent livres devant un café.

## Harmoniser

- **Unifier les auteurs** : regroupe les noms qui désignent la même personne (« Hergé » et « HERGE », « Verne, Jules » et « Jules Verne »). Choisissez le nom à garder, décochez les faux amis, puis fusionnez.
- **Catégories par auteur** : associe des catégories à un auteur ; elles servent de suggestion pour ses livres, et peuvent s'appliquer à tous ses livres d'un coup.
- **Titres de séries** : donne aux tomes un titre complet, « Série - 01 - Titre ». Décochez les séries à laisser telles quelles.
- **Vérifier les métadonnées** : repère, sans Internet, les fiches mal écrites (auteur au format « Nom, Prénom », série cachée dans le titre, majuscules, espaces en trop, doublons) et propose des corrections, modifiables avant d'être appliquées.
- **Compléter depuis Internet** (ancien « Résumés manquants ») : cherche sur des sites publics (Google Books, Open Library), à partir du titre, de l'auteur et de l'ISBN, ce que vous cochez :
  - **Résumés** : retenus seulement si le titre et l'auteur correspondent, et si le résumé est **en français** ;
  - **ISBN** : seulement pour les livres sans ISBN dont l'auteur est connu, et seulement celui d'une **édition française** (un livre traduit est retrouvé par le titre de son édition française) ;
  - **Auteurs manquants** (vide ou « Inconnu ») : seulement si toutes les fiches au titre identique donnent le même auteur.

  Google Books refuse souvent les requêtes sans clé (quota partagé épuisé, réponse 429) : la recherche continue alors avec Open Library seule, ce qui est indiqué pendant la recherche. Seuls les champs vides sont remplis ; rien n'est écrasé. Après la recherche, « Voir ce qui a été ajouté » liste chaque ajout et sa source ; « Annuler ce lot » retire les résumés et remet les ISBN et les auteurs comme avant (sauf ceux retouchés depuis). Les ISBN et auteurs apparaissent aussi dans le journal. Un ISBN venu de Calibre reste prioritaire à la synchronisation suivante. Voir docs/SERVICES-EXTERNES.md pour ce qui est envoyé.

## Âges, genres et thèmes

Trois réglages, chacun avec un seul rôle.

1. **L'âge conseillé** décide qui peut voir un livre. C'est une échelle, dans l'ordre : un compte enfant voit tout jusqu'à son niveau. « 16 ans et + » et « Adultes » restent distincts, pour les jeunes adultes qui ne sont pas encore prêts pour tout.
2. **Le genre** dit de quel type d'histoire il s'agit (aventure, policier, fantasy…). Un livre a un seul genre.
3. **Les thèmes** aident à trouver et à recommander (dragons, amitié, école…). Un livre peut en avoir plusieurs.

Pour chaque enfant, vous pouvez aussi indiquer des **genres ou thèmes à éviter**.

Chaque réglage s'applique après un aperçu qui montre, enfant par enfant, combien de livres il verra avant et après. Une sauvegarde est faite juste avant ; « Annuler » revient à l'état précédent.

## La famille

- **Profils lecteurs** (dans 🧰 Outils, ou le bouton **Compte**) : créez les comptes, choisissez adulte ou enfant, et, pour un enfant, jusqu'à quel âge il peut voir les livres.
- **Préférences des enfants** : ce que Charly met en avant pour chaque enfant (catégorie de départ, genre préféré, séries à recommander). Ce sont des suggestions, pas des permissions.
- **Suivi de la famille** : ce que lisent les enfants, en cours, terminés et envies, avec les dates. Leurs avis restent privés, sauf s'ils les partagent. Les comptes adultes ne sont jamais suivis.

## Synchroniser avec Calibre

Charly relit votre dossier Calibre tout seul toutes les 30 minutes. Le bouton **Synchroniser avec Calibre** sert quand vous venez d'ajouter des livres : il montre d'abord ce qui va changer (livres ajoutés, revenus, disparus).

Vos corrections faites dans Charly, les lectures et les notes ne sont jamais écrasées. Un livre disparu de Calibre est **masqué, jamais supprimé** : s'il revient, il retrouve sa place et son historique. Si un très grand nombre de livres disparaît d'un coup (disque débranché, par exemple), Charly ne masque rien et vous prévient.

## Sauvegardes

La carte **🛟 Sauvegardes**, dans **Outils**, indique la date de la dernière sauvegarde. Charly se sauvegarde tout seul une fois par jour ; le bouton « Sauvegarder maintenant » en fait une tout de suite. Les détails, et la restauration, sont dans docs/SAUVEGARDE.md.

Conseil d'ami : copiez de temps en temps une sauvegarde sur un autre disque. Un disque qui lâche ne prévient pas.

## Mettre Charly à jour

**⬆ Mise à jour de Charly** installe une nouvelle version sans terminal :

1. Téléchargez l'archive (.zip) et son empreinte (.zip.sha256) depuis la page des publications.
2. Déposez-les dans la page. Charly vérifie l'archive et montre ce que la mise à jour va faire.
3. Cliquez sur « Mettre à jour vers la … ». Charly s'arrête une à deux minutes, fait une sauvegarde, installe la nouvelle version à côté de l'ancienne, puis redémarre. La page se recharge toute seule.

Avec l'**AppImage**, cette page explique simplement la marche à suivre : remplacer le fichier AppImage par le nouveau.

Sur un ordinateur sans Internet, déposez l'**archive hors ligne** (son nom se termine par `_hors-ligne.zip`) : elle contient déjà tout le nécessaire.

L'ancienne version est gardée : le bouton « Revenir à la … » la remet en place. Si la mise à jour échoue, l'ancienne version redémarre d'elle-même. La méthode par le terminal reste décrite dans docs/MISE-A-JOUR.md.

## Les autres outils

Le panneau **🧰 Outils** regroupe aussi : catégories, genres, édition d'une série entière, tomes manquants, couvertures manquantes. Une case permet d'afficher les boutons d'administration directement sur les cartes du catalogue.

## En cas de doute

Le **Journal des modifications** montre les 100 dernières modifications faites depuis la Gestion, avec leur date et leur auteur. Une modification malheureuse s'annule d'un clic, sauf pour les valeurs changées depuis.
