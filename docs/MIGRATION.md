# Migrer une installation existante vers Charly 9

## Versions prises en charge

| Vos bases ont été créées par | Niveau de schéma | Migration |
|---|---|---|
| Charly 7.22.0 | 1 | Prise en charge : schéma 1 → 2 → 3 → 4 |
| Charly 8.4.0 ou 9.0.0-alpha.1 | 2 | Prise en charge : schéma 2 → 3 → 4 |
| Charly 9.0.0-alpha.2 à 9.0.x | 3 | Prise en charge : schéma 3 → 4 (ajout d'une table) |
| Charly 9.1.0 ou plus récent | 4 | Déjà à jour |
| Toute autre version, ou une base modifiée à la main | — | **Refusée**, sans aucune modification |

Pour savoir où vous en êtes : `node scripts/schema-check.js <dossier-des-données>` ou `./DIAGNOSTIC.sh`.

## Avant de commencer

1. **Arrêtez Charly.** La migration le vérifie et refuse de démarrer sinon.
2. Vérifiez que `videos.sqlite` existe à côté de `library.sqlite`. Si vous n'avez jamais ouvert la vidéothèque, démarrez une fois votre version actuelle de Charly pour la créer.
3. Pour passer au schéma 3 (comptes individuels), préparez :
   - le nom du profil historique qui deviendra l'**administrateur principal**. Il doit déjà être administrateur dans votre installation actuelle ;
   - le mot de passe de l'administrateur : `node scripts/operator.js <dossier-des-données>` le demande sans l'afficher, puis enregistre son empreinte dans `operator.hash`.

## Simulation (aucune modification)

```
node scripts/migrate.js --simulation --admin "Nom de l'administrateur"
```

La simulation affiche la version détectée, les étapes prévues et ce qui manque éventuellement. Elle ne modifie rien.

## Migration

```
node scripts/migrate.js --admin "Nom de l'administrateur"
```

Les options `--dossier` et `--sauvegardes` permettent de désigner d'autres dossiers que ceux de la configuration.

Déroulement :

1. Identification du schéma. Un schéma inconnu ou une paire bibliothèque/vidéothèque incohérente arrête tout.
2. **Sauvegarde vérifiée** dans le dossier des sauvegardes : `charly-avant-migration-<date>`, avec un manifeste SHA-256 et un contrôle d'intégrité (voir docs/SAUVEGARDE.md).
3. Schéma 1 → 2 : création du suivi de lecture de Charly 8 et reprise des lectures v7, en une seule transaction. Conversion des étoiles :

   | Étoiles | Appréciation |
   |---|---|
   | 4 ou 5 | 😍 |
   | 3 | 👍 |
   | 2 | 😐 |
   | 1 | 👎 |
   | 0 | lu, sans appréciation |

   Le carnet « à lire » devient « envie ». Les dates et commentaires sont repris.
4. Schéma 2 → 3 : création des comptes individuels. L'administrateur reçoit le mot de passe préparé. Les autres comptes sont créés **désactivés** : l'administrateur leur attribue ensuite un mot de passe (adulte) ou un PIN d'au moins six chiffres (enfant). Rien n'est partagé : tout l'historique reste privé.
5. Schéma 3 → 4 (Charly 9.1) : ajout de la table des thèmes des livres. Aucune donnée existante n'est modifiée.
6. Vérifications finales : schéma atteint, intégrité, administrateur unique, cohérence des deux bases. Charly peut ensuite démarrer normalement.

Les tables historiques (`ratings`, `charly_shelf`, `charly_profiles`…) ne sont jamais supprimées ni modifiées.

Relancer la commande sur des bases à jour ne fait rien.

## En cas d'échec

Le message indique l'étape concernée et la sauvegarde à restaurer (voir docs/SAUVEGARDE.md) :

```
./RESTAURER.sh "<sauvegarde>" --installation
```

Ne relancez pas la migration sur des bases dont la migration a été interrompue.

## Retour arrière

Une base migrée ne peut pas être rouverte par une version plus ancienne de Charly. Pour revenir en arrière, restaurez la sauvegarde `avant-migration-…`.

Les lectures enregistrées après la migration ne figurent pas dans cette sauvegarde : elles seraient perdues.

## Vérification sur une base réelle

Le 25/11/2026, une copie d'une base de production v7.22 (620 lectures) a été migrée jusqu'au schéma 3 avec ce moteur :

- 620 lectures reprises sur 620 attendues ;
- tables historiques identiques avant et après ;
- un seul administrateur actif ;
- aucun partage créé.

La copie a été supprimée après l'essai.
