# Bibliothèque Charly 9.0.0-rc.4 — notes de version

*Version candidate. Elle remplace la 9.0.0-rc.3 : utilisez-la pour toute nouvelle installation ou mise à jour.*

Une préversion de correction, pendant l'essai en famille. Pour le reste, voir les [notes de la RC 3](RELEASE-NOTES-9.0.0-rc.3.md).

## Corrections

- **Raccourcis vers la Gestion.** Le bouton « Suivi de la famille » de Mes lectures, « Vérifier les livres » et « Résumés manquants » du catalogue, et les liens « ↗ » du panneau d'outils ouvraient les anciens outils ou ne faisaient rien. Ils ouvrent désormais les pages de la Gestion. Le défaut venait d'une ligne datant de la 8.4, trouvée par l'audit d'accessibilité des écrans de la Gestion.
- **« Sauvegarder maintenant »** cliqué deux fois dans la même seconde renvoyait une erreur ; Charly attend désormais la seconde suivante.

## Mettre à jour

Depuis une version 7.22, 8.x ou une 9.0.0-rc :

1. Vérifiez l'empreinte : `sha256sum -c Bibliotheque_Charly_v9.0.0-rc.4.zip.sha256`.
2. Décompressez l'archive dans un nouveau dossier, **ouvrez un nouveau terminal**, arrêtez Charly (`systemctl --user stop bibliotheque-charly`), puis lancez :
   ```
   ./METTRE_A_JOUR_SANS_EFFACER.sh --simulation "<votre installation>"
   ./METTRE_A_JOUR_SANS_EFFACER.sh "<votre installation>"
   ```
   et relancez Charly (`systemctl --user start bibliotheque-charly`).

## Licence

AGPL-3.0-only. Composants tiers : [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
