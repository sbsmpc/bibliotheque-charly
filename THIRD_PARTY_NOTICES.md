# Composants tiers

Bibliothèque Charly est distribuée sous licence **AGPL-3.0-only** (fichier LICENSE). Elle utilise les composants ci-dessous, chacun sous sa propre licence. Les textes complets des licences sont fournis avec chaque composant (dossier `node_modules`, installé par `npm ci`) ou dans le dossier `public/fonts` pour les polices.

Ce fichier est généré par `node scripts/dev/notices.js` à partir de `package-lock.json` ; un test vérifie qu'il est à jour et que chaque licence est compatible avec l'AGPL-3.0-only.

## Polices embarquées

| Police | Fichiers | Licence | Texte de la licence |
|---|---|---|---|
| DM Sans | public/fonts/dmsans-latin.woff | SIL Open Font License 1.1 | public/fonts/OFL-DMSans.txt |
| Gelasio | public/fonts/gelasio-latin.woff, public/fonts/gelasio-latin-italic.woff | SIL Open Font License 1.1 | public/fonts/OFL-Gelasio.txt |

## Paquets npm installés en production (110)

Répartition : MIT : 75 ; Apache-2.0 : 14 ; LGPL-3.0-or-later : 10 ; ISC : 5 ; Apache-2.0 AND LGPL-3.0-or-later : 3 ; Apache-2.0 AND LGPL-3.0-or-later AND MIT : 1 ; BSD-3-Clause : 1 ; 0BSD : 1.

Les paquets marqués « optionnel » ne sont installés que sur la plateforme qui les concerne : ce sont les bibliothèques natives de traitement d'image de `sharp` (libvips, LGPL-3.0-or-later, liée dynamiquement et remplaçable) et leurs équivalents pour d'autres systèmes.

