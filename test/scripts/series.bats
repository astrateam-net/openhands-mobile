#!/usr/bin/env bats

# Integrity of the patch series. The suite pops and pushes the whole series; it
# restores the state it found, but nothing else may read the tree while it runs.

ROOT="$BATS_TEST_DIRNAME/../.."
PATCHES="$ROOT/patches"
UPSTREAM=lib/openhands-mobile

# File scope, not setup_file: a hook exports GIT_DIR, and the git calls below
# would then read the outer index.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_OBJECT_DIRECTORY

setup_file() {
  cd "$ROOT" || exit 1
  : "${QUILTRC:=$ROOT/.quiltrc}"
  export QUILTRC
  QUILT_STATE_TOP="$(quilt top 2> /dev/null || true)"
  export QUILT_STATE_TOP
}

teardown_file() {
  cd "$ROOT" || exit 1
  quilt pop -a > /dev/null 2>&1 || true
  if [ -n "${QUILT_STATE_TOP:-}" ]; then
    quilt push "$QUILT_STATE_TOP" > /dev/null 2>&1 || true
  fi
}

series_entries() {
  grep -v '^[[:space:]]*\(#\|$\)' "$PATCHES/series"
}

@test "every entry in series exists on disk" {
  local missing=""
  while read -r p; do
    [ -f "$PATCHES/$p" ] || missing="$missing $p"
  done < <(series_entries)
  [ -z "$missing" ] || {
    echo "listed in patches/series but not on disk:$missing"
    false
  }
}

@test "every patch on disk is listed in series" {
  local orphan="" f
  for f in "$PATCHES"/*.diff; do
    [ -e "$f" ] || continue
    series_entries | grep -qxF "$(basename "$f")" || orphan="$orphan $(basename "$f")"
  done
  [ -z "$orphan" ] || {
    echo "on disk but not in patches/series:$orphan"
    false
  }
}

@test "every patch has a header: title, gap, cause at the pin, fix, how to test" {
  local bad="" p
  while read -r p; do
    # The header is everything before the first `Index:` line.
    local header
    header=$(sed '/^Index: /,$d' "$PATCHES/$p")
    [ "$(printf '%s\n' "$header" | grep -c .)" -ge 8 ] || bad="$bad $p(short)"
    printf '%s\n' "$header" | grep -q '^At [0-9a-f]\{7,\}' || bad="$bad $p(no 'At <rev>' cause)"
    printf '%s\n' "$header" | grep -q '^To test' || bad="$bad $p(no 'To test')"
  done < <(series_entries)
  [ -z "$bad" ] || {
    echo "headers missing parts:$bad"
    false
  }
}

@test "every patch touches only lib/openhands-mobile" {
  local bad="" p
  while read -r p; do
    if grep '^+++ ' "$PATCHES/$p" | grep -qv "^+++ b/$UPSTREAM/"; then
      bad="$bad $p"
    fi
  done < <(series_entries)
  [ -z "$bad" ] || {
    echo "paths outside $UPSTREAM in:$bad"
    false
  }
}

@test "the series applies cleanly to the pinned upstream, without fuzz" {
  quilt pop -a > /dev/null 2>&1 || true
  [ -z "$(git -C "$UPSTREAM" status --porcelain --untracked-files=no)" ] || {
    echo "$UPSTREAM has changes no patch owns:"
    git -C "$UPSTREAM" status --short --untracked-files=no
    false
  }
  local p out
  while read -r p; do
    out=$(quilt push "$p" 2>&1) || {
      echo "$p does not apply:"
      echo "$out"
      false
    }
    if echo "$out" | grep -qE 'fuzz|offset'; then
      echo "$p applies with fuzz or offset — quilt refresh it:"
      echo "$out"
      false
    fi
  done < <(series_entries)
}

@test "every patch is refreshed: quilt diff equals the file on disk" {
  quilt pop -a > /dev/null 2>&1 || true
  local p stale=""
  while read -r p; do
    quilt push "$p" > /dev/null 2>&1
    if ! diff -q <(quilt diff -P "$p" 2> /dev/null) <(sed '/^Index: /,$!d' "$PATCHES/$p") > /dev/null; then
      stale="$stale $p"
    fi
  done < <(series_entries)
  [ -z "$stale" ] || {
    echo "edits in the tree not refreshed into:$stale (quilt refresh)"
    false
  }
}

@test "overlay and patches own disjoint paths" {
  run mise run overlay --check
  [ "$status" -eq 0 ] || {
    echo "$output"
    false
  }
}

@test "no overlay path is tracked upstream" {
  local f tracked=""
  while read -r f; do
    git -C "$UPSTREAM" ls-files --error-unmatch "$f" > /dev/null 2>&1 && tracked="$tracked $f"
  done < <(cd overlay && find . -type f ! -name .DS_Store | sed 's|^\./||')
  [ -z "$tracked" ] || {
    echo "upstream ships these overlay paths; make them a patch or drop ours:$tracked"
    false
  }
}
