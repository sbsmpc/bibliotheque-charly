# Accessibilité et petits écrans

Objectif : WCAG 2.2 niveau AA pour les écrans utilisés par la famille (lecteurs adultes et enfants).

## Vérification automatique (à chaque envoi, en CI)

Le test `tests/e2e/accessibility.test.js` utilise Chromium et l'outil axe-core (règles WCAG 2.0, 2.1 et 2.2, niveaux A et AA). Il couvre trois rôles (enfant, adulte, administrateur) et trois largeurs d'écran :

| Largeur | Équivalent | Vérifié |
|---|---|---|
| 1280 px | ordinateur | règles axe sur chaque écran, ambiances claire, sombre et sépia |
| 360 px | téléphone | pas de défilement horizontal ; aucun focus clavier hors de l'écran ; chaque vue accessible |
| 320 px | zoom à 400 % (WCAG 1.4.10) | mêmes contrôles |

Écrans couverts : connexion, fenêtre d'accueil (« Mon année de lecture », assistant de l'administrateur), Accueil, Livres, BD, Séries, Non lus, Tout, Kindle, fiche d'un livre, Vidéos.

Résultat au run 45767393097 : aucune violation, aucun défilement horizontal, aucun focus perdu hors de l'écran.

axe-core est un outil de test : il est installé à part en CI (`npm install --no-save axe-core`) et n'est pas livré.

## Corrections du lot 3f

| Critère WCAG | Problème | Correction |
|---|---|---|
| 1.4.3 Contraste | Texte tertiaire à 2,7–3,9:1 dans les trois ambiances ; textes rendus transparents dans « Mon année de lecture » | `--ink-3` porté à 4,5:1 au moins sur toutes les surfaces ; transparence retirée des textes |
| 4.1.2 Nom, rôle, valeur | La couverture d'un livre était un « bouton » contenant d'autres boutons | Rôle retiré ; le titre reste le bouton qui ouvre la fiche au clavier |
| 2.5.8 Taille des cibles | Nom d'auteur et cases à cocher sous 24 px | 24 px au moins |
| 4.1.2 / 1.3.1 | Listes « catégorie » et « tri » des vidéos sans nom | Libellés ajoutés |
| 2.4.7, 2.4.11 Focus visible et non masqué | Sur téléphone, le menu fermé restait dans le parcours clavier ; la barre de session passait sous la barre d'onglets et sortait de l'écran | Menu fermé masqué ; barre de session repliable, au-dessus des onglets |
| 1.4.10 Redimensionnement | À 320 px, la barre du haut débordait | Le champ de recherche se rétrécit |

## Limites (vérifications manuelles à faire)

Un outil automatique ne couvre qu'une partie des critères WCAG. Restent à vérifier à la main avant la RC 1 :

- lecteur d'écran (Orca sous Linux, NVDA sous Windows) sur un parcours complet : connexion, recherche, ouverture d'une fiche, marquer comme lu ;
- parcours complet au clavier, ordre du focus et pièges éventuels dans les fenêtres ;
- agrandissement du texte à 200 % par le navigateur (1.4.4) et espacement du texte (1.4.12) ;
- écrans d'administration (outils du catalogue, comptes, étapes de l'assistant, diagnostic), qui ne sont pas encore audités automatiquement ;
- réglage « animations réduites » (pris en charge par les feuilles de style, non testé).
