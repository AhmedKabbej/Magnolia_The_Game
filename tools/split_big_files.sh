#!/usr/bin/env bash
# Découpe chaque fichier > 95 Mo de bake_sources/ en morceaux de 95 Mo
# (fichier.exr.part_aa, .part_ab, ...) pour passer sous la limite GitHub de 100 Mo.
# Les originaux restent sur le disque mais sont ignorés par git (.gitignore).
# Pour reconstruire : tools/join_big_files.sh
set -euo pipefail
cd "$(dirname "$0")/.."

CHUNK=95m
LIST=bake_sources/.big_files   # liste des originaux découpés (lue par .gitignore et join)
: > "$LIST"

find bake_sources -type f -size +95M ! -name '*.part_*' -print0 | while IFS= read -r -d '' f; do
  rm -f "$f".part_*
  split -b "$CHUNK" -a 2 "$f" "$f.part_"
  ( shasum -a 256 "$f" | awk '{print $1}' ) > "$f.sha256"
  echo "$f" >> "$LIST"
  echo "découpé : $f -> $(ls "$f".part_* | wc -l | tr -d ' ') morceaux"
done

# Met à jour le bloc auto-généré du .gitignore
GI=.gitignore
touch "$GI"
sed -i '' '/# >>> big files/,/# <<< big files/d' "$GI"
{
  echo "# >>> big files (auto, tools/split_big_files.sh)"
  sed 's#^#/#' "$LIST"
  echo "# <<< big files"
} >> "$GI"
