# Bibliothèque Charly

**Cultiver le plaisir de lire, ensemble.**

![Accueil de Charly : lectures en cours, suites de séries et envies, pour le compte « Papa » d'une famille fictive](docs/images/accueil.png)

*L'accueil d'un lecteur : lectures en cours, tomes suivants de ses séries, envies. Capture réalisée sur la démonstration (`./DEMO.sh`) : famille, livres et couvertures entièrement fictifs.*

Charly est une application web locale pour organiser une collection Calibre de romans et BD, suivre les lectures individuelles et familiales, découvrir de nouveaux ouvrages et gérer une vidéothèque. Les données restent sur votre ordinateur ; certaines recherches de métadonnées utilisent Internet.

## Fonctionnalités
- Catalogue, séries regroupées, catégories et métadonnées.
- Envies, lectures en cours, appréciations et bilan annuel.
- Profils, conseils parentaux, lectures partagées et soirées débats.
- Recommandations, gestion des collections, export et transfert Kindle.
- Vidéothèque locale, interface responsive et ambiances visuelles.

## Démarrage (Linux, Node.js 22)

**Version 9.1.0.** Linux, Windows et macOS ; AppImage pour Linux (un seul fichier, Node.js compris).

Pour essayer sans rien toucher à vos données : `./DEMO.sh` (famille et livres fictifs, dossier temporaire effacé à l'arrêt).

- Installer : `./INSTALLER.sh` ([guide d'installation](docs/INSTALLATION.md))
- Démarrer, arrêter, état : `./CHARLY.sh` ([guide](docs/DEMARRAGE.md))
- Sauvegarder et restaurer : `./SAUVEGARDER.sh`, `./RESTAURER.sh` ([guide](docs/SAUVEGARDE.md))
- Mettre à jour sans effacer : `./METTRE_A_JOUR_SANS_EFFACER.sh` ([guide](docs/MISE-A-JOUR.md))
- Reprendre une installation 7.22, 8.4 ou 9 alpha : [migration](docs/MIGRATION.md)
- Problème : `./DIAGNOSTIC.sh` ([dépannage](docs/DEPANNAGE.md))
- Désinstaller sans perdre ses données : `./DESINSTALLER.sh` ([guide](docs/DESINSTALLATION.md))
- Plateformes : [compatibilité](docs/COMPATIBILITE.md) — Fedora 41, Debian 12 et Ubuntu testés ; Windows et macOS expérimentaux.

Charly fonctionne entièrement sur votre ordinateur, sans compte en ligne, abonnement ni télémétrie. Chaque membre de la famille a son propre compte, et son carnet de lecture reste privé, y compris vis-à-vis de l'administrateur, sauf partage volontaire livre par livre.

## Documentation

Dans Charly, le bouton **?** ouvre l'aide : [utiliser Charly au quotidien](docs/GUIDE.md), [gérer la bibliothèque](docs/GESTION.md), et toutes les pages ci-dessous, avec une recherche.

| Pour… | Lire |
|---|---|
| Installer, démarrer, arrêter | [Installation](docs/INSTALLATION.md), [démarrage](docs/DEMARRAGE.md) |
| Régler les dossiers, le port, Internet | [Configuration](docs/CONFIGURATION.md), [services externes et confidentialité](docs/SERVICES-EXTERNES.md) |
| Protéger ses données | [Sauvegarde et restauration](docs/SAUVEGARDE.md), [mise à jour](docs/MISE-A-JOUR.md), [migration](docs/MIGRATION.md) |
| Résoudre un problème | [Dépannage](docs/DEPANNAGE.md), [problèmes connus](docs/KNOWN-ISSUES.md), [compatibilité](docs/COMPATIBILITE.md) |
| Sécurité et accessibilité | [Politique de sécurité](SECURITY.md), [audit](docs/RC1-SECURITY-AUDIT.md), [accessibilité](docs/ACCESSIBILITE.md) |
| Quitter Charly | [Désinstallation](docs/DESINSTALLATION.md) |

## Licence

Le code de Bibliothèque Charly est distribué sous la [GNU Affero General Public License version 3 (AGPL-3.0-only)](LICENSE). Les composants tiers (paquets npm, polices OFL) conservent leurs licences ; leur liste et leur compatibilité sont tenues à jour dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Si vous proposez à d'autres personnes d'utiliser à distance une version modifiée, vous devez leur permettre d'en obtenir le code source correspondant (section 13 de la licence).

## Contribuer

Les retours, idées et corrections sont bienvenus : voir [CONTRIBUTING.md](CONTRIBUTING.md), le [code de conduite](CODE_OF_CONDUCT.md) et la [feuille de route](ROADMAP.md). Pour une faille de sécurité, suivez [SECURITY.md](SECURITY.md).

Pour développer : `npm ci`, `npm run check`, `npm test`, `npm run test:e2e` ([tests](docs/TESTS.md), [performances](docs/PERFORMANCES.md), [bases de données](docs/BASE_DE_DONNEES.md), [matrice des permissions](docs/ALPHA2-PERMISSIONS-MATRIX.md)). Le suivi du développement et les rapports de validation se trouvent dans le dossier `docs/` du dépôt. Historique des versions : [CHANGELOG.md](CHANGELOG.md).
