# Bibliothèque Charly 9.1.1 — notes de version

*Correctif de la 9.1.0. Utilisez-la à sa place, pour toute installation ou mise à jour.*

## Corrigé

- **La page de connexion répondait « Not Found » après la mise à jour en 9.1.0**, pour une installation rangée sous un dossier caché, comme `~/.local/share/bibliotheque-charly/` (l'emplacement choisi par l'installateur). Charly démarrait et indexait la bibliothèque, mais personne ne pouvait se connecter. Vos données n'ont jamais été touchées.

Pour tout le reste, voir les [notes de la 9.1.0](RELEASE-NOTES-9.1.0.md).

## Mettre à jour

Depuis une 9.1.0, ou depuis une 9.0.0-rc revenue en arrière :

1. Vérifiez l'empreinte : `sha256sum -c Bibliotheque_Charly_v9.1.1.zip.sha256`.
2. Décompressez l'archive dans un nouveau dossier, **ouvrez un nouveau terminal**, arrêtez Charly (`systemctl --user stop bibliotheque-charly`), puis lancez :
   ```
   ./METTRE_A_JOUR_SANS_EFFACER.sh --simulation "<votre installation>"
   ./METTRE_A_JOUR_SANS_EFFACER.sh "<votre installation>"
   ```
   et relancez Charly (`systemctl --user start bibliotheque-charly`).

## Licence

AGPL-3.0-only. Composants tiers : [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
