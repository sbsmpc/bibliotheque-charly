# Problèmes connus et limites

État à la version candidate v9.0.0-rc.1 (26/11/2026). Niveaux de priorité selon le cahier des charges (P0 bloquant à P3 mineur).

Aucune anomalie P0 ni P1 n'est ouverte. Ouvertes : 5 P2 et 10 P3 ; résolues pendant la Beta 1 : K-06 et K-07 ; pendant la RC 1 : K-15.

| ID | Prio | Limite | Contournement / suite |
|---|---|---|---|
| K-01 | P2 | Le service systemd utilisateur, le lanceur de bureau et l'ouverture automatique du navigateur n'ont pas été vérifiés dans une vraie session de bureau | À valider manuellement sur Fedora et Debian/Ubuntu (Beta 1) |
| K-02 | P2 | Windows et macOS non testés | **Résolu en 9.2** : suite complète en CI sur Windows et macOS, installation Windows réelle (docs/COMPATIBILITE.md). Reste : un essai sur de vrais ordinateurs familiaux |
| K-03 | P2 | Transfert et inventaire Kindle testés avec une liseuse simulée (dossier et montage fictifs), pas avec un appareil réel | Essai manuel avec une vraie liseuse avant RC 1 |
| K-04 | P2 | Audit automatique d'accessibilité sans violation (axe, WCAG 2.2 AA, 3 rôles, 3 largeurs), **écrans de la Gestion compris depuis la 9.1** ; lecteur d'écran, clavier complet et texte à 200 % non vérifiés à la main | docs/ACCESSIBILITE.md ; vérification manuelle à faire |
| K-05 | P2 | ~~Routes d'administration vérifiées pour le rôle seulement~~ | **9.1** : test d'entrées invalides sur les 88 routes d'administration (tests/admin-fuzz.test.js) ; l'administrateur voit tout le catalogue par conception |
| K-06 | — | Résolu (lot 3h) : `logLevel` appliqué | — |
| K-07 | — | Résolu (lot 3h) : aucune route ne renvoie plus le message d'une erreur interne ; référence consignée au journal | — |
| K-08 | P3 | Le retour arrière après une mise à jour avec migration exige la restauration de la sauvegarde : les modifications faites depuis sont perdues (elles sont conservées à côté) | Comportement documenté (docs/MISE-A-JOUR.md) |
| K-09 | P3 | Le manifeste des sauvegardes et le `SHA256SUMS` des paquets détectent les altérations accidentelles, pas une falsification délibérée | **9.1** : chaque archive publiée reçoit une attestation de provenance GitHub (`gh attestation verify <archive> --repo sbsmpc/bibliotheque-charly`, ou `node scripts/verifier-archive.js <archive>`), **dès que le dépôt est public** (GitHub la réserve aux offres Enterprise pour un dépôt privé). Les sauvegardes restent protégées par empreintes. |
| K-10 | P3 | Après migration, les comptes autres que l'administrateur sont désactivés jusqu'à ce qu'il leur attribue un secret | Guidé par l'assistant de premier démarrage |
| K-11 | P3 | ~~Sessions en mémoire : un redémarrage déconnecte tout le monde~~ | **Corrigé en 9.1** : sessions gardées dans le dossier de cache (empreintes seulement) |
| K-12 | P3 | La mise à jour et l'installation nécessitent Internet pour `npm ci` | **Résolu en 9.2 pour Linux x64** : archive `…_linux-x64_hors-ligne.zip`, composants vérifiés compris (docs/INSTALLATION.md, « Ordinateur sans Internet »). Autres systèmes : toujours `npm ci` |
| K-13 | P3 | Requêtes externes : l'adresse résolue est contrôlée avant la requête, pas pendant (changement d'adresse DNS entre les deux non détecté) | Hôtes limités à de grands services publics ; désactivable (`externalMetadata`) |
| K-14 | P3 | Les services externes n'ont été testés qu'avec des réponses simulées ; la redirection des couvertures Open Library vers `*.archive.org` est autorisée mais n'a pas été observée en conditions réelles | Vérification manuelle avec Internet avant RC 1 |
| K-15 | — | Résolu (RC 1) : politique de sécurité du contenu et en-têtes de sécurité (docs/RC1-SECURITY-AUDIT.md, F-01) | — |
| K-16 | P3 | Catalogue : environ 0,2 s à 20 000 livres et 0,6 s à 50 000 (le regroupement des séries porte sur tout le résultat filtré) | Acceptable pour une bibliothèque familiale ; docs/PERFORMANCES.md |
| K-17 | P3 | Mémoire du serveur : environ 580 Mo à 50 000 livres, 280 Mo à 7 000 | docs/PERFORMANCES.md |
| K-18 | P3 | Disque plein pendant une écriture SQLite : couvert par le traitement générique des erreurs (message avec référence), non reproduit en test | docs/DEPANNAGE.md |
| K-19 | P3 | Sous Windows, le test « Synchronisation : aperçu puis bilan » s'interrompt sans message (CI). La synchronisation elle-même fonctionne dans les autres tests Windows (indexation, réindexation) | À comprendre ; test sauté sous Windows en attendant |
