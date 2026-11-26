# Bibliothèque Charly

**Cultiver le plaisir de lire, ensemble.**

Charly est une application web locale pour organiser une collection Calibre de romans et BD, suivre les lectures individuelles et familiales, découvrir de nouveaux ouvrages et gérer une vidéothèque. Les données restent sur votre ordinateur ; certaines recherches de métadonnées utilisent Internet.

## Fonctionnalités
- Catalogue, séries regroupées, catégories et métadonnées.
- Envies, lectures en cours, appréciations et bilan annuel.
- Profils, conseils parentaux, lectures partagées et soirées débats.
- Recommandations, gestion des collections, export et transfert Kindle.
- Vidéothèque locale, interface responsive et ambiances visuelles.

## Démarrage (Linux, Node.js 22)

**Version 9.0.0-alpha.3 — préversion privée, non publiée.**

- Installer : `./INSTALLER.sh` ([guide d'installation](docs/INSTALLATION.md))
- Démarrer, arrêter, état : `./CHARLY.sh` ([guide](docs/DEMARRAGE.md))
- Sauvegarder et restaurer : `./SAUVEGARDER.sh`, `./RESTAURER.sh` ([guide](docs/SAUVEGARDE.md))
- Mettre à jour sans effacer : `./METTRE_A_JOUR_SANS_EFFACER.sh` ([guide](docs/MISE-A-JOUR.md))
- Reprendre une installation 7.22, 8.4 ou 9 alpha : [migration](docs/MIGRATION.md)
- Problème : `./DIAGNOSTIC.sh` ([dépannage](docs/DEPANNAGE.md))
- Désinstaller sans perdre ses données : `./DESINSTALLER.sh` ([guide](docs/DESINSTALLATION.md))
- Plateformes : [compatibilité](docs/COMPATIBILITE.md) — Fedora 41, Debian 12 et Ubuntu testés ; Windows et macOS expérimentaux.

Charly fonctionne entièrement sur votre ordinateur, sans compte en ligne, abonnement ni télémétrie. Chaque membre de la famille a son propre compte, et son carnet de lecture reste privé, y compris vis-à-vis de l'administrateur, sauf partage volontaire livre par livre.

## Licence

Le code de Bibliothèque Charly est distribué sous la [GNU Affero General Public License version 3 (AGPL-3.0-only)](LICENSE). Les polices conservent leurs licences OFL respectives. Les ressources tierces restent soumises à leurs licences propres ; leurs droits de redistribution doivent être vérifiés avant publication publique. Les utilisateurs interagissant à distance avec une version modifiée doivent pouvoir obtenir son code source correspondant conformément à la section 13.

## Développement

`npm ci`, `npm run check`, `npm test`, `npm run test:e2e` : voir [tests](docs/TESTS.md), [configuration](docs/CONFIGURATION.md), [services externes et confidentialité](docs/SERVICES-EXTERNES.md), [accessibilité](docs/ACCESSIBILITE.md), [performances](docs/PERFORMANCES.md), [bases de données](docs/BASE_DE_DONNEES.md) et la [matrice des permissions](docs/ALPHA2-PERMISSIONS-MATRIX.md). Suivi du développement : [tracker](docs/V9-DEVELOPMENT-TRACKER.md). Historique : [CHANGELOG.md](CHANGELOG.md).
