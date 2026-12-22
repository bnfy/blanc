#!/usr/bin/env bash
# Blanc Player's release pipeline (spec
# docs/superpowers/specs/2026-12-13-blanc-player-first-release-design.md).
#
# Player is Electron Blanc's source built under its own identity
# (build/player.config.cjs). It is released from a Blanc version that is
# already public: the source tag vX.Y.Z, whose press gate, signing and release
# checks already ran on that exact commit. This script:
# - tags that commit player-vX.Y.Z in bnfy/blanc (immutable; refused if present);
# - builds, VMP-signs and notarizes the Apple Silicon Mac app from a clean
#   worktree of that commit, and checks it (identity, signature, Gatekeeper,
#   stapled ticket, fuses, blocker and compliance payloads, side by side with
#   Blanc, protected playback after a handoff);
# - has the native workflow build, sign (Windows, fail-closed Azure/CSC plus
#   EVS) and check Windows and Linux from that same commit, and downloads their
#   files and provenance from the run;
# - signs the attested RPM in the repository checkout, then checks the
#   complete set (exact names, Windows signature record, updater
#   metadata that only Player accepts), writes SHA256SUMS and the SBOM, and
#   signs the manifest through Sigstore with the pinned identity;
# - creates a draft in bnfy/blanc-player, downloads it back, verifies it again,
#   signs the install file and publishes the verified release, the one
#   Player's updater reads.
# Nothing is ever uploaded to bnfy/blanc's releases, which Blanc's updater reads.
set -euo pipefail
cd "$(dirname "$0")/.."
TOOLING_ROOT="$PWD"

if [ "${BLANC_UBLOCK_INTERNAL_BUILD:-0}" = "1" ]; then
  echo "Internal uBlock validation packages cannot enter the release pipeline." >&2
  exit 1
fi

SOURCE_REPO="bnfy/blanc"
PLAYER_REPO="bnfy/blanc-player"
SOURCE_TAG="${BLANC_PLAYER_SOURCE_TAG:-}"
PLATFORM_CSV="${BLANC_PLAYER_PLATFORMS:-}"
COSIGN_REDIRECT_PORT="${BLANC_COSIGN_REDIRECT_PORT:-49197}"
RELEASE_OPERATOR="${BLANC_RELEASE_OPERATOR:-terminal}"
BLANC_APP_FOR_CHECKS="${BLANC_PLAYER_BLANC_APP:-/Applications/Blanc.app}"

[[ "$SOURCE_TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || {
  echo "BLANC_PLAYER_SOURCE_TAG must name a published stable Blanc release, for example v1.56.1." >&2
  exit 1
}
VERSION="${SOURCE_TAG#v}"
PLAYER_SOURCE_TAG="player-v$VERSION"   # in bnfy/blanc: the source of this Player release
PUBLISH_TAG="v$VERSION"                # in bnfy/blanc-player: the release Player's updater reads
NOTES_FILE="docs/press/release-notes/player-v$VERSION.md"
BUILD_DIR="${BLANC_PLAYER_BUILD_DIR:-$HOME/blanc-player-release-$VERSION}"
MAC_APP="$BUILD_DIR/dist/mac-arm64/Blanc Player.app"
MAC_EXECUTABLE="$MAC_APP/Contents/MacOS/Blanc Player"

if [[ ",$PLATFORM_CSV," == *,linux,* ]] && [ -z "${BLANC_PLAYER_REPOSITORY_CHECKOUT:-}" ]; then
  echo "Linux requires BLANC_PLAYER_REPOSITORY_CHECKOUT pointing to a clean chromium/next checkout." >&2
  exit 1
fi

[ "$(uname -s)" = "Darwin" ] || { echo "Blanc Player releases run on the owner's Mac." >&2; exit 1; }
case "$RELEASE_OPERATOR" in
  terminal)
    if [ "${TERM_PROGRAM:-}" != "Apple_Terminal" ] || [ ! -t 0 ] || [ ! -t 1 ]; then
      echo "Terminal mode requires an interactive Terminal.app window." >&2
      exit 1
    fi
    ;;
  agent)
    if [ ! -t 0 ] || [ ! -t 1 ]; then
      echo "Agent mode requires an interactive PTY; background and non-interactive releases are forbidden." >&2
      exit 1
    fi
    ;;
  *)
    echo "BLANC_RELEASE_OPERATOR must be terminal or agent." >&2
    exit 1
    ;;
