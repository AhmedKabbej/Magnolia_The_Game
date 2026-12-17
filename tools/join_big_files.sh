#!/usr/bin/env bash
# recolle les morceaux (a lancer apres un git clone)
set -euo pipefail
cd "$(dirname "$0")/.."

while IFS= read -r f; do
  [ -z "$f" ] && continue
  cat "$f".part_* > "$f"
  if [ -f "$f.sha256" ] && [ "$(shasum -a 256 "$f" | awk '{print $1}')" != "$(cat "$f.sha256")" ]; then
    echo "ERREUR checksum : $f" >&2; exit 1
  fi
  echo "reconstruit : $f"
done < bake_sources/.big_files
