#!/usr/bin/env bash
# Build the Android APK on a computer with Node 22, JDK 21 and the Android SDK (ANDROID_HOME set).
set -euo pipefail
cd "$(dirname "$0")/.."
npm ci
npm test
npx tsc --noEmit
npx expo prebuild --platform android --no-install
(cd android && ./gradlew assembleRelease --no-daemon)
cp android/app/build/outputs/apk/release/app-release.apk ./EkSeEk.apk
echo "Built ./EkSeEk.apk"
