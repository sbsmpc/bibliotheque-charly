# SQLite

`npm run init-db` exécute les créations de tables et migrations existantes de server.js et des modules, puis quitte avant écoute HTTP et synchronisation. Il crée library.sqlite et videos.sqlite dans CHARLY_DATA_DIR (data/ par défaut). Aucun dump personnel n'est fourni. Le code est la source de vérité du schéma, afin d'éviter un SQL divergent.

Sur une installation neuve, vérifier les deux bases : `sqlite3 data/library.sqlite 'PRAGMA integrity_check;'` et `sqlite3 data/videos.sqlite 'PRAGMA integrity_check;'` (adapter le dossier). Export du schéma : `.schema` ; export complet : `.dump`. Pour une sauvegarde cohérente utiliser `.backup` pour chaque base, de préférence service arrêté si une cohérence entre les deux est nécessaire. Conserver aussi .env séparément, et les fichiers de livres/vidéos. Ne jamais committer ces exports.
