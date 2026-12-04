# Matrice des permissions HTTP — inventaire généré

> Généré par `node scripts/dev/route-inventory.js --markdown`. Ne pas modifier à la main.
> Ce document recense ce que le code déclare ; il ne prouve pas à lui seul que chaque contrôle est correct.

## Règles de la politique (permissions.js)

| Règle | Signification | Nombre de routes |
|---|---|---|
| admin | Session valide et rôle `admin`, sinon 403 | 92 |
| session | Session valide ; acteur imposé par le serveur (`profile`/`target` étrangers → 403). Le contrôle de l'objet est fait par le gestionnaire de la route | 44 |
| export | Session ; permission `export` (défaut : refusé aux enfants) | 1 |
| kindle | Session ; permission `kindle` (défaut : refusé aux enfants) | 2 |
| kindle_inventory | Session ; permission `kindle_inventory` (défaut : refusé aux enfants) | 1 |

Sans session : 401 pour `/api/*`, `/cover/*` et toute méthode autre que GET ; redirection vers `/auth/login` sinon.

## Routes soumises à la politique (140)

« Test » indique si le chemin est cité dans un test : 0 route(s) non admin jamais citée(s) ; 20 route(s) admin vérifiée(s) uniquement par la boucle « enfant → 403 » de alpha2-http.test.js ; la vérification objet par objet est suivie dans docs/ALPHA2-VALIDATION.md.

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
| GET | `/api/admin/books` | admin | catalogue | cité | admin-module.js:92 |
| POST | `/api/admin/books/bulk` | admin | catalogue | cité | admin-module.js:134 |
| GET | `/api/admin/journal` | admin | catalogue | cité | admin-module.js:194 |
| POST | `/api/admin/undo` | admin | catalogue | cité | admin-module.js:203 |
| GET | `/api/family/shelf` | session | activité familiale | cité | family-module.js:47 |
| POST | `/api/family/shelf` | session | activité familiale | cité | family-module.js:58 |
| POST | `/api/family/queue` | session | activité familiale | cité | family-module.js:74 |
| GET | `/api/family/tips` | session | activité familiale | cité | family-module.js:87 |
| GET | `/api/family/history` | admin | activité familiale | cité | family-module.js:120 |
| POST | `/api/family/picks` | admin | activité familiale | cité | family-module.js:129 |
| GET | `/api/family/picks` | session | activité familiale | cité | family-module.js:145 |
| GET | `/api/family/search` | admin | activité familiale | cité | family-module.js:160 |
| GET | `/api/admin/family-overview` | admin | catalogue | cité | family-module.js:177 |
| GET | `/api/family/dashboard` | admin | activité familiale | cité | family-module.js:205 |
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
| GET | `/api/ui-preferences` | session | autre | cité | server.js:665 |
| POST | `/api/ui-preferences` | session | autre | cité | server.js:671 |
| GET | `/api/charly/authors` | admin | catalogue | cité | server.js:692 |
| POST | `/api/charly/authors` | admin | catalogue | cité | server.js:693 |
| GET | `/api/charly/series-audit` | admin | catalogue | cité | server.js:697 |
| POST | `/api/charly/series-audit/volume` | admin | catalogue | rôle seul (boucle) | server.js:698 |
| POST | `/api/charly/series-audit/expected` | admin | catalogue | rôle seul (boucle) | server.js:707 |
| GET | `/api/charly/author-unification` | admin | catalogue | cité | server.js:713 |
| POST | `/api/charly/author-unification` | admin | catalogue | cité | server.js:719 |
| GET | `/api/charly/sync-status` | admin | catalogue | cité | server.js:744 |
| GET | `/api/config` | session | autre | cité | server.js:748 |
| POST | `/api/scan` | admin | autre | cité | server.js:770 |
| GET | `/api/admin/categories` | admin | catalogue | rôle seul (boucle) | server.js:782 |
| POST | `/api/admin/categories` | admin | catalogue | rôle seul (boucle) | server.js:798 |
| PATCH | `/api/admin/categories` | admin | catalogue | rôle seul (boucle) | server.js:812 |
| GET | `/api/admin/category-items` | admin | catalogue | rôle seul (boucle) | server.js:832 |
| POST | `/api/admin/category-assign` | admin | catalogue | rôle seul (boucle) | server.js:856 |
| POST | `/api/admin/book-series-style` | admin | catalogue | rôle seul (boucle) | server.js:880 |
| POST | `/api/admin/book-author-style` | admin | catalogue | rôle seul (boucle) | server.js:912 |
| GET | `/api/books/:id/cover-search` | admin | couverture | cité | server.js:1130 |
| POST | `/api/books/:id/cover-auto` | admin | couverture | cité | server.js:1143 |
| GET | `/api/charly/missing-covers` | admin | couverture | rôle seul (boucle) | server.js:1162 |
| POST | `/api/admin/covers-auto` | admin | couverture | cité | server.js:1169 |
| POST | `/api/upload-cover` | admin | couverture | rôle seul (boucle) | server.js:1198 |
| GET | `/api/books/:id/summary` | session | livre | cité | server.js:1249 |
| GET | `/api/admin/quality/missing-summaries` | admin | catalogue | rôle seul (boucle) | server.js:1287 |
| GET | `/api/admin/quality/series-titles` | admin | catalogue | cité | server.js:1312 |
| POST | `/api/admin/quality/series-titles/apply` | admin | catalogue | cité | server.js:1320 |
| GET | `/api/kindle/books` | kindle_inventory | Kindle | cité | server.js:1348 |
| GET | `/api/kindle/status` | kindle | Kindle | cité | server.js:1376 |
| POST | `/api/kindle/send` | kindle | Kindle | cité | server.js:1384 |
| GET | `/api/discovery` | session | couverture | cité | server.js:1413 |
| GET | `/api/books` | session | livre | cité | server.js:1434 |
| POST | `/api/export` | export | export | cité | server.js:1595 |
| GET | `/api/profile-settings` | session | autre | cité | server.js:1628 |
| POST | `/api/profile-settings` | session | autre | cité | server.js:1635 |
| GET | `/api/admin/age-levels` | admin | catalogue | rôle seul (boucle) | server.js:1685 |
| POST | `/api/admin/age-levels/apply` | admin | catalogue | rôle seul (boucle) | server.js:1689 |
| POST | `/api/admin/age-levels/undo` | admin | catalogue | rôle seul (boucle) | server.js:1707 |
| GET | `/api/books/:id/themes` | session | livre | cité | server.js:1780 |
| POST | `/api/admin/books/:id/themes` | admin | catalogue | cité | server.js:1785 |
| GET | `/api/admin/genres` | admin | catalogue | cité | server.js:1804 |
| POST | `/api/admin/genres/preview` | admin | catalogue | cité | server.js:1808 |
| POST | `/api/admin/genres/apply` | admin | catalogue | cité | server.js:1812 |
| POST | `/api/admin/genres/undo` | admin | catalogue | cité | server.js:1840 |
| GET | `/api/admin/avoid` | admin | catalogue | cité | server.js:1899 |
| POST | `/api/admin/avoid/preview` | admin | catalogue | cité | server.js:1902 |
| POST | `/api/admin/avoid/apply` | admin | catalogue | cité | server.js:1905 |
| POST | `/api/admin/avoid/child` | admin | catalogue | cité | server.js:1919 |
| POST | `/api/admin/avoid/undo` | admin | catalogue | cité | server.js:1930 |
| GET | `/api/admin/summaries` | admin | catalogue | cité | server.js:1972 |
| GET | `/api/admin/summaries/job` | admin | catalogue | rôle seul (boucle) | server.js:1988 |
| POST | `/api/admin/summaries/fill` | admin | catalogue | cité | server.js:1989 |
| POST | `/api/admin/summaries/stop` | admin | catalogue | rôle seul (boucle) | server.js:2043 |
| POST | `/api/admin/summaries/undo` | admin | catalogue | cité | server.js:2044 |
| GET | `/api/admin/maj` | admin | catalogue | cité | server.js:2091 |
| POST | `/api/admin/maj/archive` | admin | catalogue | cité | server.js:2099 |
| POST | `/api/admin/maj/lancer` | admin | catalogue | cité | server.js:2125 |
| POST | `/api/admin/maj/retour` | admin | catalogue | cité | server.js:2138 |
| GET | `/api/admin/child-preferences` | admin | catalogue | cité | server.js:2164 |
| POST | `/api/admin/child-preferences` | admin | catalogue | cité | server.js:2171 |
| GET | `/api/books/:id/recommendations` | session | livre | cité | server.js:2195 |
| GET | `/api/series/:series/books` | session | livre | cité | server.js:2279 |
| GET | `/cover/:id` | session | couverture | cité | server.js:2331 |
| POST | `/api/rating` | session | autre | cité | server.js:2345 |
| POST | `/api/book` | admin | autre | cité | server.js:2375 |
| POST | `/api/book/:id/cover-auto` | admin | couverture | cité | server.js:2396 |
| PATCH | `/api/books/:id` | admin | livre | cité | server.js:2415 |
| PATCH | `/api/series` | admin | livre | cité | server.js:2464 |
| POST | `/api/books/:id/hide` | admin | livre | cité | server.js:2534 |
| GET | `/api/admin/metadata/check` | admin | catalogue | cité | server.js:2692 |
| POST | `/api/admin/metadata/apply` | admin | catalogue | cité | server.js:2699 |
| GET | `/api/admin/books-metadata-verify` | admin | catalogue | rôle seul (boucle) | server.js:2728 |
| GET | `/api/books/:id/metadata-verify` | admin | livre | cité | server.js:2771 |
| POST | `/api/books/:id/metadata-apply` | admin | livre | cité | server.js:2780 |
| GET | `/api/admin/backups` | admin | catalogue | cité | server.js:2835 |
| POST | `/api/admin/backups/now` | admin | catalogue | cité | server.js:2836 |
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

