# Validation v9.0.0-beta.1

Point de contrôle local du 26 novembre 2026, branche `feature/v9-alpha3-beta-rc`. **Non publié** : aucune release, aucun tag distant, dépôt privé inchangé, pas de fusion dans `main`.

## Verdict

**Beta 1 validée.** Les dix lots (3a à 3j) sont testés. Aucune anomalie P0 ni P1 n'est ouverte : les deux P1 trouvées pendant la Beta 1 (3b.1, 3e.1) sont corrigées et couvertes par des tests. Restent 6 limites P2 et 10 P3, listées dans docs/KNOWN-ISSUES.md. Quatre d'entre elles demandent une vérification manuelle avant la RC 1.

## Objectifs de la Beta 1

| Objectif | Preuve | État |
|---|---|---|
| Aucune fonctionnalité v8.4 perdue | docs/BETA1-INVENTAIRE.md : 35 fonctionnalités, toutes rattachées à au moins un test (28 testées, 7 partielles, 0 non testée) ; navigation des trois rôles sans 403 ni erreur serveur | Atteint |
| Données réalistes et volumineuses | Générateur reproductible 1 000 à 50 000 livres, jeu complet par le vrai parcours (migrations, indexation, famille de 5 profils) | Atteint |
| Tests négatifs par domaine | Consolidation (3c), export et Kindle (3e), robustesse (3h) : droits, valeurs invalides, objets d'autrui, cas limites | Atteint |
| Requêtes Internet maîtrisées | Liste fermée d'hôtes, redirections revalidées, réseau local refusé, délais et tailles bornés, désactivation complète (`externalMetadata`) ; docs/SERVICES-EXTERNES.md | Atteint (services réels non contactés en test, K-14) |
| Accessibilité WCAG 2.2 AA | Audit axe sans violation, 3 rôles, 11 écrans, 3 ambiances, 3 largeurs ; pas de défilement horizontal à 320 px ; pas de focus hors de l'écran | Atteint pour l'automatique ; vérifications manuelles restantes (K-04) |
| Performances mesurées | docs/PERFORMANCES.md : moins de 0,15 s par écran et moins de 2 s d'indexation pour 7 000 livres ; accueil 4 à 5 fois plus rapide | Atteint (K-16, K-17 notées) |
| Robustesse | Erreurs internes sans fuite (référence au journal), base verrouillée, arrêt brutal, requêtes mal formées, `logLevel` | Atteint (disque plein non reproduit, K-18) |
| CI complète | 5 workflows sur chaque envoi, dont la construction, la vérification et l'installation réelle de l'archive | Atteint |

## Lots

| Lot | Contenu | Run CI de référence |
|---|---|---|
| 3a | Inventaire v8.4 → v9, navigation des rôles | 45710079532 |
| 3b | Données synthétiques, indexation réelle ; correctifs disque démonté (P1) et disparition massive | 45711831430 |
| 3c | Consolidation par domaine, restrictions vidéo (âge et permission) | 45713715479 |
| 3d | Requêtes externes (external-net.js) | 45760240430 |
| 3e | Export et Kindle avec liseuse simulée ; correctif racine atteinte par un lien, Fedora Silverblue (P1) | 45761896424 |
| 3f | Accessibilité et petits écrans (environ 45 constats → 0) | 45767393097 |
| 3g | Performances ; accueil, pagination des vidéos | 45769400693 (mesures) |
| 3h | Robustesse, erreurs, journal | 45771657779 |
| 3i | Archive de distribution en CI | 45774457221 |
| 3j | Gel, version 9.0.0-beta.1, ce rapport | voir ci-dessous |

Le détail de chaque lot est dans docs/BETA1-IMPLEMENTATION.md.

## Tests au point de contrôle

Les résultats du commit du point de contrôle sont relevés dans la section « Runs du point de contrôle » ci-dessous.

