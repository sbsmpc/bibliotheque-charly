# Services externes et confidentialité

La Bibliothèque Charly fonctionne entièrement sans Internet. Seules trois fonctions d'administration, toujours déclenchées à la main par l'administrateur, interrogent des services publics : la recherche de couvertures de livres, la vérification des métadonnées d'un livre et la recherche d'affiches de vidéos. Rien n'est envoyé automatiquement, ni en arrière-plan.

## Tout désactiver

Dans `config.json` : `"externalMetadata": false` (ou la variable `CHARLY_EXTERNAL_METADATA=non`), puis redémarrer Charly.

Ensuite, aucune requête ne part vers Internet. Les boutons de recherche affichent « Les recherches sur Internet sont désactivées ». La vérification des métadonnées garde son analyse locale (titres de série, auteurs). Couvertures personnalisées, affiches déjà enregistrées, lecture, export et Kindle continuent de fonctionner normalement.

## Ce qui est envoyé

| Fonction | Services | Données envoyées |
|---|---|---|
| Couvertures de livres | Google Books (`www.googleapis.com`), Open Library (`openlibrary.org`, `covers.openlibrary.org`) | L'ISBN du livre |
| Vérification des métadonnées | Google Books, Open Library | ISBN, titre et auteur du livre |
| Compléter depuis Internet : résumés (9.1), ISBN et auteurs manquants (9.2), lancé par l'administrateur | Google Books, Open Library (`openlibrary.org/api/books`, `openlibrary.org/search.json`) | ISBN, titre et auteur du livre (titre seul pour un livre sans auteur) ; une requête de contrôle à l'ouverture de la page |
| Affiches de vidéos | TVmaze (`api.tvmaze.com`), Apple iTunes Search (`itunes.apple.com`), Wikipédia FR/EN | Le titre de la vidéo ou de la série |
| Téléchargement de l'image choisie | Hôtes d'images de ces services (`books.google.com`, `books.googleusercontent.com`, `covers.openlibrary.org`, `*.archive.org`, `static.tvmaze.com`, `*.mzstatic.com`, `upload.wikimedia.org`, `thumb.wikimedia.org`) | L'adresse de l'image |

Lorsque l'administrateur choisit une affiche, les images proposées sont affichées directement depuis les hôtes d'images : ces hôtes voient alors l'adresse IP de la maison, comme pour toute image chargée sur Internet. Avec `externalMetadata=false`, la politique de sécurité du contenu interdit aussi ces images.

Ne sont **jamais** envoyés : noms des profils, âges, historique de lecture, notes, chemins de fichiers, cookies, contenu des livres ou des vidéos. Chaque requête porte seulement l'en-tête `User-Agent: BibliothequeCharly/9` et `Accept`. Comme pour toute connexion Internet, le service contacté voit l'adresse IP publique de la maison.

Aucun de ces services ne demande de compte ni de clé. Charly n'utilise aucun service de mesure d'audience ni de télémétrie.

## Protections appliquées (external-net.js)

Toutes les requêtes sortantes passent par le module `external-net.js` :

- HTTPS uniquement, sans identifiant ni port dans l'adresse ;
- liste fermée d'hôtes autorisés, vérifiée aussi après chaque redirection (3 au plus) ;
- refus des adresses du réseau local, privées ou réservées : adresses IP écrites telles quelles, et noms qui se résolvent vers l'une d'elles ;
- délai maximal : 7 à 10 s pour les recherches, 12 s pour une image ;
- taille maximale : 2 Mo pour une réponse, 3 Mo pour une image ;
- images : type annoncé, signature du fichier et décodage vérifiés avant enregistrement (file-safety.js) ;
- 4 requêtes simultanées au plus.

Limite résiduelle : la résolution du nom est contrôlée avant la requête, puis refaite par la requête elle-même. Un service autorisé qui changerait d'adresse entre ces deux moments vers une adresse locale ne serait pas détecté ; la liste fermée d'hôtes, limitée à de grands services publics, rend ce cas improbable (docs/KNOWN-ISSUES.md, K-13).
