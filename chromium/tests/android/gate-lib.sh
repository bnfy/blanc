# Copyright 2026 Bananify Creative. MIT; see LICENSE.
# Shared by the gate scripts (sourced). Which of a gate's steps this run takes, so split-gate.sh can
# run one gate across both emulators: BLANC_GATE_ONLY names the only steps to run, BLANC_GATE_SKIP
# steps to leave out (space-separated step names, as each gate's run() names them). A lower gate
# (a step named *-gate) always runs, and inherits both, so the choice reaches every gate in the
# chain. With neither set, every step runs, as before.
gate_wants() {
  local name=$1
  [[ $name == *-gate ]] && return 0
  if [[ -n "${BLANC_GATE_ONLY:-}" && " $BLANC_GATE_ONLY " != *" $name "* ]]; then return 1; fi
  if [[ -n "${BLANC_GATE_SKIP:-}" && " $BLANC_GATE_SKIP " == *" $name "* ]]; then return 1; fi
  return 0
}

# UI Automator sees a page's text only while an accessibility service is on (Chromium 159); each
# emulator gate calls this before its checks. See support/accessibility-on.sh.
GATE_LIB_DIR="$(dirname "${BASH_SOURCE[0]}")"
gate_accessibility_on() { bash "$GATE_LIB_DIR/support/accessibility-on.sh"; }

# A gate checks the APK's own pages: drop pages pushed by chromium/tools/android-pages-push.mjs and
# its --blanc-pages-dir switch, so a leftover push can't stand in for the build. Every gate sources
# this file, so it runs at each gate's start; without a device it does nothing.
gate_clear_pushed_pages() {
  local adb=adb
  command -v adb >/dev/null || adb="$HOME/chromium-android/src/third_party/android_sdk/public/platform-tools/adb"
  "$adb" shell 'rm -rf /data/local/tmp/blanc-pages; f=/data/local/tmp/chrome-command-line; if [ -f $f ]; then sed -i "s# *--blanc-pages-dir=[^ ]*##" $f; fi' >/dev/null 2>&1 || true
}
gate_clear_pushed_pages