esac
# Player's Mac build is Apple Silicon only, and every packaged check launches it.
[ "$(uname -m)" = "arm64" ] || { echo "Blanc Player's Mac build and checks need an Apple Silicon Mac." >&2; exit 1; }

case "$COSIGN_REDIRECT_PORT" in
  ''|*[!0-9]*) echo "BLANC_COSIGN_REDIRECT_PORT must be a numeric loopback port." >&2; exit 1 ;;
esac
if [ "$COSIGN_REDIRECT_PORT" -lt 1024 ] || [ "$COSIGN_REDIRECT_PORT" -gt 65535 ]; then
  echo "BLANC_COSIGN_REDIRECT_PORT must be between 1024 and 65535." >&2
  exit 1
fi
if ! node -e '
  const net = require("node:net");
  const server = net.createServer();
  server.once("error", () => process.exit(1));
  server.listen(Number(process.argv[1]), "127.0.0.1", () => server.close());
' "$COSIGN_REDIRECT_PORT"; then
  echo "Sigstore callback port $COSIGN_REDIRECT_PORT is already in use (a Mac beta release holds 49197 while it runs)." >&2
  exit 1
fi

[ -n "$PLATFORM_CSV" ] || {
  echo "BLANC_PLAYER_PLATFORMS must list mac,windows or mac,windows,linux." >&2
  exit 1
}
IFS=',' read -r -a PLATFORMS <<< "$PLATFORM_CSV"
HAS_MAC=false; HAS_WINDOWS=false; HAS_LINUX=false
for platform in "${PLATFORMS[@]}"; do
  case "$platform" in
    mac) HAS_MAC=true ;;
    windows) HAS_WINDOWS=true ;;
    linux) HAS_LINUX=true ;;
    *) echo "Unknown platform '$platform'; use mac,windows,linux." >&2; exit 1 ;;
  esac
done
$HAS_MAC || { echo "A Blanc Player release always includes the Mac build." >&2; exit 1; }
$HAS_WINDOWS || { echo "The install file requires the Windows installer and the Mac zip." >&2; exit 1; }
git cat-file -e HEAD:build/player-install-key.pub 2>/dev/null || {
  echo "Commit the Player install public key before releasing." >&2
  exit 1
}

# Pin the repository tools and recheck them immediately before signing.
check_repository_checkout() {
  local status
  status=$(git -C "$REPOSITORY_ROOT" status --porcelain)
  [ -z "$status" ] &&
    [ "$(git -C "$REPOSITORY_ROOT" rev-parse HEAD)" = "$REPOSITORY_SHA" ] &&
    [ -x "$REPOSITORY_ROOT/chromium/linux/owner/player-sign-rpm.command" ] &&
    [ -x "$REPOSITORY_ROOT/chromium/linux/owner/player-repository.command" ] &&
    cmp "$REPOSITORY_ROOT/chromium/linux/keys/blanc-repository.asc" "$TOOLING_ROOT/build/player-linux/blanc-repository.asc" || {
      echo "Player needs a clean chromium/next checkout with both repository commands and the matching public key." >&2
      exit 1
    }
}
if $HAS_LINUX; then
  REPOSITORY_ROOT="$(cd "$BLANC_PLAYER_REPOSITORY_CHECKOUT" && pwd -P)"
  REPOSITORY_SHA="$(git -C "$REPOSITORY_ROOT" rev-parse --verify origin/chromium/next)"
  check_repository_checkout
  # Installed alone, Player adds stable Blanc's repository. Before that exists,
  # every apt and dnf refresh on that computer would report an error.
  curl --fail --silent --output /dev/null https://pkg.blanc.day/stable/current.json || {
    echo "Player's Linux packages need stable Blanc's repository. Publish stable Blanc for Linux first." >&2
    exit 1
  }
fi

