#!/usr/bin/env bash
#MISE description="Release build on EAS, ad-hoc for the devices registered on the Apple team"
#MISE dir="{{config_root}}/lib/openhands-mobile"
#MISE depends=["up", "deps"]
#USAGE arg "[profile]" default="preview" help="eas.json profile: preview (ad-hoc, internal) or development (dev client)"
set -Eeuo pipefail

: "${EAS_PROJECT_ID:?run once: npx eas init (in lib/openhands-mobile), then put the id in mise.local.toml}"
# shellcheck disable=SC2154  # usage_profile is set by mise from the #USAGE spec.
npx eas build --platform ios --profile "${usage_profile}"
