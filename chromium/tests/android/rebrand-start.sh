#!/bin/bash
# Blanc 2.0 rebrand captures of Android's Start Page (Decision #5): a fresh
# launch of an installed build at 1080 × 2400, in Light and Dark, for a
# before-and-after with the desktop captures. Run it on the feature emulator.
#   ANDROID_SERIAL=emulator-5556 chromium/tests/android/rebrand-start.sh <package> <label> <evidence dir>
# <package> is already installed: me.bnfy.blanc for a release's x64 gates APK
# (out/AndroidReleaseX64, its build.json's gatesApk digest), me.bnfy.blanc.dev
# for a dev APK.
# Writes <label>-start-light.png and <label>-start-dark.png, and puts the
# emulator's appearance and screen size back afterwards. A release build opens
# with the first-minute walkthrough (a debug build skips it while
# /data/local/tmp/blanc-walkthrough-off exists), so its cards are stepped
# through the way someone who browses without pairing would. Use an x86_64
# build on the x86_64 emulator: an arm64 release bundle runs translated there
# and its renderer crashes ("Aw, Snap!"), which says nothing about phones.
set -euo pipefail
PACKAGE=$1; LABEL=$2; OUT=$3
SRC=${BLANC_ANDROID_SRC:-$HOME/chromium-android/src}
export PATH=$SRC/third_party/android_sdk/public/platform-tools:$PATH
: "${ANDROID_SERIAL:?name the emulator with ANDROID_SERIAL}"
mkdir -p "$OUT"
restore() { adb shell cmd uimode night no </dev/null >/dev/null 2>&1 || true; adb shell wm size reset </dev/null >/dev/null 2>&1 || true; }
trap restore EXIT
adb shell wm size 1080x2400 </dev/null
for mode in light dark; do
  if [[ $mode == dark ]]; then adb shell cmd uimode night yes </dev/null; else adb shell cmd uimode night no </dev/null; fi
  # A fresh profile each time: the Start Page as someone first sees it.
  adb shell pm clear "$PACKAGE" </dev/null >/dev/null
  adb shell monkey -p "$PACKAGE" -c android.intent.category.LAUNCHER 1 </dev/null >/dev/null
  sleep 10
  for _ in 1 2 3 4 5; do
    adb shell uiautomator dump /sdcard/ui.xml </dev/null >/dev/null 2>&1
    card=$(adb exec-out cat /sdcard/ui.xml </dev/null | grep -o -E 'text="(Browse without pairing|Continue|Not now)"[^>]*bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' | head -1 || true)
    [[ -z $card ]] && break
    read -r x1 y1 x2 y2 <<< "$(grep -o -E '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' <<< "$card" | tr '[],' '   ')"
    adb shell input tap $(( (x1 + x2) / 2 )) $(( (y1 + y2) / 2 )) </dev/null
    sleep 2
  done
  adb exec-out screencap -p </dev/null > "$OUT/$LABEL-start-$mode.png"
  adb shell am force-stop "$PACKAGE" </dev/null
done
