# Sauvegarde et restauration

## Sauvegardes automatiques

Charly se sauvegarde tout seul, une fois par jour, sans rien à régler : quelques minutes après le démarrage, puis toutes les heures, il vérifie si la dernière sauvegarde automatique a plus d'un jour. Un ordinateur éteint la nuit est donc sauvegardé dans la journée.

- Nom : `charly-automatique-AAAAMMJJ-HHMMSS`, dans le dossier des sauvegardes (`backupDir`). Même contenu et même vérification qu'une sauvegarde manuelle.
- Rotation : les 7 dernières sauvegardes automatiques, plus une par semaine pendant 4 semaines. Seules les sauvegardes automatiques sont supprimées ; les sauvegardes manuelles, celles d'avant migration ou mise à jour et les sauvegardes illisibles ne sont jamais touchées.
- État : **Gestion › Outils › Sauvegardes** affiche la dernière sauvegarde, une éventuelle erreur et un bouton « Sauvegarder maintenant ». Si aucune sauvegarde n'a réussi depuis 3 jours, ou si la dernière a échoué, l'administrateur reçoit un rappel (une fois par jour au plus).
- Désactivation : `"autoBackup": false` dans `config.json`, ou `CHARLY_AUTO_BACKUP=non` (docs/CONFIGURATION.md).

Le dossier des sauvegardes est sur le même disque que les données : il protège d'une erreur de manipulation ou d'une base abîmée, pas d'une panne du disque. Copiez de temps en temps une sauvegarde sur un autre disque ou une clé USB.

## Faire une sauvegarde

```
./SAUVEGARDER.sh
```

Charly peut rester démarré. La sauvegarde est créée dans le dossier des sauvegardes de la configuration (paramètre `backupDir`), sous le nom `charly-manuelle-AAAAMMJJ-HHMMSS`. Elle est vérifiée avant que la commande n'annonce son succès.

Elle contient :

| Contenu | Détail |
|---|---|
| `library.sqlite`, `videos.sqlite` | Catalogue, comptes et empreintes de secrets, lectures, appréciations, commentaires, partages, réglages, vidéothèque |
| `operator.hash`, `A2.1-MIGRATION.json` | S'ils existent |
| `custom-covers/`, `video-posters/` | Couvertures et affiches que vous avez choisies |
| `config/` | `config.json` et `.env`, à titre de référence |
| `manifest.json` | Version de Charly, niveaux de schéma, date, mode (à chaud ou à froid), taille et empreinte SHA-256 de chaque fichier |

**Les livres et vidéos originaux ne sont pas copiés.** Sauvegardez votre bibliothèque Calibre et vos vidéos avec vos outils habituels.

## Cohérence

Les deux bases sont copiées depuis un **instantané commun**, pris en une seule lecture. Les modifications faites par Charly pendant la sauvegarde n'y figurent pas, même partiellement. Une sauvegarde faite Charly arrêté est notée « à froid » dans le manifeste.

Avant une migration ou une mise à jour, Charly doit être arrêté : la sauvegarde automatique le vérifie et refuse de continuer sinon.

## Confidentialité

Une sauvegarde contient des données personnelles et les empreintes des secrets. Le dossier n'est lisible que par votre compte (droits 700, fichiers 600). Si vous la copiez sur un disque externe ou un support partagé, protégez-la.

Le manifeste détecte une altération accidentelle : fichier abîmé, copie incomplète, modification. Il ne protège pas contre quelqu'un qui modifierait volontairement le manifeste en même temps que les fichiers.

## Vérifier et lister

```
node scripts/backup.js lister
node scripts/backup.js verifier <sauvegarde>
```

Une sauvegarde est déclarée inutilisable dans les cas suivants : fichier manquant, ajouté ou modifié, manifeste illisible, base corrompue, schéma incohérent. Le diagnostic (`./DIAGNOSTIC.sh`) indique la date de la dernière sauvegarde valide et signale les sauvegardes inutilisables.

## Restaurer

Vers un dossier neuf (rien d'autre n'est touché) :

```
./RESTAURER.sh <sauvegarde> --vers "<dossier neuf>"
```

Indiquez ensuite ce dossier comme dossier des données (`dataDir`).

À la place des données actuelles (Charly arrêté) :

```
./RESTAURER.sh <sauvegarde> --installation
```

Le dossier des données actuel n'est **jamais supprimé** : il est renommé en `<dossier>.avant-restauration-<date>`. Si la restauration échoue, il est remis en place.

Dans les deux cas :

- la sauvegarde est vérifiée avant toute copie ;
- un dossier non vide n'est jamais écrasé ;
- la configuration sauvegardée n'est pas réinstallée automatiquement : comparez-la vous-même avec la configuration actuelle.

## Politique de conservation

- Charly **ne supprime jamais** une sauvegarde de lui-même, qu'elle soit manuelle, faite avant une migration ou avant une mise à jour.
- Conseil : gardez au moins les trois dernières sauvegardes valides, dont une sur un autre disque. Supprimez les plus anciennes vous-même après avoir vérifié les plus récentes (`node scripts/backup.js lister`).
- Une sauvegarde occupe à peu près la taille de vos bases, plus vos couvertures et affiches personnalisées.
- Le diagnostic signale une dernière sauvegarde de plus de 30 jours.
