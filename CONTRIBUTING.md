# Contribuer à Bibliothèque Charly

Merci de votre intérêt ! Charly est une application familiale : chaque changement doit rester **simple à utiliser**, **local** (pas de dépendance à un service en ligne, pas de télémétrie) et **sans risque pour les données** des familles.

## Avant de commencer

- Pour un problème : ouvrez un ticket avec la version, le système, les étapes et, si possible, le diagnostic anonymisé (`./DIAGNOSTIC.sh`).
- Pour une évolution importante : ouvrez d'abord un ticket pour en discuter.
- Pour une vulnérabilité : **pas de ticket public**, voir [SECURITY.md](SECURITY.md).

## Préparer l'environnement

Node.js 22 et Linux (Fedora, Debian ou Ubuntu).

```
npm ci
npm run check       # syntaxe et contrôles statiques
npm test            # tests unitaires et HTTP (vrai serveur, données fictives)
npx playwright install chromium
npm install --no-save axe-core
npm run test:e2e    # parcours navigateur et audit d'accessibilité
```

Les données de test sont générées (`scripts/dev/generate-library.js`) : **n'utilisez jamais vos propres livres ni votre base personnelle** dans un test, un ticket ou une pull request.

## Proposer une modification

1. Créez une branche depuis `develop`.
2. Ajoutez des tests : un test qui échoue avant votre correction et réussit après.
3. Toute nouvelle route doit figurer dans `route-policy.json` ; le serveur refuse de démarrer sinon. Régénérez ensuite la matrice : `node scripts/dev/route-inventory.js --markdown > docs/ALPHA2-PERMISSIONS-MATRIX.md`.
4. Si vous ajoutez une dépendance : elle doit avoir une licence compatible avec l'AGPL-3.0-only. Régénérez `THIRD_PARTY_NOTICES.md` avec `node scripts/dev/notices.js`.
5. Si vous modifiez une base : ajoutez une étape de migration (`migrations/`). Elle doit être idempotente et testée sur une copie.
6. Ajoutez une ligne au [CHANGELOG](CHANGELOG.md).
7. Ouvrez une pull request vers `develop`, en décrivant le besoin, la solution et les tests. La CI doit passer.

## Style

- Interface et messages en français clair, compréhensibles par une famille non technicienne : dites ce qui s'est passé et quoi faire.
- Accessibilité : contrastes d'au moins 4,5:1, cibles d'au moins 24 px, tout faisable au clavier. L'audit automatique doit rester sans violation.
- Aucun script en ligne dans les pages (politique de sécurité du contenu).

## Licence des contributions

Les contributions sont proposées sous **AGPL-3.0-only**. N'envoyez que des éléments dont vous détenez les droits, ou dont la licence est compatible : code, images, polices, textes.

Les échanges suivent le [code de conduite](CODE_OF_CONDUCT.md).
