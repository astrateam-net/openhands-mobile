#!/usr/bin/env bash
#MISE description="Release build on EAS, ad-hoc for the devices registered on the Apple team"
#MISE dir="{{config_root}}/lib/openhands-mobile"
#MISE depends=["up", "deps"]
#MISE raw=true
#USAGE arg "[profile]" default="preview" help="eas.json profile: preview (ad-hoc, internal) or development (dev client)"
set -Eeuo pipefail

# The cloud builder evaluates overlay/app.config.ts with the project's EAS
# environment variables (eas env:list), not with this machine's mise env; they
# hold the same OHM_*/EAS_*/APPLE_TEAM_ID/EXPO_PUBLIC_* values.
#
# raw: eas needs the terminal itself; with mise's prefixed output it sees no
# TTY, runs non-interactive and cannot sign in to Apple.
#
# The first build for a profile must run interactively: EAS signs in to the
# Apple account to create the distribution certificate and the ad-hoc profile
# (with the team's registered devices) and keeps them on Expo's servers. Later
# builds reuse them and can run with --non-interactive.
: "${EAS_PROJECT_ID:?EAS_PROJECT_ID is set in mise.toml; run from this repository}"
# shellcheck disable=SC2154  # usage_profile is set by mise from the #USAGE spec.
eas build --platform ios --profile "${usage_profile}"
