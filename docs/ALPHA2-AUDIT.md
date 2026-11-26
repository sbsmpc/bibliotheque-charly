# Audit de sécurité et de migration

**Référence :** v9.0.0-alpha.1, commit de86d81 (inventaire terminal du 24/11/2026). **Cible :** v9.0.0-alpha.2. **Statut :** spécification de clôture documentaire, 24/11/2026 ; aucune implémentation ni validation dynamique Alpha 2.

## Périmètre et preuves
Application locale Node.js 22 / Express / SQLite, bibliothèque et vidéothèque, interface navigateur, scripts et CI. Sources : inventaires terminal du 24 novembre (140517 famille, 140723 médias, 140830 export, 140948 schéma, 141407 tests, 141536 routes), archive source Bibliotheque_Charly_v9_alpha1.zip consultée en lecture seule. L’archive antérieure n’est pas une preuve cryptographique du commit final ; les routes concordent avec le dernier inventaire. Aucun accès aux bases réelles. Les risques sont des constats statiques, non des exploits démontrés.

## Registre des anomalies et corrections attendues
| ID | Gravité | Constat / preuve | Correction / validation |
|---|---|---|---|
| A01 | Critique | auth-gate.js:26–37 : session opérateur sans identité individuelle | Comptes, session liée à UUID ; AUTH, SES |
| A02 | Critique | server.js:509, admin-module.js:85, video-module.js:170 : autorisation fondée sur profil déclaré | Identité serveur exclusive ; PER |
| A03 | Critique | server.js:1432, video-module.js:155 : fallback administrateur ; validProfile vidéo | Refus par défaut ; PER |
| A04 | Critique | public/index.html:450, charly-reading.js:4, videos.html : identité locale et changement sans secret | charly-auth, rechargement ; UI |
| A05 | Haute | server.js:599 : profils et dates de naissance exposés | Annuaire minimal, détails propres/admin ; PRI |
| A06 | Haute | server.js:534–537, 600–615 : admin réattribué au démarrage, plusieurs admins possibles, âge 16 ans | Admin unique, rôle explicite ; MIG, PER |
| A07 | Haute | server.js:609–618 : renommage partiel, suppression conserve évaluations | Clé historique immuable, tombstone ; MIG |
| A08 | Haute | server.js:498–508 : catégories chargées mais non appliquées uniformément | Politique commune catalogue et médias ; LIB |
| F01 | Critique | reading-core.js:343–384 : profil/target déclarés, admin peut agir pour autrui | Carnet propriétaire uniquement ; PRI |
| F02 | Haute | reading-core.js:423, family-module.js:87–108 : commentaires et appréciations interprofils | Projection de partages explicites ; PRI |
| F03 | Haute | reading-intelligence.js:40–66,202 : objectifs, dates, comparaisons interprofils | Objectifs privés, guidage séparé ; PRI |
| F04 | Haute | family-module.js:117–162 : cible non-admin assimilée à enfant, dashboard détaillé | Cible enfant réelle, activités guidées seulement ; FAM |
| F05 | Haute | reading-intelligence.js:129 : recommandations croisées | Sources privées propres ou partagées ; PRI |
| M01 | Critique | video-module.js:111,155 : affiches directes, catalogue sans filtrage masqué | Visibilité avant réponse ; VID |
| M02 | Haute | video-module.js:154–164 : chemins et évaluations d’autrui, absence de classification | DTO minimaux, classification, notes propres ; VID |
| M03 | Critique | server.js:1853 : couverture sans contrôle de visibilité | Vérification avant lecture ; LIB |
| M04 | Critique | server.js:1598 : export restrictions partielles | Contrôle de chaque livre et permission ; MED |
| M05 | Haute | copyExportableFiles : copie sans confinement suffisant ni protection écrasement | Chemins réels, création exclusive ; MED |
| M06 | Haute | server.js:1332–1368 : inventaire Kindle non filtré, transfert à harmoniser | Inventaire filtré, contrôle par fichier ; MED |
| M07 | Haute | server.js:1043–1110 : téléchargements couverture et routes de modification | Admin, HTTPS, limites, stockage séparé ; MED |
| M08 | Haute | server.js:620,625,1195,2248 : métadonnées et agrégats potentiellement révélateurs | Filtrage ou admin ; LIB |
| M09 | Moyenne | video-module.js : téléchargements affiches à borner en mémoire | Limites flux, délai, validation image ; MED |
| D01 | Haute | public/charly-v8.js:636–650 : import listes locales multi-profils | Import propriétaire, confirmation, idempotence ; MIG |
| D02 | Haute | scripts/backup.sh : snapshots successifs sans arrêt garanti | Arrêt et manifeste commun ; BAK |
| T01 | Haute | tests/auth-http.test.js : serveur isolé ; workflow navigateur mock manuel | Intégration serveur réel et CI ; INT, UI |

## Points forts conservés
Écoute loopback, contrôle Host/Origin, cookie HttpOnly/SameSite Strict, scrypt salé, transactions SQLite, WAL, sauvegardes avec integrity_check, scan vidéo ignorant les liens symboliques, protections Kindle existantes, liste d’hôtes HTTPS pour affiches. Ces protections ne constituent pas une isolation contre un utilisateur ayant accès au système de fichiers.

## Clôture A2.0
Inventaires A2.0.0 à A2.0.9 documentés ; décisions fonctionnelles validées. La matrice recense les routes explicites, mais les middlewares, alias, chemins statiques, dépendances et schémas réels devront être contrôlés avant publication. Les risques ne sont pas corrigés à ce stade. Aucun test Alpha 2 exécuté. Les anciens tests navigateur ne sont pas validés pour v9. Voir les quatre documents associés pour les critères de sortie.
