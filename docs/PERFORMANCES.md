# Performances

Mesures du lot 3g (Beta 1), faites par `scripts/dev/bench.js` dans le workflow « Performances » (runner GitHub Actions `ubuntu-latest`, Node.js 22). Les bibliothèques sont synthétiques et reproductibles (graine 7) : livres, BD, séries, ISBN, couvertures, vidéos et activité fictive de 5 profils (2 adultes, 2 enfants, 1 administrateur). Elles passent par le vrai parcours : création des bases, migrations, indexation par le serveur.

Chaque route est appelée 15 fois ; le tableau donne la médiane et le 95e centile, mesurés côté client HTTP sur la même machine. Les chiffres dépendent de la machine : ils servent à comparer les versions entre elles, pas à prédire le temps exact sur un ordinateur familial.

Run de référence : 45769400693 (commit 9f7fd26).

## Indexation, mémoire, bases

| Livres | Vidéos | Génération | Indexation au démarrage | Réindexation | Analyse vidéo | Mémoire (démarrage → après requêtes) | Base livres |
|---|---|---|---|---|---|---|---|
| 1000 | 150 | 0.2 s | 0.7 s | 0.3 s | 0.0 s | 91.8 Mo → 172.1 Mo | 3.6 Mo |
| 7000 | 1050 | 0.9 s | 1.6 s | 1.5 s | 0.1 s | 139.8 Mo → 276.3 Mo | 16.9 Mo |
| 20000 | 3000 | 3.6 s | 3.8 s | 4.2 s | 0.2 s | 196.0 Mo → 497.5 Mo | 47.3 Mo |
| 50000 | 7000 | 10.0 s | 10.7 s | 10.6 s | 0.3 s | 304.3 Mo → 576.8 Mo | 117.8 Mo |

Mémoire : mémoire résidente du serveur (RSS) au démarrage, puis après les requêtes et une réindexation complète.

## Temps de réponse

| Route | 1000 | 7000 | 20000 | 50000 |
|---|---|---|---|---|
| adulte · catalogue (250 premiers) | 22.5 / 41.2 ms (136 Ko) | 63.3 / 70.5 ms (137 Ko) | 196.7 / 210.3 ms (129 Ko) | 584.5 / 719.4 ms (129 Ko) |
| adulte · catalogue page 20 | 17.2 / 21.8 ms (0 Ko) | 72.7 / 75.8 ms (137 Ko) | 214.4 / 220.1 ms (135 Ko) | 627.5 / 654.5 ms (132 Ko) |
| adulte · recherche « dragon » | 6.2 / 8.5 ms (39 Ko) | 16.5 / 19.9 ms (134 Ko) | 45.1 / 55 ms (132 Ko) | 105.9 / 114.5 ms (136 Ko) |
| adulte · non lus | 20.6 / 23.8 ms (137 Ko) | 61.9 / 65.6 ms (137 Ko) | 192.4 / 198.7 ms (130 Ko) | 559.6 / 568.8 ms (129 Ko) |
| adulte · accueil | 12.7 / 24.8 ms (30 Ko) | 80.3 / 126.6 ms (38 Ko) | 267.4 / 340 ms (40 Ko) | 678.9 / 786.9 ms (38 Ko) |
| adulte · séries | 2.2 / 3 ms (8 Ko) | 9 / 14.7 ms (48 Ko) | 28.4 / 30.3 ms (120 Ko) | 73 / 80.1 ms (237 Ko) |
| adulte · auteurs | 2.3 / 4.9 ms (8 Ko) | 9.3 / 20.1 ms (53 Ko) | 44.8 / 50.2 ms (150 Ko) | 71 / 80.2 ms (262 Ko) |
| adulte · vidéos (première page) | 5.1 / 6.9 ms (74 Ko) | 29.3 / 36.7 ms (510 Ko) | 61.6 / 72.7 ms (973 Ko) | 98.1 / 114.2 ms (972 Ko) |
| enfant · catalogue (250 premiers) | 15.2 / 17.4 ms (136 Ko) | 64.9 / 75.1 ms (137 Ko) | 200.4 / 209.9 ms (129 Ko) | 596.6 / 641.7 ms (129 Ko) |
| enfant · catalogue page 20 | 12.3 / 12.9 ms (0 Ko) | 74.5 / 82 ms (138 Ko) | 221.2 / 232.6 ms (135 Ko) | 619.3 / 731.1 ms (132 Ko) |
| enfant · recherche « dragon » | 4.3 / 7.9 ms (39 Ko) | 18.9 / 28.5 ms (134 Ko) | 46 / 51.4 ms (132 Ko) | 97.2 / 102.8 ms (136 Ko) |
| enfant · non lus | 14 / 15 ms (136 Ko) | 61.6 / 69.2 ms (137 Ko) | 197 / 211.5 ms (130 Ko) | 544.8 / 565.8 ms (129 Ko) |
| enfant · accueil | 13.2 / 23.7 ms (37 Ko) | 83.8 / 122.9 ms (43 Ko) | 243.4 / 312.4 ms (46 Ko) | 638.1 / 796 ms (46 Ko) |
| enfant · séries | 2.5 / 3.2 ms (8 Ko) | 11.8 / 20.9 ms (48 Ko) | 36.6 / 45.1 ms (120 Ko) | 90.2 / 96.5 ms (237 Ko) |
| enfant · auteurs | 2.7 / 3.9 ms (8 Ko) | 14 / 17.5 ms (53 Ko) | 42.1 / 49.2 ms (150 Ko) | 100.7 / 108 ms (262 Ko) |
| enfant · vidéos (première page) | 2.5 / 3.8 ms (9 Ko) | 12.5 / 14.3 ms (71 Ko) | 31.4 / 39.7 ms (194 Ko) | 66.8 / 76.7 ms (434 Ko) |


