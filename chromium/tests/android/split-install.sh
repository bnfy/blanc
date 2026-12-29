#!/bin/bash
# Installs a gates bundle the way Google Play does, as the split APKs bundletool picks for the
# connected device, and checks blocking on that install:
#   chromium/tests/android/split-install.sh <ChromePublic.aab> <evidence dir>
# Beta.8 passed every gate on a single APK while Play's split install left the blocker without
# its assets (they live in the chrome split), so the release gate runs this after acceptance.
set -euo pipefail
AAB=$1; EVIDENCE=$2
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=$HOME/chromium-android/src
export PATH=$SRC/third_party/android_sdk/public/platform-tools:$PATH
JAVA=$SRC/third_party/jdk/current/bin/java
BUNDLETOOL=$SRC/third_party/android_build_tools/bundletool/cipd/bundletool.jar
PACKAGE=${BLANC_ANDROID_PACKAGE:-me.bnfy.blanc}
SERIAL=${ANDROID_SERIAL:-$(adb get-serialno)}
ADB=$(command -v adb)
mkdir -p "$EVIDENCE"
# An earlier install (the gate's own APK) would let a broken split set look installed.
adb -s "$SERIAL" uninstall "$PACKAGE" >/dev/null 2>&1 || true
# Chromium's debug key signs the set, as it signs the gates APK; Play re-signs the real one.
"$JAVA" -jar "$BUNDLETOOL" build-apks --bundle="$AAB" --output="$EVIDENCE/gates.apks" --connected-device --device-id="$SERIAL" \
  --adb="$ADB" --ks="$SRC/build/android/chromium-debug.keystore" --ks-pass=pass:chromium --ks-key-alias=chromiumdebugkey --key-pass=pass:chromium --overwrite
"$JAVA" -jar "$BUNDLETOOL" install-apks --apks="$EVIDENCE/gates.apks" --device-id="$SERIAL" --adb="$ADB"
# The set is ~340 MB and can be rebuilt from the bundle, whose digest the gate records.
rm -f "$EVIDENCE/gates.apks"
adb -s "$SERIAL" shell pm path "$PACKAGE" | tee "$EVIDENCE/pm-path.txt"
if ! grep -q '/split_chrome\.apk$' "$EVIDENCE/pm-path.txt"; then
  echo "split-install: $PACKAGE was installed without split_chrome.apk, so this is not the split install Play makes" >&2
  exit 1
fi
bash "$HERE/acceptance/run.sh" --installed "$EVIDENCE/acceptance" --tags @F12-1
