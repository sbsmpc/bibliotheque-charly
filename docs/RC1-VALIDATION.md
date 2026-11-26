# Validation v9.0.0-rc.1

Version candidate du 26 novembre 2026, commit `80c657a`, branche `feature/v9-alpha3-beta-rc`. **Non publiée** : aucune release, aucun tag distant, dépôt toujours privé, `main` intacte. La publication suit docs/RELEASE-CHECKLIST.md et reste à faire par le mainteneur.

## Verdict

**RC 1 prête à être publiée comme préversion.**

- Aucune anomalie P0 ni P1 n'est ouverte.
- L'audit de sécurité a trouvé 3 défauts : 1 P2 et 2 P3, tous corrigés.
- L'archive est reproductible, vérifiée, installée et mise à jour en CI à partir d'elle-même.

Avant la **9.0.0 finale**, il reste quatre vérifications manuelles (K-01, K-03, K-04, K-14).

## Archive candidate

| Élément | Valeur |
|---|---|
| Fichier | `Bibliotheque_Charly_v9.0.0-rc.1.zip`, avec `…zip.sha256` |
| Contenu | 133 fichiers, plus `SHA256SUMS` ; sans tests, CI, outils de développement ni rapports internes |
| SHA-256 (commit 80c657a) | `46a72e05ffc9a557a1c5ea188c552deb48086096b4bb8da05e3ca34ba6427cc0` |
| Reproductibilité | Empreinte identique en CI (run 45783541885) et sur une autre machine, quels que soient le masque de droits et le fuseau horaire |

L'empreinte change à chaque commit, y compris celui qui ajoute ce rapport. Au moment de publier, reconstruisez l'archive sur le commit retenu (RELEASE-CHECKLIST, étape 2).

## Les 23 étapes de validation

Colonne « Archive » : **oui** si l'étape est exécutée sur l'archive elle-même (décompressée, puis installée ou lancée) ; sinon, la même version est testée depuis le dépôt.

| # | Étape | Archive | Preuve | Résultat |
|---|---|---|---|---|
| 1 | Archive construite depuis Git, reproductible | oui | package (3 tests), CI archive | Réussi |
| 2 | Empreinte de l'archive vérifiable (`sha256sum -c`) | oui | package | Réussi |
| 3 | Intégrité de chaque fichier (`SHA256SUMS`) ; une altération ou un ajout est refusé | oui | package, `--verifier` en CI | Réussi |
| 4 | Aucun fichier interdit (base, réglages, clés) ni secret évident ; scripts exécutables | oui | package, RC1-SECURITY-AUDIT | Réussi |
| 5 | Licences compatibles AGPL-3.0-only, THIRD_PARTY_NOTICES à jour | oui (fichier inclus) | licences | Réussi |
| 6 | Installation réelle, non interactive | oui | installer (CI archive) | Réussi |
| 7 | Connexion de l'administrateur après installation | oui | installer (CI archive) | Réussi |
| 8 | Assistant de premier démarrage, création d'un compte familial | non | e2e/setup (Chromium) | Réussi |
| 9 | Mise à jour d'une installation aux données 7.22 vers la RC 1 | oui | update-e2e (CI archive) | Réussi |
| 10 | Démarrage de la nouvelle version sur les données migrées | oui | update-e2e (CI archive) | Réussi |
| 11 | Retour arrière et reprise après une mise à jour interrompue | non | update | Réussi |
| 12 | Sauvegarde cohérente, vérification, restauration sans écrasement | non | backup | Réussi |
| 13 | Restrictions des enfants : livres (catégories, styles) et vidéos (âge et permission) | non | consolidation, alpha2-objects | Réussi |
| 14 | Carnets privés, partage livre par livre, objets d'autrui refusés | non | alpha2-http, alpha2-objects | Réussi |
| 15 | Indexation Calibre réelle ; disque absent sans perte du catalogue | non | indexation | Réussi |
| 16 | Export et Kindle (liseuse simulée), sans écrasement | non | kindle, kindle-http | Réussi |
| 17 | Fonctionnement sans Internet (`externalMetadata=false`) | non | external-net, external-http | Réussi |
| 18 | En-têtes de sécurité ; aucune violation CSP en navigation | non | security-headers, robustness-http, 3 parcours Chromium | Réussi |
| 19 | Accessibilité automatique (WCAG 2.2 AA), petits écrans | non | e2e/accessibility | Réussi |
| 20 | Robustesse : erreurs sans fuite, base verrouillée, arrêt brutal | non | robustness, robustness-http | Réussi |
| 21 | Diagnostic anonymisé ; désinstallation qui conserve les données | non | diagnostic, setup-http, uninstall | Réussi |
| 22 | Démonstration isolée lancée depuis l'archive, sans toucher aux données réelles | oui | CI archive (`./DEMO.sh`), demo | Réussi |
| 23 | Portabilité : Fedora 41 et Debian 12, utilisateur non root | non | Portabilité Linux | Réussi |

## Runs de référence (commit 80c657a)

| Workflow | Run | Résultat |
|---|---|---|
| CI : `npm test` | 45783541885 | 147 tests, 147 réussis |
| CI : archive | 45783541885 | archive vérifiée ; installation, mise à jour et démonstration réussies depuis l'archive |
| Portabilité Linux | 45783541945 | Fedora 41 et Debian 12 : 145 réussis, 2 sautés (outil `zip` absent des conteneurs), 0 échec |
| Validation Alpha 2 | 45783541923 | `npm test` 145 réussis, 2 sautés (installation et mise à jour réelles, faites dans le workflow CI) ; navigateur 4/4 |

## Ce que la RC 1 a apporté

- **Sécurité** (docs/RC1-SECURITY-AUDIT.md) :
  - politique de sécurité du contenu et en-têtes ;
  - deux défauts d'entrée corrigés ;
  - historique Git examiné : aucun secret, aucune donnée réelle, aucune réécriture nécessaire.
- **Distribution** : licences et THIRD_PARTY_NOTICES, archive reproductible, validation depuis l'archive.
- **Documentation publique** : README, SECURITY, CONTRIBUTING, CODE_OF_CONDUCT, ROADMAP, modèles de tickets, notes de version, liste de publication.
- **Démonstration isolée** : `./DEMO.sh`.

## Avant la 9.0.0 finale

À faire à la main, puis à noter dans KNOWN-ISSUES :

- **K-01** : service et lanceur dans une vraie session de bureau.
- **K-03** : envoi et inventaire avec une vraie liseuse Kindle.
- **K-04** : lecteur d'écran, clavier, texte agrandi à 200 %.
- **K-14** : recherches Internet réelles (couvertures, affiches, métadonnées).

Il faut aussi examiner les demandes Dependabot en attente (better-sqlite3 13, express 5) : elles ne sont pas fusionnées dans la RC 1.
