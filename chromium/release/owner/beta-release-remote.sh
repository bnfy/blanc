#!/bin/bash
# The daily Blanc Beta release, on the Mac Studio, in one SSH session from the
# owner's MacBook Pro (owner/remote/beta-release.command starts it; owner,
# 2026-11-14: one command per release). It runs every step of the release
# prepared by daily/beta-prep.mjs, in order, from where a stopped run left off
# (daily/release-steps.mjs), and never runs a step that already ran.
#
# Owner-only steps stay the owner's: the Mac Studio password (sudo for the
# outbound check, then the login keychain), the typed "tag and draft" and
# "publish" confirmations in release.mjs, and the Sigstore sign-in. Secrets
# arrive as SSH environment (LC_*) from 1Password on the MacBook Pro, are moved
# into shell variables and cleared from the environment at once, and reach only
# the stage that needs them. Nothing secret is printed, logged or put on argv.
set -uo pipefail
BASE="${BLANC_STUDIO_BASE:-$HOME/Projects/Blanc}"
cd "$BASE/repo" || exit 1
NODE=${BLANC_NODE:-/usr/local/bin/node}
# Over SSH the search path is only the system folders: gh is in Homebrew
# (beta.5 stopped at draft without it, 2026-11-15). release-bin routes cosign's
# browser helper to Safari.
export PATH="$BASE/repo/scripts/release-bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
MARKER="$BASE/records/RELEASE-IN-PROGRESS"

APPLE_ID_VALUE=${LC_BLANC_APPLE_ID:-}; APPLE_PW_VALUE=${LC_BLANC_APPLE_PW:-}; SPARKLE_KEY_VALUE=${LC_BLANC_SPARKLE_KEY:-}
unset LC_BLANC_APPLE_ID LC_BLANC_APPLE_PW LC_BLANC_SPARKLE_KEY
forget() { unset APPLE_ID_VALUE APPLE_PW_VALUE SPARKLE_KEY_VALUE APPLE_ID APPLE_APP_SPECIFIC_PASSWORD BLANC_SPARKLE_KEY; }
COSIGN_BIN=""
trap 'forget; [ -z "$COSIGN_BIN" ] || rm -rf "$COSIGN_BIN"' EXIT

