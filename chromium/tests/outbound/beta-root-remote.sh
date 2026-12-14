#!/bin/sh
# The whole beta outbound check from another Mac, over SSH (owner, 2026-11-14:
# the beta release runs from the MacBook Pro, without touching the Mac Studio):
#   ssh -t mac-studio sudo sh /Users/Shared/blanc-outbound/repo/chromium/tests/outbound/beta-root-remote.sh
# The run's processes are the blanc-test user's, so the pf anchor (scoped to
# that user) blocks and logs everything they send off the Mac. They run in the
# window-server session of the account that ran sudo (launchctl asuser into
# its bootstrap and audit session, then sudo -u blanc-test), so blanc-test
# needs no login of its own (owner, 2026-12-14: no more switching the Mac
# Studio's screen to blanc-test and back after every restart). Until then the
# run used blanc-test's own login session, which a restart ended.
# The pf anchor is on only for the run and is turned off when it says Done,
# after 30 minutes without that, or if this is interrupted. Then the owner's
# analysis: analyze-beta.mjs on the run's folder.
set -u
DIR=/Users/Shared/blanc-outbound
HERE=$DIR/repo/chromium/tests/outbound
[ "$(id -u)" = 0 ] || { echo "Run with sudo." >&2; exit 1; }
TEST_UID=$(id -u blanc-test 2>/dev/null) || { echo "No blanc-test user on this Mac." >&2; exit 1; }
# The session to draw in: the account that ran sudo, logged in on this Mac's
# screen (the nightly suites need the same session).
HOST_UID=${SUDO_UID:-}
case "$HOST_UID" in ''|0|"$TEST_UID") echo "Run this with sudo from your own account." >&2; exit 1 ;; esac
HOST_USER=$(id -un "$HOST_UID") || exit 1
ps -axo uid=,comm= | awk -v u="$HOST_UID" '$1 == u && $2 ~ /\/loginwindow$/ {found=1} END {exit !found}' ||
  { echo "$HOST_USER isn't logged in on this Mac's screen. Log in once (Screen Sharing works), then run this again." >&2; exit 1; }
in_session() { launchctl asuser "$HOST_UID" sudo -u blanc-test -H "$@"; }

# Adobe Creative Cloud is built on Chromium too: it resolves names itself
# through the same DNS server as the beta and updates from Google, so its
# blocked packets can't be told apart from the beta's (beta.3's first clean
# run, 2026-11-14). Owner, 2026-11-14: run without it. It runs as blanc-test
# only while blanc-test is logged in; its launch agents then stop for that
# session only (until blanc-test logs in again).
ADOBE='/Applications/Utilities/Adobe Creative Cloud|/Library/Application Support/Adobe|Adobe Desktop Service|CCXProcess|Core Sync'
quiet_adobe() { pkill -u blanc-test -f "$ADOBE" 2>/dev/null; }
if launchctl print "gui/$TEST_UID" >/dev/null 2>&1; then
  for plist in /Library/LaunchAgents/com.adobe.*.plist; do
    [ -e "$plist" ] && launchctl bootout "gui/$TEST_UID" "$plist" 2>/dev/null
  done
fi
for _ in 1 2 3 4 5 6; do quiet_adobe; sleep 5; pgrep -u blanc-test -f "$ADOBE" >/dev/null || break; done
if pgrep -u blanc-test -f "$ADOBE" >/dev/null; then
  echo "Creative Cloud keeps running as blanc-test. Nothing started." >&2; exit 1
fi
echo "Creative Cloud isn't running as blanc-test."
# A browser that waits ~30 s for the window server voids the controls
# (2026-12-06, in a blanc-test session left logged in for days;
# session-check.mjs). Checked before the rule goes on, with the prototype the
# controls use, as blanc-test in the session the run will use.
CHECK_APP="$DIR/prototype/Blanc Prototype.app/Contents/MacOS/Blanc Prototype"
[ -x "$CHECK_APP" ] || CHECK_APP="$DIR/beta/Blanc Beta.app/Contents/MacOS/Blanc Beta"
in_session /usr/local/bin/node "$HERE/session-check.mjs" "$CHECK_APP" "$HOST_USER" ||
  { echo "Nothing started; the firewall rule is off." >&2; exit 1; }
START=$(date +%s)
sh "$HERE/root.sh" start || exit 1
# The pf rule matches blanc-test's sockets only, so every process of the
# tested apps must be blanc-test's. One started for them by another account
# (an XPC service launched in the host session, say) would be outside the
# rule: record any, every second, for analyze-beta.mjs (process-uids.txt).
WATCH=$DIR/results/process-uids.txt
watch_uids() {
  echo "# started $(date -u '+%Y-%m-%dT%H:%M:%SZ'): processes of $DIR/beta and $DIR/prototype not running as uid $TEST_UID"
  while :; do
    now=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
    ps -axo uid=,pid=,comm= | awk -v t="$TEST_UID" -v d="$DIR" -v now="$now" \
      '$1 != t && (index($0, d "/beta/") || index($0, d "/prototype/")) {print now, $0}'
    sleep 1
  done
}
watch_uids > "$WATCH" 2>&1 &
WATCHER=$!
stop() { kill "$WATCHER" 2>/dev/null; chmod a+r "$WATCH" 2>/dev/null; sh "$HERE/root.sh" stop; }
trap 'echo; stop; exit 1' INT TERM HUP
echo "The firewall rule is on, for the blanc-test user only. Starting the run as blanc-test in $HOST_USER's session."
in_session /bin/sh "$DIR/Run beta outbound check.command" > /dev/null 2>&1 &
echo "It takes about 10 minutes. This window turns the rule off when the run finishes."
while :; do
  # Only a run folder made after this started counts.
  for log in "$DIR"/results/beta-*/user.log; do
    [ -f "$log" ] && [ "$(stat -f %B "$(dirname "$log")")" -ge "$START" ] || continue
    printf '\r%s' "$(tail -n 1 "$log" | cut -c1-70)"
    grep -q ' Done' "$log" && { echo; echo "Run finished: $(dirname "$log")"; stop; exit 0; }
  done
  [ $(( $(date +%s) - START )) -lt 1800 ] || { echo; echo "No finished run after 30 minutes; turning the rule off."; stop; exit 1; }
  # A Creative Cloud that comes back would muddy the run: say so, and quit it.
  if pgrep -u blanc-test -f "$ADOBE" >/dev/null; then
    echo; echo "Creative Cloud came back during the run (quit again; tell Claude)."; quiet_adobe
  fi
  sleep 10
done
