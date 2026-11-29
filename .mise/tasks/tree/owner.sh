#!/usr/bin/env bash
#MISE alias="owner"
#MISE description="Name the owner of a path: overlay, patch, or upstream"
#MISE dir="{{config_root}}"

# Not `quilt annotate`: on a file no patch owns it exits 0 with no attribution,
# which reads the same as an unmodified upstream file.

set -Eeuo pipefail

# shellcheck source=.mise/lib.sh
source ./.mise/lib.sh

function main() {
  local arg=${1-}
  if [ -z "$arg" ]; then
    echo "usage: mise run owner <path>   (relative to the upstream root, lib/openhands-mobile/ or overlay/)" >&2
    return 1
  fi

  # Reduce every accepted spelling to one: relative to the upstream root.
  local rel=${arg#./}
  rel=${rel#"$UPSTREAM"/}
  rel=${rel#"$OVERLAY"/}

  local found=0

  if [ -f "$OVERLAY/$rel" ]; then
    echo "overlay   $rel"
    echo "          ours entirely — upstream has no version of it."
    echo "          edit overlay/$rel; the copy under $UPSTREAM/ is build output."
    found=$((found + 1))
  fi

  local owners
  owners=$(grep -l "^+++ b/$UPSTREAM/$rel\([[:space:]]\|\$\)" patches/*.diff 2> /dev/null \
    | xargs -n1 basename 2> /dev/null || true)
  if [ -n "$owners" ]; then
    echo "patch     $rel"
    # shellcheck disable=SC2001  # indents every line of a multi-line value.
    echo "$owners" | sed 's/^/          /'
    echo "          exists upstream; quilt owns the change. Line-level:"
    echo "          quilt annotate $UPSTREAM/$rel"
    found=$((found + 1))
  fi

  if [ "$found" -eq 0 ]; then
    if git -C "$UPSTREAM" ls-files --error-unmatch "$rel" > /dev/null 2>&1; then
      echo "upstream  $rel"
      echo "          unmodified. Changing it means a patch: quilt add first."
    else
      echo "unowned   $rel"
      echo "          in no patch and not in overlay/. A fresh checkout will not have it."
    fi
  fi

  if [ "$found" -eq 2 ]; then
    echo >&2 "error: owned twice. mise run overlay --check explains why that breaks."
    return 1
  fi
}

main "$@"
