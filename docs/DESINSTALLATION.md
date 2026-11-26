# Désinstaller Bibliothèque Charly

```
./DESINSTALLER.sh --simulation     # voir ce qui serait retiré
./DESINSTALLER.sh                  # désinstaller (tapez « désinstaller » pour confirmer)
```

Lancez ces commandes depuis le dossier du programme. Pour une désinstallation automatisée, ajoutez `--confirmer`.

## Ce qui est retiré

- Le service systemd utilisateur et le lanceur du menu des applications, s'ils existent et désignent cette installation.
- Le dossier du programme.

Charly est arrêté avant.

## Ce qui est toujours conservé

- **Vos données** : comptes, lectures, appréciations, commentaires, partages, réglages, couvertures et affiches personnalisées.
- **Vos sauvegardes**.
- **Votre configuration** (`config.json`).
- Vos exports.
- Bien sûr, votre bibliothèque Calibre et vos vidéos, que Charly ne modifie jamais.

La commande affiche leurs emplacements. Si vous réinstallez Charly plus tard, `./INSTALLER.sh` reconnaîtra ces données et les réutilisera, comptes compris.

## Données rangées dans le dossier du programme (installations v7 et v8)

Si vos données ou vos sauvegardes se trouvent dans le dossier du programme (`data/`, `sauvegardes/`), la désinstallation **ne supprime pas ce dossier**. Elle retire seulement le service et le lanceur. Pour supprimer aussi le programme :

1. Arrêtez Charly (`./CHARLY.sh arreter`).
2. Faites une sauvegarde (`./SAUVEGARDER.sh`).
3. Déplacez `data/` et `sauvegardes/` ailleurs.
4. Indiquez leurs nouveaux emplacements dans la configuration (`dataDir`, `backupDir` : docs/CONFIGURATION.md).
5. Vérifiez avec `./DIAGNOSTIC.sh`, puis relancez la désinstallation.

## Supprimer aussi vos données

Charly ne le fait jamais à votre place. Si vous voulez vraiment tout effacer, gardez d'abord une sauvegarde, puis supprimez vous-même les dossiers indiqués par `./DESINSTALLER.sh --simulation`.
