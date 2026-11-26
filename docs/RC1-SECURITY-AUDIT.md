# Audit de sécurité et de confidentialité — RC 1

Audit du 26 novembre 2026 sur la branche `feature/v9-alpha3-beta-rc` (à partir de v9.0.0-beta.1), selon l'OWASP Top 10 (2021) et les exigences de confidentialité du cahier des charges. Il a été mené par lecture du code, recherches systématiques (motifs SQL, HTML, secrets) et tests automatiques. **Aucun secret détecté n'est reproduit dans ce document.**

## Modèle de menace

Charly est une application familiale **locale**. Le serveur écoute uniquement sur `127.0.0.1` ; on l'utilise depuis un navigateur de la même machine. Les menaces retenues :

1. **Un membre de la famille** (souvent un enfant) qui tente d'accéder à des livres, vidéos ou données qui ne lui sont pas destinés.
2. **Un site web malveillant** ouvert dans le même navigateur, qui tente d'agir sur Charly : CSRF, DNS rebinding, affichage dans un cadre.
3. **Un fichier hostile** : métadonnées d'un livre téléchargé, image, archive de sauvegarde ou de mise à jour.
4. **Un service Internet** interrogé pour les couvertures et affiches, qui répond de façon hostile (SSRF, réponse énorme, redirection).
5. **La fuite de données personnelles** : lectures des enfants, noms, chemins, dans les journaux, les rapports ou le dépôt.

Hors périmètre : un attaquant qui contrôle déjà le compte système ou la machine.

## Synthèse

| Catégorie OWASP | Constat | Mesures (existantes ou ajoutées) | Preuve |
|---|---|---|---|
| A01 Contrôle d'accès | Correct | Politique déclarative de toutes les routes (`route-policy.json`), refus au démarrage d'une route non déclarée ; visibilité côté serveur (catégorie, style, âge, permissions) ; contrôles objet par objet | route-policy, alpha2-http, alpha2-objects, consolidation, kindle-http ; K-05 |
| A02 Cryptographie | Correct | Secrets hachés par scrypt et sel aléatoire, comparaison à temps constant ; mot de passe d'au moins 12 caractères, PIN d'au moins 6 chiffres ; jeton de session de 256 bits | auth, family |
| A03 Injection | **2 défauts corrigés (F-02, F-03)** | Requêtes SQL paramétrées ; les fragments dynamiques viennent de listes fermées ; valeurs échappées avant `innerHTML` | robustness-http, security-headers |
| A04 Conception | Correct | Données locales, sauvegarde avant migration, mise à jour réversible, aucune suppression de fichiers utilisateur | migrations, backup, update |
| A05 Configuration | **Défaut corrigé (F-01, K-15)** | CSP stricte pour les scripts, en-têtes de sécurité, `x-powered-by` retiré, erreurs internes masquées | security-headers, robustness-http, navigateur sans violation CSP |
| A06 Composants | Correct | 3 dépendances directes ; `npm audit` à chaque envoi : 0 vulnérabilité | CI |
| A07 Authentification | Correct | Blocage progressif après 5 échecs (jusqu'à 32 min), plafond global de 30 tentatives par minute, sessions limitées à 8 h (30 min d'inactivité), révocation au changement de secret ou de droits, cookie `HttpOnly` `SameSite=Strict` | auth, auth-http |
| A08 Intégrité | Correct | Paquets de mise à jour et archives vérifiés (SHA256SUMS), sauvegardes avec manifeste ; altération accidentelle détectée (pas une falsification délibérée, K-09) | package, update, backup |
| A09 Journalisation | Correct | Erreurs internes consignées avec une référence, jamais renvoyées ; aucun secret ni corps de requête au journal ; niveau réglable | robustness |
| A10 SSRF | Correct (lot 3d) | Toutes les requêtes sortantes passent par `external-net.js` (HTTPS, hôtes fermés, réseau local refusé, redirections revalidées, tailles et délais bornés), désactivation complète possible | external-net, external-http ; K-13 |

