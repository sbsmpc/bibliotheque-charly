# Configuration de Bibliothèque Charly

Charly se règle par un fichier `config.json`. Pour une utilisation courante, ce fichier est facultatif : sans lui, les valeurs par défaut s'appliquent.

## Ordre de priorité

1. Valeurs par défaut.
2. Fichier de configuration.
3. Variables d'environnement, y compris celles du fichier `.env` du dossier d'installation lu par `npm start`.

Une valeur venue d'un niveau supérieur remplace celle du niveau inférieur. La commande `./DIAGNOSTIC.sh --json` indique la valeur retenue pour chaque paramètre et sa provenance.

## Emplacement du fichier de configuration

| Système | Emplacement par défaut |
|---|---|
| Linux | `~/.config/bibliotheque-charly/config.json` (ou `$XDG_CONFIG_HOME/bibliotheque-charly/config.json`) |
| macOS | `~/Library/Application Support/bibliotheque-charly/config.json` |
| Windows | `%APPDATA%\bibliotheque-charly\config.json` |

La variable `CHARLY_CONFIG` permet d'utiliser un autre fichier.

## Paramètres

| Paramètre | Variable | Rôle | Défaut (Linux) |
|---|---|---|---|
| `dataDir` | `CHARLY_DATA_DIR` | Bases SQLite, couvertures et affiches personnalisées | `~/.local/share/bibliotheque-charly/data`, ou `<installation>/data` si ce dossier contient déjà `library.sqlite` |
| `calibreRoot` | `CALIBRE_ROOT` | Bibliothèque Calibre (doit contenir `metadata.db`) | `~/Calibre Library` |
| `videoRoot` | `VIDEO_ROOT` | Vidéothèque (facultative) | `~/Vidéos` |
| `exportRoot` | `EXPORT_ROOT` | Destination des exports | `~/Documents/Charly/Exports` |
| `backupDir` | `CHARLY_BACKUP_DIR` | Sauvegardes, hors du dossier des données | dossier `sauvegardes` voisin de `dataDir` |
| `cacheDir` | `CHARLY_CACHE_DIR` | Fichiers temporaires régénérables | `~/.cache/bibliotheque-charly` |
| `port` | `PORT` | Port HTTP, toujours écouté sur 127.0.0.1 uniquement | `3030` |
| `logLevel` | `CHARLY_LOG_LEVEL` | `erreur`, `avertissement`, `info` ou `debug` | `info` |
| `kindleMountPrefixes` | `KINDLE_MOUNT_PREFIXES` | Dossiers où les liseuses sont montées | `/run/media/`, `/media/` (macOS : `/Volumes/`) |
| `externalMetadata` | `CHARLY_EXTERNAL_METADATA` | Autoriser les recherches de couvertures et d'affiches sur Internet | `true` |
| `autoBackup` | `CHARLY_AUTO_BACKUP` | Sauvegarde automatique quotidienne avec rotation (docs/SAUVEGARDE.md) | `true` |

Les dossiers dérivés `custom-covers` et `video-posters` se trouvent dans `dataDir`.

`externalMetadata` à `false` coupe toute requête vers Internet ; les fonctions locales restent disponibles (détails et données envoyées : docs/SERVICES-EXTERNES.md).

`logLevel` règle la quantité de messages du journal : `erreur` (erreurs seulement), `avertissement`, `info` (par défaut) ou `debug`. Les erreurs sont toujours consignées. Hors service systemd, chaque ligne commence par l'heure.

## Exemple

```json
{
  "calibreRoot": "/home/zoe/Calibre Library",
  "videoRoot": "/run/media/zoe/Disque Vidéos/Vidéos",
  "dataDir": "~/Charly/données",
  "port": 3030
}
```

- `~` désigne le dossier personnel.
- Dans le fichier, un chemin relatif est compté depuis le dossier du fichier de configuration. Dans une variable d'environnement, il est compté depuis le dossier d'installation.
- Les chemins avec espaces, accents, apostrophes ou caractères Unicode sont acceptés tels quels.

## Règles vérifiées au démarrage

- Un paramètre inconnu est refusé : une faute de frappe ne passe pas inaperçue.
- Le port doit être compris entre 1024 et 65535.
- Le dossier des sauvegardes ne peut pas se trouver dans le dossier des données.
- Le dossier des données ne peut pas se trouver dans la bibliothèque Calibre ni dans la vidéothèque.

Si la configuration est invalide, Charly ne démarre pas. Il affiche le problème et la marche à suivre, puis s'arrête avec le code de sortie 78.

## Diagnostic

Lancez `./DIAGNOSTIC.sh`, ou `npm run doctor`, depuis le dossier d'installation. Le diagnostic vérifie :

- Node.js, npm et les modules natifs ;
- la configuration et les dossiers ;
- la présence de `metadata.db` ;
- l'espace disque (500 Mo au minimum) ;
- la possibilité de créer une base SQLite ;
- l'intégrité et la version des bases ;
- la disponibilité du port.

Le diagnostic ne modifie rien : il se contente de créer puis supprimer un fichier d'essai pour tester l'écriture. Il n'envoie rien sur Internet.
