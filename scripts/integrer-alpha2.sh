#!/usr/bin/env bash
set -euo pipefail
umask 077
repo_dir=$(dirname "$(dirname "$(realpath "$0")")")
if [[ $# -lt 4 || "$1" != --source-hors-ligne ]]; then
  printf 'Usage : %s --source-hors-ligne SOURCE DESTINATION_NEUVE ADMIN [CONFIG ...]\n' "$0" >&2
  exit 2
fi
[[ ! -L "$2" && ! -L "$3" ]]
source_dir=$(realpath -e -- "$2")
destination=$(realpath -m -- "$3")
admin=$4
shift 4
configs=("$@")
for index in "${!configs[@]}"; do
  config=${configs[$index]}
  [[ -f "$config" && ! -L "$config" ]]
  configs[$index]=$(realpath -e -- "$config")
done
[[ -d "$source_dir" && "$source_dir" != / && "$destination" != / && -n "$admin" ]]
[[ "$destination" != "$source_dir" && "$destination/" != "$source_dir/"* && ! -e "$destination" && ! -L "$destination" ]]
for file in library.sqlite videos.sqlite operator.hash; do
  [[ -f "$source_dir/$file" && ! -L "$source_dir/$file" ]]
done
if [[ -e "$source_dir/A2.1-MIGRATION.json" ]]; then
  printf 'Une source Alpha 1 hors ligne est requise.\n' >&2
  exit 2
fi
node -e 'if (process.versions.node.split(".")[0]!=="22") process.exit(1)'
mkdir -m 700 -- "$destination"
node "$repo_dir/scripts/a21.js" backup "$source_dir" "$destination/sauvegarde" --offline "${configs[@]}"
node "$repo_dir/scripts/a21.js" verify "$destination/sauvegarde"
node "$repo_dir/scripts/a21.js" migrate "$destination/sauvegarde" "$destination/test" "$admin" > "$destination/migration.json"
printf '%s\n' "$destination/test" > "$destination/test/.alpha2-copie-de-test"
printf 'Sauvegarde et copie migrée disponibles dans %s\n' "$destination"
