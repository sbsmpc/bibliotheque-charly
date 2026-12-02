# Compatibilité des plateformes

Seules les plateformes réellement testées sont déclarées prises en charge.

| Plateforme | Statut | Ce qui a été vérifié |
|---|---|---|
| **Fedora 41** | **Testée (conteneur)** | Suite automatisée complète avec le Node.js 22 des dépôts Fedora (v22.21.1), sous un compte non root : installation réelle, migration v7.22 → v9, mise à jour réelle, sauvegarde et restauration, sécurité HTTP. 108 tests, 108 réussis. CI « Portabilité Linux », runs 45707654107 et 45708291583 |
| **Debian 12** | **Testée (conteneur)** | Même suite avec l'image officielle `node:22-bookworm` (Node.js v22.23.5), compte non root : 108 tests, 108 réussis. Mêmes runs |
| **Ubuntu (GitHub ubuntu-latest)** | **Testée** | Même suite, plus deux parcours dans Chromium (Playwright) et l'audit des dépendances. CI « CI » et « Validation Alpha 2 » |
| Autres distributions Linux (glibc, x86-64) | Non vérifiée | Probablement compatibles si Node.js 22 est disponible |
| Linux ARM (Raspberry Pi…) | Non vérifiée | SQLite est intégré à Node.js depuis la 9.2 ; seul le module d'images (sharp) dépend de binaires précompilés, fournis pour ARM 64 bits |
| **Windows** | **Testée (CI, windows-latest)** | Suite automatisée complète : 192 tests réussis, 0 échec (24 sautés : systemd, AppImage, liseuse, droits Unix…). Installation réelle par `INSTALLER.cmd`, démarrage, arrêt propre par `CHARLY.cmd`. Lanceurs `.cmd` à double-cliquer. Pas de service ni de liseuse Kindle. Non vérifié sur un vrai PC familial |
| **macOS** | **Testée (CI, macos-latest)** | Suite automatisée complète : 195 tests réussis, 0 échec. Mêmes scripts `.sh` que Linux. Pas de service. Non vérifié sur un vrai Mac familial |

## Ce qui n'a pas été vérifié, même sous Linux

- Une **session de bureau réelle** : activation du service systemd utilisateur au démarrage de la session, affichage du lanceur dans le menu, ouverture automatique du navigateur. Les conteneurs n'ont ni session systemd ni bureau graphique. Le fichier de service est cependant validé par `systemd-analyze verify`.
- Une liseuse Kindle physique : aucun appareil n'était disponible.
- Une installation sur une machine Fedora ou Debian physique (seulement des conteneurs).
- Des systèmes de fichiers particuliers pour les données : partage réseau, FAT/exFAT. Le diagnostic vérifie qu'une base SQLite en mode WAL peut y être créée.

## Prérequis

- Node.js 22.13 ou plus récent dans la série 22 (`engines` : `>=22.13 <23`).
- npm pour l'installation et les mises à jour, avec une connexion Internet à ce moment-là. L'AppImage (Linux x86_64) embarque Node.js et ses composants ; elle est essayée à chaque changement dans des conteneurs Fedora 41 et Debian 12 sans réseau **et sans Node.js**. L'archive hors ligne (Linux x64) se passe aussi de npm : ses composants sont vérifiés à chaque changement dans des conteneurs Fedora 41 et Debian 12 privés de réseau.
- Aucun compilateur : depuis la 9.2, Charly utilise le SQLite intégré à Node.js (22.13 ou plus récent).
- Aucun droit root, aucune base de données externe, aucun service en ligne.

Docker n'est pas proposé : il n'apporte pas de valeur suffisante pour une application familiale locale. Les conteneurs ci-dessus ne servent qu'aux tests.
