# Architecture cible et cahier des charges

**Référence :** v9.0.0-alpha.1, commit de86d81 (inventaire terminal du 24/11/2026). **Cible :** v9.0.0-alpha.2. **Statut :** spécification de clôture documentaire, 24/11/2026 ; aucune implémentation ni validation dynamique Alpha 2.

## Décisions validées
- Connexion par avatar puis secret individuel ; mot de passe admin/adulte, PIN enfant à six chiffres minimum avec limitation persistante ; changement de compte avec réauthentification rapide.
- Un seul administrateur principal ; adolescents rôle enfant avec permissions configurables ; aucune promotion automatique à la majorité.
- Historiques, commentaires, statistiques et préférences privés même vis-à-vis de l’admin dans l’application ; partage volontaire et granulaire ; historique existant privé par défaut.
- Activités familiales partagées ; suggestions parentales et lectures guidées distinctes du carnet privé.
- Session maximale 8 h, inactivité 30 min ; classification vidéo tout public, 12+, 16+, 18+, non classifié (adultes uniquement pour ce dernier) ; export et Kindle configurables pour enfants.
- UUID permanent, clés historiques préservées ; nouvelles couvertures dans Charly, originaux Calibre intacts ; tests navigateur automatisés GitHub.

## Architecture recommandée
```mermaid
flowchart TD
 UI[Interface et charly-auth] --> G[Authentification / sessions]
 G --> P[Permissions et confidentialité]
 P --> B[Bibliothèque et lecture]
 P --> V[Vidéothèque]
 P --> F[Famille]
 B --> M[Accès médias et sécurité fichiers]
 V --> M
 B --> L[(library.sqlite)]
 F --> L
 V --> D[(videos.sqlite)]
 G --> L
```
Conserver Express, SQLite et modules métier. Pas de nouveau framework ni de streaming vidéo. Modules proposés : accounts.js (cycle de vie), auth-gate.js (sessions et contrôle réseau), permissions.js (rôles/actions), privacy.js (projections), media-access.js (visibilité), file-safety.js (confinement), migrations/v9-alpha2.js, public/charly-auth.js. Noms indicatifs, pas de fichiers de code livrés.

## Identité et sécurité
UUID aléatoire, nom affiché modifiable, clé historique non réutilisable. Un compte désactivé ne peut ni se connecter ni conserver une session. Admin unique protégé contre suppression/désactivation/rétrogradation ; contrainte d’unicité et invariant d’existence vérifiés transactionnellement. Récupération admin locale explicite, jamais via un mot de passe universel. Variables d’environnement seulement pour amorçage vierge/migration, pas pour réattribuer les rôles.

Recommandations d’implémentation : scrypt asynchrone salé par compte, comparaison constante, secrets jamais journalisés ; PIN chaîne de chiffres (zéros initiaux conservés), 5 échecs puis 60 s de blocage progressif plafonné, compteur persistant par compte et limite globale bornant la charge ; réinitialisation admin contrôlée et révocation. Paramètres précis à tester. Sessions en mémoire, jeton aléatoire opaque, cookie HttpOnly/SameSite Strict/Path=/, pas de stockage navigateur du jeton. Rotation à la connexion, expiration absolue et inactive côté serveur, révocation sur déconnexion, changement de secret, rôle, permissions ou désactivation. Redémarrage invalide toutes les sessions. Maintenir loopback et contrôles Host/Origin, aucun déploiement réseau public prévu. Pas de données sensibles en cache HTTP. Réponses génériques aux erreurs de connexion.

## Contrat des autorisations
Acteur exclusivement dérivé de la session ; un champ profile/target ne peut jamais déterminer l’acteur. Cible explicite seulement pour actions parentales/admin autorisées. Vérification avant requête sensible, avant agrégation/pagination et avant écriture ou accès fichier. Refus par défaut ; 401 sans session, 403 action interdite, 404 objet absent ou invisible. Voir matrice. Les permissions enfant ne permettent pas de devenir admin. Catégories et styles autorisés doivent être appliqués uniformément ; vide = aucun accès pour un enfant, absence de configuration = refus. Les valeurs inconnues nécessitent validation. Admin peut voir catalogue masqué mais pas carnet d’autrui.

## Confidentialité et famille
Partage par livre : statut lu, appréciation, commentaire, chacun indépendant et désactivé par défaut. Révocation immédiate dans toutes les projections, comparaisons, recommandations et compteurs ; aucune fuite par agrégat. Avis partagé reste filtré selon visibilité du destinataire. Notes de débat individuelles privées ; notes collectives explicitement identifiées. Suggestions et guidage parental ont leurs propres objets, ne modifient jamais les objectifs personnels. Le dashboard ne montre que les données partagées ou guidées explicitement. Pas de consultation administrative des données privées via API ; accès OS hors périmètre.

## Médias
Classification vidéo distincte du genre ; enfant limité par âge et permissions explicites (plafond 18+ interdit aux mineurs), non classifié interdit. Pour adultes, non classifié autorisé, masqué interdit hors admin. Filtrer titres, affiches, catégories, compteurs et résultats. Vérifier chaque export/Kindle, destination autorisée, chemins canoniques, liens symboliques et fichiers réguliers ; pas d’écrasement. Éviter courses entre validation et ouverture. Téléchargements distants HTTPS, hôtes approuvés, pas de redirection non contrôlée, délais, taille bornée et validation réelle d’image. Stockage des nouvelles couvertures dans le data dir ; fallback lecture seule Calibre. Aucun chemin absolu dans DTO lecteur.

## Interface
Avatar minimal avant connexion ; après connexion GET /api/auth/me (proposé), identité en mémoire. Retirer les fallbacks Admin et les sélecteurs non authentifiés. Centraliser fetch, gérer 401/403/404, recharger au changement de compte, synchroniser onglets et vérifier au retour arrière. Nettoyer données en mémoire sans effacer indistinctement localStorage ; migrer listes historiques sous contrôle du propriétaire. Préserver graphisme, navigation et préférences.

## Feuille de route
A2.1 comptes/migration ; A2.2 authentification ; A2.3 permissions ; A2.4 bibliothèque ; A2.5 vidéo ; A2.6 administration/famille ; A2.7 interface ; A2.8 validation ; A2.9 archive privée. Branche proposée feature/v9-alpha2 depuis develop, commits isolés, main et production intacts. Les états intermédiaires non sécurisés ne doivent pas être publiés. Les choix techniques non explicitement validés (noms, seuils de limitation, schéma exact) restent des recommandations.
