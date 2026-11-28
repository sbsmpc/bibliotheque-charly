# Bibliothèque Charly 9.0.0-rc.3 — notes de version

*Version candidate. Elle remplace la 9.0.0-rc.2 : utilisez-la pour toute nouvelle installation ou mise à jour.*

La RC 3 répond aux retours d'une semaine d'usage réel par une famille : les outils d'administration ont été repris un par un, et Charly se sauvegarde désormais tout seul. Pour tout ce qu'apporte Charly 9, voir les [notes de la RC 1](RELEASE-NOTES-9.0.0-rc.1.md).

## Nouveautés

- **Sauvegardes automatiques.** Une sauvegarde vérifiée par jour, sans arrêter Charly, avec rotation (7 jours, puis une par semaine pendant 4 semaines). L'état, la dernière erreur et un bouton « Sauvegarder maintenant » sont dans Gestion › Outils ; un rappel s'affiche après 3 jours sans sauvegarde. Seules les sauvegardes automatiques sont supprimées par la rotation. Détails : [SAUVEGARDE.md](SAUVEGARDE.md).
- **Suivi de la famille refait.** Pour chaque enfant : livres en cours, terminés et envies, avec leurs dates et les chiffres de l'année. Les avis et commentaires d'un enfant restent privés, sauf s'il les partage ; les comptes adultes ne sont jamais suivis. L'enfant en est informé dans « Mes lectures ».

## Outils d'administration repris

Les outils s'ouvrent désormais **dans la page de la Gestion**, plus dans des fenêtres par-dessus, et leurs modifications s'annulent depuis le **journal**.

- **Vérifier les métadonnées** : liste des problèmes par type (auteur « Nom, Prénom », série écrite dans le titre, majuscules, espaces en trop, auteur absent, tomes en double, doublons). Chaque correction proposée est modifiable, puis appliquée en un clic. Sans Internet.
- **Synchroniser avec Calibre** : « Voir ce qui va changer » avant (nouveaux livres, livres revenus, fichiers changés, livres à masquer), bilan après.
- **Titres de séries** : titres complets « Série - 02 - Titre », série par série, sans répéter la série ni le numéro déjà saisis. L'ancien plafond de 500 livres, qui laissait croire que l'outil ne faisait rien, est supprimé.
- **Unifier les auteurs** et **Catégories par auteur** : dans la page, avec recherche ; la fusion d'auteurs est maintenant annulable.
- **Préférences des enfants** : une carte par enfant (catégorie de départ, genre préféré, séries recommandées). L'ancien outil modifiait en réalité les préférences de l'administrateur.

## Corrections

- « Impossible de charger cette série » s'affichait pour toutes les séries dans « Toutes les séries » et « Voir toute la série » (défaut présent depuis la 8.4).
- « Profils lecteurs » ouvrait l'onglet des séries au lieu de la gestion des comptes ; un onglet lent du panneau d'outils pouvait écraser l'onglet demandé.
- « Vidéothèque » ne figure plus parmi les outils (elle reste dans le menu « Aller à »).

## Mettre à jour

Depuis une version 7.22, 8.x, la 9.0.0-rc.1 ou la 9.0.0-rc.2 :

1. Vérifiez l'empreinte : `sha256sum -c Bibliotheque_Charly_v9.0.0-rc.3.zip.sha256`.
2. Décompressez l'archive dans un nouveau dossier, **ouvrez un nouveau terminal**, puis lancez :
   ```
   ./METTRE_A_JOUR_SANS_EFFACER.sh --simulation "<votre installation>"
   ./METTRE_A_JOUR_SANS_EFFACER.sh "<votre installation>"
   ```
   Pour une version 7.22 ou 8.x, ajoutez `--admin "<nom de l'administrateur>"` (voir [MIGRATION.md](MIGRATION.md)).

Si vous aviez copié des fichiers à la main depuis la branche de travail pendant les essais, la mise à jour les remplace : rien à défaire. Les copies `*.avant-rc3` peuvent être supprimées une fois la mise à jour vérifiée.

## Licence

AGPL-3.0-only. Composants tiers : [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