for var in BLANC_EVS_PYTHON EVS_CONFIG_FILE EVS_CACHE_FILE; do
  [ -n "${!var:-}" ] || { echo "A Player release requires $var for the existing EVS account (VMP signing)." >&2; exit 1; }
done
[ -x "$BLANC_EVS_PYTHON" ] && [ -f "$EVS_CONFIG_FILE" ] && [ -f "$EVS_CACHE_FILE" ] || {
  echo "The EVS client or account files named by BLANC_EVS_PYTHON/EVS_CONFIG_FILE/EVS_CACHE_FILE are missing." >&2
  exit 1
}

for tool in gh op cosign git; do
  command -v "$tool" >/dev/null || { echo "$tool is required." >&2; exit 1; }
done
[ -n "${BLANC_COSIGN_IDENTITY:-}" ] || { echo "BLANC_COSIGN_IDENTITY must be the exact OIDC identity authorized to sign releases." >&2; exit 1; }
[ -n "${BLANC_COSIGN_OIDC_ISSUER:-}" ] || { echo "BLANC_COSIGN_OIDC_ISSUER must name the release signer's OIDC issuer." >&2; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "gh CLI authentication is unavailable in this operator environment." >&2; exit 1; }
gh attestation --help >/dev/null 2>&1 || { echo "This gh has no 'attestation' command; update gh." >&2; exit 1; }

# --- the tooling checkout: this script and its checks, from origin/main ------
if [ -n "$(git status --porcelain)" ]; then
  echo "This checkout has uncommitted changes. Run the release from a clean checkout of origin/main." >&2
  exit 1
fi
git fetch origin --quiet --tags
TOOLING_SHA="$(git rev-parse HEAD)"
[ "$TOOLING_SHA" = "$(git rev-parse origin/main)" ] || {
  echo "HEAD is not origin/main. The release tooling must be the reviewed main." >&2
  exit 1
}
[ -f "$NOTES_FILE" ] || { echo "Checked-in release notes are required: $NOTES_FILE" >&2; exit 1; }

# --- the source: a Blanc release that is already public ---------------------
SOURCE_RELEASE="$(gh release view "$SOURCE_TAG" --repo "$SOURCE_REPO" --json isDraft,isPrerelease --jq '"\(.isDraft) \(.isPrerelease)"' 2>/dev/null || true)"
[ "$SOURCE_RELEASE" = "false false" ] || {
  echo "$SOURCE_TAG is not a published, stable Blanc release in $SOURCE_REPO." >&2
  exit 1
}
SOURCE_SHA="$(git rev-parse "refs/tags/$SOURCE_TAG^{commit}")"
REMOTE_SOURCE_SHA="$(git ls-remote origin "refs/tags/$SOURCE_TAG^{}" | cut -f1)"
[ -n "$REMOTE_SOURCE_SHA" ] || REMOTE_SOURCE_SHA="$(git ls-remote origin "refs/tags/$SOURCE_TAG" | cut -f1)"
[ "$SOURCE_SHA" = "$REMOTE_SOURCE_SHA" ] || {
  echo "The local $SOURCE_TAG ($SOURCE_SHA) differs from $SOURCE_REPO's ($REMOTE_SOURCE_SHA)." >&2
  exit 1
}
[ "$(git show "$SOURCE_SHA:package.json" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>console.log(JSON.parse(d).version))')" = "$VERSION" ] || {
  echo "$SOURCE_TAG's package.json does not say $VERSION." >&2
  exit 1
}
git cat-file -e "$SOURCE_SHA:build/player.config.cjs" 2>/dev/null || {
  echo "$SOURCE_TAG has no Blanc Player identity (build/player.config.cjs)." >&2
  exit 1
}
# Player never reads the install key: this checkout signs with it and Blanc
# checks it. A source without one is fine; one with another key is not.
if git cat-file -e "$SOURCE_SHA:build/player-install-key.pub" 2>/dev/null; then
  git show "$SOURCE_SHA:build/player-install-key.pub" | cmp - build/player-install-key.pub || {
    echo "$SOURCE_TAG has a different Player install public key from the tooling checkout." >&2
    exit 1
  }
