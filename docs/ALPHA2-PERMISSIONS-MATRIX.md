# Matrice des permissions HTTP — inventaire généré

> Généré par `node scripts/dev/route-inventory.js --markdown`. Ne pas modifier à la main.
> Ce document recense ce que le code déclare ; il ne prouve pas à lui seul que chaque contrôle est correct.

## Règles de la politique (permissions.js)

| Règle | Signification | Nombre de routes |
|---|---|---|
| admin | Session valide et rôle `admin`, sinon 403 | 59 |
| session | Session valide ; acteur imposé par le serveur (`profile`/`target` étrangers → 403). Le contrôle de l'objet est fait par le gestionnaire de la route | 43 |
| export | Session ; permission `export` (défaut : refusé aux enfants) | 1 |
| kindle | Session ; permission `kindle` (défaut : refusé aux enfants) | 2 |
| kindle_inventory | Session ; permission `kindle_inventory` (défaut : refusé aux enfants) | 1 |

Sans session : 401 pour `/api/*`, `/cover/*` et toute méthode autre que GET ; redirection vers `/auth/login` sinon.

## Routes soumises à la politique (106)

« Test » indique si le chemin est cité dans un test : 0 route(s) non admin jamais citée(s) ; 33 route(s) admin vérifiée(s) uniquement par la boucle « enfant → 403 » de alpha2-http.test.js ; la vérification objet par objet est suivie dans docs/ALPHA2-VALIDATION.md.

