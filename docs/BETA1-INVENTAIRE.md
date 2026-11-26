# Inventaire fonctionnel v8.4 → v9 (lot B1.1)

Comparaison du commit `33e6730` (v8.4.0) avec la branche Beta 1. Les rôles sont imposés par `route-policy.json`, et le détail des routes figure dans docs/ALPHA2-PERMISSIONS-MATRIX.md.

## Aucune fonctionnalité historique retirée

- **Routes** : les 97 routes de la v8.4 existent toujours. La v9 en ajoute 18 (comptes, sessions, partages, lectures guidées, import des listes historiques, assistant, diagnostic).
- **Fichiers d'interface** : tous ceux de la v8.4 sont conservés. S'ajoutent les écrans de connexion, de comptes et d'assistant.
- **Restrictions nouvelles, voulues par l'audit** (M08 : métadonnées et agrégats révélateurs), qui réservent désormais à l'administrateur :
  - les outils de contrôle du catalogue : `authors`, `series-audit`, `author-unification`, `missing-covers`, `sync-status` ;
  - la relance manuelle de l'indexation (`POST /api/scan`), l'indexation automatique au démarrage restant inchangée ;
  - la vérification des métadonnées sur Internet ;
  - la configuration des sources d'affiches.

  Elles étaient ouvertes à tous les profils en v8.4. Les autres routes administrateur l'étaient déjà.
- **Contrôle automatique** : le test `e2e/navigation-roles` fait naviguer un enfant, un adulte et l'administrateur dans toutes les vues. Il vérifie qu'aucun refus (403) ni aucune erreur serveur (5xx) ne se produit, ce qui signalerait une fonction proposée à quelqu'un qui n'y a pas droit.

## Matrice

États :
- **Testé** : comportement couvert par un test automatisé qui réussit en CI.
- **Partiel** : une partie seulement est couverte.
- **Non testé** : présent et inchangé depuis la v8.4, mais sans test.

Les tests manquants sont planifiés dans les lots indiqués.

