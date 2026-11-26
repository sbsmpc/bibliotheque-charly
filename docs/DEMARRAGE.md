# Démarrer, arrêter et suivre Charly

Toutes les commandes se lancent dans le dossier du programme et fonctionnent avec un compte utilisateur ordinaire, sans droits administrateur.

| Commande | Effet |
|---|---|
| `./CHARLY.sh demarrer` | Démarre Charly en arrière-plan et attend qu'il réponde |
| `./CHARLY.sh arreter` | Arrête Charly proprement : les requêtes en cours se terminent, la base est refermée |
| `./CHARLY.sh redemarrer` | Arrête, puis redémarre |
| `./CHARLY.sh etat` | Indique si Charly fonctionne, son adresse, son processus et le mode de démarrage |
| `./CHARLY.sh journal [lignes]` | Affiche les dernières lignes du journal |
| `./CHARLY.sh ouvrir` | Ouvre Charly dans le navigateur, en le démarrant si besoin |

Charly n'est accessible que depuis cet ordinateur, à l'adresse http://127.0.0.1:3030/ (ou au port configuré).

Le journal se trouve dans `~/.cache/bibliotheque-charly/charly.log`, ou dans le journal systemd si le service est installé.

**Arrêt fiable.** Pendant son fonctionnement, Charly enregistre son numéro de processus dans `~/.cache/bibliotheque-charly/charly.json`. Avant d'arrêter quoi que ce soit, `arreter` vérifie que ce processus est bien le Charly de ce dossier d'installation. Si un autre programme occupe le port, il n'est jamais arrêté : la commande le signale.

`npm start` reste possible : Charly s'exécute alors au premier plan, et Ctrl+C l'arrête proprement.

## Démarrage automatique (Linux, facultatif)

```
./CHARLY.sh service-installer --au-demarrage
```

Cette commande crée un **service systemd utilisateur** (`~/.config/systemd/user/bibliotheque-charly.service`), propre à votre compte et sans droits administrateur. Charly démarre alors à l'ouverture de votre session et redémarre de lui-même en cas d'erreur. Les commandes `demarrer`, `arreter`, `etat` et `journal` passent ensuite par ce service.

Sans l'option `--au-demarrage`, le service est seulement créé, sans démarrage automatique.

Pour retirer le service : `./CHARLY.sh service-retirer`.

Un service existant dont le contenu a été modifié n'est jamais écrasé.

Pour que Charly fonctionne aussi **sans session ouverte**, par exemple sur un ordinateur partagé allumé en permanence, il faut que l'administrateur du système autorise votre compte avec `loginctl enable-linger <votre compte>`. Charly ne le fait pas à votre place.

## Lanceur dans le menu des applications (Linux)

```
./CHARLY.sh lanceur-installer
```

Cette commande ajoute « Bibliothèque Charly » au menu des applications (`~/.local/share/applications`). Le lanceur démarre Charly si besoin et ouvre le navigateur.

Pour le retirer : `./CHARLY.sh lanceur-retirer`.

## Ce qui a été vérifié

- Démarrage, état, arrêt propre et refus d'arrêter un processus étranger : tests automatisés, y compris avec le vrai serveur en CI.
- Fichier de service : validé avec `systemd-analyze verify`, y compris pour des chemins contenant espaces, apostrophes, guillemets et `%`.
- Activation réelle du service dans une session de bureau : **non vérifiée**. L'environnement de test ne dispose pas de session systemd utilisateur. À valider sur Fedora et Debian/Ubuntu.
- Lanceur de bureau : contenu et échappement testés ; affichage dans un menu réel non vérifié.
- Windows et macOS : `demarrer`, `arreter`, `etat` et `ouvrir` sont prévus mais **non testés**. Le service systemd et le lanceur n'existent que sous Linux.
