#!/bin/sh
# Builds the app into this repository. GitHub Pages serves whatever is on main.
#   ./publish.sh next   puts it at .../next/ to try beside the live one
#   ./publish.sh live   replaces the live one (undo with git revert)
set -eu
cd "$(dirname "$0")"
npm ci
npm run build
case "${1:-}" in
  next) rm -rf ../next; cp -r dist ../next ;;
  # Older files in assets/ stay, because phones may hold the old page for ten minutes.
  live) cp -r dist/. ../; rm -f ../app.js ../sheets.js ../config.js ;;
  *) echo "Say next or live"; exit 1 ;;
esac
