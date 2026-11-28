#!/usr/bin/env bash
#MISE alias="bump"
#MISE description="Move the pinned upstream to a new commit and restack the series"
#MISE dir="{{config_root}}"

#   mise run bump               # to the tip of upstream main
#   REF=<sha> mise run bump     # to a given commit
#
# Upstream cuts no tags, so the pin is a commit. A conflict stops the refresh
# loop: `quilt push -f`, fix the *.rej hunks, `quilt refresh`, then
# `CONTINUE=1 mise run bump` to restack the rest without moving the pin again.

set -Eeuo pipefail

# shellcheck source=.mise/lib.sh
source ./.mise/lib.sh

# Collision means upstream now ships a path the overlay owns — a finding, not a
# workspace problem.
function check_overlay_collisions() {
  local collisions="" f
  while read -r f; do
    if git -C "$UPSTREAM" cat-file -e "HEAD:$f" 2> /dev/null; then
      collisions="$collisions $f"
    fi
  done < <(cd "$OVERLAY" && find . -type f ! -name .DS_Store | sed 's|^\./||')
  if [ -n "$collisions" ]; then
    echo >&2 "upstream now ships a file at a path the overlay owns:$collisions"
    echo >&2 "decide per file whether ours is still needed before continuing."
    return 1
  fi
}

# One patch at a time, refreshed against the new base so context is rewritten
# rather than carried as fuzz. Stops at the first patch that will not apply.
function refresh_patches() {
  local -i exit_code=0
  while
    quilt push > /dev/null 2>&1
    ! ((exit_code = $?))
  do
    quilt refresh
  done
  case $exit_code in
    2) ;;
    *)
      echo >&2 "$(quilt next) does not apply: quilt push -f, fix the *.rej hunks, quilt refresh, re-run"
      return $exit_code
      ;;
  esac
}

function main() {
  local from to
  from=$(upstream_rev)
  if [[ ! ${CONTINUE-} ]]; then
    mise run down
    git -C "$UPSTREAM" fetch --quiet origin main
    git -C "$UPSTREAM" checkout --quiet "${REF:-origin/main}"
  fi
  to=$(upstream_rev)
  echo "upstream: $from -> $to ($(upstream_version))"

  check_overlay_collisions
  refresh_patches
  mise run overlay

  echo
  echo "- [ ] Re-justify every patch (keep / shrink / merge / drop)"
  echo "- [ ] mise run check"
  echo "- [ ] git log $from..$to in $UPSTREAM — read what upstream changed"
}

main "$@"
