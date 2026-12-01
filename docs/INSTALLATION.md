# Installer Bibliothèque Charly

## Pour commencer (installation pour débutants)

### Ce qu'il faut

- Un ordinateur sous Linux. Fedora, Debian et Ubuntu sont les systèmes visés ; docs/COMPATIBILITE.md précise ce qui a réellement été testé.
- **Node.js 22**. Pour vérifier la version installée : `node -v`.
  - Fedora : `sudo dnf install nodejs22`, ou `nodejs` si la version proposée est la 22.
  - Debian/Ubuntu : la version des dépôts est souvent plus ancienne. Installez Node.js 22 depuis https://nodejs.org (paquets « NodeSource »).
- Une connexion Internet **pendant l'installation** : les composants nécessaires sont téléchargés une seule fois. Ensuite, Charly fonctionne entièrement hors ligne. Pour un ordinateur **sans Internet**, prenez l'archive hors ligne (voir plus bas).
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

### Le plus simple : l'AppImage (Linux)

L'AppImage est **un seul fichier** qui contient tout Charly, Node.js compris : rien à installer, pas de terminal.

1. Téléchargez `Bibliotheque_Charly_vX.Y.Z_x86_64.AppImage` sur la page des publications, et rangez-le où vous voulez (par exemple dans un dossier « Applications » de votre dossier personnel).
2. Rendez-le exécutable : clic droit › Propriétés › Permissions › « Autoriser l'exécution » (ou `chmod +x` dans un terminal).
3. Double-cliquez dessus. La première fois, votre navigateur ouvre la page **« Bienvenue dans Charly »** : choisissez le nom et le mot de passe de l'administrateur et votre bibliothèque Calibre, et cochez si vous voulez Charly dans le menu des applications. C'est tout.

Ensuite, un double-clic (ou le menu des applications) ouvre Charly. Il tourne tant que la session est ouverte ; pour l'arrêter : `Bibliotheque_Charly…AppImage --arreter`.

Bon à savoir :
- Les données vont aux mêmes endroits qu'avec l'installateur (`~/.local/share/bibliotheque-charly/data`, réglages dans `~/.config/bibliotheque-charly/`). Le fichier AppImage ne contient que le programme.
- **Mise à jour** : arrêtez Charly, remplacez le fichier par la nouvelle AppImage, relancez. Si les données doivent être converties, Charly fait d'abord une sauvegarde vérifiée.
- L'adresse de la page « Bienvenue » contient un code à usage unique : personne d'autre sur l'ordinateur ne peut créer l'administrateur à votre place.
- Si Charly est **déjà installé avec l'installateur** sur cet ordinateur, l'AppImage ne touche pas à cette installation : elle ouvre Charly s'il tourne, et sinon explique comment le démarrer. Jamais deux versions sur les mêmes données.
- Sur certains systèmes récents, il faut le paquet « FUSE » (`libfuse2` ou `fuse`) pour lancer une AppImage ; à défaut : `./Bibliotheque_Charly…AppImage --appimage-extract-and-run`.

### Windows et macOS

- **Windows** : installez Node.js 22 (LTS) depuis https://nodejs.org (installateur Windows, options par défaut). Décompressez l'archive de Charly, puis **double-cliquez sur `INSTALLER.cmd`** et répondez aux questions. Ensuite, `CHARLY.cmd` ouvre Charly (double-clic), et `CHARLY.cmd arreter` l'arrête. `DIAGNOSTIC.cmd`, `SAUVEGARDER.cmd` et `METTRE_A_JOUR_SANS_EFFACER.cmd` remplacent leurs équivalents `.sh`. La liseuse Kindle et le démarrage automatique ne sont pas proposés sous Windows.
- **macOS** : installez Node.js 22 (LTS) depuis https://nodejs.org, puis suivez les mêmes étapes que sous Linux, dans le Terminal (`./INSTALLER.sh`, `./CHARLY.sh`…).

Aucun compilateur n'est nécessaire, sur aucun système. Ces deux systèmes sont vérifiés à chaque changement sur des machines de test (docs/COMPATIBILITE.md).

### Ordinateur sans Internet

Chaque version est publiée en deux archives :

| Archive | Pour qui |
|---|---|
| `Bibliotheque_Charly_vX.Y.Z.zip` | Le cas courant : les composants sont téléchargés pendant l'installation |
| `Bibliotheque_Charly_vX.Y.Z_linux-x64_hors-ligne.zip` | Un ordinateur Linux (PC classique, 64 bits) **sans connexion Internet**, ou une connexion lente : les composants sont déjà dans l'archive |

L'AppImage (ci-dessus) fonctionne elle aussi sans Internet, et sans même Node.js.

Téléchargez l'archive hors ligne (et son fichier `.zip.sha256`) sur un autre ordinateur, copiez-les sur une clé USB, puis installez comme d'habitude avec `./INSTALLER.sh`. Parmi les opérations prévues, l'installateur annonce « installer les composants fournis dans l'archive (sans Internet) ».

Seule condition : **Node.js 22** doit déjà être installé sur l'ordinateur. Les composants ne servent que s'ils correspondent exactement à cet ordinateur (Linux 64 bits, Node.js 22, même version de Charly) et que leur empreinte est intacte. Sinon, l'installateur le dit et revient au téléchargement habituel.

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

Dans le dossier du programme : `./CHARLY.sh demarrer`. Voir docs/DEMARRAGE.md (démarrage, arrêt, service automatique, lanceur).

### Dépannage

`./DIAGNOSTIC.sh` vérifie l'installation et indique quoi faire pour chaque problème. Voir aussi docs/DEPANNAGE.md.

## Désinstaller

`./DESINSTALLER.sh` (docs/DESINSTALLATION.md). Une désinstallation conserve vos données par défaut.
