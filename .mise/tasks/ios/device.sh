#!/usr/bin/env bash
#MISE description="Build a debug app, install it on the plugged-in iPhone, start Metro"
#MISE dir="{{config_root}}/lib/openhands-mobile"
#MISE depends=["up", "deps"]
set -Eeuo pipefail

# Signing comes from APPLE_TEAM_ID (overlay/app.config.ts). prebuild regenerates
# ios/ from the config, so a changed bundle id or team never needs a manual
# Xcode edit; ios/ is gitignored upstream and is build output here too.
: "${APPLE_TEAM_ID:?set APPLE_TEAM_ID in mise.local.toml — Xcode → Settings → Accounts, or developer.apple.com → Membership}"
npx expo prebuild --platform ios --clean --no-install
npx expo run:ios --device
