# Essayer une version en cours de développement

Pour tester une nouvelle version **sur une copie de vos vraies données**, sans toucher à votre Charly habituel.

## La première fois

```bash
cd ~
git clone https://github.com/sbsmpc/bibliotheque-charly.git charly-essai
cd charly-essai
git checkout feature/v9.1
npm ci
```

## À chaque nouvelle étape

```bash
cd ~/charly-essai
git pull
npm ci
./ESSAYER.sh ~/.local/share/bibliotheque-charly/application
```

Ouvrez ensuite l'adresse affichée, en général **http://127.0.0.1:3031/** (si ce port est déjà pris par un autre programme, l'essai en choisit un autre et l'affiche) (et non `localhost` : ainsi votre session habituelle, sur `localhost:3030`, reste séparée). Connectez-vous avec votre compte habituel.

## Ce que fait l'essai

- Il prend une sauvegarde à chaud de vos données (lecture seule, comme la sauvegarde automatique), puis la restaure dans un dossier d'essai neuf sous `~/.cache/bibliotheque-charly/`.
- Cette version démarre sur la copie, sur le port 3031 : pas de sauvegarde automatique, pas de liseuse, exports dans le dossier d'essai. Votre dossier Calibre et vos vidéos sont seulement lus.
- **Ce que vous modifiez pendant l'essai ne touche pas vos vraies données.**
- `Ctrl+C` arrête l'essai et supprime la copie. Avec `--garder`, la copie est conservée (le chemin s'affiche) ; `--port 3032` choisit un autre port.
