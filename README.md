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

```bash
bash scripts/prerequis.sh
bash INSTALLER.sh
npm start
```

Ouvrir http://127.0.0.1:3030 (ou le port choisi). Voir [installation](docs/INSTALLATION.md), [base de données](docs/BASE_DE_DONNEES.md) et [contribution](CONTRIBUTING.md).

## État du projet

**Version 9.0.0-alpha.1 — prépublication privée.**

Authentification opérateur obligatoire. Les profils de lecture ne constituent pas des comptes individuels sécurisés. Ne pas exposer au réseau, ni utiliser comme contrôle parental de sécurité. Voir [SECURITY.md](SECURITY.md).

## Licence

Le code de Bibliothèque Charly est distribué sous la [GNU Affero General Public License version 3 (AGPL-3.0-only)](LICENSE). Les polices conservent leurs licences OFL respectives. Les ressources tierces restent soumises à leurs licences propres ; leurs droits de redistribution doivent être vérifiés avant publication publique. Les utilisateurs interagissant à distance avec une version modifiée doivent pouvoir obtenir son code source correspondant conformément à la section 13.

## Développement

`npm ci` : installation reproductible des dépendances ; `npm test` : logique métier, authentification HTTP et XML ; `npm run check` : syntaxe ; `npm audit` : audit des dépendances. Les tests navigateur historiques sont conservés ; voir [tests](docs/TESTS.md). Historique : [CHANGELOG.md](CHANGELOG.md).

## v9.0 alpha 1
Voir [état et limites](docs/V9.md). Accès opérateur obligatoire au démarrage normal.
