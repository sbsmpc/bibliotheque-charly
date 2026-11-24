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

**Version 9.0.0-alpha.2 — candidat de prépublication privée.**

Consulter le [guide Alpha 2](docs/UTILISER-ALPHA2.md) pour préparer une copie de test, ouvrir une session et vérifier la migration. La barrière de démarrage normal est maintenue. L’installation historique reste documentée dans [Installation](docs/INSTALLATION.md).

## Licence

Le code de Bibliothèque Charly est distribué sous la [GNU Affero General Public License version 3 (AGPL-3.0-only)](LICENSE). Les polices conservent leurs licences OFL respectives. Les ressources tierces restent soumises à leurs licences propres ; leurs droits de redistribution doivent être vérifiés avant publication publique. Les utilisateurs interagissant à distance avec une version modifiée doivent pouvoir obtenir son code source correspondant conformément à la section 13.

## Développement

`npm ci` : installation reproductible des dépendances ; `npm test` : logique métier, authentification HTTP et XML ; `npm run check` : syntaxe ; `npm audit` : audit des dépendances. Les tests navigateur historiques sont conservés ; voir [tests](docs/TESTS.md). Historique : [CHANGELOG.md](CHANGELOG.md).
