#!/usr/bin/env bash
#MISE alias="deps"
#MISE description="Install upstream's npm dependencies when its lockfile changed"
#MISE dir="{{config_root}}"
set -Eeuo pipefail

# shellcheck source=.mise/lib.sh
source ./.mise/lib.sh

# The stamp is the lockfile's hash at the last install; a match means the
# install is current and `npm ci` (a full wipe) is skipped.
stamp="$UPSTREAM/node_modules/.lock-sha256"
want=$(shasum -a 256 "$UPSTREAM/package-lock.json" | cut -d' ' -f1)
if [ "$(cat "$stamp" 2> /dev/null)" = "$want" ]; then
  exit 0
fi
npm --prefix "$UPSTREAM" ci --no-audit --no-fund
echo "$want" > "$stamp"
