# Plan de validation et critères de publication

**Référence :** v9.0.0-alpha.1, commit de86d81 (inventaire terminal du 24/11/2026). **Cible :** v9.0.0-alpha.2. **Statut :** spécification de clôture documentaire, 24/11/2026 ; aucune implémentation ni validation dynamique Alpha 2.

## Référence Alpha 1
99 contrôles métier documentés (24 lecture, 20 famille, 17 HTTP, 12 admin, 10 interlude, 9 accueil, 6 XML, 1 secret). Tests navigateur historiques non validés pour v9 ; workflow manuel utilisant mock.js. Ces résultats historiques ne valent pas validation Alpha 2. Adapter les assertions qui contredisent les nouvelles règles, sans supprimer les tests de conservation métier.

## Environnement
Node 22, npm ci, SQLite temporaire, port loopback dynamique, répertoires Calibre/vidéo/export/Kindle fictifs. Comptes admin unique, deux adultes, enfant, adolescent, compte désactivé ; livres autorisés/interdits/masqués, vidéos toutes classifications, orphelins, doublons de noms, listes locales, activités et notes privées/partagées. Aucun accès aux données de production, aucune dépendance à un service externe réel : simuler les téléchargements. Tests HTTP sur le vrai serveur et navigateur Chromium Playwright. Horloge injectable pour expiration et limitation ; nettoyage des processus et répertoires.

## Matrice de tests bloquants
| ID | Scénario | Attendu |
|---|---|---|
| AUTH-01 | Avatar puis secret correct/incorrect, PIN avec zéro initial | Connexion individuelle, erreurs génériques, aucun secret exposé |
| AUTH-02 | PIN court, tentatives répétées, redémarrage | Refus PIN court ; limitation persistante, charge bornée |
| AUTH-03 | Compte désactivé, reset secret, récupération admin | Refus, révocation, récupération locale sans bypass |
| SES-01 | Session absente, falsifiée, expirée 8 h ou 30 min inactive | 401 API, retour connexion UI |
| SES-02 | Logout, changement de compte, redémarrage, rôle/permission modifié | Ancien jeton inutilisable |
| SES-03 | Host/Origin incorrects, POST sans Origin | Refus ; cookie HttpOnly/SameSite, no-store |
| PER-01 | Enfant envoie profile Admin dans query/body/params | Aucun privilège ; aucun effet en base |
| PER-02 | Admin supplémentaire, suppression/désactivation admin principal | Refus, invariant admin unique |
| PER-03 | Adolescent atteint majorité | Aucun changement automatique |
| PER-04 | Chaque route de la matrice, chaque rôle, objet interdit | Refus par défaut ; 401/403/404 cohérents |
| PRI-01 | Adulte/admin lit ou modifie carnet d’autrui | Refus, aucune donnée privée ni effet |
| PRI-02 | Partage statut/note/commentaire indépendants, révocation | Seuls champs consentis visibles, retrait immédiat |
| PRI-03 | Recommandations, comparaisons, compteurs | Aucune fuite par données non partagées |
| FAM-01 | Suggestions à enfant autorisé et cible adulte | Autorisé pour enfant, refus cible adulte |
| FAM-02 | Débats, lectures collectives, guidage | Activités conservées, notes propres privées, objectif privé intact |
| LIB-01 | Catalogue, séries, auteurs, recherche, résumé, accueil | Filtrage avant pagination et compteurs |
| LIB-02 | Couverture directe d’un livre interdit/masqué | 404 ; aucune lecture fichier |
| VID-01 | Chaque classification, non classifié, masqué | Politique âge/rôle/permission respectée |
| VID-02 | Affiche directe, catégories, compteurs, rating autre profil | Refus ou projection filtrée, pas de chemins locaux |
| MED-01 | Export groupé contenant un livre interdit | Refus avant copie ; aucun effet partiel lié à autorisation |
| MED-02 | Traversée de chemin, lien symbolique, collision destination | Refus hors racine ; aucun écrasement |
| MED-03 | Kindle débranché, espace insuffisant, fichier non autorisé | Erreur maîtrisée ; inventaire filtré, aucun transfert interdit |
| MED-04 | URL image hors liste, redirection, taille excessive, délai, faux MIME | Refus borné ; originaux Calibre intacts |
| MIG-01 | Base Alpha 1 peuplée puis migration | Lignes historiques et empreintes conservées, partages privés |
| MIG-02 | Réexécution, panne entre bases, schéma inattendu | Pas de doublon, démarrage bloqué si incomplet |
| MIG-03 | Renommage, suppression et prénom réutilisé, orphelins | Identité stable, aucun héritage |
| MIG-04 | Import listes locales propre/autrui, interruption | Propriétaire uniquement, idempotence, suppression après confirmation |
| BAK-01 | Sauvegarde coordonnée, manifeste altéré | Vérification réussie ou refus de restauration |
| BAK-02 | Restauration sur répertoire neuf | Deux bases cohérentes, login et données préservés |
| UI-01 | Connexion avatar/PIN, navigation livres/vidéos | Identité unique et droits cohérents |
| UI-02 | Deux onglets, retour arrière, session expirée | Aucune donnée de l’ancien compte affichée après revalidation |
| UI-03 | Parcours historiques, filtres, fiches, préférences | Fonctionnalités préservées selon nouvelles règles |
| INT-01 | Route inconnue, alias, HEAD, statiques, API directe | Pas de contournement ; couverture de la matrice |

## Suites proposées
accounts, credentials, sessions, permissions, privacy, media-access, file-safety, videos, migration-alpha2, backup-restore, integration-http (tests/*.test.js). Fixtures synthétiques Alpha 1 ; e2e login_v9, permissions_v9, privacy_v9. Relier chaque route à un test positif et négatif et chaque anomalie d’audit à au moins un test. Vérifier absence d’effet en base, sur disque et dans les réponses, pas uniquement le statut HTTP.

## CI et critères de sortie
Sur pull request Alpha 2 : npm ci, npm run check, npm test, intégration serveur réel, smoke vierge, migration et restauration, Chromium, npm audit --audit-level=low. Conserver workflow historique distinct. Les suites de sécurité et migration doivent toutes réussir, aucun échec ignoré ni vulnérabilité connue non traitée sans décision documentée. Vérifier matrice complète des routes enregistrées, absence de secrets dans archive, SHA256, version et commit. Archive privée uniquement après réussite, revue et accord ; aucune mise en production automatique. Les seuils de performance et le détail des fixtures restent à fixer après mesures. Aucun test nouveau exécuté lors de cette clôture documentaire.
