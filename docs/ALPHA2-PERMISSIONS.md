# Matrice des autorisations HTTP

**Référence :** v9.0.0-alpha.1, commit de86d81 (inventaire terminal du 24/11/2026). **Cible :** v9.0.0-alpha.2. **Statut :** spécification de clôture documentaire, 24/11/2026 ; aucune implémentation ni validation dynamique Alpha 2.

## Portée
100 routes explicites recensées dans le dernier inventaire terminal et retrouvées à l’identique (méthode, chemin, fichier, ligne) dans l’archive source consultée. Répartition : admin-module.js : 4, auth-gate.js : 3, family-module.js : 9, home-module.js : 1, reading-core.js : 5, reading-intelligence.js : 11, server.js : 51, video-module.js : 16. Les middlewares et fichiers statiques sont traités séparément. Cette matrice est une **politique cible**, non une attestation de protection actuelle. Les décisions de détail non validées individuellement sont des recommandations.

## Légende
Public = uniquement connexion et ressources minimales ; Session = compte actif, tous rôles sous réserve de visibilité ; Propriétaire = session et données propres, y compris pour admin ; Admin = administrateur principal ; Admin guidage = administration de suggestions/activités guidées, jamais carnet privé ; Permission export/Kindle = admin/adulte autorisés par défaut, enfant sur autorisation explicite (inventaire Kindle distinct, adulte configurable). Tout accès non prévu est refusé. Cible enfant vérifiée par rôle et visibilité. Les routes historiques doivent appliquer la même politique ou être retirées avec test de non-contournement.