| Suite | Où | Contenu |
|---|---|---|
| Unitaires et HTTP (`npm test`) | CI Ubuntu | Vrai serveur, jeux synthétiques ; mise à jour et installation réelles |
| Portabilité | Fedora 41 et Debian 12, conteneurs non root | `npm test` complet ; les 2 tests d'archive sont sautés (outil `zip` absent des conteneurs) |
| Navigateur (`npm run test:e2e`) | Chromium | Connexion et navigation, assistant de premier démarrage, navigation des trois rôles, audit d'accessibilité |
| Archive | CI Ubuntu | Construction, vérification (SHA256SUMS, fichiers interdits, secrets évidents, droits d'exécution), installation réelle depuis l'archive, connexion de l'administrateur |
| Performances | CI Ubuntu, sur modification du code concerné | 1 000 à 50 000 livres |

## Corrections notables de la Beta 1

- **P1** — Disque démonté (point de montage vide) : tout le catalogue était masqué à la réindexation (3b.1).
- **P1** — Bibliothèque atteinte par un lien (`/home` → `/var/home`) : export, Kindle, couvertures personnalisées et ouverture des livres impossibles (3e.1).
- **P2** — Requêtes Internet sans hôte autorisé ni taille maximale, réglage `externalMetadata` sans effet (3d).
- **P2** — Contrastes insuffisants dans les trois ambiances ; menu fermé atteignable au clavier sur téléphone ; barre de session hors de l'écran (3f).
- **P2** — Accueil lent sur grand catalogue (une requête SQL par livre) ; vidéos coupées à 5 000 sans le signaler (3g).
- **P2** — Messages d'erreur internes renvoyés aux utilisateurs ; promesse rejetée pouvant arrêter le serveur (3h).
- **P2** — Noms de fichiers incompatibles avec la liseuse ; « déjà présent » compté comme erreur (3e).

## Vérifications manuelles à faire avant la RC 1

Elles ne peuvent pas être automatisées ici ; elles figurent dans KNOWN-ISSUES :

- **K-01** : service systemd, lanceur de bureau et ouverture du navigateur dans une vraie session de bureau (Fedora, Debian ou Ubuntu).
- **K-03** : transfert et inventaire avec une vraie liseuse Kindle.
- **K-04** : lecteur d'écran, parcours complet au clavier, texte agrandi à 200 %, écrans d'administration.
- **K-14** : couvertures, métadonnées et affiches avec une vraie connexion Internet, notamment la redirection Open Library.

## Hors périmètre de la Beta 1

- Windows et macOS (K-02) : statut expérimental.
- En-tête Content-Security-Policy (K-15) : à traiter dans l'audit de sécurité de la RC 1.

## Point de contrôle

- Version : `9.0.0-beta.1` (package.json, package-lock.json, README, CHANGELOG).
- Tag **local** `v9.0.0-beta.1`, non poussé.
- Branche de travail poussée : `feature/v9-alpha3-beta-rc` (seule autorisation donnée).

## Runs du point de contrôle (commit 29b563c)

| Workflow | Run | Résultat |
|---|---|---|
| CI : `npm test` | 45775166880 | 139 tests, 139 réussis |
| CI : archive | 45775166880 | archive vérifiée (135 fichiers, SHA-256 `f2acd26dc20bcb090ef5a3ad90b13c6234d14148eb450d038dbe38cb5a2162c5`) ; installation réelle depuis l'archive réussie |
| Portabilité Linux (Fedora 41, Debian 12) | 45775166905 | 137 réussis, 2 sautés (archive : `zip` absent), 0 échec, sur chaque distribution |
| Validation Alpha 2 (navigateur) | 45775167275 | `npm test` : 137 réussis, 2 sautés (installation et mise à jour réelles, réservées au workflow CI) ; navigateur : 4 sur 4 |

L'empreinte ci-dessus est celle de l'archive construite en CI pour ce commit ; l'archive n'est pas publiée.
