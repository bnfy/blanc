#!/bin/sh
# Outbound isolation of the packaged beta, the part that runs as the test
# user. beta-root-remote.sh starts it as blanc-test in the owner's window-server
# session (Chromium needs one to draw in); blanc-test's own login session works
# too. Run it after `sudo root.sh start` and before `sudo root.sh stop`.
# Controls first and last (they prove the pf block works); between them the
# beta, exactly as a person runs it, for about six minutes
# (beta-scenarios.mjs). Then: sudo root.sh stop, and analyze-beta.mjs.
set -u
DIR=/Users/Shared/blanc-outbound
R=$DIR/repo/chromium
# results/ is the one folder the test user can write in (mode 1777).
OUT=$DIR/results/beta-$(date -u +%Y%m%dT%H%M%SZ)
CFG=$DIR/runtime-config.json
APP="$DIR/beta/Blanc Beta.app"
NODE=/usr/local/bin/node
[ "$(id -un)" = blanc-test ] || { echo "Run this as blanc-test." >&2; exit 1; }
[ -e "$DIR/results/pflog.txt" ] || { echo "Start the pf log first: sudo root.sh start" >&2; exit 1; }
[ -x "$APP/Contents/MacOS/Blanc Beta" ] || { echo "No beta at $APP; run setup.sh --refresh --beta APP first." >&2; exit 1; }
mkdir "$OUT" || { echo "Could not create $OUT." >&2; exit 1; }
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=safe.directory GIT_CONFIG_VALUE_0=$DIR/repo
cd "$R"
stamp() { date -u '+%Y-%m-%dT%H:%M:%SZ'; }
: > "$OUT/user.log"
nettop -L 0 -s 1 -n -x > "$OUT/nettop.csv" 2>/dev/null &
NETTOP=$!
say() { echo "$(stamp) $1" | tee -a "$OUT/user.log"; }
run() { say "$1"; shift; caffeinate -d -i "$@"; }
# The browser controls use the beta itself (release-browser.mjs): in the
# owner's session the Prototype's DCHECKs stop on the owner's unreadable fonts.
run "controls (before)" $NODE tests/outbound/controls.mjs "$CFG" "$OUT/controls-before.json" --browser "$APP"
# The beta keeps its cookie key in the Keychain, and blanc-test's login
# keychain is locked unless blanc-test is logged in, which it no longer needs
# to be (beta-root-remote.sh runs this in the owner's session). A locked
# keychain would put an unlock prompt on the Mac Studio's screen and hold every
# cookie read. So the run gets a keychain of its own: new, empty and unlocked,
# as on a new install, with a random password that lives only in this shell,
# and blanc-test's own keychains are put back when the run ends (2026-12-14).
# That password guards nothing but this run's empty keychain, so it may pass
# through security's arguments.
# (Before, an unsigned beta's changed code hash made the old item prompt too:
# 158.0.8127.37, 2026-11-23.)
RUN_KC=$HOME/Library/Keychains/blanc-outbound-run.keychain-db
LOGIN_KC=$HOME/Library/Keychains/login.keychain-db
restore_keychains() {
  security list-keychains -d user -s "$LOGIN_KC" 2>/dev/null
  security default-keychain -d user -s "$LOGIN_KC" 2>/dev/null
  security delete-keychain "$RUN_KC" 2>/dev/null
}
trap 'kill $NETTOP 2>/dev/null; restore_keychains' EXIT
mkdir -p "$HOME/Library/Keychains"
security delete-keychain "$RUN_KC" 2>/dev/null
KC_PW=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
security create-keychain -p "$KC_PW" "$RUN_KC" &&
  security set-keychain-settings "$RUN_KC" &&
  security unlock-keychain -p "$KC_PW" "$RUN_KC" &&
  security list-keychains -d user -s "$RUN_KC" &&
  security default-keychain -d user -s "$RUN_KC" ||
  { say "could not set up the run's keychain"; exit 1; }
unset KC_PW
say "the run's keychain is $(security default-keychain -d user | tr -d ' "')"
run "beta scenarios" $NODE tests/outbound/beta-scenarios.mjs "$APP" "$OUT" > "$OUT/beta-scenarios.log" 2>&1
run "controls (after)" $NODE tests/outbound/controls.mjs "$CFG" "$OUT/controls-after.json" --browser "$APP"
restore_keychains
say "blanc-test's keychain is back to $(security default-keychain -d user | tr -d ' "')"
# Chromium writes its network logs owner-only; the owner analyzes them.
chmod -R a+rX "$OUT"
say "Done ($OUT). Then: sudo $R/tests/outbound/root.sh stop"
