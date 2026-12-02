# Traduire Charly

Depuis la 9.2, l'interface de la famille peut s'afficher en anglais : menu de votre avatar › **Langue**. Le choix est propre à chaque navigateur, écran de connexion compris.

Ce qui est traduit aujourd'hui : le cadre (menus, recherche, filtres), le catalogue, la fiche d'un livre, Mes lectures, Mon année, l'accueil et la connexion. Restent en français pour l'instant : la **Gestion** (réservée à l'administrateur), l'**aide** et les messages d'erreur du serveur. Une phrase sans traduction s'affiche simplement en français : rien ne casse.

## Comment ça marche

- Le français est la langue source. Le dictionnaire d'une langue associe chaque phrase française exacte à sa traduction : `public/i18n/en.js`.
- `public/i18n.js` traduit la page au chargement, puis tout ce que les scripts ajoutent ensuite : le texte des éléments, et les attributs `aria-label`, `placeholder`, `title` et `alt`. On n'a donc pas besoin de modifier le code pour traduire une phrase : il suffit de l'ajouter au dictionnaire.
- Une partie variable s'écrit `{n}` : `"{n} ouvrages": "{n} works"` traduit « 12 ouvrages ». Le modèle le plus précis est essayé en premier.
- Les **données ne sont jamais traduites** : titres, auteurs et noms sont dans des éléments `translate="no"`, comme le préconise HTML (les traducteurs automatiques des navigateurs les respectent aussi).
- Dans le code, `CharlyI18n.t('Livres')` donne la traduction d'une phrase, avec variables : `t('{n} ouvrages', { n })`.

## Ajouter une phrase ou une langue

1. Ajoutez la phrase au dictionnaire, en recopiant exactement le français de l'interface (apostrophes et espaces compris).
2. Pour une nouvelle langue : copiez `public/i18n/en.js` en `public/i18n/<code>.js`, traduisez, ajoutez la langue à `LANGS` dans `public/i18n.js` et le fichier dans `public/index.html`.
3. `node --test tests/i18n.test.js` vérifie que chaque phrase du dictionnaire existe bien dans l'interface (sinon elle a changé et sa traduction est à revoir), que les variables correspondent et qu'aucune traduction n'est vide.