## Routes publiques installées avant la session (auth-gate.js : connexion ; help.js : aide en lecture seule)

| Méthode | Route | Source |
|---|---|---|
| GET | `/auth/login` | auth-gate.js:111 |
| GET | `/auth/login.js` | auth-gate.js:112 |
| POST | `/auth/arret` | auth-gate.js:117 |
| GET | `/auth/avatars` | auth-gate.js:123 |
| POST | `/auth/login` | auth-gate.js:124 |
| POST | `/auth/logout` | auth-gate.js:161 |
| GET | `/aide` | help.js:289 |
| GET | `/aide/aide.css` | help.js:290 |
| GET | `/aide/aide.js` | help.js:291 |
| GET | `/aide/recherche.json` | help.js:292 |
| GET | `/aide/charly-icon.svg` | help.js:293 |
| GET | `/aide/images/:name` | help.js:294 |
| GET | `/aide/:page` | help.js:296 |

## Middlewares hors politique par route (revue manuelle obligatoire)

| Source | Code |
|---|---|
| auth-gate.js:99 | `app.use((req, res, next) => {` |
| auth-gate.js:148 | `app.use((req,res,next) => {` |
| server.js:650 | `app.use(express.json({ limit: "2mb" }));` |
| server.js:652 | `app.use(require("./recent-errors").middleware);` |
| server.js:653 | `app.use('/api/upload-cover',(req,res,next)=>req.actor?.role==='admin'?next():res.sendStatus(403),` |
| server.js:655 | `app.use(express.static(path.join(__dirname, "public")));` |
| server.js:2842 | `app.use((error,req,res,next)=>{` |
