#!/usr/bin/env bash
#MISE description="Typecheck the assembled tree — the gate for overlay/"
#MISE dir="{{config_root}}"
#MISE depends=["up", "deps"]
set -Eeuo pipefail

# An overlay file cannot fail to apply; it breaks when upstream renames
# something it imports. tsc is the only thing that notices.
cd lib/openhands-mobile
npm run typecheck
