# Tests

## Installation des dépendances

    npm ci

## Contrôles automatisés

    npm run check
    npm test
    bash scripts/smoke.sh
    npm audit --audit-level=low

## Suites disponibles

| Domaine | Contrôles |
|---|---:|
| Administration | 12 |
| Famille | 20 |
| Accueil | 9 |
| Migration intermédiaire | 10 |
| Suivi de lecture | 24 |
| Mot de passe | 1 |
| Authentification HTTP et configuration | 17 |
| Métadonnées XML | 6 |
| Total | 99 |

Validation locale du 24 novembre 2026 :
99 contrôles réussis, aucune vulnérabilité npm détectée.

Le compteur Node.js affiche 30 tests, certains fichiers
regroupant plusieurs contrôles métier.

## Isolation

Les tests HTTP utilisent un port dynamique, un dossier
temporaire et un mot de passe fictif.

Les tests XML utilisent des métadonnées fictives.

Le script smoke vérifie l'initialisation répétée des bases.

Ne jamais utiliser les données de production pour les tests.

## GitHub Actions

- CI : installation npm ci, syntaxe, tests et audit.
- Sécurité : audit périodique des dépendances.
- Installation : initialisation des bases sur Ubuntu.

## Tests navigateur

Les scripts Python Playwright historiques sont conservés.
Certains nécessitent un catalogue peuplé et des profils
fictifs Admin, LecteurA, LecteurB, JeuneA et JeuneB.

Ils peuvent modifier les données.

navigation.py utilise le serveur simulé
node tests/e2e/mock.js sur le port 8099.
Certaines attentes historiques doivent être révisées.

Les autres scripts utilisent BASE, ADMIN, READER
et parfois QUERY.

Installer Playwright dans un environnement virtuel Python :

    python3 -m pip install playwright
    python3 -m playwright install chromium

Le workflow navigateur reste manuel.
Ces tests ne sont pas encore validés pour la v9.

## Limites

Les tests HTTP vérifient le module d'authentification isolé.
Les tests XML vérifient le parseur isolé.
Les migrations et restaurations avec des catalogues réels
restent à valider avant la version stable.
