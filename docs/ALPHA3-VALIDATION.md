# Validation de l'Alpha 3 — v9.0.0-alpha.3

**Statut : critères de sortie satisfaits.** Point de contrôle local `v9.0.0-alpha.3` (tag local, non poussé). Aucune anomalie P0 ou P1 ouverte ; les limites restantes sont dans docs/KNOWN-ISSUES.md.

## Commit et exécutions

- Branche : `feature/v9-alpha3-beta-rc`, poussée avec l'accord du mainteneur. `main` n'a pas été modifiée et aucun tag n'a été poussé.
- Commit validé : `4ae7488` (« feat(2i): désinstallation sans perte, documentation Alpha 3, version 9.0.0-alpha.3 »).

| Workflow (run) | Environnement | Résultat |
|---|---|---|
| CI (45708291472) | ubuntu-latest, Node.js 22 | `npm ci` (0 vulnérabilité), `npm run check`, `npm test` avec `CHARLY_TEST_RESEAU=1` : **108 tests, 108 réussis, 0 échec, 0 ignoré** ; `npm audit --audit-level=low` réussi |
| Validation Alpha 2 (45708291470) | ubuntu-latest, Chrome for Testing (Playwright) | `npm test` : 108 tests, 106 réussis, 0 échec, 2 ignorés (tests réseau, non activés dans ce workflow) ; **navigateur : 2 tests, 2 réussis** ; audit réussi |
| Portabilité Linux (45708291583) | Conteneur **Fedora 41** (Node.js v22.21.1 des dépôts Fedora), compte non root | **108 tests, 108 réussis, 0 échec, 0 ignoré** ; 0 vulnérabilité |
| Portabilité Linux (45708291583) | Conteneur **Debian 12** (`node:22-bookworm`), compte non root | **108 tests, 108 réussis, 0 échec, 0 ignoré** ; 0 vulnérabilité |

Exécution locale (Linux 6.18, Node.js 22.23.5, root, sans accès npm) : 102 tests, 92 réussis, 3 ignorés et 7 suites non exécutables, faute des modules `express`, `better-sqlite3` et `fast-xml-parser`. Ces 7 suites réussissent toutes en CI.

## Critères de sortie (cahier des charges, Alpha 3)

| Critère | Preuve | Résultat |
|---|---|---|
| Une installation vierge fonctionne | `installer.test.js` (installation neuve, échec sans résidu) ; test réel en CI : paquet du commit, `npm ci`, installation, démarrage, **connexion HTTP de l'administrateur** | ✓ |
| Une migration depuis une version prise en charge fonctionne | `migrations.test.js` (7.22 → 2 → 3, idempotence, refus) ; **copie d'une base de production v7.22 : 620 lectures reprises sur 620, tables historiques identiques** | ✓ |
| Une mise à jour fonctionne | `update.test.js` (11 cas, dont coupure à chacune des 4 étapes de la bascule) ; `update-e2e.test.js` en CI : mise à jour réelle 8.4 → courante, migration, **démarrage du serveur mis à jour** | ✓ |
| Une sauvegarde est vérifiable | `backup.test.js` : manifeste SHA-256, détection de 5 types d'altération, cohérence des deux bases pendant des écritures concurrentes | ✓ |
| Une restauration fonctionne | `backup.test.js` : vers un dossier neuf, et sur l'installation avec l'ancien dossier conservé ; restauration automatique en cas d'échec de migration (`update.test.js`) | ✓ |
| Les données historiques sont préservées | Empreintes identiques des tables `ratings`, `charly_shelf`, `charly_profiles` et `books` avant et après migration (tests et copie réelle) ; aucune suppression nulle part (mise à jour, restauration, désinstallation) | ✓ |
| Les chemins complexes sont pris en charge | Tous les tests de l'Alpha 3 utilisent des chemins avec espaces, accents et apostrophes ; service systemd validé avec guillemets et `%` | ✓ |
| Les erreurs d'installation sont compréhensibles | Diagnostic : une solution par problème (`diagnostic.test.js`) ; chaque refus (configuration, migration, sauvegarde, mise à jour, installation) donne une cause et la marche à suivre ; docs/DEPANNAGE.md | ✓ |
| Les protections Alpha 2 restent effectives | alpha2-http, alpha2-objects, auth-http, route-policy et setup-http réussissent ; les nouvelles routes sont réservées à l'admin ; la barrière de démarrage est conditionnée à une migration vérifiée | ✓ |
| Les tests automatisés réussissent | Voir le tableau des exécutions | ✓ |
| La documentation correspond au comportement réel | Guides réécrits ou créés (INSTALLATION, CONFIGURATION, MIGRATION, SAUVEGARDE, MISE-A-JOUR, DEMARRAGE, DEPANNAGE, DESINSTALLATION, COMPATIBILITE, BASE_DE_DONNEES, TESTS, README) ; guides Alpha 2 marqués historiques ; chaque limite non vérifiée est signalée comme telle | ✓ |

## Lots

| Lot | Contenu | Tests |
|---|---|---|
| 2a | Configuration centralisée | config (8) |
| 2b | Diagnostic | diagnostic (7) |
| 2c | Migrations versionnées 7.22 → 9 | migrations (8), schema-detect (12) |
| 2d | Sauvegarde et restauration | backup (8) |
| 2e | Installateur guidé | installer (9, dont 1 réel) |
| 2f | Mise à jour sans effacement | update (11), update-e2e (1 réel) |
| 2g | Démarrage, arrêt propre, service | control (5), control-server (1) |
| 2h | Assistant de premier démarrage, diagnostic admin | setup (3), setup-http (1), e2e/setup (1) |
| 2i | Désinstallation, documentation, portabilité | uninstall (3), workflow Portabilité Linux |

Le détail des décisions se trouve dans docs/ALPHA3-IMPLEMENTATION.md.

## Anomalies découvertes et corrigées pendant l'Alpha 3

| ID | Prio | Anomalie | Découverte par |
|---|---|---|---|
| A3-01 | P1 | Interface de partage : un chargement tardif pouvait annuler une révocation de partage | Test Chromium (échec intermittent) |
| A3-02 | P2 | Fichier de service systemd invalide pour des chemins avec espaces ou apostrophes | `systemd-analyze verify` |
| A3-03 | P2 | Fenêtre « Mon année de lecture » ouverte par-dessus l'assistant, clics bloqués | Test Chromium |
| A3-04 | P2 | Serveur sans arrêt propre (base non refermée) | Revue du lot 2g |
| A3-05 | P3 | Le diagnostic aurait fait échouer l'extracteur de schéma (table d'essai temporaire) | Garde-fou du lot 1e |

## Non vérifié (limites assumées)

- Session de bureau réelle : activation du service, lanceur, ouverture du navigateur (K-01).
- Windows et macOS (K-02).
- Liseuse Kindle physique (K-03).
- Machines Fedora et Debian physiques : seulement des conteneurs.

## Commandes de publication (à exécuter par le mainteneur, après sa validation)

Le tag `v9.0.0-alpha.3` a été créé **localement** dans l'environnement de développement ; il n'est pas poussé. Pour publier ce point de contrôle depuis votre copie du dépôt :

```
git fetch origin feature/v9-alpha3-beta-rc
git tag -a v9.0.0-alpha.3 <commit validé> -m "Bibliothèque Charly v9.0.0-alpha.3"
git push origin v9.0.0-alpha.3
```

Aucune release GitHub n'est créée et rien n'est fusionné dans `main`. La fusion et la publication restent votre décision, après la Beta 1 et la RC 1.