fi
if $HAS_LINUX; then
  git cat-file -e "$SOURCE_SHA:build/player-linux/after-install.tpl" 2>/dev/null &&
    git show "$SOURCE_SHA:build/player-linux/blanc-repository.asc" | cmp - build/player-linux/blanc-repository.asc || {
      echo "The source release needs Player's Linux packages and the matching repository key." >&2
      exit 1
    }
fi
# Blanc's release of this commit is recorded, press gate included: Player's
# acceptance scenarios (F64) are part of that gate, so they ran on this commit.
INCIDENT="$(grep -l "$SOURCE_SHA" docs/release-incidents/*-v"$VERSION".md 2>/dev/null | head -n 1 || true)"
[ -n "$INCIDENT" ] || {
  echo "No release record (docs/release-incidents/*-v$VERSION.md) names $SOURCE_SHA; Blanc's release of it must be complete first." >&2
  exit 1
}
PRESS_EVIDENCE="$(grep -m 1 '^Press gate evidence:' "$INCIDENT" || true)"
[ -n "$PRESS_EVIDENCE" ] || { echo "$INCIDENT records no press gate evidence." >&2; exit 1; }

# --- where the release goes ---------------------------------------------------
PLAYER_REPO_STATE="$(gh repo view "$PLAYER_REPO" --json visibility,isArchived --jq '"\(.visibility) \(.isArchived)"' 2>/dev/null || true)"
[ "$PLAYER_REPO_STATE" = "PUBLIC false" ] || {
  echo "$PLAYER_REPO must exist, be public and not archived (found: ${PLAYER_REPO_STATE:-nothing})." >&2
  exit 1
}
gh api "repos/$PLAYER_REPO/commits?per_page=1" --jq '.[0].sha' >/dev/null 2>&1 || {
  echo "$PLAYER_REPO needs one commit (a README) on its default branch for the release tag to point at." >&2
  exit 1
}
# Released versions are immutable in both repositories.
if gh release view "$PUBLISH_TAG" --repo "$PLAYER_REPO" >/dev/null 2>&1 ||
   gh api "repos/$PLAYER_REPO/git/ref/tags/$PUBLISH_TAG" >/dev/null 2>&1; then
  echo "$PLAYER_REPO already has $PUBLISH_TAG. Released versions are immutable." >&2
  exit 1
fi
if git rev-parse -q --verify "refs/tags/$PLAYER_SOURCE_TAG" >/dev/null ||
   git ls-remote --exit-code --tags origin "refs/tags/$PLAYER_SOURCE_TAG" >/dev/null 2>&1; then
  echo "$PLAYER_SOURCE_TAG already exists in $SOURCE_REPO. A Player release is never redone; release a new version." >&2
  exit 1
fi
[ -d "$BLANC_APP_FOR_CHECKS" ] || {
  echo "The side-by-side check needs an installed Blanc at $BLANC_APP_FOR_CHECKS (set BLANC_PLAYER_BLANC_APP)." >&2
  exit 1
}
[ ! -e "$BUILD_DIR" ] || {
  echo "$BUILD_DIR already exists. Move it aside: a release builds in a fresh worktree." >&2
  exit 1
}

echo "==> Authenticating 1Password CLI through the desktop app"
if ! OP_BIOMETRIC_UNLOCK_ENABLED=true op signin; then
  echo "1Password desktop authentication failed. Cancel any manual-account prompt; do not add an account." >&2
  exit 1
fi

echo "==> Blanc Player $VERSION from $SOURCE_TAG ($SOURCE_SHA), platforms=$PLATFORM_CSV, tooling $TOOLING_SHA"
echo "    Inherited from Blanc's release of this commit ($INCIDENT):"
echo "    $PRESS_EVIDENCE"
echo "    Mac architecture: Apple Silicon only (Intel Macs keep Electron Blanc, which plays protected video)."

if command -v caffeinate >/dev/null 2>&1; then caffeinate -dimsu -w $$ & fi

