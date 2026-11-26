> **Document historique (Alpha 2).** Ne plus suivre ces procédures : elles sont remplacées par docs/INSTALLATION.md, docs/MIGRATION.md, docs/SAUVEGARDE.md, docs/MISE-A-JOUR.md et docs/DEMARRAGE.md (v9.0.0-alpha.3).

# Bibliothèque Charly v9.0.0-alpha.2

Candidat de prépublication pour Linux et Node.js 22. L’application écoute sur l’interface loopback. La barrière de démarrage normal est maintenue. Le serveur de test exige une paire SQLite Alpha 2 cohérente et une copie marquée à son emplacement d’origine.

## Préparer une copie de test

Exécuter les commandes depuis l’archive décompressée, avec Node.js 22 et Python 3. La source doit être une copie hors ligne des données Alpha 1, avec les deux bases SQLite et l’empreinte opérateur. Le script exige une destination inexistante. Les arguments de configuration facultatifs peuvent inclure le fichier d’environnement et la définition du service.

```sh
npm ci
bash scripts/integrer-alpha2.sh --source-hors-ligne \
  /chemin/source-alpha1 /chemin/candidat-neuf Admin \
  /chemin/charly.env /chemin/charly.service
```

Le script vérifie le manifeste de la sauvegarde, migre une seconde copie et produit le bilan `migration.json`. Il n’installe aucun service. Configurer trois racines séparées pour les fixtures Calibre, vidéo et export. Prendre un port loopback libre et utiliser la copie `test` du candidat.

```sh
CHARLY_ALPHA2_TEST_COPY=1 \
CHARLY_DATA_DIR=/chemin/candidat-neuf/test \
CALIBRE_ROOT=/chemin/fixtures/calibre \
VIDEO_ROOT=/chemin/fixtures/videos \
EXPORT_ROOT=/chemin/fixtures/export \
PORT=3038 node server.js
```

Ouvrir `http://127.0.0.1:3038`, sélectionner l’avatar administrateur et saisir son secret Alpha 1. Les autres comptes migrés sont désactivés. Le bouton **Compte** permet de configurer leur secret, leur rôle et leurs permissions.

Pour démarrer sur des données vierges, définir un `CHARLY_DATA_DIR` neuf et exécuter `node server.js --init-db`, puis `bash scripts/operator.sh` avec le même environnement pour créer l’empreinte locale. Utiliser ensuite cette source avec le script d’intégration.

## Vérifier le candidat

```sh
npm run check
npm test
npx playwright install chromium
npm run test:e2e
npm audit --audit-level=low
```

On peut utiliser un Chromium système avec `CHARLY_CHROMIUM=/usr/bin/chromium npm run test:e2e`. Les suites automatisées construisent leurs propres bases et démarrent le serveur sur un port temporaire.

## Récupérer l’administrateur d’une instance arrêtée

Transmettre un nouveau secret d’au moins 12 caractères sur l’entrée standard à `node scripts/recover-admin.js --instance-arretee /chemin/candidat-neuf/test`. Le script modifie l’empreinte du compte dans SQLite. Utiliser par exemple `read -rs` et `printf` dans Bash pour éviter une saisie dans l’historique et les arguments du processus.

## Restaurer sur une autre copie

```sh
node scripts/a21.js verify /chemin/candidat-neuf/sauvegarde
node scripts/a21.js restore /chemin/candidat-neuf/sauvegarde /chemin/restauration-neuve
```

Cette sauvegarde contient la paire Alpha 1. Restaurer aussi la version Alpha 1 du code et ses réglages avant de vérifier la restauration sur une instance de test.
