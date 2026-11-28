#!/usr/bin/env bash
#MISE description="Build a debug app, install it on a connected iPhone, start Metro"
#MISE dir="{{config_root}}/lib/openhands-mobile"
#MISE depends=["up", "deps"]
#USAGE arg "<device>" help="Device UDID (xcrun devicectl list devices)"
set -Eeuo pipefail

# Signing comes from APPLE_TEAM_ID (overlay/app.config.ts). prebuild regenerates
# ios/ from the config, so a changed bundle id or team never needs a manual
# Xcode edit; ios/ is gitignored upstream and is build output here too.
: "${APPLE_TEAM_ID:?set APPLE_TEAM_ID in mise.local.toml — Xcode → Settings → Accounts, or developer.apple.com → Membership}"
# shellcheck disable=SC2154  # usage_device is set by mise from the #USAGE spec.
device=$usage_device

npx expo prebuild --platform ios --clean

# xcodebuild directly, not `expo run:ios`: only it can register a new device on
# the team and refresh the profile (-allowProvisioning*), which a first install
# on a phone needs. Expo then installs the binary and serves the bundle.
xcodebuild \
  -workspace ios/OpenHands.xcworkspace \
  -scheme OpenHands \
  -configuration Debug \
  -destination "id=$device" \
  -derivedDataPath ios/build \
  -allowProvisioningUpdates \
  -allowProvisioningDeviceRegistration \
  -quiet \
  build

npx expo run:ios --device "$device" --binary ios/build/Build/Products/Debug-iphoneos/OpenHands.app
