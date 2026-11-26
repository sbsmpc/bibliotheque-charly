# Migration, sauvegarde et restauration

**Référence :** v9.0.0-alpha.1, commit de86d81 (inventaire terminal du 24/11/2026). **Cible :** v9.0.0-alpha.2. **Statut :** spécification de clôture documentaire, 24/11/2026 ; aucune implémentation ni validation dynamique Alpha 2.

## Principes
Migration additive, sans réécriture générale des historiques. Les deux bases restent séparées ; identité unique dans library.sqlite. Les clés nominatives existantes deviennent immuables ; les nouveaux comptes utilisent une clé technique unique, distincte du nom affiché. Une clé supprimée reste réservée (tombstone). Aucun rattachement automatique des orphelins. Aucun secret enfant/adulte généré automatiquement. Admin principal reprend l’empreinte opérateur valide, les autres comptes sont inactifs jusqu’à configuration explicite. Les anciens admins secondaires sont désactivés en attente d’attribution d’un rôle non-admin.

## Inventaire des dépendances historiques
| Base / table | Référence à préserver |
|---|---|
| library / charly_profiles | name, restrictions, date de naissance |
| ratings, profile_settings, ui_preferences | profile |
| charly_reading, charly_reading_log | profile |
| charly_year_plan | profile, added_by |
| charly_shelf | profile |
| charly_parent_picks | child_profile, parent_profile |
| charly_admin_journal | profile |
| charly_debate_events | created_by |
| charly_debate_ratings | profile |
| charly_family_readaloud | activité collective |
| books, categories, charly_author_categories, charly_series_expected, charly_book_summaries | catalogue et métadonnées |
| videos / video_ratings | profile, video_id |
| videos, video_visibility, video_categories | catalogue et masquage |

Inventaire source, pas un export des bases réelles. Examiner aussi vues, index, triggers, colonnes ajoutées et anciennes variantes avant migration ; notamment charly_reading_stars. Préserver les lignes historiques même si un livre manque.

## Schéma logique proposé (pas de DDL exécutable)
| Table library.sqlite | Champs et contraintes essentiels |
|---|---|
| charly_accounts | UUID PK, legacy_key UNIQUE immuable, display_name, role CHECK admin/adult/child, enabled, timestamps, tombstone ; index unique partiel admin |
| charly_credentials | account_id PK/FK, type password/pin, hash salé versionné, must_change, changed_at |
| charly_account_permissions | account_id FK, permission, valeur typée, PK composée |
| charly_login_attempts | account_id PK/FK, échecs, blocked_until, updated_at |
| charly_privacy_settings | account_id PK/FK, préférences de partage explicites |
| charly_reading_shares | account_id, book_id, flags statut/note/commentaire, updated_at, PK composée |
| charly_security_events | id, acteur UUID nullable, type, cible UUID nullable, résultat, date ; aucun secret |

Réutiliser charly_meta pour version et état de migration. Sessions en mémoire. Activer et vérifier foreign_keys pour nouvelles tables ; pas de cascade destructrice sur historiques. Ajouter classification vidéo nullable ou valeur non_classifie par défaut. Prévoir objet de guidage séparé (table additionnelle si nécessaire) : les sept tables ci-dessus ne couvrent pas à elles seules ce besoin. Les données guidées anciennes ambiguës restent privées jusqu’à qualification.

## Procédure proposée (sur copie de test d’abord)
1. Vérifier version, chemins résolus, espace libre, propriétaire et permissions, intégrité des deux bases, présence et format de operator.hash. Identifier explicitement admin principal ; incohérence = arrêt.
2. Arrêter uniquement l’instance concernée et empêcher tout autre écrivain. Sauvegarder les deux bases via SQLite backup, .env, operator.hash, caches d’affiches et couvertures Charly, configuration/service et référence du code. Ne pas copier les fichiers WAL isolément. Répertoire 0700, fichiers 0600, manifeste relatif avec tailles, SHA256, version et date. Vérifier les empreintes et integrity_check. Pas de secrets dans Git.
3. Inventorier schémas réels (sqlite_master, table_info, index_list, foreign_key_list), compteurs, clés et empreintes canoniques des lignes historiques ; relever orphelins, doublons et références invalides sans les publier.
4. Sur copie, créer tables et comptes dans une transaction library ; associer UUID aux profils existants, enregistrer état de migration. Aucun partage historique activé. Ne plus recréer de profils depuis .env après migration.
5. Migrer videos.sqlite séparément, classification non classifiée par défaut, préserver notes et visibilité. WAL ne garantit pas atomicité entre deux fichiers : état durable de migration et barrière de démarrage jusqu’à validation des deux. En cas d’interruption, reprendre uniquement si état vérifié, sinon restaurer la paire.
6. Vérifier integrity_check, foreign_key_check (nouvelles contraintes), compteurs et empreintes historiques, unicité admin, absence de réattribution, classifications, idempotence. Démarrer uniquement si état complet ; test de connexion et lecture sur copie.
7. Import localStorage au premier accès authentifié : proposer uniquement la liste correspondant à la clé historique du compte, validation des IDs et visibilité, déduplication, confirmation serveur avant suppression locale. Ne pas écraser carnet existant. Ne pas importer les clés orphelines. Le stockage navigateur partagé reste accessible via OS/devtools ; pas de garantie rétroactive.

## Retour arrière
Arrêter instance, conserver copie de diagnostic privée de l’état échoué, vérifier manifeste de sauvegarde, restaurer les deux bases et fichiers associés dans un répertoire neuf, vérifier intégrité et permissions, rétablir code/config Alpha 1, démarrer sur port de test puis valider. Ne jamais mélanger une base Alpha 1 et une base Alpha 2. Une restauration de snapshot perd les écritures postérieures : avertissement et accord avant bascule réelle. Aucune procédure automatique destructive sur production. Les médias physiques Calibre/vidéo nécessitent leur propre sauvegarde.

## Critères de sortie
Migration vierge et historique, réexécution sans changement, interruption entre bases, orphelins, renommage, réutilisation du prénom, ancien admin secondaire, restauration vérifiée et absence de modification des originaux. Les scripts renforcés restent à développer ; aucune migration exécutée.