**Aucune vulnérabilité P0 ni P1 ouverte.**

## Constats et corrections

### F-01 — Pas de politique de sécurité du contenu (A05, P2) — corrigé

Constaté au lot 3f (K-15). Les pages contenaient six scripts en ligne, dont l'application principale (90 Ko). Une injection HTML, par exemple via le titre d'un livre téléchargé, aurait donc pu exécuter du script.

Correction :
- les six scripts sont déplacés dans des fichiers ;
- toutes les réponses portent `Content-Security-Policy` avec `script-src 'self'`, sans `unsafe-inline` ni `unsafe-eval`, plus `object-src 'none'`, `base-uri 'none'` et `frame-ancestors 'none'` ;
- s'y ajoutent `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy` et `Permissions-Policy` (caméra, micro, géolocalisation, etc. désactivés) ;
- images : seulement le site lui-même ; les hôtes d'affiches sont ajoutés, pour l'aperçu proposé à l'administrateur, si et seulement si `externalMetadata` est actif.

Vérifié : les trois parcours navigateur échouent à la moindre violation CSP, et aucune n'apparaît. Un test refuse tout script en ligne, attribut `on…` ou lien `javascript:` dans les pages.

Risque accepté : les styles en ligne restent autorisés (`style-src 'unsafe-inline'`), car l'interface en génère beaucoup. Sans script possible, le risque se limite à une altération de l'affichage.

### F-02 — Clés héritées dans les paramètres de tri et de filtre (A03, P3) — corrigé

`GET /api/books?sort=constructor` et `GET /api/admin/books?issue=__proto__` (ou `sort=…`) faisaient lire une propriété héritée d'objet JavaScript, une fonction, insérée telle quelle dans la requête SQL. Le résultat était une erreur SQL (500). Ce n'était pas exploitable comme injection, car le texte inséré n'est pas contrôlé par l'utilisateur, mais c'était un défaut d'entrée non validée. Correction : `Object.hasOwn` sur les trois tables concernées. Test : robustness-http.

### F-03 — Valeurs insérées sans échappement dans le HTML (A03, P3) — corrigé

Deux affichages de l'administration (résumé d'une série, notification « Série … mise à jour ») inséraient le nom de série et les catégories sans échappement. Ces valeurs viennent de l'administrateur ou des métadonnées Calibre. Elles sont maintenant échappées. Les autres insertions relevées par la recherche systématique utilisent déjà l'échappement ou `textContent`.

### Points vérifiés sans défaut

- **CSRF et DNS rebinding** : tout appel qui modifie exige l'en-tête `Origin` du site, et l'en-tête `Host` doit être `localhost` ou `127.0.0.1` avec le bon port.
- **Chemins de fichiers** : confinement à la racine, liens symboliques refusés sous la racine, ouverture sans suivre les liens, copie sans écrasement (file-safety, kindle).
- **Images reçues** : signature, type annoncé et décodage vérifiés, puis ré-encodage ; taille et nombre de pixels bornés.
- **Envois** : corps JSON limité à 2 Mo, formulaire de connexion à 4 Ko.
- **Fichiers statiques** : fichiers cachés jamais servis, pas d'index de dossier.

## Confidentialité

| Exigence | État |
|---|---|
| Aucune télémétrie, aucune mesure d'audience | Vérifié par recherche dans le code : aucune requête sortante du serveur hors `external-net.js`, en dehors des contrôles locaux de démarrage (`127.0.0.1`). L'installation et la mise à jour exécutent `npm ci`, qui contacte le registre npm (K-12) |
| Internet non indispensable | Toutes les fonctions locales marchent avec `externalMetadata=false` ; aucune requête n'est alors émise (external-http) |
| Données envoyées aux services externes | ISBN, titre, auteur, titre de vidéo ; jamais de profil, d'âge, d'historique, de chemin ni de cookie (docs/SERVICES-EXTERNES.md) |
| Aperçu des affiches | Le navigateur de l'administrateur charge directement les images proposées depuis les hôtes d'affiches ; ces hôtes voient l'adresse IP de la maison. C'est documenté, et désactivé avec `externalMetadata=false` |
| Diagnostic | Export anonymisé (chemins, nom du compte système, identifiants remplacés), sans données de lecture, jamais envoyé automatiquement |
| Journaux | Ni secret, ni corps de requête ; les erreurs internes peuvent contenir des titres de livres (journal local uniquement) |
| Erreurs récentes (administration) | Seulement méthode, forme de la route, code et heure |
| Liste des comptes avant connexion | Les noms des comptes sont visibles sur l'écran de connexion (choix de l'avatar), par conception ; accessible seulement depuis la machine |

