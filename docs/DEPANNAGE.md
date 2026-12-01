# Résoudre les problèmes fréquents

**Premier réflexe : `./DIAGNOSTIC.sh`** dans le dossier du programme. Il vérifie toute l'installation, sans rien modifier, et indique quoi faire pour chaque problème.

Dans l'interface, l'administrateur dispose aussi du bouton « Diagnostic ».

## Charly ne démarre pas

| Message | Cause probable | Que faire |
|---|---|---|
| `Configuration invalide : …` | Faute dans `config.json` ou dans une variable | Le message indique le paramètre fautif et la correction ; voir docs/CONFIGURATION.md |
| `Le port 3030 est déjà utilisé` | Charly tourne déjà, ou un autre programme occupe le port | `./CHARLY.sh etat` ; sinon, changez `port` dans la configuration |
| `Démarrage interdit : …éléments inconnus` | Le dossier des données contient une base qui ne vient pas d'une version prise en charge | Vérifiez `dataDir` ; vos bases n'ont pas été modifiées ; voir docs/MIGRATION.md |
| `Démarrage interdit : paire Alpha 2 non validée` | Bases migrées par un outil de test Alpha 2, ou bases d'origines différentes | Restaurez une sauvegarde de production (./RESTAURER.sh), ou migrez avec ./scripts/migrate.js |
| `Cannot find module 'express'` (ou `sharp`) | Dépendances non installées | Dans le dossier du programme : `npm ci` |
| `No such built-in module: node:sqlite` | Node.js trop ancien (Charly demande Node.js 22.13 ou plus récent) | Mettez Node.js 22 à jour |

Le journal se lit avec `./CHARLY.sh journal`.

## Je ne peux pas me connecter

- **Compte absent des avatars** : il est désactivé. Après une migration, seuls les comptes qui ont reçu un mot de passe ou un PIN sont actifs. L'administrateur les active dans l'assistant (bouton « Assistant », étape des comptes).
- **« Connexion refusée » après plusieurs essais** : le compte est bloqué temporairement après 5 échecs, avec un délai qui s'allonge à chaque nouvel échec. Patientez une minute.
- **Mot de passe administrateur perdu** : arrêtez Charly, puis lancez `node scripts/recover-admin.js --instance-arretee <dossier des données>` et saisissez un nouveau mot de passe. Toutes les sessions sont révoquées. Il n'existe aucun mot de passe universel.
- **Déconnexion inattendue** : une session expire après 30 minutes d'inactivité et au plus tard après 8 heures. Depuis la 9.1, un redémarrage de Charly ne déconnecte plus personne.

## Les livres n'apparaissent pas

- Vérifiez que le dossier Calibre contient `metadata.db` (`./DIAGNOSTIC.sh`).
- Disque externe : branchez-le, puis relancez l'indexation (assistant, étape « Votre bibliothèque »). Un disque absent n'efface jamais le catalogue : les livres manquants sont seulement masqués.
- Compte enfant : il ne voit que les catégories et styles autorisés, et rien n'est autorisé par défaut.

## Les vidéos n'apparaissent pas pour un enfant

Une vidéo non classifiée est toujours interdite aux enfants. Les vidéos 12+ et 16+ demandent une permission explicite. Classez les vidéos dans la vidéothèque.

## Sauvegarde, migration, mise à jour

| Message | Que faire |
|---|---|
| `Charly est en cours d'exécution` | `./CHARLY.sh arreter`, puis relancez |
| `Sauvegarde inutilisable : … modifié ou endommagé` | Utilisez une autre sauvegarde (`node scripts/backup.js lister`) |
| `Migration refusée : …` | Le message dit pourquoi. Vos bases n'ont pas été modifiées. Voir docs/MIGRATION.md |
| `Une mise à jour précédente a été interrompue` | `./METTRE_A_JOUR_SANS_EFFACER.sh --reprendre <installation>` |
| `Charly est en cours d'exécution. Le port 3030 est occupé par …` | Le message nomme le processus et, s'il y en a un, le service qui le relance : arrêtez-le avec la commande indiquée, pas avec `kill` |
| `le dossier des données est imposé par la variable CHARLY_DATA_DIR de ce terminal` | Ouvrez un nouveau terminal : la variable vient sans doute d'une ancienne session de test |
| `Paquet non vérifié : fichier modifié …` | Téléchargez de nouveau la version ; n'utilisez pas un paquet modifié |
| `Installation des dépendances impossible` | Connexion Internet nécessaire pour `npm ci` ; votre installation n'a pas été modifiée |

## « Erreur interne du serveur (référence a1b2c3) »

Charly a rencontré une erreur imprévue. Le détail n'est pas affiché à l'écran, car il peut contenir des chemins de fichiers. Il est consigné dans le journal, avec la même référence :

```
./CHARLY.sh journal | grep a1b2c3
```

Causes fréquentes : la base est verrouillée par un autre programme (par exemple un outil SQLite resté ouvert sur `library.sqlite`), le disque est plein ou en lecture seule. Fermez l'autre programme, libérez de la place, puis recommencez. Si l'erreur revient, joignez le diagnostic et la ligne du journal à votre signalement.

## Signaler un problème

Joignez le **diagnostic anonymisé** (bouton « Diagnostic », puis « Télécharger le diagnostic anonymisé ») à votre signalement. Les chemins, le nom du compte système et les identifiants y sont remplacés ; il ne contient aucune donnée de lecture. Charly n'envoie jamais rien automatiquement.