| Méthode | Route | Règle | Objet | Test | Source |
|---|---|---|---|---|---|
| GET | `/api/auth/me` | session | compte | cité | account-routes.js:9 |
| POST | `/api/auth/change-secret` | session | compte | cité | account-routes.js:17 |
| GET | `/api/charly/profiles` | session | compte | cité | account-routes.js:18 |
| POST | `/api/charly/profiles` | admin | compte | cité | account-routes.js:35 |
| POST | `/api/admin/accounts` | admin | compte | cité | account-routes.js:36 |
| DELETE | `/api/charly/profiles/:name` | admin | compte | cité | account-routes.js:37 |
| PATCH | `/api/admin/accounts/:id` | admin | compte | cité | account-routes.js:45 |
| POST | `/api/admin/accounts/:id/reset-secret` | admin | compte | cité | account-routes.js:76 |
| GET | `/api/admin/books` | admin | catalogue | cité | admin-module.js:84 |
| POST | `/api/admin/books/bulk` | admin | catalogue | cité | admin-module.js:126 |
| GET | `/api/admin/journal` | admin | catalogue | cité | admin-module.js:186 |
| POST | `/api/admin/undo` | admin | catalogue | cité | admin-module.js:195 |
| GET | `/api/family/shelf` | session | activité familiale | cité | family-module.js:47 |
| POST | `/api/family/shelf` | session | activité familiale | cité | family-module.js:58 |
| POST | `/api/family/queue` | session | activité familiale | cité | family-module.js:74 |
| GET | `/api/family/tips` | session | activité familiale | cité | family-module.js:87 |
| GET | `/api/family/history` | admin | activité familiale | cité | family-module.js:120 |
| POST | `/api/family/picks` | admin | activité familiale | cité | family-module.js:129 |
| GET | `/api/family/picks` | session | activité familiale | cité | family-module.js:145 |
| GET | `/api/family/search` | admin | activité familiale | cité | family-module.js:160 |
| GET | `/api/family/dashboard` | admin | activité familiale | cité | family-module.js:173 |
| GET | `/api/home` | session | autre | cité | home-module.js:23 |
| GET | `/api/me/shares` | session | carnet personnel | cité | privacy.js:19 |
| PUT | `/api/me/shares/:bookId` | session | carnet personnel | cité | privacy.js:22 |
| POST | `/api/me/import-legacy-list` | session | carnet personnel | cité | privacy.js:30 |
| POST | `/api/family/guided` | admin | activité familiale | cité | privacy.js:39 |
| GET | `/api/me/reading/:bookId` | session | carnet personnel | cité | reading-core.js:345 |
| POST | `/api/me/reading` | session | carnet personnel | cité | reading-core.js:352 |
| POST | `/api/me/reading/log` | session | carnet personnel | cité | reading-core.js:367 |
| GET | `/api/me/readings` | session | carnet personnel | cité | reading-core.js:388 |
| GET | `/api/books/:id/detail` | session | livre | cité | reading-core.js:427 |
| GET | `/api/reading/search` | session | carnet personnel | cité | reading-intelligence.js:30 |
| GET | `/api/reading/years` | session | carnet personnel | cité | reading-intelligence.js:40 |
| POST | `/api/reading/years` | session | carnet personnel | cité | reading-intelligence.js:54 |
| POST | `/api/reading/completion-date` | session | carnet personnel | cité | reading-intelligence.js:66 |
| GET | `/api/reading/debates` | session | carnet personnel | cité | reading-intelligence.js:86 |
| POST | `/api/reading/debates/rating` | session | carnet personnel | cité | reading-intelligence.js:92 |
| POST | `/api/reading/debates` | admin | carnet personnel | cité | reading-intelligence.js:103 |
| GET | `/api/reading/family-aloud` | session | carnet personnel | cité | reading-intelligence.js:112 |
| POST | `/api/reading/family-aloud` | admin | carnet personnel | cité | reading-intelligence.js:117 |
| GET | `/api/reading/recommendations` | session | carnet personnel | cité | reading-intelligence.js:129 |
| GET | `/api/reading/compare` | session | carnet personnel | cité | reading-intelligence.js:197 |
| GET | `/api/ui-preferences` | session | autre | cité | server.js:587 |
| POST | `/api/ui-preferences` | session | autre | cité | server.js:593 |
| GET | `/api/charly/authors` | admin | catalogue | rôle seul (boucle) | server.js:609 |
| POST | `/api/charly/authors` | admin | catalogue | rôle seul (boucle) | server.js:610 |
| GET | `/api/charly/series-audit` | admin | catalogue | rôle seul (boucle) | server.js:614 |
| POST | `/api/charly/series-audit/volume` | admin | catalogue | rôle seul (boucle) | server.js:615 |
| POST | `/api/charly/series-audit/expected` | admin | catalogue | rôle seul (boucle) | server.js:624 |
| GET | `/api/charly/author-unification` | admin | catalogue | rôle seul (boucle) | server.js:630 |
| POST | `/api/charly/author-unification` | admin | catalogue | rôle seul (boucle) | server.js:636 |
| GET | `/api/charly/sync-status` | admin | catalogue | rôle seul (boucle) | server.js:657 |
| GET | `/api/config` | session | autre | cité | server.js:661 |
| POST | `/api/scan` | admin | autre | rôle seul (boucle) | server.js:672 |
| GET | `/api/admin/categories` | admin | catalogue | rôle seul (boucle) | server.js:683 |
| POST | `/api/admin/categories` | admin | catalogue | rôle seul (boucle) | server.js:699 |
| PATCH | `/api/admin/categories` | admin | catalogue | rôle seul (boucle) | server.js:713 |
| GET | `/api/admin/category-items` | admin | catalogue | rôle seul (boucle) | server.js:733 |
| POST | `/api/admin/category-assign` | admin | catalogue | rôle seul (boucle) | server.js:757 |
| POST | `/api/admin/book-series-style` | admin | catalogue | rôle seul (boucle) | server.js:781 |
| POST | `/api/admin/book-author-style` | admin | catalogue | rôle seul (boucle) | server.js:813 |
| GET | `/api/books/:id/cover-search` | admin | couverture | cité | server.js:1033 |
| POST | `/api/books/:id/cover-auto` | admin | couverture | cité | server.js:1046 |
| GET | `/api/charly/missing-covers` | admin | couverture | rôle seul (boucle) | server.js:1065 |
| POST | `/api/admin/covers-auto` | admin | couverture | rôle seul (boucle) | server.js:1072 |
| POST | `/api/upload-cover` | admin | couverture | rôle seul (boucle) | server.js:1100 |
| GET | `/api/books/:id/summary` | session | livre | cité | server.js:1187 |
| GET | `/api/admin/quality/missing-summaries` | admin | catalogue | rôle seul (boucle) | server.js:1230 |
| GET | `/api/admin/quality/series-titles` | admin | catalogue | rôle seul (boucle) | server.js:1248 |
| POST | `/api/admin/quality/series-titles/apply` | admin | catalogue | rôle seul (boucle) | server.js:1254 |
| GET | `/api/kindle/books` | kindle_inventory | Kindle | cité | server.js:1318 |
| GET | `/api/kindle/status` | kindle | Kindle | cité | server.js:1346 |
| POST | `/api/kindle/send` | kindle | Kindle | cité | server.js:1354 |
| GET | `/api/discovery` | session | couverture | cité | server.js:1382 |
| GET | `/api/books` | session | livre | cité | server.js:1403 |
| POST | `/api/export` | export | export | cité | server.js:1556 |
| GET | `/api/profile-settings` | session | autre | cité | server.js:1589 |
| POST | `/api/profile-settings` | session | autre | cité | server.js:1596 |
| GET | `/api/books/:id/recommendations` | session | livre | cité | server.js:1625 |
| GET | `/api/series/:series/books` | session | livre | cité | server.js:1708 |
| GET | `/cover/:id` | session | couverture | cité | server.js:1760 |
| POST | `/api/rating` | session | autre | cité | server.js:1774 |
| POST | `/api/book` | admin | autre | cité | server.js:1804 |
| POST | `/api/book/:id/cover-auto` | admin | couverture | cité | server.js:1825 |
| PATCH | `/api/books/:id` | admin | livre | cité | server.js:1844 |
| PATCH | `/api/series` | admin | livre | cité | server.js:1893 |
| POST | `/api/books/:id/hide` | admin | livre | cité | server.js:1963 |
| GET | `/api/admin/books-metadata-verify` | admin | catalogue | rôle seul (boucle) | server.js:2116 |
| GET | `/api/books/:id/metadata-verify` | admin | livre | cité | server.js:2159 |
| POST | `/api/books/:id/metadata-apply` | admin | livre | cité | server.js:2168 |
| POST | `/api/videos/visibility` | admin | vidéo | rôle seul (boucle) | video-module.js:48 |
| GET | `/api/videos/categories` | session | vidéo | cité | video-module.js:56 |
| POST | `/api/videos/categories` | admin | vidéo | cité | video-module.js:61 |
| POST | `/api/videos/collection-edit` | admin | vidéo | rôle seul (boucle) | video-module.js:74 |
| GET | `/api/videos/poster/:id` | session | affiche vidéo | cité | video-module.js:140 |
| GET | `/api/videos/posters/config` | admin | affiche vidéo | rôle seul (boucle) | video-module.js:145 |
| POST | `/api/videos/posters/preview` | admin | affiche vidéo | rôle seul (boucle) | video-module.js:148 |
| POST | `/api/videos/posters/fetch` | admin | affiche vidéo | rôle seul (boucle) | video-module.js:166 |
| GET | `/api/videos/config` | session | vidéo | cité | video-module.js:186 |
| GET | `/api/videos` | session | vidéo | cité | video-module.js:187 |
| POST | `/api/videos/rating` | session | vidéo | cité | video-module.js:203 |
| POST | `/api/videos/edit` | admin | vidéo | rôle seul (boucle) | video-module.js:210 |
| GET | `/api/videos/posters/search/:id` | admin | affiche vidéo | rôle seul (boucle) | video-module.js:227 |
| POST | `/api/videos/posters/assign` | admin | affiche vidéo | rôle seul (boucle) | video-module.js:235 |
| POST | `/api/videos/bulk-edit` | admin | vidéo | rôle seul (boucle) | video-module.js:240 |
| POST | `/api/videos/scan` | admin | vidéo | rôle seul (boucle) | video-module.js:252 |

## Routes publiques installées avant la session (auth-gate.js)

| Méthode | Route | Source |
|---|---|---|
| GET | `/auth/login` | auth-gate.js:66 |
| GET | `/auth/login.js` | auth-gate.js:67 |
| GET | `/auth/avatars` | auth-gate.js:68 |
| POST | `/auth/login` | auth-gate.js:69 |
| POST | `/auth/logout` | auth-gate.js:106 |

## Middlewares hors politique par route (revue manuelle obligatoire)

| Source | Code |
|---|---|
| auth-gate.js:57 | `app.use((req, res, next) => {` |
| auth-gate.js:93 | `app.use((req,res,next) => {` |
| server.js:574 | `app.use(express.json({ limit: "2mb" }));` |
| server.js:575 | `app.use('/api/upload-cover',(req,res,next)=>req.actor?.role==='admin'?next():res.sendStatus(403),` |
| server.js:577 | `app.use(express.static(path.join(__dirname, "public")));` |
| server.js:2218 | `app.use((error,req,res,next)=>{` |