## Routes existantes
| Source Alpha 1 | Méthode | Route | Accès cible | Conditions |
|---|---|---|---|---|
| admin-module.js:84 | GET | `/api/admin/books` | Admin | Catalogue uniquement ; journal sans données privées |
| admin-module.js:126 | POST | `/api/admin/books/bulk` | Admin | Catalogue uniquement ; journal sans données privées |
| admin-module.js:186 | GET | `/api/admin/journal` | Admin | Catalogue uniquement ; journal sans données privées |
| admin-module.js:195 | POST | `/api/admin/undo` | Admin | Catalogue uniquement ; journal sans données privées |
| auth-gate.js:26 | GET | `/auth/login` | Public | GET formulaire minimal ; POST secret, limitation et contrôle Origin |
| auth-gate.js:27 | POST | `/auth/login` | Public | GET formulaire minimal ; POST secret, limitation et contrôle Origin |
| auth-gate.js:36 | POST | `/auth/logout` | Session | Révoquer session courante ; Origin |
| family-module.js:47 | GET | `/api/family/shelf` | Propriétaire | Carnet propre ; visibilité |
| family-module.js:58 | POST | `/api/family/shelf` | Propriétaire | Carnet propre ; visibilité |
| family-module.js:74 | POST | `/api/family/queue` | Propriétaire | File propre ; visibilité |
| family-module.js:87 | GET | `/api/family/tips` | Session | Partages autorisés et visibilité |
| family-module.js:108 | GET | `/api/family/history` | Admin guidage | Remplacer historique privé par projection guidée/partagée |
| family-module.js:117 | POST | `/api/family/picks` | Admin guidage | Cible enfant réelle ; suggestions seulement ; visibilité cible |
| family-module.js:133 | GET | `/api/family/picks` | Destinataire/admin guidage | Cible enfant réelle ; suggestions seulement ; visibilité cible |
| family-module.js:149 | GET | `/api/family/search` | Admin guidage | Cible enfant réelle ; catalogue autorisé à la cible |
| family-module.js:162 | GET | `/api/family/dashboard` | Admin guidage | Agrégats guidés ou explicitement partagés |
| home-module.js:23 | GET | `/api/home` | Session | Configuration minimale / accueil filtré et propre |
| reading-core.js:343 | GET | `/api/me/reading/:bookId` | Propriétaire | Lecture/écriture propre ; visibilité ; suppression propre sans fuite |
| reading-core.js:348 | POST | `/api/me/reading` | Propriétaire | Lecture/écriture propre ; visibilité ; suppression propre sans fuite |
| reading-core.js:363 | POST | `/api/me/reading/log` | Propriétaire | Lecture/écriture propre ; visibilité ; suppression propre sans fuite |
| reading-core.js:384 | GET | `/api/me/readings` | Propriétaire | Lecture/écriture propre ; visibilité ; suppression propre sans fuite |
| reading-core.js:423 | GET | `/api/books/:id/detail` | Session | Fiche visible ; carnet propre et partages filtrés |
| reading-intelligence.js:30 | GET | `/api/reading/search` | Session / admin guidage | Recherche propre ou cible enfant explicite pour guidage |
| reading-intelligence.js:40 | GET | `/api/reading/years` | Propriétaire | Objectifs privés ; guidage séparé (nouvelle route) |
| reading-intelligence.js:54 | POST | `/api/reading/years` | Propriétaire | Objectifs privés ; guidage séparé (nouvelle route) |
| reading-intelligence.js:66 | POST | `/api/reading/completion-date` | Propriétaire | Date/note propre ; objet visible |
| reading-intelligence.js:86 | GET | `/api/reading/debates` | Session | Activité collective ; visibilité ; notes individuelles privées |
| reading-intelligence.js:92 | POST | `/api/reading/debates/rating` | Propriétaire | Date/note propre ; objet visible |
| reading-intelligence.js:103 | POST | `/api/reading/debates` | Admin | Activité collective ; visibilité ; notes individuelles privées |
| reading-intelligence.js:112 | GET | `/api/reading/family-aloud` | Session | Activité collective ; visibilité ; notes individuelles privées |
| reading-intelligence.js:117 | POST | `/api/reading/family-aloud` | Admin | Activité collective ; visibilité ; notes individuelles privées |
| reading-intelligence.js:129 | GET | `/api/reading/recommendations` | Session | Données propres et partages consentis ; visibilité de tous les résultats |
| reading-intelligence.js:202 | GET | `/api/reading/compare` | Session | Données propres et partages consentis ; visibilité de tous les résultats |
| server.js:581 | GET | `/api/ui-preferences` | Propriétaire | Données propres ; visibilité si livre |
| server.js:587 | POST | `/api/ui-preferences` | Propriétaire | Données propres ; visibilité si livre |
| server.js:599 | GET | `/api/charly/profiles` | Session | Annuaire minimal ; détails admin ou propre ; admin unique |
| server.js:600 | POST | `/api/charly/profiles` | Admin | Annuaire minimal ; détails admin ou propre ; admin unique |
| server.js:615 | DELETE | `/api/charly/profiles/:name` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:620 | GET | `/api/charly/authors` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:621 | POST | `/api/charly/authors` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:625 | GET | `/api/charly/series-audit` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:626 | POST | `/api/charly/series-audit/volume` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:635 | POST | `/api/charly/series-audit/expected` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:641 | GET | `/api/charly/author-unification` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:647 | POST | `/api/charly/author-unification` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:668 | GET | `/api/charly/sync-status` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:672 | GET | `/api/config` | Session | Configuration minimale / accueil filtré et propre |
| server.js:677 | POST | `/api/scan` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:688 | GET | `/api/admin/categories` | Admin | Catalogue uniquement ; journal sans données privées |
| server.js:704 | POST | `/api/admin/categories` | Admin | Catalogue uniquement ; journal sans données privées |
| server.js:718 | PATCH | `/api/admin/categories` | Admin | Catalogue uniquement ; journal sans données privées |
| server.js:738 | GET | `/api/admin/category-items` | Admin | Catalogue uniquement ; journal sans données privées |
| server.js:762 | POST | `/api/admin/category-assign` | Admin | Catalogue uniquement ; journal sans données privées |
| server.js:786 | POST | `/api/admin/book-series-style` | Admin | Catalogue uniquement ; journal sans données privées |
| server.js:818 | POST | `/api/admin/book-author-style` | Admin | Catalogue uniquement ; journal sans données privées |
| server.js:1043 | GET | `/api/books/:id/cover-search` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:1056 | POST | `/api/books/:id/cover-auto` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:1075 | GET | `/api/charly/missing-covers` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:1082 | POST | `/api/admin/covers-auto` | Admin | Catalogue uniquement ; journal sans données privées |
| server.js:1110 | POST | `/api/upload-cover` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:1195 | GET | `/api/books/:id/summary` | Session | Visibilité avant résultat, compteurs et pagination ; média confiné |
| server.js:1236 | GET | `/api/admin/quality/missing-summaries` | Admin | Catalogue uniquement ; journal sans données privées |
| server.js:1254 | GET | `/api/admin/quality/series-titles` | Admin | Catalogue uniquement ; journal sans données privées |
| server.js:1260 | POST | `/api/admin/quality/series-titles/apply` | Admin | Catalogue uniquement ; journal sans données privées |
| server.js:1332 | GET | `/api/kindle/books` | Permission Kindle | Inventaire filtré ; statut minimal ; transfert visible et confiné |
| server.js:1360 | GET | `/api/kindle/status` | Permission Kindle | Inventaire filtré ; statut minimal ; transfert visible et confiné |
| server.js:1368 | POST | `/api/kindle/send` | Permission Kindle | Inventaire filtré ; statut minimal ; transfert visible et confiné |
| server.js:1405 | GET | `/api/discovery` | Session | Visibilité avant résultat, compteurs et pagination ; média confiné |
| server.js:1432 | GET | `/api/books` | Session | Visibilité avant résultat, compteurs et pagination ; média confiné |
| server.js:1598 | POST | `/api/export` | Permission export | Vérifier tous les livres avant copie ; confinement |
| server.js:1652 | GET | `/api/profile-settings` | Propriétaire | Données propres ; visibilité si livre |
| server.js:1678 | POST | `/api/profile-settings` | Propriétaire | Données propres ; visibilité si livre |
| server.js:1711 | GET | `/api/books/:id/recommendations` | Session | Visibilité avant résultat, compteurs et pagination ; média confiné |
| server.js:1794 | GET | `/api/series/:series/books` | Session | Visibilité avant résultat, compteurs et pagination ; média confiné |
| server.js:1853 | GET | `/cover/:id` | Session | Visibilité avant résultat, compteurs et pagination ; média confiné |
| server.js:1869 | POST | `/api/rating` | Propriétaire | Données propres ; visibilité si livre |
| server.js:1893 | POST | `/api/book` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:1914 | POST | `/api/book/:id/cover-auto` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:1933 | PATCH | `/api/books/:id` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:1982 | PATCH | `/api/series` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:2052 | POST | `/api/books/:id/hide` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:2205 | GET | `/api/admin/books-metadata-verify` | Admin | Catalogue uniquement ; journal sans données privées |
| server.js:2248 | GET | `/api/books/:id/metadata-verify` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| server.js:2257 | POST | `/api/books/:id/metadata-apply` | Admin | Gestion catalogue/profils ; contrôle objet et données minimales |
| video-module.js:26 | POST | `/api/videos/visibility` | Admin | Gestion catalogue/affiches ; chemins et téléchargements contrôlés |
| video-module.js:34 | GET | `/api/videos/categories` | Session | Catégories issues du catalogue visible |
| video-module.js:35 | POST | `/api/videos/categories` | Admin | Gestion catalogue/affiches ; chemins et téléchargements contrôlés |
| video-module.js:48 | POST | `/api/videos/collection-edit` | Admin | Gestion catalogue/affiches ; chemins et téléchargements contrôlés |
| video-module.js:111 | GET | `/api/videos/poster/:id` | Session | Visibilité vidéo et DTO minimal ; affiche confinée |
| video-module.js:112 | GET | `/api/videos/posters/config` | Admin | Gestion catalogue/affiches ; chemins et téléchargements contrôlés |
| video-module.js:115 | POST | `/api/videos/posters/preview` | Admin | Gestion catalogue/affiches ; chemins et téléchargements contrôlés |
| video-module.js:133 | POST | `/api/videos/posters/fetch` | Admin | Gestion catalogue/affiches ; chemins et téléchargements contrôlés |
| video-module.js:154 | GET | `/api/videos/config` | Session | État minimal ; chemin admin seulement |
| video-module.js:155 | GET | `/api/videos` | Session | Visibilité vidéo et DTO minimal ; affiche confinée |
| video-module.js:164 | POST | `/api/videos/rating` | Propriétaire | Évaluation propre ; vidéo visible |
| video-module.js:170 | POST | `/api/videos/edit` | Admin | Gestion catalogue/affiches ; chemins et téléchargements contrôlés |
| video-module.js:185 | GET | `/api/videos/posters/search/:id` | Admin | Gestion catalogue/affiches ; chemins et téléchargements contrôlés |
| video-module.js:193 | POST | `/api/videos/posters/assign` | Admin | Gestion catalogue/affiches ; chemins et téléchargements contrôlés |
| video-module.js:198 | POST | `/api/videos/bulk-edit` | Admin | Gestion catalogue/affiches ; chemins et téléchargements contrôlés |
| video-module.js:210 | POST | `/api/videos/scan` | Admin | Gestion catalogue/affiches ; chemins et téléchargements contrôlés |

