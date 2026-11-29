#!/usr/bin/env bash
#MISE description="Release build with the JavaScript bundled in, installed on a connected iPhone; runs without Metro"
#MISE dir="{{config_root}}/lib/openhands-mobile"
#MISE depends=["up", "deps"]
#USAGE arg "<device>" help="Device UDID (xcrun devicectl list devices)"
set -Eeuo pipefail

# Signed with the team's development profile (the device must be registered on
# the team, which ios:device does on first run), so no Expo account is needed.
# For installs on phones that are not registered, or TestFlight, use ios:build.
: "${APPLE_TEAM_ID:?set APPLE_TEAM_ID in mise.local.toml — Xcode → Settings → Accounts, or developer.apple.com → Membership}"
# shellcheck disable=SC2154  # usage_device is set by mise from the #USAGE spec.
device=$usage_device

npx expo prebuild --platform ios --clean

xcodebuild \
  -workspace ios/OpenHands.xcworkspace \
  -scheme OpenHands \
  -configuration Release \
  -destination "id=$device" \
  -derivedDataPath ios/build \
  -allowProvisioningUpdates \
  -allowProvisioningDeviceRegistration \
  -quiet \
  build

app=ios/build/Build/Products/Release-iphoneos/OpenHands.app
xcrun devicectl device install app --device "$device" "$app"
# A locked phone refuses the launch; the install has already succeeded then.
xcrun devicectl device process launch --device "$device" --terminate-existing \
  "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")" \
  || echo "installed; unlock the phone and open OpenHands"
