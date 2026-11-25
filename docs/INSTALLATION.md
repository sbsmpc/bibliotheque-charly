# Installer Bibliothèque Charly

## Pour commencer (installation pour débutants)

### Ce qu'il faut

- Un ordinateur sous Linux. Fedora, Debian et Ubuntu sont les systèmes visés ; docs/COMPATIBILITE.md (à venir, lot 2i) précisera ce qui a réellement été testé.
- **Node.js 22**. Pour vérifier la version installée : `node -v`.
  - Fedora : `sudo dnf install nodejs22`, ou `nodejs` si la version proposée est la 22.
  - Debian/Ubuntu : la version des dépôts est souvent plus ancienne. Installez Node.js 22 depuis https://nodejs.org (paquets « NodeSource »).
- Une connexion Internet **pendant l'installation** : les composants nécessaires sont téléchargés une seule fois. Ensuite, Charly fonctionne entièrement hors ligne.
- Calibre est recommandé : Charly lit votre bibliothèque Calibre sans jamais la modifier.

Aucun droit administrateur (root) n'est nécessaire, et l'installateur ne modifie pas les paquets du système.

### Installer

1. Décompressez l'archive de Charly dans un dossier temporaire, par exemple vos Téléchargements.
2. Ouvrez un terminal dans ce dossier et lancez :
   ```
   ./INSTALLER.sh
   ```
3. Répondez aux questions. La valeur proposée entre crochets convient presque toujours : appuyez simplement sur Entrée.
   - **Dossier d'installation du programme**, par défaut `~/.local/share/bibliotheque-charly/application`.
   - **Dossier de vos données** : bases, comptes, lectures. L'installateur indique aussitôt s'il est vide, s'il contient une ancienne version de Charly à reprendre, ou s'il ne peut pas être utilisé.
   - **Dossier des sauvegardes** : idéalement sur un autre disque.
   - **Bibliothèque Calibre** : l'installateur cherche dans les préférences de Calibre, dans les emplacements habituels et sur les disques externes branchés. Choisissez-en une dans la liste ou indiquez son dossier.
   - **Vidéothèque** : facultative.
   - **Dossier des exports** et **port**.
   - **Compte administrateur** : un nom et un mot de passe d'au moins 12 caractères. Le mot de passe n'est pas affiché pendant la saisie et n'est enregistré nulle part en clair.
4. L'installateur affiche les opérations prévues et demande confirmation. Rien n'est modifié avant votre accord.
5. À la fin, Charly démarre et votre navigateur s'ouvre sur http://127.0.0.1:3030/. Connectez-vous avec le compte administrateur, puis créez les comptes de la famille.

L'adresse n'est accessible que depuis l'ordinateur où Charly est installé.

### Voir avant d'installer

```
./INSTALLER.sh --simulation
```

La simulation pose les mêmes questions et affiche ce qui serait fait, sans rien créer.

## Situations détectées

| Dossier des données | Ce que fait l'installateur |
|---|---|
| Absent ou vide | Installation neuve : crée les bases et le compte administrateur |
| Bases Charly 7.22, 8.4 ou 9.0.0-alpha.1 | Sauvegarde vérifiée, puis migration vers Charly 9. L'administrateur doit être un profil déjà administrateur |
| Bases Charly 9 validées | Les réutilise telles quelles, avec leurs comptes. Aucun mot de passe n'est demandé |
| Base de vidéothèque absente, copie de test non validée | **Refus** : installation partielle, avec explication |
| Migration interrompue, base corrompue | **Refus** : restaurez une sauvegarde (./RESTAURER.sh) |
| Fichiers qui ne viennent pas de Charly, schéma inconnu | **Refus** : Charly ne mélange jamais ses données avec d'autres fichiers |

Une installation de Charly déjà présente dans le dossier d'installation n'est jamais écrasée : l'installateur indique alors la commande de mise à jour (docs/MISE-A-JOUR.md).

Un fichier de configuration existant n'est jamais écrasé.

En cas d'échec pendant une installation neuve, tout ce que l'installateur venait de créer est retiré.

## Installation avancée

### Mode non interactif (installations automatisées)

Préparez un fichier de réponses, par exemple `reponses.json` :

```json
{
  "installDir": "~/.local/share/bibliotheque-charly/application",
  "dataDir": "~/.local/share/bibliotheque-charly/data",
  "backupDir": "/media/sauvegardes/charly",
  "calibreRoot": "~/Calibre Library",
  "videoRoot": null,
  "exportRoot": "~/Documents/Charly/Exports",
  "port": 3030,
  "adminName": "Admin",
  "start": false
}
```

Le mot de passe ne figure **jamais** dans ce fichier ni sur la ligne de commande. Deux façons de le transmettre :

```
./INSTALLER.sh --non-interactif --reponses reponses.json --mot-de-passe-stdin < secret.txt
./INSTALLER.sh --non-interactif --reponses reponses.json --mot-de-passe-fichier secret.txt
```

Le fichier `secret.txt` doit n'être lisible que par vous (`chmod 600 secret.txt`). Supprimez-le après l'installation.

Ajoutez `--simulation` pour vérifier le plan sans rien écrire.

La clé `"openBrowser": false` évite l'ouverture du navigateur. Sans bureau graphique, il n'est de toute façon pas ouvert.

### Ce que fait l'installation

1. Vérifie le paquet (`SHA256SUMS`), Node.js, les dossiers, l'espace disque et le port.
2. Copie le programme dans le dossier d'installation, sans `node_modules` ni données.
3. Installe les dépendances verrouillées (`npm ci`).
4. Écrit la configuration dans `~/.config/bibliotheque-charly/config.json` (droits 600), voir docs/CONFIGURATION.md.
5. Crée les bases, puis le compte administrateur en passant par la chaîne de migrations vérifiée.
6. Lance le diagnostic.
7. Démarre Charly si vous l'avez demandé. Le journal est dans `~/.cache/bibliotheque-charly/charly.log`.

### Démarrer Charly ensuite

Dans le dossier du programme : `npm start`. Pour un démarrage automatique avec un service utilisateur, voir docs/DEMARRAGE.md (à venir, lot 2g).

### Dépannage

`./DIAGNOSTIC.sh` vérifie l'installation et indique quoi faire pour chaque problème. docs/DEPANNAGE.md (à venir, lot 2i) complétera ce guide.

## Désinstaller

docs/DESINSTALLATION.md (à venir, lot 2i) décrira la procédure. Une désinstallation conserve vos données par défaut.
