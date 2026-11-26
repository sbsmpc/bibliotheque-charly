# Bibliothèque Charly 9.0.0-rc.2 — notes de version

*Version candidate. Elle remplace la 9.0.0-rc.1 : utilisez-la pour toute nouvelle installation ou mise à jour.*

La RC 2 corrige l'outil de mise à jour après la **première migration d'une vraie bibliothèque familiale**, d'une version 8.3.1 vers la 9 (toutes les lectures ont été conservées). Pour tout ce qu'apporte Charly 9, voir les [notes de la RC 1](RELEASE-NOTES-9.0.0-rc.1.md).

## Corrections

- **Installations 8.x au nom ancien reconnues.** Certaines installations ont un fichier `package.json` qui porte un autre nom. Elles sont désormais reconnues d'après leur description, sans manipulation.
- **Variables oubliées dans le terminal.** Un `CHARLY_DATA_DIR` (ou dossier de sauvegardes) resté d'une session de test pouvait faire migrer une copie au lieu de vos vraies données. La simulation l'affiche maintenant, et la mise à jour refuse de partir sans confirmation (`--utiliser-variables`). Ouvrir un nouveau terminal suffit.
- **« Charly est en cours d'exécution »** indique désormais quel processus et quel service occupent le port, et comment les arrêter. Un simple `kill` ne suffit pas quand un service systemd relance Charly.
- **Ancien service systemd.** La simulation prévient si un service relancerait une ancienne installation au démarrage de l'ordinateur, et donne les deux commandes pour le remplacer.
- **Messages parasites supprimés** : « .env not found » et « SQLite is an experimental feature ». Le service créé par une version précédente de Charly est remplacé proprement ; l'ancien est gardé en `.precedent`.

## Mettre à jour

Depuis une version 7.22, 8.x, ou la 9.0.0-rc.1 :

1. Vérifiez l'empreinte : `sha256sum -c Bibliotheque_Charly_v9.0.0-rc.2.zip.sha256`.
2. Décompressez l'archive dans un nouveau dossier, **ouvrez un nouveau terminal**, puis lancez :
   ```
   ./METTRE_A_JOUR_SANS_EFFACER.sh --simulation "<votre installation>"
   ./METTRE_A_JOUR_SANS_EFFACER.sh "<votre installation>"
   ```
   Pour une version 7.22 ou 8.x, ajoutez `--admin "<nom de l'administrateur>"` (voir [docs/MIGRATION.md](MIGRATION.md)).

## Licence

AGPL-3.0-only. Composants tiers : [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