| # | Fonctionnalité | Module | Interface | Rôles | Données | Tests existants | Tests manquants | État |
|---|---|---|---|---|---|---|---|---|
| 1 | Indexation Calibre (complète, incrémentale, livres déplacés ou supprimés, disque absent) | server.js (`scanLibrary`, `autoSyncCalibre`) | automatique ; Assistant ; Outils | admin (manuel), automatique au démarrage | books | indexation (réelle, 1 000 livres) | — | Testé |
| 2 | Catalogue : recherche, filtres, tris, pagination | server.js `GET /api/books` | vues Livres, BD, Tout | tous (filtré par visibilité) | books | alpha2-http (visibilité, total), admin (tri, filtres), bench (temps de réponse jusqu'à 50 000 livres) | exactitude de la pagination sur un grand catalogue non vérifiée | Partiel |
| 3 | Séries, numéros de tome entiers et décimaux | server.js, admin-module | vue Séries | tous ; admin (édition) | books | admin (tome décimal), alpha2-objects (visibilité) | regroupement titre/série (3c) | Partiel |
| 4 | Catégories et styles | server.js | Outils, fiches | admin (gestion), tous (lecture) | categories, books | admin (valeurs refusées) | renommage, affectation groupée (3c) | Partiel |
| 5 | Couvertures : affichage, personnalisées, recherche, automatiques | server.js, file-safety.js | fiches, Outils | tous (affichage) ; admin (modification) | custom-covers, books | alpha2-http (couverture interdite → 404), file-safety (images), external-net (10 cas simulés), external-http (désactivation) | services réels non contactés en test (K-14) | Testé |
| 6 | Résumés | server.js | fiches | tous (filtré) | charly_book_summaries, OPF | alpha2-http, xml | — | Testé |
| 7 | Fiche détaillée et avis partagés | server.js `detail` | fiche livre | tous (filtré) | books, partages | alpha2-http (partage puis révocation) | — | Testé |
| 8 | Livres masqués | server.js `hide` | Outils | admin | books.hidden | alpha2-http, reading (masqué → 404) | — | Testé |
| 9 | Édition individuelle et groupée, journal, annulation | admin-module.js | Outils | admin | books, charly_admin_journal | admin (aperçu, application, journal, annulation, édition d'un champ) | — | Testé |
| 10 | Contrôle qualité du catalogue | server.js, charly-quality.js | Outils | admin | books | route-policy (réservé admin) | résultats des outils (3c) | Partiel |
| 11 | Vérification et application de métadonnées | server.js | fiche (admin) | admin | books | xml (analyse), external-net, external-http (analyse locale seule si désactivé) | services réels non contactés en test (K-14) | Testé |
| 12 | Suivi des lectures : envies, en cours, lu, abandon, appréciations, commentaires, dates, dates approximatives, relectures | reading-core.js | fiches, Mon année | propriétaire seulement | charly_reading, charly_reading_log | reading (24 contrôles), interlude, migrations, consolidation (dates futures et invalides refusées, correction de date, lecture d'autrui → 404) | — | Testé |
| 13 | Objectifs annuels, « Mon année de lecture » | reading-intelligence.js | Mon année | propriétaire | charly_year_plan | alpha2-http (guidage distinct), family | statistiques annuelles (3c) | Partiel |
| 14 | Statistiques personnelles | home-module.js | Accueil | propriétaire | charly_reading | home | — | Testé |
| 15 | Recommandations personnelles et par livre | reading-intelligence.js, server.js | Accueil, fiches | propriétaire | lectures propres et partagées | alpha2-objects (partage puis révocation), consolidation (livre interdit → 404, aucune recommandation interdite) | — | Testé |
| 16 | Comparaison entre lecteurs | reading-intelligence.js | Famille | tous (partages seulement) | partages | alpha2-objects | — | Testé |
| 17 | Partage volontaire et révocation | privacy.js | fiche livre | propriétaire | charly_reading_shares | alpha2-http, alpha2-objects, e2e/alpha2 | — | Testé |
| 18 | Import des listes historiques (navigateur) | privacy.js | automatique | propriétaire | charly_reading | alpha2-http (idempotence, clé propre) | — | Testé |
| 19 | Famille : suggestions parentales, lectures guidées, file, étagère, conseils, tableau de bord, historique | family-module.js | Famille | admin (parent) ; enfants (consultation) | charly_parent_picks, charly_guided, charly_shelf | family (20 contrôles), alpha2-http | tableau de bord autorisé, partages (3c) | Testé |
| 20 | Lectures à voix haute | reading-intelligence.js | Famille | tous (lecture) ; admin (gestion) | charly_family_readaloud | alpha2-objects | — | Testé |
| 21 | Soirées débat et notes | reading-intelligence.js | Famille | tous (notes propres) ; admin (gestion) | charly_debate_* | alpha2-objects | — | Testé |
| 22 | Accueil | home-module.js | Accueil | tous | lectures propres | home | — | Testé |
| 23 | Découverte par séries et auteurs | server.js `discovery` | Accueil | tous (filtré avant agrégation) | books | consolidation (série interdite absente, compteurs sans livre interdit) | — | Testé |
| 24 | Vidéothèque : scan (films, séries, dessins animés, documentaires), saisons, épisodes, regroupement | video-module.js | Vidéos | admin (scan) | videos | indexation (scan réel, saisons et épisodes), consolidation (modifications manuelles conservées par une nouvelle analyse) | — | Testé |
| 25 | Vidéos : édition, édition groupée, collections, catégories, masquage | video-module.js | Vidéos | admin | videos, video_visibility | alpha2-http (masquée invisible), consolidation (édition, édition groupée, refus non-admin, valeurs invalides) | collections (3e) | Testé |
| 26 | Classification (tout public, 12+, 16+, 18+, non classifié) et restrictions enfant | video-module.js | Vidéos | tous (filtré) ; admin (classement) | videos.classification, permissions, âge | alpha2-http, alpha2-objects, consolidation (12+ exige permission **et** âge, 16+ refusé, non classifié interdit aux enfants, classification conservée par une nouvelle analyse) | — | Testé |
| 27 | Affiches vidéo : recherche, aperçu, attribution, récupération | video-module.js, file-safety.js | Vidéos | admin ; tous (affichage filtré) | video-posters | alpha2-http (affiche interdite → 404), file-safety, external-net, external-http (désactivation sans marquage) | services réels non contactés en test (K-14) | Testé |
| 28 | Évaluations et vidéos vues | video-module.js | Vidéos | propriétaire | video_ratings | alpha2-http (vidéo interdite → 404) | — | Partiel |
| 29 | Export (PDF, CBZ, CBR ; l'EPUB n'est pas exporté, comme en v8.4) | server.js, file-safety.js | fiches, sélection | permission `export` | fichiers Calibre (lecture), exports | alpha2-http (contrôle de chaque livre, rien d'écrit si refus), file-safety, kindle-http (copie, second export sans écrasement, livre interdit), kindle (racine atteinte par un lien) | disque plein seulement par le message d'erreur | Testé |
| 30 | Kindle : détection, inventaire, transfert | server.js, kindle.js | vue Kindle | permissions `kindle`, `kindle_inventory` | liseuse | alpha2-http, alpha2-objects (permissions), kindle (détection, inventaire, noms FAT, erreurs), kindle-http (liseuse simulée : envoi, déjà présent, livre interdit, lecture seule, débranchée) | pas d'appareil réel (K-03) | Testé |
| 31 | Préférences d'interface (thème, densité, taille du texte) | server.js | Personnalisation | propriétaire | ui_preferences | consolidation (valeurs par défaut, enregistrement, non partagées, valeur invalide → 400, profil étranger → 403) | — | Testé |
| 32 | Réglages de profil | server.js | — | propriétaire | profile_settings | alpha2-http (pas de cible étrangère) | — | Partiel |
| 33 | Comptes, connexion, sessions, secrets | auth-gate.js, accounts.js, account-routes.js | connexion, Compte | tous ; admin (gestion) | charly_accounts, credentials | auth, auth-http, alpha2-http, a21, e2e | — | Testé |
| 34 | Assistant de premier démarrage, diagnostic | setup-routes.js | Assistant, Diagnostic | admin | charly_meta | setup, setup-http, e2e/setup | — | Testé |
| 35 | Installation, configuration, migration, sauvegarde, mise à jour, démarrage, désinstallation | installer.js, config.js, migrations/, backup.js, update.js, control.js, uninstall.js | scripts `.sh` | utilisateur du système | dossiers de Charly | installer, config, migrations, backup, update, control, uninstall (y compris réels en CI) | — | Testé |

## Synthèse

- **35 fonctionnalités** : 28 testées, 7 partielles, 0 non testée. Au départ de la Beta 1, elles étaient 17 testées, 14 partielles et 4 non testées. Les lots 3b et 3c ont couvert l'indexation Calibre, le scan vidéo, la découverte, les préférences, les recommandations par livre, les corrections de dates et les éditions vidéo ; le lot 3d les couvertures, la vérification des métadonnées et les affiches (requêtes externes simulées et désactivation) ; le lot 3e l'export et le Kindle (liseuse simulée).
- Les 7 fonctionnalités partielles dépendent surtout des outils d'administration (K-05), de l'interface (3f) et des performances (3g).
- Aucune anomalie bloquante identifiée par cet inventaire.
- Les tests manquants, en priorité l'indexation Calibre, la découverte et le scan vidéo qui ne sont pas du tout testés, sont planifiés aux lots 3b à 3e.
