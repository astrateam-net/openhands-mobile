#!/usr/bin/env bash
#MISE description="Build and run the app in the iOS Simulator"
#MISE dir="{{config_root}}/lib/openhands-mobile"
#MISE depends=["up", "deps"]
set -Eeuo pipefail

npx expo prebuild --platform ios --clean --no-install
npx expo run:ios
