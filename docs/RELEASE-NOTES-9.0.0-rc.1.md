# Bibliothèque Charly 9.0.0-rc.1 — notes de version

*Version candidate : à essayer avant la publication de la 9.0.0. Non publiée.*

Charly 9 transforme la bibliothèque familiale en application **multi-comptes, installable par tous et sûre pour les données**. Tout reste sur votre ordinateur : aucun compte en ligne, aucun abonnement, aucune télémétrie.

## Ce qui change pour la famille

- **Un compte par personne** : mot de passe pour les adultes, PIN pour les enfants. Le carnet de lecture de chacun reste privé, y compris vis-à-vis de l'administrateur, sauf partage volontaire livre par livre.
- **Des enfants protégés pour de vrai** : catégories, styles, âge et permissions sont vérifiés par le serveur, pour les livres comme pour les vidéos (12+, 16+).
- **Installation guidée** : `./INSTALLER.sh` trouve votre bibliothèque Calibre, puis un assistant de premier démarrage crée les comptes de la famille.
- **Vos données d'abord** :
  - sauvegarde cohérente (`./SAUVEGARDER.sh`) et restauration sans écrasement (`./RESTAURER.sh`) ;
  - mise à jour sans effacement, avec retour arrière (`./METTRE_A_JOUR_SANS_EFFACER.sh`) ;
  - reprise d'une installation 7.22 ou 8.4, essayée avec succès sur une copie d'une vraie base (620 lectures sur 620).
- **Plus agréable** : accessibilité contrôlée (WCAG 2.2 AA), téléphone et zoom à 400 %, ambiances claire, sombre et sépia ; accueil jusqu'à 5 fois plus rapide sur les grandes bibliothèques.
- **En cas de souci** : `./DIAGNOSTIC.sh` produit un rapport anonymisé, et les messages d'erreur disent quoi faire.
- **Essayer sans risque** : `./DEMO.sh` ouvre une démonstration avec une famille et des livres fictifs.

## Sécurité et confidentialité

Audit OWASP complet ([docs/RC1-SECURITY-AUDIT.md](RC1-SECURITY-AUDIT.md)) :
- politique de sécurité du contenu ;
- protections contre les sites malveillants ouverts dans le même navigateur ;
- requêtes Internet limitées à quelques services connus et désactivables (`externalMetadata`).

Les données envoyées à ces services sont détaillées dans [docs/SERVICES-EXTERNES.md](SERVICES-EXTERNES.md).

## Installer ou mettre à jour

1. Vérifiez l'empreinte de l'archive : `sha256sum -c Bibliotheque_Charly_v9.0.0-rc.1.zip.sha256`.
2. Décompressez, puis :
   - nouvelle installation : `./INSTALLER.sh` ([docs/INSTALLATION.md](INSTALLATION.md)) ;
   - depuis une version précédente : `./METTRE_A_JOUR_SANS_EFFACER.sh <dossier de l'installation actuelle>` ([docs/MISE-A-JOUR.md](MISE-A-JOUR.md)). Une sauvegarde vérifiée est faite avant toute modification.

Prérequis : Linux (Fedora, Debian ou Ubuntu testés), Node.js 22, une connexion Internet pendant l'installation (`npm ci`).

## Limites connues

Voir [docs/KNOWN-ISSUES.md](KNOWN-ISSUES.md). Principales :
- Windows et macOS : expérimentaux.
- À vérifier à la main avant la 9.0.0 : service systemd et lanceur dans une vraie session de bureau, vraie liseuse Kindle, lecteur d'écran, recherches Internet réelles.
- Un redémarrage de Charly déconnecte tout le monde (sessions en mémoire).

## Licence

AGPL-3.0-only. Composants tiers : [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
