# Bibliothèque Charly 9.1.0 — notes de version

*Elle remplace la 9.0.0-rc.4 : utilisez-la pour toute nouvelle installation ou mise à jour.*

La plus grosse version depuis la 9.0 : une Gestion repensée, une aide intégrée, et Charly qui s'installe désormais partout, sans terminal si l'on veut. Le détail complet est dans le [CHANGELOG](../CHANGELOG.md).

## Ce qui change pour la famille

- **Une aide intégrée** : le bouton **?** en haut de Charly, lisible même sans être connecté, avec une recherche. Deux nouvelles pages : « Utiliser Charly au quotidien » et « Gérer la bibliothèque ».
- **Âges, genres et thèmes** (Gestion › Harmoniser) : l'âge conseillé devient une échelle (Tout âge, Enfants, Ado, 16 ans et +, Adultes), une seule liste de genres pour les livres et les BD, des thèmes pour chercher et recommander, et, pour chaque enfant, quelques genres ou thèmes « à éviter » au lieu d'une longue liste de styles autorisés. Chaque réglage montre un aperçu et s'annule.
- **Résumés manquants** complétés depuis Internet, par auteur ou en une fois, annulables.
- **Comptes enfants** : seuls les genres qu'ils peuvent voir leur sont proposés.
- **Personne n'est déconnecté** quand Charly redémarre.

## Ce qui change pour l'administrateur

- **Mise à jour en un clic** (Gestion › Mise à jour de Charly) : déposez l'archive d'une future version, lisez la simulation, cliquez. Retour à la version précédente possible. Cette 9.1.0 est la **dernière à installer par le terminal** pour une installation existante.
- **Trois façons d'installer**, toutes sans compilateur :
  - `Bibliotheque_Charly_v9.1.0.zip` : l'archive habituelle (Linux, Windows, macOS) ;
  - `Bibliotheque_Charly_v9.1.0_linux-x64_hors-ligne.zip` : la même, composants compris, pour un ordinateur sans Internet ;
  - `Bibliotheque_Charly_v9.1.0_x86_64.AppImage` : un seul fichier, Node.js compris, à double-cliquer (Linux).
- **Windows et macOS** : vérifiés par la suite automatique complète (Windows : lanceurs `INSTALLER.cmd`, `CHARLY.cmd`…). Pas encore essayés sur de vrais ordinateurs familiaux : vos retours sont précieux.

## À savoir avant de mettre à jour

- **Node.js 22.13 ou plus récent** est nécessaire (`node -v`). Charly utilise désormais le SQLite intégré à Node.js, à la place d'un module à compiler.
- La 9.1 ouvre une base 9.0 telle quelle. Une fois le **genre unique** appliqué (Gestion), revenir à la 9.0 demande de restaurer une sauvegarde ; Charly en fait une juste avant.
- **Corrigé** : une copie d'essai de Charly (`./ESSAYER.sh`) ou les tests pouvaient arrêter le service systemd de l'installation principale. Ce n'est plus possible.
- Problèmes connus : [KNOWN-ISSUES.md](KNOWN-ISSUES.md) (dont K-19, un test sauté sous Windows).

## Mettre à jour

Depuis une version 7.22, 8.x ou une 9.0.0-rc :

1. Vérifiez l'empreinte : `sha256sum -c Bibliotheque_Charly_v9.1.0.zip.sha256`.
2. Décompressez l'archive dans un nouveau dossier, **ouvrez un nouveau terminal**, arrêtez Charly (`systemctl --user stop bibliotheque-charly`), puis lancez :
   ```
   ./METTRE_A_JOUR_SANS_EFFACER.sh --simulation "<votre installation>"
   ./METTRE_A_JOUR_SANS_EFFACER.sh "<votre installation>"
   ```
   et relancez Charly (`systemctl --user start bibliotheque-charly`).

Les fois suivantes : Gestion › Mise à jour de Charly.

Provenance : `gh attestation verify <archive> --repo sbsmpc/bibliotheque-charly`, ou `node scripts/verifier-archive.js <archive>`.

## Licence

AGPL-3.0-only. Composants tiers : [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
