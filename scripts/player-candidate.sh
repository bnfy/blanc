#!/usr/bin/env bash
# Blanc Player's Mac candidate (spec
# docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md): signed
# with Blanc's Developer ID, VMP-signed through EVS and notarized, built
# exactly as a release build would be, then checked. Never published.
# The owner runs it in a visible Terminal, like release.sh: 1Password asks for
# Touch ID once for the notarization credentials.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Commit or set aside changes first: a candidate is built from a commit." >&2
  exit 1
fi

export BLANC_EVS_PYTHON="${BLANC_EVS_PYTHON:-$HOME/.config/evs/venv/bin/python}"
export EVS_CONFIG_FILE="${EVS_CONFIG_FILE:-$HOME/.config/evs/config.json}"
export EVS_CACHE_FILE="${EVS_CACHE_FILE:-$HOME/.config/evs/cache.json}"
[ -x "$BLANC_EVS_PYTHON" ] && [ -f "$EVS_CONFIG_FILE" ] && [ -f "$EVS_CACHE_FILE" ] || {
  echo "The EVS client or account files (BLANC_EVS_PYTHON, EVS_CONFIG_FILE, EVS_CACHE_FILE) are missing." >&2
  exit 1
}

echo "==> Blanc Player candidate from $(git rev-parse --short HEAD)"
node scripts/preflight-mac-signing.mjs --flavor player

if ! OP_BIOMETRIC_UNLOCK_ENABLED=true op signin; then
  echo "1Password sign-in failed; nothing was built." >&2
  exit 1
fi

rm -rf dist
echo "==> Building, VMP-signing and notarizing Blanc Player (Apple Silicon)"
OP_BIOMETRIC_UNLOCK_ENABLED=true \
  op run --env-file=.env.1password --no-masking -- \
  env BLANC_ECS_RELEASE_PIPELINE=1 node scripts/build-ecs-production.cjs --release --flavor player --mac --arm64

echo "==> Checking the candidate"
node scripts/verify-ecs-production-package.cjs --release "dist/mac-arm64/Blanc Player.app"
node scripts/verify-player-candidate.mjs --mac "dist/mac-arm64/Blanc Player.app"

echo "==> Blanc Player candidate ready: dist/mac-arm64/Blanc Player.app and dist/Blanc-Player-*-arm64.dmg"
