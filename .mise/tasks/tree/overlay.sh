#!/usr/bin/env bash
#MISE alias="overlay"
#MISE description="Copy our own files into the patched upstream tree"
#MISE dir="{{config_root}}"

# Runs AFTER `quilt push -a`, never before.
#
# overlay/<path> lands at lib/openhands-mobile/<path>: the path under overlay/ is
# the path upstream would have. `--clean` exists because `quilt pop -a` does NOT
# undo a copy: the files are untracked in the submodule and survive a pop.

set -Eeuo pipefail

# shellcheck source=.mise/lib.sh
source ./.mise/lib.sh

function overlay_files() {
  [ -d "$OVERLAY" ] || return 0
  find "$OVERLAY" -type f ! -name .DS_Store | sed "s|^$OVERLAY/||" | sort
}

# Every path any patch touches, relative to the upstream root.
function patched_files() {
  local p
  while read -r p; do
    [ -n "$p" ] || continue
    sed -n "s|^+++ b/$UPSTREAM/\([^[:space:]]*\).*|\1|p" "patches/$p"
  done < <(series_entries) | sort -u
}

# The overlay copies last, so a path owned by both would silently overwrite the
# patch's result.
function check_disjoint() {
  local both
  both=$(comm -12 <(overlay_files) <(patched_files))
  if [ -n "$both" ]; then
    echo "error: these paths are owned by BOTH a patch and the overlay:" >&2
    # shellcheck disable=SC2001  # indents every line of a multi-line value.
    echo "$both" | sed 's/^/  /' >&2
    echo "move the change into the overlay file, or delete the overlay copy." >&2
    return 1
  fi
}

function copy_in() {
  local dest=$1 f
  while read -r f; do
    [ -n "$f" ] || continue
    mkdir -p "$(dirname "$dest/$f")"
    cp "$OVERLAY/$f" "$dest/$f"
  done < <(overlay_files)
}

# A path the overlay owns that git tracks is upstream's — refuse, never delete.
function clean_out() {
  local f removed=0 tracked=""
  while read -r f; do
    [ -n "$f" ] || continue
    [ -e "$UPSTREAM/$f" ] || continue
    if git -C "$UPSTREAM" ls-files --error-unmatch "$f" > /dev/null 2>&1; then
      tracked="$tracked $f"
      continue
    fi
    rm -f "$UPSTREAM/$f"
    removed=$((removed + 1))
  done < <(overlay_files)

  find "$UPSTREAM/src" -type d -empty -delete 2> /dev/null || true

  if [ -n "$tracked" ]; then
    echo "error: upstream now tracks a path the overlay owns:$tracked" >&2
    echo "not deleting it. decide whether ours is still needed." >&2
    return 1
  fi
  echo "overlay: removed $removed files from $UPSTREAM"
}

function main() {
  case ${1-} in
    --check)
      check_disjoint
      echo "overlay: $(overlay_files | wc -l | tr -d ' ') files, disjoint from patches"
      ;;
    --clean)
      clean_out
      ;;
    "")
      check_disjoint
      copy_in "$UPSTREAM"
      echo "overlay: copied $(overlay_files | wc -l | tr -d ' ') files into $UPSTREAM"
      ;;
    *)
      echo "usage: mise run overlay [--check | --clean]" >&2
      return 1
      ;;
  esac
}

main "$@"