[ -f "$MARKER" ] || { echo "No release is prepared on the Mac Studio. Nothing ran. Tell Claude."; exit 1; }
WORK=$("$NODE" -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).work)' "$MARKER")
VERSION=$("$NODE" -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).version)' "$MARKER")
N=${VERSION##*.}
STATUS="$BASE/records/beta$N-release-status.txt"
EV="$BASE/evidence/foundation"
note() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" >> "$STATUS"; }
touch "$STATUS"; chmod 600 "$STATUS"
stop() { note "$1 FAILED"; echo; echo "STOPPED at: $1. $2 Tell Claude; running this again picks up from here."; exit 1; }
next() { "$NODE" chromium/release/daily/release-steps.mjs next "$WORK"; }
stage() { "$NODE" chromium/release/release.mjs "$1" "$WORK"; }
# The tools of the GitHub and Sigstore steps, checked when one is next: gh,
# and the checksum-verified cosign v3.1.3 (runbook, lessons from beta.2,
# item 3), linked for this run only; nothing is installed.
COSIGN=${BLANC_COSIGN:-"$HOME/Documents/ChatGPT/Blanc Browser/Chromium Preview/tools/cosign"}
COSIGN_SHA256=77bbab240111761d50044f37541da0734d964dfe5f092cab6d584663c912372e
release_tools() {
  command -v gh >/dev/null || stop "$1" "gh isn't installed on the Mac Studio. Nothing ran."
  [ -n "$COSIGN_BIN" ] && return
  [ -f "$COSIGN" ] && [ "$(shasum -a 256 "$COSIGN" | cut -c1-64)" = "$COSIGN_SHA256" ] \
    || stop "$1" "cosign is missing or doesn't match its recorded checksum. Nothing ran."
  COSIGN_BIN=$(mktemp -d /private/tmp/blanc-cosign.XXXXXX) && ln -s "$COSIGN" "$COSIGN_BIN/cosign" && export PATH="$COSIGN_BIN:$PATH"
}

echo "Blanc Beta $VERSION"
STEP=$(next) || stop "planning" "The release folder could not be read."
if [ "$STEP" = done ]; then echo "This release is already public."; exit 0; fi
echo "Next step: $STEP"
echo

# Part waivers in standing.json for this beta, with the owner's reasons (empty
# when none applies): owner, 2026-12-06, beta.16 only.
part_waiver() {
  "$NODE" --input-type=module -e 'import {loadStanding, partWaiver} from "./chromium/release/standing.mjs"; console.log(partWaiver(loadStanding(), process.argv[1], process.argv[2]) ?? "")' "$VERSION" "$1"
}
IN_SESSION=$(part_waiver outbound-isolation/pf-run) || stop "planning" "standing.json could not be read."

# The Mac Studio password, at most twice, before anything runs: sudo (only while
# the outbound check is still due and runs under pf) and the login keychain (codesign, gh).
if [ "$STEP" = outbound ] && [ -z "$IN_SESSION" ]; then
  echo "Type your Mac Studio password for the outbound check (sudo)."
  sudo -v || stop "sudo" "Nothing ran."
fi
echo "Type your Mac Studio password again to open its keychain."
security unlock-keychain "$HOME/Library/Keychains/login.keychain-db" || stop "keychain" "Nothing ran."

while :; do
  STEP=$(next) || stop "planning" "The release folder could not be read."
  [ "$STEP" = done ] && break
  echo; echo "== $STEP"; note "$STEP started"
  case "$STEP" in
    outbound)
      mkdir -p "$EV/beta$N"
      if [ -n "$IN_SESSION" ]; then
        # The owner's in-session check instead of the pf run (standing.json
        # partWaivers "outbound-isolation/pf-run"), on the candidate the
        # outbound folder holds, in this (the owner's active) session.
        OUT="$EV/beta$N/outbound-active-session"
        [ ! -e "$OUT" ] || stop outbound "$OUT already exists; move it aside to run the check again."
        "$NODE" chromium/tests/outbound/active-session.mjs "/Users/Shared/blanc-outbound/beta/Blanc Beta.app" "$OUT" > /dev/null \
          || stop outbound "The beta reached something it shouldn't have, or the in-session check was incomplete."
        "$NODE" -e 'const fs=require("fs");const r=JSON.parse(fs.readFileSync(process.argv[1]));fs.writeFileSync(process.argv[2],JSON.stringify({method:"active-session",waiver:{part:"outbound-isolation/pf-run",reason:process.argv[3]},...r},null,2)+"\n",{flag:"wx"})' \
          "$OUT/active-session-report.json" "$EV/beta$N/outbound-report.json" "$IN_SESSION" || stop outbound "The report could not be written."
      else
        START=$(date +%s)
        sudo sh /Users/Shared/blanc-outbound/repo/chromium/tests/outbound/beta-root-remote.sh || stop outbound "The firewall rule is off."
        RUN=""
        for dir in /Users/Shared/blanc-outbound/results/beta-*; do
          [ -f "$dir/user.log" ] && [ "$(stat -f %B "$dir")" -ge "$START" ] && grep -q ' Done' "$dir/user.log" && RUN=$dir
        done
        [ -n "$RUN" ] || stop outbound "No finished run was found."
        # The tested app's own update feed: Sparkle's check of it is the beta's to make.
        FEED=$(/usr/libexec/PlistBuddy -c 'Print :SUFeedURL' "/Users/Shared/blanc-outbound/beta/Blanc Beta.app/Contents/Info.plist") \
          || stop outbound "The tested app has no update feed."
        # A part waiver in standing.json for this beta (owner, 2026-12-06: the
        # browser controls, beta.16 only) is passed on with the owner's reason.
        WAIVE=$(part_waiver outbound-isolation/browser-controls) || stop outbound "standing.json could not be read."
        "$NODE" chromium/tests/outbound/analyze-beta.mjs "$RUN" --feed "$FEED" ${WAIVE:+--waive-browser-controls "$WAIVE"} > "$EV/beta$N/outbound-report.json.tmp" \
          && mv -n "$EV/beta$N/outbound-report.json.tmp" "$EV/beta$N/outbound-report.json" \
          || { rm -f "$EV/beta$N/outbound-report.json.tmp"; stop outbound "The beta reached something it shouldn't have, or the run was incomplete."; }
      fi
      ;;
    notarize-app|notarize-dmg)
      [ -n "$APPLE_ID_VALUE" ] && [ -n "$APPLE_PW_VALUE" ] || stop "$STEP" "1Password didn't send the Apple values."
      APPLE_ID=$APPLE_ID_VALUE APPLE_APP_SPECIFIC_PASSWORD=$APPLE_PW_VALUE APPLE_TEAM_ID=XYGUCY4498 stage "$STEP" || stop "$STEP" "Nothing was published."
      ;;
    dmg|preflight|sign|manifest)
      stage "$STEP" || stop "$STEP" "See the message above."
      ;;
    draft|publish|verify-public)
      release_tools "$STEP"
      stage "$STEP" || stop "$STEP" "See the message above."
      ;;
    sigstore)
      release_tools "$STEP"
      echo "Open the sign-in address printed below here on the MacBook Pro (Command-click it)."
      stage sigstore || stop sigstore "The draft stays private."
      ;;
    signed-evidence)
      "$NODE" chromium/release/owner/signed-evidence.mjs "$WORK" arm64 "$EV/beta$N-signed" || stop signed-evidence "The notarized DMG did not pass its signature or Gatekeeper check."
      ;;
    sparkle)
      [ -n "$SPARKLE_KEY_VALUE" ] || stop sparkle "1Password didn't send the update key."
      BLANC_SPARKLE_KEY=$SPARKLE_KEY_VALUE stage sparkle || stop sparkle "Nothing was published."
      ;;
    hand-checks*)
      note "$STEP"
      echo "${STEP#hand-checks } is due on this notarized build because its code changed."
      echo "Tell Claude: it starts that check, then run this command again to finish."
      exit 2
      ;;
    gate-evidence)
      "$NODE" chromium/release/gate-evidence.mjs write "$WORK" "$WORK/gate-sources.json" || stop gate-evidence "A gate is not ready."
      ;;
    *) stop "$STEP" "Unknown step." ;;
  esac
  note "$STEP passed"
  if [ "$STEP" = manifest ]; then
    echo; echo "These are the release notes the draft will carry:"; echo
    cat "$WORK/payloads/release-notes.md"; echo
  fi
done
forget
note "done"
echo
echo "Blanc Beta $VERSION is public. Opening the website PR..."
"$NODE" chromium/release/daily/site-pr.mjs "chromium-beta-$VERSION" || echo "The website PR didn't open; Claude will open it."
echo "Done. You can close this window and tell Claude."
