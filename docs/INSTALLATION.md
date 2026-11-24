# Installation neuve

Cible : Linux Fedora, Debian, Ubuntu ; Node.js 22.x et npm, Python 3, sqlite3. Calibre est recommandé pour créer une bibliothèque. En cas de compilation native de better-sqlite3, installer make, g++ et les outils de développement. Internet nécessaire pour npm.

Fedora : `sudo dnf install nodejs npm python3 sqlite make gcc-c++`.
Debian/Ubuntu : `sudo apt install nodejs npm python3 sqlite3 build-essential`.
Ces commandes ne garantissent pas Node 22 : vérifier `node -v` et installer une distribution Node 22 compatible si nécessaire. Le script ne modifie pas les paquets système.

Décompresser dans un dossier personnel permanent, puis `bash INSTALLER.sh`. L'assistant demande les chemins absolus, le port et le nom du premier administrateur et la création du mot de passe opérateur. Il refuse une configuration existante et un dossier de données non vide. Si npm échoue, conserver .env et reprendre manuellement avec `npm ci`, `npm run init-db`, `bash scripts/operator.sh`, `npm start`. Le fichier .env est privé.

Installation manuelle : copier .env.example vers .env, adapter les chemins, puis `npm ci`, `npm run init-db`, `bash scripts/operator.sh`, `npm start`. Ne jamais pointer vers une base de production pour un test.

## Service utilisateur facultatif
Créer `~/.config/systemd/user/bibliotheque-charly.service` à partir de `docs/charly.service.example`, remplacer les chemins par les chemins absolus réels (`command -v node`), puis `systemctl --user daemon-reload` et `systemctl --user enable --now bibliotheque-charly.service`. Journal : `journalctl --user -u bibliotheque-charly.service -n 100`. Arrêt : `systemctl --user disable --now bibliotheque-charly.service`. Le démarrage hors session dépend de la configuration systemd locale.

## Migration depuis une version 8.x
Ne pas utiliser l'installateur neuf sur une installation existante. Sauvegarder les deux bases avec sqlite3 .backup, arrêter le service, conserver les chemins et les noms de profils historiques dans .env (y compris administrateur et enfants), tester sur une copie. Le script historique de mise à jour est conservé à titre documentaire, non recommandé pour cette migration. Les chemins absolus des livres peuvent nécessiter une resynchronisation si la bibliothèque change de disque.

## Authentification v9

Le mot de passe opérateur est obligatoire au démarrage normal.

Si operator.hash existe déjà, ne pas relancer sa création.
Conserver cette empreinte lors des sauvegardes et migrations.

Les profils de lecture ne sont pas des comptes indépendants.

Cette version alpha doit être testée sur une copie isolée,
jamais directement sur une installation de production.

Voir [V9.md](V9.md) pour les limites et les procédures
de sauvegarde et de restauration.
