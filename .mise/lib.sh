#!/usr/bin/env bash
# Sourced by the tasks under .mise/tasks/; its variables are read there.
# shellcheck disable=SC2034

# git hands a hook an absolute GIT_DIR, and in a linked worktree that makes
# `git -C lib/openhands-mobile` read the outer index. Every call names its repo.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_OBJECT_DIRECTORY

UPSTREAM=lib/openhands-mobile
OVERLAY=overlay

# Non-comment, non-blank lines of patches/series.
series_entries() {
  grep -v '^[[:space:]]*\(#\|$\)' patches/series
}

# Upstream has no tags; the pin is a commit on main.
upstream_rev() {
  git -C "$UPSTREAM" rev-parse --short HEAD
}

upstream_version() {
  jq -r .version "$UPSTREAM/package.json"
}
