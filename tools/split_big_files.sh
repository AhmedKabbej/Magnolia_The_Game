#!/usr/bin/env bash
# github accepte pas les fichiers de +100mo donc on coupe les gros exr en morceaux de 95mo
# pour les recoller : tools/join_big_files.sh
set -euo pipefail
cd "$(dirname "$0")/.."

CHUNK=95m
LIST=bake_sources/.big_files   # liste des fichiers coupés
touch "$LIST"

find bake_sources -type f -size +95M ! -name '*.part_*' -print0 | while IFS= read -r -d '' f; do
  rm -f "$f".part_*
  split -b "$CHUNK" -a 2 "$f" "$f.part_"
  ( shasum -a 256 "$f" | awk '{print $1}' ) > "$f.sha256"
  echo "$f" >> "$LIST"
  echo "découpé : $f -> $(ls "$f".part_* | wc -l | tr -d ' ') morceaux"
done

# on garde aussi ceux dont l'original a été supprimé
sort -u "$LIST" | while IFS= read -r f; do ls "$f".part_* >/dev/null 2>&1 && echo "$f"; done > "$LIST.tmp"
mv "$LIST.tmp" "$LIST"

# ajoute les gros fichiers dans le .gitignore
GI=.gitignore
touch "$GI"
sed -i '' '/# >>> big files/,/# <<< big files/d' "$GI"
{
  echo "# >>> big files (auto, tools/split_big_files.sh)"
  sed 's#^#/#' "$LIST"
  echo "# <<< big files"
} >> "$GI"
