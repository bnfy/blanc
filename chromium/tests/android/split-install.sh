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
# bundletool opens the console of every emulator its adb server lists before it looks at the one
# named here, so another emulator whose console has stopped answering makes it give up after a
# minute ("Timed out while waiting for ADB"), as emulator-5556 did on December 30 and 31, 2026.
# It therefore gets its own adb server, which looks for emulators no further than this one.
OWN_ADB=(env)
if [[ "$SERIAL" =~ ^emulator-([0-9]+)$ ]]; then
  OWN_ADB=(env ANDROID_ADB_SERVER_PORT=5041 "ADB_LOCAL_TRANSPORT_MAX_PORT=$((BASH_REMATCH[1] + 1))")
  trap '"${OWN_ADB[@]}" adb kill-server >/dev/null 2>&1 || true' EXIT
  "${OWN_ADB[@]}" adb kill-server >/dev/null 2>&1 || true
  "${OWN_ADB[@]}" adb start-server
fi
# Chromium's debug key signs the set, as it signs the gates APK; Play re-signs the real one.
"${OWN_ADB[@]}" "$JAVA" -jar "$BUNDLETOOL" build-apks --bundle="$AAB" --output="$EVIDENCE/gates.apks" --connected-device --device-id="$SERIAL" \
  --adb="$ADB" --ks="$SRC/build/android/chromium-debug.keystore" --ks-pass=pass:chromium --ks-key-alias=chromiumdebugkey --key-pass=pass:chromium --overwrite
"${OWN_ADB[@]}" "$JAVA" -jar "$BUNDLETOOL" install-apks --apks="$EVIDENCE/gates.apks" --device-id="$SERIAL" --adb="$ADB"
# The set is ~340 MB and can be rebuilt from the bundle, whose digest the gate records.
rm -f "$EVIDENCE/gates.apks"
adb -s "$SERIAL" shell pm path "$PACKAGE" | tee "$EVIDENCE/pm-path.txt"
if ! grep -q '/split_chrome\.apk$' "$EVIDENCE/pm-path.txt"; then
  echo "split-install: $PACKAGE was installed without split_chrome.apk, so this is not the split install Play makes" >&2
  exit 1
fi
bash "$HERE/acceptance/run.sh" --installed "$EVIDENCE/acceptance" --tags @F12-1