| Paquet | Version | Licence | Remarque |
|---|---|---|---|
| @emnapi/runtime | 1.11.3 | MIT | optionnel |
| @img/colour | 1.1.0 | MIT |  |
| @img/sharp-darwin-arm64 | 0.35.5 | Apache-2.0 | optionnel |
| @img/sharp-darwin-x64 | 0.35.5 | Apache-2.0 | optionnel |
| @img/sharp-freebsd-wasm32 | 0.35.5 | Apache-2.0 | optionnel |
| @img/sharp-libvips-darwin-arm64 | 1.3.4 | LGPL-3.0-or-later | optionnel |
| @img/sharp-libvips-darwin-x64 | 1.3.4 | LGPL-3.0-or-later | optionnel |
| @img/sharp-libvips-linux-arm | 1.3.4 | LGPL-3.0-or-later | optionnel |
| @img/sharp-libvips-linux-arm64 | 1.3.4 | LGPL-3.0-or-later | optionnel |
| @img/sharp-libvips-linux-ppc64 | 1.3.4 | LGPL-3.0-or-later | optionnel |
| @img/sharp-libvips-linux-riscv64 | 1.3.4 | LGPL-3.0-or-later | optionnel |
| @img/sharp-libvips-linux-s390x | 1.3.4 | LGPL-3.0-or-later | optionnel |
| @img/sharp-libvips-linux-x64 | 1.3.4 | LGPL-3.0-or-later | optionnel |
| @img/sharp-libvips-linuxmusl-arm64 | 1.3.4 | LGPL-3.0-or-later | optionnel |
| @img/sharp-libvips-linuxmusl-x64 | 1.3.4 | LGPL-3.0-or-later | optionnel |
| @img/sharp-linux-arm | 0.35.5 | Apache-2.0 | optionnel |
| @img/sharp-linux-arm64 | 0.35.5 | Apache-2.0 | optionnel |
| @img/sharp-linux-ppc64 | 0.35.5 | Apache-2.0 | optionnel |
| @img/sharp-linux-riscv64 | 0.35.5 | Apache-2.0 | optionnel |
| @img/sharp-linux-s390x | 0.35.5 | Apache-2.0 | optionnel |
| @img/sharp-linux-x64 | 0.35.5 | Apache-2.0 | optionnel |
| @img/sharp-linuxmusl-arm64 | 0.35.5 | Apache-2.0 | optionnel |
| @img/sharp-linuxmusl-x64 | 0.35.5 | Apache-2.0 | optionnel |
| @img/sharp-wasm32 | 0.35.5 | Apache-2.0 AND LGPL-3.0-or-later AND MIT | optionnel |
| @img/sharp-webcontainers-wasm32 | 0.35.5 | Apache-2.0 | optionnel |
| @img/sharp-win32-arm64 | 0.35.5 | Apache-2.0 AND LGPL-3.0-or-later | optionnel |
| @img/sharp-win32-ia32 | 0.35.5 | Apache-2.0 AND LGPL-3.0-or-later | optionnel |
| @img/sharp-win32-x64 | 0.35.5 | Apache-2.0 AND LGPL-3.0-or-later | optionnel |
| @nodable/entities | 3.1.0 | MIT |  |
| accepts | 2.0.0 | MIT |  |
| anynum | 1.0.1 | MIT |  |
| better-sqlite3 | 13.2.0 | MIT |  |
| body-parser | 2.4.0 | MIT |  |
| busboy | 1.6.0 | MIT | licence relevée dans le dépôt du projet (absente de package-lock.json) |
| bytes | 3.1.2 | MIT |  |
| call-bind-apply-helpers | 1.0.2 | MIT |  |
| call-bound | 1.0.4 | MIT |  |
| content-disposition | 2.0.1 | MIT |  |
| content-type | 2.1.0 | MIT |  |
| cookie | 0.7.2 | MIT |  |
| cookie-signature | 1.2.2 | MIT |  |
| debug | 4.4.3 | MIT |  |
| depd | 2.0.0 | MIT |  |
| detect-libc | 2.1.2 | Apache-2.0 |  |
| dunder-proto | 1.0.1 | MIT |  |
| ee-first | 1.1.1 | MIT |  |
| encodeurl | 2.0.3 | MIT |  |
| es-define-property | 1.0.1 | MIT |  |
| es-errors | 1.3.0 | MIT |  |
| es-object-atoms | 1.1.2 | MIT |  |
| escape-html | 1.0.3 | MIT |  |
| etag | 1.8.1 | MIT |  |
| express | 5.3.0 | MIT |  |
| express-fileupload | 1.6.0 | MIT |  |
| fast-xml-builder | 1.3.2 | MIT |  |
| fast-xml-parser | 5.12.1 | MIT |  |
| finalhandler | 2.1.1 | MIT |  |
| forwarded | 0.2.0 | MIT |  |
| fresh | 2.0.0 | MIT |  |
| function-bind | 1.1.2 | MIT |  |
| get-intrinsic | 1.3.0 | MIT |  |
| get-proto | 1.0.1 | MIT |  |
| gopd | 1.2.0 | MIT |  |
| has-symbols | 1.1.0 | MIT |  |
| hasown | 2.0.4 | MIT |  |
| http-errors | 2.0.1 | MIT |  |
| iconv-lite | 0.7.3 | MIT |  |
| inherits | 2.0.4 | ISC |  |
| ipaddr.js | 1.9.1 | MIT |  |
| is-promise | 4.0.0 | MIT |  |
| is-unsafe | 2.0.3 | MIT |  |
| math-intrinsics | 1.1.0 | MIT |  |
| media-typer | 1.1.1 | MIT |  |
| merge-descriptors | 2.0.0 | MIT |  |
| mime-db | 1.54.0 | MIT |  |
| mime-types | 3.0.2 | MIT |  |
| ms | 2.1.3 | MIT |  |
| negotiator | 1.1.0 | MIT |  |
| node-addon-api | 8.9.2 | MIT |  |
| object-inspect | 1.14.0 | MIT |  |
| on-finished | 2.4.2 | MIT |  |
| once | 1.4.0 | ISC |  |
| parseurl | 1.3.3 | MIT |  |
| path-expression-matcher | 1.6.2 | MIT |  |
| path-to-regexp | 8.4.2 | MIT |  |
| proxy-addr | 2.0.8 | MIT |  |
| qs | 6.17.1 | BSD-3-Clause |  |
| range-parser | 1.3.0 | MIT |  |
| raw-body | 3.0.2 | MIT |  |
| router | 2.3.0 | MIT |  |
| safer-buffer | 2.1.2 | MIT |  |
| semver | 7.8.6 | ISC |  |
| send | 1.2.1 | MIT |  |
| serve-static | 2.2.1 | MIT |  |
| setprototypeof | 1.2.0 | ISC |  |
| sharp | 0.35.5 | Apache-2.0 |  |
| side-channel | 1.1.1 | MIT |  |
| side-channel-list | 1.0.1 | MIT |  |
| side-channel-map | 1.0.1 | MIT |  |
| side-channel-weakmap | 1.0.2 | MIT |  |
| statuses | 2.0.2 | MIT |  |
| streamsearch | 1.1.0 | MIT | licence relevée dans le dépôt du projet (absente de package-lock.json) |
| strnum | 2.5.1 | MIT |  |
| toidentifier | 1.0.1 | MIT |  |
| tslib | 2.9.1 | 0BSD | optionnel |
| type-is | 2.1.0 | MIT |  |
| unpipe | 1.0.0 | MIT |  |
| vary | 1.1.2 | MIT |  |
| wrappy | 1.0.2 | ISC |  |
| xml-naming | 0.3.0 | MIT |  |

## Composants ajoutés dans l'AppImage (Linux)

L'AppImage contient, en plus de ce qui précède :

| Composant | Licence | Texte de la licence |
|---|---|---|
| Node.js 22 (binaire officiel linux-x64) | MIT, avec les licences des bibliothèques qu'il intègre | `usr/share/doc/node/LICENSE` dans l'AppImage |
| Runtime AppImage (AppImage/type2-runtime), qui monte et lance l'image | MIT ; les bibliothèques qu'il intègre ont leurs propres licences | https://github.com/AppImage/type2-runtime |

## Outils de développement (non distribués)

Playwright (Apache-2.0) et axe-core (MPL-2.0) servent uniquement aux tests automatiques ; ils ne sont ni inclus dans l'archive ni installés en production.