## Correction apportée : l'accueil

La première mesure (run 45768484383) montrait un accueil dont le temps grandissait avec le catalogue : 0,4 s pour 7 000 livres, 3 s pour 50 000. La cause : la visibilité de chaque livre était recalculée avec une requête SQL par livre. Elle est désormais calculée une fois par profil (`visibilityFor`). La rangée « Parce que tu as aimé » s'appuie aussi sur un index des non-lus par auteur et par genre.

| Accueil (médiane / 95e centile) | 1 000 | 7 000 | 20 000 | 50 000 |
|---|---|---|---|---|
| Avant, adulte | 43.2 / 383.4 ms | 411.7 / 623 ms | 1273 / 1462.9 ms | 3035.1 / 3144.2 ms |
| Après, adulte | 12.7 / 24.8 ms | 80.3 / 126.6 ms | 267.4 / 340 ms | 678.9 / 786.9 ms |
| Avant, enfant | 52.8 / 59.1 ms | 412.9 / 502.4 ms | 1045.6 / 1107.5 ms | 2625.9 / 2829.7 ms |
| Après, enfant | 13.2 / 23.7 ms | 83.8 / 122.9 ms | 243.4 / 312.4 ms | 638.1 / 796 ms |

Le contenu de l'accueil est inchangé : les deux versions ont été comparées sur quatre catalogues aléatoires (500 à 20 000 livres, trois profils et filtres), avec des résultats identiques. Cette comparaison a été faite pendant le développement, avec l'ancien module ; le script n'est pas conservé dans le dépôt. Les tests `tests/home.test.js` restent la référence.

Effet de bord : la mémoire après requêtes baisse aussi à 50 000 livres (763 Mo avant, 577 Mo après).

## Vidéos : fin de la coupure à 5 000

`GET /api/videos` renvoyait au plus 5 000 vidéos, sans le signaler. La route accepte maintenant `offset` et `limit` (5 000 au plus) et renvoie `total` et `hasMore` ; la page Vidéos charge toutes les pages, par 2 000. Le jeu de 50 000 livres comporte 7 000 vidéos pour vérifier ce cas.

## Lecture des résultats

- Pour une bibliothèque familiale typique (quelques milliers de livres), toutes les routes mesurées répondent en moins de 0,15 s, et l'indexation prend moins de 2 s.
- Le catalogue (première page, non lus) croît avec le nombre de livres : environ 0,2 s à 20 000 livres et 0,6 s à 50 000. Cette route regroupe les séries sur tout le résultat filtré avant de paginer ; c'est le prix de séries jamais coupées entre deux pages (K-16).
- À 50 000 livres, le serveur occupe environ 580 Mo (K-17).

## Relancer les mesures

```
npm ci
node scripts/dev/bench.js --tailles 1000,7000 --sortie bench.json   # résultats dans bench.json et bench.md
```
