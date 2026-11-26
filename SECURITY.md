# Sécurité

## Versions suivies

| Version | Corrections de sécurité |
|---|---|
| 9.0.x (à partir de 9.0.0-rc.1) | Oui |
| 9.0.0 alpha et beta | Non : mettre à jour avec `./METTRE_A_JOUR_SANS_EFFACER.sh` |
| 8.x et antérieures | Non : migrer vers la 9 ([docs/MIGRATION.md](docs/MIGRATION.md)) |

## Ce que Charly protège

Charly est une application **locale** : le serveur écoute uniquement sur `127.0.0.1`, et l'on s'en sert depuis un navigateur de la même machine.

- Comptes individuels : mot de passe (12 caractères au moins) ou PIN pour les enfants (6 chiffres au moins), hachés avec scrypt. Blocage progressif après 5 échecs.
- Droits vérifiés par le serveur pour chaque route et chaque livre ou vidéo : catégories, styles, âge et permissions des enfants ; carnets de lecture privés, sauf partage volontaire.
- Protection contre les sites malveillants ouverts dans le même navigateur : contrôle des en-têtes `Host` et `Origin`, cookies `HttpOnly` et `SameSite=Strict`, politique de sécurité du contenu, interdiction de l'affichage dans un cadre.
- Fichiers : accès confinés aux dossiers configurés, liens symboliques refusés, aucun écrasement ; images vérifiées puis ré-encodées.
- Requêtes vers Internet (couvertures, affiches) : liste fermée de services, réseau local refusé, désactivables ([docs/SERVICES-EXTERNES.md](docs/SERVICES-EXTERNES.md)).
- Aucune télémétrie.

Le détail figure dans le rapport d'audit [docs/RC1-SECURITY-AUDIT.md](docs/RC1-SECURITY-AUDIT.md), et les limites connues dans [docs/KNOWN-ISSUES.md](docs/KNOWN-ISSUES.md).

## Ce qu'il ne faut pas faire

- **Ne pas exposer Charly** au réseau local, à Internet, ni derrière un proxy ou un tunnel : il n'est pas conçu pour cela (pas de HTTPS, liste des comptes visible sur l'écran de connexion).
- Ne pas considérer Charly comme un contrôle parental infaillible : il protège contre un enfant qui utilise l'application, pas contre quelqu'un qui a accès aux fichiers de l'ordinateur.

## Signaler une vulnérabilité

Merci de **ne pas ouvrir de ticket public**. Utilisez le signalement privé du dépôt GitHub (onglet *Security*, puis *Report a vulnerability*). Si cette fonction n'est pas disponible, prenez contact avec le mainteneur par GitHub sans donner de détail public.

Décrivez la version, le système, les étapes pour reproduire le problème et son effet. **N'envoyez jamais** de données personnelles, de base `library.sqlite`, de mot de passe ni de fichier de configuration. Le diagnostic anonymisé (`./DIAGNOSTIC.sh` ou bouton « Diagnostic ») suffit en général.

Vous recevrez une réponse dès que possible. La correction est publiée avec une note dans le CHANGELOG, et l'auteur du signalement est remercié s'il le souhaite.