## Nouvelles routes proposées (contrat à stabiliser)
| Méthode et route | Accès | Conditions |
|---|---|---|
| GET /api/auth/me | Session | Identité propre, rôle, permissions effectives |
| GET /auth/avatars | Public | Identifiant opaque et avatar/nom affiché minimal ; aucun secret, date ou permission |
| POST /api/auth/change-secret | Propriétaire | Secret courant, révocation des autres sessions |
| POST /api/admin/accounts | Admin | Création sans réutilisation de clé historique |
| PATCH /api/admin/accounts/:id | Admin | Admin unique, révocation des sessions affectées |
| POST /api/admin/accounts/:id/reset-secret | Admin | Réinitialisation contrôlée, secret jamais retourné |
| GET /api/me/shares | Propriétaire | Partages propres |
| PUT /api/me/shares/:bookId | Propriétaire | Consentement granulaire, visibilité |
| POST /api/family/guided | Admin guidage | Cible enfant, objet séparé du plan privé |
| POST /api/me/import-legacy-list | Propriétaire | Liste propre, validation, idempotence |

## Contrôles transversaux
- Middleware Host/Origin avant authentification ; statiques protégés sauf ressources de connexion explicitement listées ; HEAD suit GET, OPTIONS sans données, méthodes inconnues refusées.
- Refuser les acteurs falsifiés dans query/body/params ; ne jamais retomber sur Admin. Les cibles autorisées sont distinctes de l’acteur.
- Filtrer avant compteurs, agrégats, pagination, suggestions et sérialisation. 401 sans session, 403 action interdite, 404 objet invisible/inexistant. Aucun détail privé dans erreurs ou logs.
- Revalider la visibilité pour chaque objet d’une opération groupée ; refuser l’ensemble avant effet si un objet est interdit. Export et Kindle : vérifier également destination et chemins.
- À l’implémentation, comparer automatiquement les routes enregistrées par Express à la matrice ; vérifier les alias, routes dynamiques, ressources statiques et méthodes implicites. Toute nouvelle route exige une règle et un test négatif.