# --- the Mac build, from a clean worktree of the source commit ---------------
echo "==> Creating the build worktree $BUILD_DIR at $SOURCE_SHA"
git worktree add --detach "$BUILD_DIR" "$SOURCE_SHA"
# This release's checks come from the tooling commit; the build inputs never do.
TOOLING_FILES=(
  scripts/verify-release-manifest.mjs
  scripts/verify-player-update-metadata.mjs
  test/desktop/player-drm-smoke.mjs
)
for file in "${TOOLING_FILES[@]}"; do cp "$TOOLING_ROOT/$file" "$BUILD_DIR/$file"; done
cd "$BUILD_DIR"

echo "==> Installing locked dependencies"
npm run ublock:distribution
npm ci

echo "==> Preflighting the macOS identity for Blanc Player"
node scripts/preflight-mac-signing.mjs --flavor player

echo "==> Building, VMP-signing and notarizing Blanc Player (Apple Silicon)"
echo "    1Password desktop-app integration is forced for this command."
if ! OP_BIOMETRIC_UNLOCK_ENABLED=true \
  op run --env-file=.env.1password --no-masking -- \
  env BLANC_ECS_RELEASE_PIPELINE=1 node scripts/build-ecs-production.cjs --release --flavor player --mac --arm64; then
  echo "Signed/notarized Blanc Player build failed. Nothing has been tagged or published." >&2
  exit 1
fi
MAC_ASSETS=(
  "dist/latest-mac.yml"
  "dist/Blanc-Player-$VERSION-arm64-mac.zip"
  "dist/Blanc-Player-$VERSION-arm64-mac.zip.blockmap"
  "dist/Blanc-Player-$VERSION-arm64.dmg"
  "dist/Blanc-Player-$VERSION-arm64.dmg.blockmap"
)
for asset in "${MAC_ASSETS[@]}"; do
  [ -s "$asset" ] || { echo "Expected macOS artifact missing: $asset" >&2; exit 1; }
done

# Every packaged launch from here on has updates disabled.
export BLANC_UPDATE_CHANNEL=ecs-qualification-disabled
echo "==> Checking the signed Mac app"
node scripts/verify-ecs-production-package.cjs --release "$MAC_APP"
node scripts/verify-player-candidate.mjs --mac "$MAC_APP"
node scripts/verify-packaged-compliance.js "$MAC_APP/Contents/Resources"
mkdir -p output/player-release
node test/desktop/player-side-by-side-smoke.mjs --blanc "$BLANC_APP_FOR_CHECKS" --player "$MAC_APP" \
  --evidence "output/player-release/side-by-side-mac.json"
echo "==> Protected playback after a handoff (castLabs VMP lab)"
BLANC_PACKAGED_EXECUTABLE="$MAC_EXECUTABLE" BLANC_ECS_PACKAGE_ROOT="$MAC_APP" node test/desktop/player-drm-smoke.mjs

# --- tag, then the native builds from the same commit ------------------------
cd "$TOOLING_ROOT"
echo "==> Publishing the immutable source tag $PLAYER_SOURCE_TAG for the native builders"
git tag "$PLAYER_SOURCE_TAG" "$SOURCE_SHA"
git push origin "refs/tags/$PLAYER_SOURCE_TAG"

STAGE_DIR="$(mktemp -d)"
VERIFY_DIR="$(mktemp -d)"
cleanup() { rm -rf "$STAGE_DIR" "$VERIFY_DIR"; }
trap cleanup EXIT
for asset in "${MAC_ASSETS[@]}"; do cp "$BUILD_DIR/$asset" "$STAGE_DIR/"; done

WORKFLOW_PLATFORM=windows
if $HAS_LINUX; then WORKFLOW_PLATFORM=all; fi
echo "==> Dispatching Blanc Player's native $WORKFLOW_PLATFORM build(s) against $PLAYER_SOURCE_TAG"
DISPATCHED_AT=$(date -u +%s)
EXPECTED_RUN_TITLE="Release $PLAYER_SOURCE_TAG ($WORKFLOW_PLATFORM)"
gh workflow run release-windows-linux.yml \
  --repo "$SOURCE_REPO" \
  -f mode=release \
  -f flavor=player \
  -f runtime=ecs \
  -f tag="$PLAYER_SOURCE_TAG" \
  -f source_sha="$SOURCE_SHA" \
  -f platform="$WORKFLOW_PLATFORM"
