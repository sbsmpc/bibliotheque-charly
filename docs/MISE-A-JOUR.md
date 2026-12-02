# Mettre à jour Charly sans perdre de données

La mise à jour se lance **depuis le dossier de la nouvelle version**, en désignant votre installation actuelle. Elle fonctionne aussi pour une installation v8 qui n'a jamais eu d'outil de sauvegarde ni de migration.

Il n'y a pas de mise à jour automatique : rien ne change sans que vous lanciez la commande.

## 1. Récupérer la nouvelle version

Téléchargez l'archive depuis la page officielle des versions et comparez son empreinte SHA-256 à celle qui y est publiée :

```
sha256sum Bibliotheque_Charly_v9.x.y.zip
```

Extrayez-la dans un **nouveau dossier**, distinct de votre installation. Le paquet contient un fichier `SHA256SUMS` qui permet de vérifier chacun de ses fichiers.

## 2. Simuler

```
cd "<dossier de la nouvelle version>"
./METTRE_A_JOUR_SANS_EFFACER.sh --simulation "<dossier de votre installation>"
```

La simulation affiche :

- les versions installée et proposée ;
- le résultat de la vérification du paquet ;
- l'emplacement des données et des sauvegardes ;
- les migrations nécessaires ;
- ce qui manque éventuellement : nom de l'administrateur, espace disque, etc.

Elle ne modifie rien.

Elle signale aussi, sous « À savoir » :
- une installation ancienne reconnue d'après sa description, même si son paquet porte un ancien nom (cas de certaines installations 8.x) ;
- les réglages imposés par une **variable d'environnement de votre terminal**, par exemple un `CHARLY_DATA_DIR` resté d'une session de test. Si cette variable change le dossier des données ou des sauvegardes, la mise à jour est **refusée** : ouvrez un nouveau terminal, ou confirmez avec `--utiliser-variables` si c'est voulu ;
- un **service systemd** qui lance une autre installation de Charly sur le même port : il faudra le désactiver après la mise à jour, sinon l'ancienne version reprendra la place au prochain démarrage de l'ordinateur.

## 3. Mettre à jour

Arrêtez Charly (`./CHARLY.sh arreter`, ou `systemctl --user stop <service>` s'il est lancé par un service : un simple `kill` ne suffit pas, le service le relancerait), puis :

```
./METTRE_A_JOUR_SANS_EFFACER.sh "<dossier de votre installation>"
```

Si vos données doivent passer aux comptes individuels de Charly 9, ajoutez `--admin "Nom de l'administrateur"` (voir docs/MIGRATION.md).

Ce que fait la commande :

1. Elle refuse :
   - si Charly est démarré ;
   - si la version proposée est plus ancienne que la version installée ;
   - si Node.js ne convient pas ;
   - si le paquet est altéré ou incomplet ;
   - si une mise à jour précédente a été interrompue.
2. Elle fait une **sauvegarde vérifiée** de vos données (`charly-avant-mise-a-jour-…`).
3. Elle prépare la nouvelle version **à côté** de votre installation et y installe les dépendances (`npm ci` : une connexion Internet est nécessaire à ce moment-là, sauf avec l'**archive hors ligne**, qui les contient déjà ; voir docs/INSTALLATION.md, « Ordinateur sans Internet »).
4. Elle migre vos données si nécessaire. En cas d'échec, les données d'avant sont **restaurées automatiquement**, et les bases partiellement migrées sont gardées à côté.
5. Elle lance le diagnostic de la nouvelle version sur vos vraies données.
6. Elle bascule :
   - l'ancienne version est renommée `<installation>.precedente-<version>-<date>`, **jamais supprimée** ;
   - la nouvelle prend sa place ;
   - vos dossiers `data` et `sauvegardes`, s'ils se trouvaient dans l'installation, sont déplacés avec elle, sans copie ni effacement ;
   - votre fichier `.env` est conservé.

Vos livres, vidéos et réglages (`.env`, `config.json`) ne sont jamais modifiés.

## Retour arrière

```
./METTRE_A_JOUR_SANS_EFFACER.sh --retour-arriere "<dossier de votre installation>"
```

La version précédente est remise en place, et la version annulée est conservée à côté.

**Limite importante.** Si la mise à jour a migré vos données, l'ancienne version ne sait plus les lire. Le retour arrière l'explique et demande alors `--restaurer-donnees` : la sauvegarde d'avant la mise à jour est restaurée, et les données actuelles sont conservées à côté. Les lectures, appréciations et changements faits **depuis la mise à jour** ne figurent pas dans la sauvegarde restaurée.

## Interruption

Si une coupure survient pendant la bascule :

- un journal de reprise permet de remettre l'installation dans son état d'avant avec `./METTRE_A_JOUR_SANS_EFFACER.sh --reprendre "<installation>"` ;
- tant que cette reprise n'est pas faite, aucune nouvelle mise à jour n'est acceptée.

Une erreur rattrapée pendant la bascule déclenche cette remise en état automatiquement.

## Après vérification

Une fois la nouvelle version utilisée quelque temps sans problème, vous pouvez supprimer vous-même :

- le dossier `<installation>.precedente-…` ;
- les anciennes sauvegardes, en suivant la politique de docs/SAUVEGARDE.md.

Charly ne les supprime jamais.

## Paquet non vérifié

Un dossier de développement (copie du dépôt Git) n'a pas de `SHA256SUMS`. L'option `--paquet-non-verifie` permet quand même de l'utiliser comme source, et la commande l'affiche clairement. Ne l'utilisez pas avec un paquet d'origine inconnue.
