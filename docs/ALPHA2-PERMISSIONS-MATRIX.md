# Matrice des permissions HTTP — inventaire généré

> Généré par `node scripts/dev/route-inventory.js --markdown`. Ne pas modifier à la main.
> Ce document recense ce que le code déclare ; il ne prouve pas à lui seul que chaque contrôle est correct.

## Règles de la politique (permissions.js)

| Règle | Signification | Nombre de routes |
|---|---|---|
| admin | Session valide et rôle `admin`, sinon 403 | 63 |
| session | Session valide ; acteur imposé par le serveur (`profile`/`target` étrangers → 403). Le contrôle de l'objet est fait par le gestionnaire de la route | 43 |
| export | Session ; permission `export` (défaut : refusé aux enfants) | 1 |
| kindle | Session ; permission `kindle` (défaut : refusé aux enfants) | 2 |
| kindle_inventory | Session ; permission `kindle_inventory` (défaut : refusé aux enfants) | 1 |

Sans session : 401 pour `/api/*`, `/cover/*` et toute méthode autre que GET ; redirection vers `/auth/login` sinon.

## Routes soumises à la politique (110)

« Test » indique si le chemin est cité dans un test : 0 route(s) non admin jamais citée(s) ; 23 route(s) admin vérifiée(s) uniquement par la boucle « enfant → 403 » de alpha2-http.test.js ; la vérification objet par objet est suivie dans docs/ALPHA2-VALIDATION.md.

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
| GET | `/api/admin/books` | admin | catalogue | cité | admin-module.js:89 |
| POST | `/api/admin/books/bulk` | admin | catalogue | cité | admin-module.js:131 |
| GET | `/api/admin/journal` | admin | catalogue | cité | admin-module.js:191 |
| POST | `/api/admin/undo` | admin | catalogue | cité | admin-module.js:200 |
| GET | `/api/family/shelf` | session | activité familiale | cité | family-module.js:47 |
| POST | `/api/family/shelf` | session | activité familiale | cité | family-module.js:58 |
| POST | `/api/family/queue` | session | activité familiale | cité | family-module.js:74 |
| GET | `/api/family/tips` | session | activité familiale | cité | family-module.js:87 |
| GET | `/api/family/history` | admin | activité familiale | cité | family-module.js:120 |
| POST | `/api/family/picks` | admin | activité familiale | cité | family-module.js:129 |
| GET | `/api/family/picks` | session | activité familiale | cité | family-module.js:145 |
| GET | `/api/family/search` | admin | activité familiale | cité | family-module.js:160 |
| GET | `/api/family/dashboard` | admin | activité familiale | cité | family-module.js:173 |
| GET | `/api/home` | session | autre | cité | home-module.js:24 |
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
| GET | `/api/ui-preferences` | session | autre | cité | server.js:614 |
| POST | `/api/ui-preferences` | session | autre | cité | server.js:620 |
| GET | `/api/charly/authors` | admin | catalogue | rôle seul (boucle) | server.js:640 |
| POST | `/api/charly/authors` | admin | catalogue | rôle seul (boucle) | server.js:641 |
| GET | `/api/charly/series-audit` | admin | catalogue | rôle seul (boucle) | server.js:645 |
| POST | `/api/charly/series-audit/volume` | admin | catalogue | rôle seul (boucle) | server.js:646 |
| POST | `/api/charly/series-audit/expected` | admin | catalogue | rôle seul (boucle) | server.js:655 |
| GET | `/api/charly/author-unification` | admin | catalogue | rôle seul (boucle) | server.js:661 |
| POST | `/api/charly/author-unification` | admin | catalogue | rôle seul (boucle) | server.js:667 |
| GET | `/api/charly/sync-status` | admin | catalogue | rôle seul (boucle) | server.js:688 |
| GET | `/api/config` | session | autre | cité | server.js:692 |
| POST | `/api/scan` | admin | autre | cité | server.js:703 |
| GET | `/api/admin/categories` | admin | catalogue | rôle seul (boucle) | server.js:714 |
| POST | `/api/admin/categories` | admin | catalogue | rôle seul (boucle) | server.js:730 |
| PATCH | `/api/admin/categories` | admin | catalogue | rôle seul (boucle) | server.js:744 |
| GET | `/api/admin/category-items` | admin | catalogue | rôle seul (boucle) | server.js:764 |
| POST | `/api/admin/category-assign` | admin | catalogue | rôle seul (boucle) | server.js:788 |
| POST | `/api/admin/book-series-style` | admin | catalogue | rôle seul (boucle) | server.js:812 |
| POST | `/api/admin/book-author-style` | admin | catalogue | rôle seul (boucle) | server.js:844 |
| GET | `/api/books/:id/cover-search` | admin | couverture | cité | server.js:1062 |
| POST | `/api/books/:id/cover-auto` | admin | couverture | cité | server.js:1075 |
| GET | `/api/charly/missing-covers` | admin | couverture | rôle seul (boucle) | server.js:1094 |
| POST | `/api/admin/covers-auto` | admin | couverture | cité | server.js:1101 |
| POST | `/api/upload-cover` | admin | couverture | rôle seul (boucle) | server.js:1130 |
| GET | `/api/books/:id/summary` | session | livre | cité | server.js:1217 |
| GET | `/api/admin/quality/missing-summaries` | admin | catalogue | rôle seul (boucle) | server.js:1260 |
| GET | `/api/admin/quality/series-titles` | admin | catalogue | rôle seul (boucle) | server.js:1278 |
| POST | `/api/admin/quality/series-titles/apply` | admin | catalogue | rôle seul (boucle) | server.js:1284 |
| GET | `/api/kindle/books` | kindle_inventory | Kindle | cité | server.js:1308 |
| GET | `/api/kindle/status` | kindle | Kindle | cité | server.js:1336 |
| POST | `/api/kindle/send` | kindle | Kindle | cité | server.js:1344 |
| GET | `/api/discovery` | session | couverture | cité | server.js:1373 |
| GET | `/api/books` | session | livre | cité | server.js:1394 |
| POST | `/api/export` | export | export | cité | server.js:1547 |
| GET | `/api/profile-settings` | session | autre | cité | server.js:1580 |
| POST | `/api/profile-settings` | session | autre | cité | server.js:1587 |
| GET | `/api/books/:id/recommendations` | session | livre | cité | server.js:1616 |
| GET | `/api/series/:series/books` | session | livre | cité | server.js:1700 |
| GET | `/cover/:id` | session | couverture | cité | server.js:1752 |
| POST | `/api/rating` | session | autre | cité | server.js:1766 |
| POST | `/api/book` | admin | autre | cité | server.js:1796 |
| POST | `/api/book/:id/cover-auto` | admin | couverture | cité | server.js:1817 |
| PATCH | `/api/books/:id` | admin | livre | cité | server.js:1836 |
| PATCH | `/api/series` | admin | livre | cité | server.js:1885 |
| POST | `/api/books/:id/hide` | admin | livre | cité | server.js:1955 |
| GET | `/api/admin/books-metadata-verify` | admin | catalogue | rôle seul (boucle) | server.js:2110 |
| GET | `/api/books/:id/metadata-verify` | admin | livre | cité | server.js:2153 |
| POST | `/api/books/:id/metadata-apply` | admin | livre | cité | server.js:2162 |
| GET | `/api/admin/setup` | admin | catalogue | cité | setup-routes.js:57 |
| PUT | `/api/admin/setup/:step` | admin | catalogue | cité | setup-routes.js:63 |
| GET | `/api/admin/diagnostic` | admin | catalogue | cité | setup-routes.js:99 |
| GET | `/api/admin/diagnostic/export` | admin | export | cité | setup-routes.js:103 |
| POST | `/api/videos/visibility` | admin | vidéo | rôle seul (boucle) | video-module.js:48 |
| GET | `/api/videos/categories` | session | vidéo | cité | video-module.js:56 |
| POST | `/api/videos/categories` | admin | vidéo | cité | video-module.js:61 |
| POST | `/api/videos/collection-edit` | admin | vidéo | rôle seul (boucle) | video-module.js:74 |
| GET | `/api/videos/poster/:id` | session | affiche vidéo | cité | video-module.js:144 |
| GET | `/api/videos/posters/config` | admin | affiche vidéo | cité | video-module.js:149 |
| POST | `/api/videos/posters/preview` | admin | affiche vidéo | cité | video-module.js:152 |
| POST | `/api/videos/posters/fetch` | admin | affiche vidéo | cité | video-module.js:171 |
| GET | `/api/videos/config` | session | vidéo | cité | video-module.js:192 |
| GET | `/api/videos` | session | vidéo | cité | video-module.js:193 |
| POST | `/api/videos/rating` | session | vidéo | cité | video-module.js:213 |
| POST | `/api/videos/edit` | admin | vidéo | cité | video-module.js:220 |
| GET | `/api/videos/posters/search/:id` | admin | affiche vidéo | cité | video-module.js:237 |
| POST | `/api/videos/posters/assign` | admin | affiche vidéo | cité | video-module.js:246 |
| POST | `/api/videos/bulk-edit` | admin | vidéo | cité | video-module.js:252 |
| POST | `/api/videos/scan` | admin | vidéo | cité | video-module.js:264 |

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
| server.js:599 | `app.use(express.json({ limit: "2mb" }));` |
| server.js:601 | `app.use(require("./recent-errors").middleware);` |
| server.js:602 | `app.use('/api/upload-cover',(req,res,next)=>req.actor?.role==='admin'?next():res.sendStatus(403),` |
| server.js:604 | `app.use(express.static(path.join(__dirname, "public")));` |
| server.js:2212 | `app.use((error,req,res,next)=>{` |
