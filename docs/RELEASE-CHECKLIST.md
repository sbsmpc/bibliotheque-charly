# Liste de contrôle de publication

> **Le plus simple, sans terminal (aussi depuis le téléphone)** : une fois la PR fusionnée dans main, ouvrez l'onglet **Actions** du dépôt › **Préparer une publication** › **Run workflow**, tapez la version (par exemple `9.0.0-rc.4`) et validez. Le workflow lance les tests, construit et vérifie l'archive, puis crée un **brouillon** dans **Releases** avec les notes de version et l'empreinte, et — dépôt public seulement — une attestation de provenance de l'archive (K-09). Relisez-le et cliquez sur **Publish release** : l'étiquette est créée à ce moment-là. Les étapes ci-dessous restent valables pour publier depuis un poste.

Pour publier une version (préversions 9.0.0-rc.N, puis 9.0.0). Les commandes prennent l'exemple de la 9.0.0-rc.4. **Rien de cette liste n'est exécuté automatiquement** : chaque étape qui touche le dépôt distant ou sa visibilité est à faire par le mainteneur.

## 1. Avant de publier

- [ ] CI verte sur le commit à publier : CI (tests, archive), Validation Alpha 2 (navigateur).
- [ ] Lancés **à la main** (Actions › Run workflow), parce qu'ils coûtent cher en minutes : **Portabilité Linux** (Fedora, Debian, hors ligne, AppImage) et **Windows et macOS** (Windows compte double, macOS dix fois dans l'offre gratuite).
- [ ] `docs/RC1-VALIDATION.md` à jour pour ce commit.
- [ ] Aucune anomalie P0 ni P1 ouverte dans `docs/KNOWN-ISSUES.md`.
- [ ] Vérifications manuelles faites et notées dans KNOWN-ISSUES (pour la 9.0.0 finale) :
  - [ ] K-01 : `./CHARLY.sh service-installer --au-demarrage`, lanceur de bureau et ouverture du navigateur dans une vraie session (Fedora, puis Debian ou Ubuntu) ;
  - [ ] K-03 : envoi et inventaire avec une vraie liseuse Kindle ;
  - [ ] K-04 : lecteur d'écran (Orca), parcours complet au clavier, texte agrandi à 200 % ;
  - [ ] K-14 : recherche de couvertures, de métadonnées et d'affiches avec Internet.
- [ ] Mise à jour essayée sur **une copie** de votre vraie installation (`--simulation`, puis réelle sur la copie), jamais sur l'original.
- [ ] `THIRD_PARTY_NOTICES.md` à jour (`node scripts/dev/notices.js --verifier`).
- [ ] Demandes Dependabot en attente examinées une à une (better-sqlite3 13, express 5, actions GitHub). Elles ne sont **pas** fusionnées pour la RC 1 : chacune doit passer toute la CI.

## 2. Construire et vérifier l'archive

Sur le commit à publier, dans une copie propre du dépôt :

```
git status --short                       # doit être vide
npm ci
npm run check && npm test
node scripts/package.js --sortie dist
node scripts/package.js --verifier dist/Bibliotheque_Charly_v9.0.0-rc.4.zip
cat dist/Bibliotheque_Charly_v9.0.0-rc.4.zip.sha256
```

L'archive est reproductible : la même empreinte doit sortir de la CI (job « archive », artefact `archive-candidate`) et de votre machine. Si les deux diffèrent, ne publiez pas : cherchez d'abord pourquoi.

## 3. Fusionner (par le mainteneur)

> 9.0.0-rc.1 : publiée le 26/11/2026 (préversion et tag `v9.0.0-rc.1` créés par le mainteneur). Fusion dans `develop` puis `main` faite le 26/11/2026, à la demande du mainteneur (CI verte sur `main`). Les tags `v9.0.0-alpha.3`, `v9.0.0-beta.1` et `v9.0.0-rc.1` sont créés localement, mais leur envoi a été refusé par l'environnement de développement : il reste à les pousser depuis votre poste (étape 4), puis à créer la publication GitHub et, éventuellement, à changer la visibilité (étape 5).