## Dépôt et historique Git

Recherche dans les 64 commits de toutes les branches, ajouts compris. Seuls des chiffres sont reportés ici, aucun contenu.

| Recherche | Résultat |
|---|---|
| Bases de données, `.env`, `operator.hash`, clés, archives | Aucune ; seuls 3 schémas SQL de test (structure seule, 0 ligne de données) |
| Clés privées, jetons GitHub/AWS/Slack/OpenAI | 0 |
| Empreintes de secrets (formats de Charly) | 0 |
| Mot de passe écrit en clair | 1 : mot de passe fictif d'un ancien test, retiré depuis ; ce n'est pas un secret réel |
| Chemins personnels `/home/…` | Uniquement des exemples fictifs de la documentation et des tests |
| Adresses électroniques | Uniquement des domaines de test réservés et les identités Git des auteurs (adresses `noreply`) |
| Noms des profils de la base de production v7.22 | Aucun des 6 noms dans aucun commit |
| Titres de livres de la base de production (échantillon de 300) | 0 retrouvé dans l'historique |

**Nouvelle analyse du 26/11/2026, avant le passage en public** : toutes les branches distantes (11, dont Dependabot) et les 86 commits qu'elles contiennent. Résultats :
- 0 clé, 0 jeton, 0 empreinte de secret ;
- 0 des 6 noms de profils réels ;
- 0 titre réel sur un échantillon de 300.

Seule trouvaille : des détails de l'installation du mainteneur (dossier d'installation, nom du service, nom d'un ancien paquet, taille de la bibliothèque), introduits le jour même par le commit `81250fa`, celui des correctifs de la migration réelle. Ils sont neutralisés dans le commit suivant, mais restent dans l'historique de `develop` et de la branche de travail. Ils ne sont pas sur `main`. Ce sont des informations peu sensibles ; le mainteneur décide s'il faut réécrire ces commits avant de rendre le dépôt public.

La base de production n'a servi qu'à une migration d'essai sur une copie temporaire, supprimée ensuite ; seul le schéma (sans données) est versionné dans les tests.

Nettoyage : trois fichiers périmés sont retirés (`scripts/operator.sh` et `scripts/prerequis.sh`, remplacés par l'installateur ; `docs/charly.service.example`, remplacé par `./CHARLY.sh service-installer`). Les rapports de développement restent dans le dépôt, mais ne sont pas inclus dans l'archive (`.gitattributes`).

Conclusion : **aucune réécriture de l'historique n'est nécessaire.** Elle n'aurait de toute façon pas été faite sans votre accord.

## Risques acceptés et suites

| ID | Risque | Décision |
|---|---|---|
| K-05 | 23 routes d'administration vérifiées pour le rôle, pas objet par objet | L'administrateur a, par conception, accès à tout le catalogue |
| K-09 | Les empreintes détectent une altération accidentelle, pas une falsification délibérée | Comparer l'empreinte de l'archive publiée avec celle annoncée sur la page de publication |
| K-11 | Sessions en mémoire | Un redémarrage déconnecte tout le monde, sans autre effet |
| K-13 | Adresse DNS contrôlée avant la requête, pas pendant | Hôtes limités à de grands services publics ; désactivable |
| — | Styles en ligne autorisés par la CSP | Pas d'exécution de script possible |
| — | Pas de HTTPS | Écoute limitée à `127.0.0.1` ; le trafic ne quitte pas la machine |
