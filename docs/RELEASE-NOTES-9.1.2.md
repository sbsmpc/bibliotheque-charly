# Bibliothèque Charly 9.1.2 — notes de version

*Compléter les fiches depuis Internet. Remplace la 9.1.1, pour toute installation ou mise à jour.*

## Ajouté

- **Gestion › 🌐 Compléter depuis Internet** (ancien « Résumés manquants ») : complète les **résumés**, les **ISBN** et les **auteurs manquants** depuis des sites publics (Google Books, Open Library). On coche ce qu'on veut compléter, puis on lance la recherche pour un auteur ou pour tous les livres.
  - Seuls les champs vides sont remplis : rien n'est jamais écrasé.
  - Seulement quand la correspondance est sûre : titre identique et même auteur ; ISBN d'une **édition française** ; résumé **en français** ; auteur seulement si toutes les fiches trouvées sont d'accord. Mieux vaut rien que faux.
  - Les livres traduits sont retrouvés par le titre de leur édition française (« Fondation » pour *Foundation*).
  - Après la recherche : la liste de ce qui a été ajouté et sa source, et pour chaque livre sans résultat, **la raison**.
  - « Annuler ce lot » retire tout ce que la recherche a ajouté (sauf ce que vous avez retouché depuis). Les ISBN et auteurs figurent aussi dans le journal.
- Quand Google Books refuse les requêtes sans clé (quota épuisé, fréquent), la recherche continue avec Open Library.

## Corrigé

- **Résumés (depuis la 9.1.0)** : un titre seulement *contenu* dans un autre suffisait ; « Fondation » pouvait recevoir le résumé de « Prélude à Fondation ». Si vous avez utilisé « Résumés manquants » en 9.1, un résumé suspect se retire avec « Annuler ce lot ».
- Le bouton de lancement ne montrait pas la progression lors d'une première recherche ; le bouton « Arrêter » perdait parfois le clic et attendait la fin du livre en cours.

## Mettre à jour

Depuis une 9.1.1 (ou 9.1.0) :

1. Vérifiez l'empreinte : `sha256sum -c Bibliotheque_Charly_v9.1.2.zip.sha256`.
2. Décompressez l'archive dans un nouveau dossier, **ouvrez un nouveau terminal**, arrêtez Charly (`systemctl --user stop bibliotheque-charly`), puis lancez :
   ```
   ./METTRE_A_JOUR_SANS_EFFACER.sh --simulation "<votre installation>"
   ./METTRE_A_JOUR_SANS_EFFACER.sh "<votre installation>"
   ```
   et relancez Charly (`systemctl --user start bibliotheque-charly`).

## Licence

AGPL-3.0-only. Composants tiers : [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
