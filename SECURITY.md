# Sécurité

## Version actuelle

Bibliothèque Charly 9.0.0-alpha.1.
Prépublication privée destinée aux essais locaux.

## Protections disponibles

- Écoute exclusivement sur 127.0.0.1.
- Authentification opérateur obligatoire.
- Mot de passe protégé par scrypt et sel aléatoire.
- Sessions temporaires en mémoire.
- Cookies HttpOnly et SameSite=Strict.
- Contrôle Host et Origin.
- Limitation des tentatives de connexion.
- Révocation des sessions.
- Tests de sécurité automatisés.
- Audit des dépendances npm.

## Limites connues

Les profils de lecture ne sont pas des comptes indépendants.
Les identifiants de profil déclarés par le client ne constituent
pas une frontière de sécurité.

Ne pas exposer Charly au réseau local, à Internet,
à un proxy ou à un tunnel.

Ne pas utiliser cette alpha comme dispositif sécurisé
de contrôle parental.

Les API de fichiers, les accès aux médias et les téléchargements
distants nécessitent encore un audit complet.

## Signalement

Signaler les vulnérabilités en privé au mainteneur,
sans transmettre de données personnelles, de mots de passe
ni de fichiers de configuration sensibles.

Aucun canal public de signalement n'est encore configuré.

Voir docs/V9.md pour les validations et limites de cette version.