```
git checkout develop && git merge --no-ff feature/v9-alpha3-beta-rc
git push origin develop                  # CI complète sur develop
git checkout main && git merge --no-ff develop
git push origin main
```

## 4. Étiqueter et publier (par le mainteneur)

```
git tag -a v9.0.0-rc.4 -m "Bibliothèque Charly 9.0.0-rc.4"
git push origin v9.0.0-rc.4
gh release create v9.0.0-rc.4 --prerelease --title "Bibliothèque Charly 9.0.0-rc.4" \
  --notes-file docs/RELEASE-NOTES-9.0.0-rc.4.md \
  dist/Bibliotheque_Charly_v9.0.0-rc.4.zip dist/Bibliotheque_Charly_v9.0.0-rc.4.zip.sha256
```

Les tags locaux `v9.0.0-alpha.3` et `v9.0.0-beta.1` sont des points de contrôle de développement ; poussez-les seulement si vous voulez les garder visibles.

## 5. Rendre le dépôt public (décision du mainteneur)

C'est la seule étape **irréversible** : une fois le dépôt ouvert, il peut être cloné et copié. Tout se vérifie avant.

### 5a. Ce qui devient visible

Toutes les branches et tous les tags, l'historique complet, les tickets et pull requests avec leurs commentaires, les journaux et artefacts de GitHub Actions (conservés 90 jours par défaut).

- [ ] Analyse de **toutes les branches distantes** refaite juste avant le passage, puisque des commits ont été ajoutés depuis l'audit. Méthode et derniers résultats : docs/RC1-SECURITY-AUDIT.md, section « Dépôt et historique Git ».
- [ ] Branches inutiles fermées : anciennes branches de travail déjà fusionnées, branches Dependabot (fusionnées ou fermées avec une explication).
- [ ] Anciens runs GitHub Actions relus. Supprimez ceux dont le journal décrit votre machine (`gh run list`, puis `gh run delete <id>`).
- [ ] Textes des tickets et pull requests relus.

### 5b. Réglages GitHub à faire avant d'ouvrir

- [ ] **Branche `main` protégée** (Settings → Branches ou Rules) : pull request obligatoire, contrôles exigés : `Tests`, `Archive`, `Navigateur`, `Fedora 41`, `Debian 12`, push forcé et suppression interdits.
- [ ] **Actions** (Settings → Actions → General) :
  - jeton `GITHUB_TOKEN` en **lecture seule** par défaut ;
  - **approbation obligatoire** avant d'exécuter les workflows des pull requests venant de forks (« Require approval for all outside collaborators ») ;
  - interdiction aux workflows de créer ou d'approuver des pull requests.
- [ ] **Sécurité** (Settings → Code security) : signalement privé des vulnérabilités (SECURITY.md y renvoie), *secret scanning* avec *push protection*, alertes Dependabot.
- [ ] Description du dépôt, sujets (*topics*) et site affichés ; wiki désactivé si inutile.

### 5c. Vitrine

- [ ] Préversion publiée (étape 4), avec l'archive et son empreinte.
- [ ] README, licence, THIRD_PARTY_NOTICES, SECURITY, CONTRIBUTING et CODE_OF_CONDUCT présents sur `main`.

### 5d. Le passage

- [ ] Settings → General → *Danger Zone* → *Change visibility* → *Public*.
- [ ] Vérifiez depuis une fenêtre de navigation privée, sans être connecté : README, publication, page de signalement de vulnérabilité.

## 6. Après la publication

- [ ] Télécharger l'archive depuis la page de publication et vérifier : `sha256sum -c Bibliotheque_Charly_v9.0.0-rc.4.zip.sha256`.
- [ ] Installer depuis cette archive sur une machine propre, ou lancer `./DEMO.sh`.
- [ ] Annoncer la version candidate et recueillir les retours avant la 9.0.0.
