#!/bin/bash
# Self-hosted GitHub Actions runners for bnfy/blanc on the owner's Mac Studio.
# See docs/ci-self-hosted-macos-runner.md.
#
#   ci-studio-runners.sh install    # as the Studio's admin user; asks for sudo
#   ci-studio-runners.sh status
#   ci-studio-runners.sh uninstall  # unregisters the runners; keeps the account
#
# The runners run as a separate standard account, so pull request code never
# runs as the admin user, whose login keychain holds the Developer ID identity.
set -euo pipefail

REPO=bnfy/blanc
CI_USER=blanc-ci
LABEL=blanc-ci
LABELS_JSON='["self-hosted","macOS","ARM64","blanc-ci"]'
# blanc-studio-1 also takes the jobs that open Blanc windows, one at a time:
# the runners share one login session, and two Electron apps at once take
# focus from each other (docs/ci-self-hosted-macos-runner.md).
GUI_LABEL=blanc-gui
GUI_LABELS_JSON='["self-hosted","macOS","ARM64","blanc-gui"]'
COUNT=${COUNT:-3}
VERSION=2.339.0
SHA256=663c02b9a236af59c56083952e19e0e8a92db6118f6dd6bb57f65bb40085d1a0
TARBALL=/Users/Shared/actions-runner-osx-arm64-$VERSION.tar.gz
RUNNERS=/Users/$CI_USER/actions-runner
AGENT_PREFIX=dev.blanc.ci-studio
PATH=/opt/homebrew/bin:$PATH

die() { echo "error: $*" >&2; exit 1; }
ci_uid() { id -u "$CI_USER" 2>/dev/null; }
logged_in() { who | awk '$2 == "console" {print $1}' | grep -qx "$CI_USER"; }

install() {
  [ "$(id -u)" -ne 0 ] || die "run as the admin user, not root; it asks for sudo itself"
  gh auth status >/dev/null 2>&1 || die "gh isn't signed in"

  if ! shasum -a 256 "$TARBALL" 2>/dev/null | grep -q "^$SHA256 "; then
    curl -fsSL -o "$TARBALL" \
      "https://github.com/actions/runner/releases/download/v$VERSION/actions-runner-osx-arm64-$VERSION.tar.gz"
    shasum -a 256 "$TARBALL" | grep -q "^$SHA256 " || die "runner download doesn't match its published SHA-256"
  fi

  if ! ci_uid >/dev/null; then
    echo "Creating the standard account '$CI_USER'. Choose its password when asked."
    sudo sysadminctl -addUser "$CI_USER" -fullName "Blanc CI" -password -
  fi
  [ -d "/Users/$CI_USER" ] || sudo createhomedir -c -u "$CI_USER" >/dev/null
  local uid; uid=$(ci_uid) || die "account $CI_USER wasn't created"

  for i in $(seq 1 "$COUNT"); do
    local name=blanc-studio-$i dir=$RUNNERS/blanc-studio-$i
    local plist=/Users/$CI_USER/Library/LaunchAgents/$AGENT_PREFIX.$name.plist
    if [ ! -f "$dir/.runner" ]; then
      sudo -u "$CI_USER" -H mkdir -p "$dir"
      sudo -u "$CI_USER" -H tar -xzf "$TARBALL" -C "$dir"
      local token
      local labels=$LABEL
      [ "$i" = 1 ] && labels="$LABEL,$GUI_LABEL"
      token=$(gh api -X POST "repos/$REPO/actions/runners/registration-token" --jq .token)
      sudo -u "$CI_USER" -H env RUNNER_TOKEN="$token" /bin/bash -c "cd '$dir' && ./config.sh \
        --unattended --replace --url 'https://github.com/$REPO' --token \"\$RUNNER_TOKEN\" \
        --name '$name' --labels '$labels' --work _work"
    fi
    # A LaunchAgent in the account's GUI session: the AppKit tests and the
    # Simulator need one, as on GitHub's own macOS images.
    sudo -u "$CI_USER" -H mkdir -p "/Users/$CI_USER/Library/LaunchAgents"
    sudo -u "$CI_USER" -H tee "$plist" >/dev/null <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$AGENT_PREFIX.$name</string>
  <key>ProgramArguments</key><array><string>$dir/run.sh</string></array>
  <key>WorkingDirectory</key><string>$dir</string>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>LimitLoadToSessionType</key><string>Aqua</string>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>$dir/launchd.log</string>
  <key>StandardErrorPath</key><string>$dir/launchd.log</string>
</dict>
</plist>
PLIST
    if logged_in; then
      sudo launchctl bootout "gui/$uid/$AGENT_PREFIX.$name" 2>/dev/null || true
      sudo launchctl bootstrap "gui/$uid" "$plist"
    fi
  done

  if logged_in; then
    echo "Runners started in $CI_USER's session."
  else
    echo
    echo "Last step: log in to 'Blanc CI' once on this Mac (Fast User Switching from"
    echo "the menu bar, or Screen Sharing), then switch back. The runners start at that"
    echo "login and keep running while the account stays logged in."
  fi
  status
  echo
  echo "Switch the jobs over when the runners are online:"
  echo "  gh variable set MAC_RUNNER_LABELS -R $REPO --body '$LABELS_JSON'"
  echo "  gh variable set MAC_GUI_RUNNER_LABELS -R $REPO --body '$GUI_LABELS_JSON'"
}

status() {
  echo "Console sessions: $(who | awk '$2 == "console" {print $1}' | xargs)"
  gh api "repos/$REPO/actions/runners" --jq '.runners[] | "\(.name)\t\(.status)\t\(if .busy then "busy" else "idle" end)\t\([.labels[].name] | join(","))"'
}

uninstall() {
  [ "$(id -u)" -ne 0 ] || die "run as the admin user, not root"
  local uid; uid=$(ci_uid) || die "no $CI_USER account"
  for dir in "$RUNNERS"/blanc-studio-*; do
    [ -d "$dir" ] || continue
    local name; name=$(basename "$dir")
    sudo launchctl bootout "gui/$uid/$AGENT_PREFIX.$name" 2>/dev/null || true
    sudo rm -f "/Users/$CI_USER/Library/LaunchAgents/$AGENT_PREFIX.$name.plist"
    local token
    token=$(gh api -X POST "repos/$REPO/actions/runners/remove-token" --jq .token)
    sudo -u "$CI_USER" -H env RUNNER_TOKEN="$token" /bin/bash -c "cd '$dir' && ./config.sh remove --token \"\$RUNNER_TOKEN\"" || true
    sudo rm -rf "$dir"
  done
  echo "Runners removed. The $CI_USER account is kept; delete it in System Settings if you want."
  echo "Delete MAC_RUNNER_LABELS first, or the jobs will wait for these runners."
}

case "${1:-}" in
  install) install ;;
  status) status ;;
  uninstall) uninstall ;;
  *) die "usage: $0 install|status|uninstall" ;;
esac