## Évolution v9.0.0-rc.3 : suivi de la famille

Décision de la famille (28/11/2026) : l'administrateur voit **ce que lisent les comptes enfants** — statut (envie, en cours, lu) et dates — dans Gestion › Famille › Suivi de la famille (`GET /api/admin/family-overview`, admin). Les appréciations, notes et commentaires d'un enfant restent privés, sauf partage explicite par l'enfant (`charly_reading_shares`). Les comptes adultes ne sont jamais concernés. L'enfant en est informé dans « Mes lectures ». Les autres routes familiales (`/api/family/dashboard`, `/api/family/history`) gardent leur règle « partagé seulement ».

## Évolution 9.2 : aide lisible sans connexion

L'aide (`/aide`, `help.js`) est servie **avant la session**, comme l'écran de connexion : il faut pouvoir la lire quand on n'arrive justement pas à se connecter. Elle ne contient que la documentation livrée avec Charly (pages Markdown du dossier `docs/` et `SECURITY.md`), rendue en HTML échappé. Elle n'ouvre aucune base, ne lit aucun compte ni paramètre de requête, et n'accepte que GET. Le contrôle de l'hôte et de l'origine, et les en-têtes de sécurité (CSP sans script en ligne), s'appliquent comme partout. Les images ne sont servies que depuis `docs/images`, avec un nom de fichier simple. Un test fige cette liste de routes publiques (tests/route-policy.test.js).

## Évolution 9.2 : arrêt propre demandé localement

`POST /auth/arret` (avant la session) arrête Charly proprement, comme un signal SIGTERM. Il sert sous Windows, où un programme ne peut pas envoyer de signal d'arrêt à un autre. La requête doit porter le code d'arrêt tiré au hasard à chaque démarrage (32 octets) et écrit dans `charly.json`, dans le dossier cache du compte qui a lancé Charly (fichier lisible par ce seul compte). Comparaison en temps constant ; contrôle de l'hôte et de l'origine comme partout ; aucun autre effet. Testé : sans code, mauvais code, sans origine ou autre origine → 403.