RUN_ID=""
for _attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
  RUN_ID=$(gh run list --repo "$SOURCE_REPO" --workflow=release-windows-linux.yml --event workflow_dispatch --limit 10 \
    --json databaseId,createdAt,displayTitle \
    --jq "map(select(.displayTitle == \"$EXPECTED_RUN_TITLE\" and (.createdAt | fromdateiso8601) >= ($DISPATCHED_AT - 5))) | first | .databaseId // empty")
  [ -n "$RUN_ID" ] && break
  sleep 2
done
[ -n "$RUN_ID" ] || { echo "Workflow dispatch did not register. Nothing has been published." >&2; exit 1; }
echo "==> Waiting for native build run $RUN_ID"
echo "    Its Windows job waits at the ecs-signing environment: approve it under Review deployments on"
echo "    https://github.com/$SOURCE_REPO/actions/runs/$RUN_ID"
# gh run watch stops on a failed API read while the run goes on, so the
# run's own status decides.
gh run watch "$RUN_ID" --repo "$SOURCE_REPO" >/dev/null 2>&1 || true
until [ "$(gh run view "$RUN_ID" --repo "$SOURCE_REPO" --json status --jq .status 2>/dev/null || true)" = completed ]; do
  sleep 30
done
CONCLUSION="$(gh run view "$RUN_ID" --repo "$SOURCE_REPO" --json conclusion --jq .conclusion)"
[ "$CONCLUSION" = success ] || {
  echo "Native build run $RUN_ID ended $CONCLUSION. Nothing has been published; $PLAYER_SOURCE_TAG stays as evidence." >&2
  exit 1
}
gh run download "$RUN_ID" --repo "$SOURCE_REPO" --name "Blanc-Player-Windows-$RUN_ID-release" --dir "$STAGE_DIR"
$HAS_LINUX && gh run download "$RUN_ID" --repo "$SOURCE_REPO" --name "Blanc-Player-Linux-$RUN_ID-release" --dir "$STAGE_DIR"
echo "==> Checking build provenance for the native files"
for file in "$STAGE_DIR"/*; do
  case "$(basename "$file")" in
    latest-mac.yml|Blanc-Player-*-arm64*) continue ;;
  esac
  gh attestation verify "$file" --repo "$SOURCE_REPO" \
    --signer-workflow "$SOURCE_REPO/.github/workflows/release-windows-linux.yml" >/dev/null || {
    echo "No valid provenance from release-windows-linux.yml for $(basename "$file")." >&2
    exit 1
  }
done

if $HAS_LINUX; then
  check_repository_checkout
  RPM_NAME="blanc-player-$VERSION.x86_64.rpm"
  UNSIGNED_RPM="$BUILD_DIR/output/player-release/$RPM_NAME"
  mv "$STAGE_DIR/$RPM_NAME" "$UNSIGNED_RPM"
  echo "==> Signing the RPM with the Linux repository key"
  (cd "$REPOSITORY_ROOT" && chromium/linux/owner/player-sign-rpm.command "$UNSIGNED_RPM" "$STAGE_DIR/$RPM_NAME")
  [ -s "$STAGE_DIR/$RPM_NAME" ] && ! cmp -s "$UNSIGNED_RPM" "$STAGE_DIR/$RPM_NAME" || {
    echo "The repository command did not return a signed RPM." >&2
    exit 1
  }
fi

cd "$BUILD_DIR"
echo "==> Checking the complete Blanc Player release set"
node scripts/verify-release-manifest.mjs --flavor player --dir "$STAGE_DIR" --version "$VERSION" \
  --platforms "$PLATFORM_CSV" --mac-arches arm64
node scripts/verify-player-update-metadata.mjs --dir "$STAGE_DIR" --version "$VERSION" --platforms mac,windows
cp "$MAC_APP/Contents/Resources/runtime-sbom.cdx.json" "$STAGE_DIR/Blanc-Player-$VERSION.cdx.json"
node scripts/create-checksums.mjs "$STAGE_DIR"
echo "==> Signing the complete checksum manifest through Sigstore"
echo "    Safari will open for the GitHub approval; complete the fresh page immediately."
PATH="$TOOLING_ROOT/scripts/release-bin:$PATH" cosign sign-blob --yes \
  --oidc-redirect-url "http://127.0.0.1:$COSIGN_REDIRECT_PORT/auth/callback" \
  --bundle "$STAGE_DIR/SHA256SUMS.sigstore.json" \
  "$STAGE_DIR/SHA256SUMS"
cosign verify-blob --bundle "$STAGE_DIR/SHA256SUMS.sigstore.json" \
  --certificate-identity "$BLANC_COSIGN_IDENTITY" --certificate-oidc-issuer "$BLANC_COSIGN_OIDC_ISSUER" \
  "$STAGE_DIR/SHA256SUMS"
node scripts/verify-release-manifest.mjs --flavor player --dir "$STAGE_DIR" --version "$VERSION" \
  --platforms "$PLATFORM_CSV" --mac-arches arm64

# --- publish to bnfy/blanc-player: draft, read back, verify, then publish ----
cd "$TOOLING_ROOT"
PLAYER_TARGET="$(gh api "repos/$PLAYER_REPO/commits?per_page=1" --jq '.[0].sha')"
echo "==> Creating the draft $PUBLISH_TAG in $PLAYER_REPO"
gh release create "$PUBLISH_TAG" "$STAGE_DIR"/* \
  --repo "$PLAYER_REPO" \
  --title "Blanc Player $VERSION" \
  --target "$PLAYER_TARGET" \
  --notes-file "$NOTES_FILE" \
  --draft
echo "==> Downloading the draft back and verifying it"
gh release download "$PUBLISH_TAG" --repo "$PLAYER_REPO" --dir "$VERIFY_DIR"
cd "$BUILD_DIR"
node scripts/verify-release-manifest.mjs --flavor player --dir "$VERIFY_DIR" --version "$VERSION" \
  --platforms "$PLATFORM_CSV" --mac-arches arm64
node scripts/verify-player-update-metadata.mjs --dir "$VERIFY_DIR" --version "$VERSION" --platforms mac,windows
(cd "$VERIFY_DIR" && shasum -a 256 -c SHA256SUMS >/dev/null)
cmp "$STAGE_DIR/SHA256SUMS" "$VERIFY_DIR/SHA256SUMS"
cosign verify-blob --bundle "$VERIFY_DIR/SHA256SUMS.sigstore.json" \
  --certificate-identity "$BLANC_COSIGN_IDENTITY" --certificate-oidc-issuer "$BLANC_COSIGN_OIDC_ISSUER" \
  "$VERIFY_DIR/SHA256SUMS"
cd "$TOOLING_ROOT"

echo "==> Signing the install file from the verified downloads"
OP_BIOMETRIC_UNLOCK_ENABLED=true op read 'op://Dev/Blanc Player Install Signing/private key' | \
  node scripts/player-install-file.mjs --version "$VERSION" --dir "$VERIFY_DIR" --out "$BUILD_DIR/install"

echo "==> Publishing the verified draft as $PLAYER_REPO's latest release"
gh release edit "$PUBLISH_TAG" --repo "$PLAYER_REPO" --draft=false --prerelease=false --latest

echo "==> Logged-out download smoke"
while IFS= read -r url; do
  [ -n "$url" ] || continue
  curl --fail --silent --show-error --location --head "$url" >/dev/null
done < <(gh api "repos/$PLAYER_REPO/releases/tags/$PUBLISH_TAG" --jq '.assets[].browser_download_url')

echo "==> Published and smoke-checked: https://github.com/$PLAYER_REPO/releases/tag/$PUBLISH_TAG"
echo "    Source: $PLAYER_SOURCE_TAG ($SOURCE_SHA) in $SOURCE_REPO. Build worktree kept for evidence: $BUILD_DIR"
echo "    Next: the post-release checks in docs/blanc-player-release.md."
echo "    Signed install files are in $BUILD_DIR/install."
if $HAS_LINUX; then
  printf '    Next, run these in the repository checkout (%s)\n' "$REPOSITORY_ROOT"
  printf '    chromium/linux/owner/player-repository.command --stable %s\n' "$VERSION"
  printf '    then, for Blanc Beta: chromium/linux/owner/player-repository.command %s\n' "$VERSION"
fi
