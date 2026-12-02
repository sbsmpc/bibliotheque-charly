'use strict';
/* Genre unique et thèmes (v9.1), maquette validée le 28/11/2026.

   Un seul genre par livre, la même liste pour les livres et les BD (il y avait deux listes qui se
   recoupaient). Les anciens « genres » qui décrivent un sujet (dragons, vampires, girly…)
   deviennent des thèmes : plusieurs par livre, pour chercher et recommander, jamais pour cacher.

   Stockage : le genre reste dans book_style (livres) et bd_style (BD), avec les mêmes valeurs des
   deux côtés ; les thèmes vont dans charly_book_themes. La correspondance ci-dessous n'est qu'une
   proposition : l'administrateur la relit et la modifie avant d'appliquer. */

const GENRES = ['fantastique', 'policier', 'humour', 'aventure', 'documentaire', 'science fiction', 'classiques', 'romance', 'historique', 'nouvelles'];
const LABELS = { fantastique: 'Fantastique', policier: 'Policier', humour: 'Humour', aventure: 'Aventure', documentaire: 'Documentaire',
  'science fiction': 'Science-fiction', classiques: 'Classiques', romance: 'Romance', historique: 'Historique', nouvelles: 'Nouvelles' };

// ancienne valeur → { genre, theme } ; genre '' = sans genre.
const MAP = {
  fantastique: { genre: 'fantastique' }, policier: { genre: 'policier' }, humour: { genre: 'humour' }, aventure: { genre: 'aventure' },
  'science fiction': { genre: 'science fiction' }, historique: { genre: 'historique' }, classiques: { genre: 'classiques' },
  romance: { genre: 'romance' }, nouvelles: { genre: 'nouvelles' },
  // regroupés en Documentaire
  enseignement: { genre: 'documentaire' }, 'éducatif': { genre: 'documentaire' }, sociologie: { genre: 'documentaire' },
  philosophie: { genre: 'documentaire' }, 'développement personnel': { genre: 'documentaire' }, 'médical': { genre: 'documentaire' },
  'entreprises et management': { genre: 'documentaire' },
  // sujets → thèmes (avec le genre le plus probable, à vérifier)
  sorcellerie: { genre: 'fantastique', theme: 'Sorcellerie' }, dragons: { genre: 'fantastique', theme: 'Dragons' },
  'loup-garou': { genre: 'fantastique', theme: 'Loups-garous' }, vampire: { genre: 'fantastique', theme: 'Vampires' },
  vikings: { genre: 'historique', theme: 'Vikings' }, dystopie: { genre: 'science fiction', theme: 'Dystopie' },
  girly: { genre: 'romance', theme: 'Girly' }, 'émotions': { genre: '', theme: 'Émotions' }, atypisme: { genre: '', theme: 'Atypisme' },
  traumatismes: { genre: '', theme: 'Traumatismes' }, 'ésotérisme': { genre: '', theme: 'Ésotérisme' },
  autre: { genre: '' }, '': { genre: '' }
};

const label = g => LABELS[g] || (g ? g[0].toUpperCase() + g.slice(1) : 'Sans genre');
const cleanTheme = t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 40);

/** Proposition pour une ancienne valeur ; une valeur inconnue garde son nom comme genre. */
function propose(old) {
  const m = MAP[old];
  if (m) return { genre: m.genre, theme: m.theme || '' };
  return { genre: old, theme: '' };
}

/** Genres autorisés d'un compte après conversion : ceux vers lesquels ses anciens styles mènent. */
// Un ancien style autorisé qui mène à « sans genre » (y compris le style vide) garde visibles les
// livres sans genre : '' pour les livres, 'autre' pour les BD.
function mapAllowed(styles, mapping) {
  const out = new Set();
  for (const s of styles) {
    const g = (mapping[s] ?? propose(s)).genre;
    if (g) out.add(g); else { out.add(''); out.add('autre'); }
  }
  if (styles.includes('autre')) out.add('autre');
  return [...out];
}

module.exports = { GENRES, LABELS, MAP, label, propose, mapAllowed, cleanTheme };
