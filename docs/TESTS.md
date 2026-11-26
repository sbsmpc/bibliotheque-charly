# Tests

## Lancer les tests

```
npm ci
npm run check            # syntaxe JavaScript et shell
npm test                 # suite principale
npm run test:e2e         # parcours navigateur (Chromium, Playwright)
npm audit --audit-level=low
```

Les tests utilisent uniquement des données fictives et des dossiers temporaires, avec des chemins contenant espaces, accents et apostrophes. Ils ne dépendent d'aucune donnée personnelle.

Pour activer les tests d'installation et de mise à jour **réelles**, qui téléchargent les dépendances avec `npm ci` : `CHARLY_TEST_RESEAU=1 npm test`. La CI les active.

## Suites

| Domaine | Fichiers |
|---|---|
| Métier historique (catalogue, lectures, famille, accueil, administration) | admin, family, home, interlude, reading, xml |
| Authentification et sessions | auth, auth-http |
| Permissions et confidentialité | route-policy (statique), alpha2-http, alpha2-objects, setup-http |
| Migrations et schémas | a21, schema-detect, migrations |
| Configuration et diagnostic | config, diagnostic, setup |
| Sauvegarde et restauration | backup |
| Installation, mise à jour, désinstallation | installer, update, update-e2e, uninstall |
| Démarrage | control, control-server |
| Fichiers et médias | file-safety |
| Navigateur | e2e/alpha2, e2e/setup, e2e/navigation-roles, e2e/accessibility (axe-core, installé à part : `npm install --no-save axe-core`) |

## Intégration continue (GitHub Actions)

| Workflow | Contenu |
|---|---|
| CI | `npm ci`, check, suite complète avec tests réels, audit |
| Validation Alpha 2 | idem, plus Chromium (2 parcours) et audit |
| Portabilité Linux | suite complète dans des conteneurs Fedora 41 et Debian 12, compte non root |
| Installation vierge | test de fumée (`scripts/smoke.sh`) |

Les résultats de chaque phase sont consignés, avec les numéros d'exécution, dans docs/ALPHA2-VALIDATION.md et docs/ALPHA3-VALIDATION.md.

## Règles

- Un test qui échoue n'est jamais supprimé pour obtenir une CI verte. Si une spécification validée remplace un ancien comportement, l'ancien test est remplacé par un test du nouveau comportement.
- Toute nouvelle route doit figurer dans `route-policy.json`, sinon le test statique échoue. Tout nouveau middleware doit être ajouté à la liste revue.
- Tout changement de schéma doit créer un nouveau niveau dans `migrations/schema-signatures.json`.
