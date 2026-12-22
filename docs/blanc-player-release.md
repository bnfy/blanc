# Releasing Blanc Player

Design: `docs/superpowers/specs/2026-12-13-blanc-player-first-release-design.md`.
Player is released from a Blanc version that is already public, with the same
version number, to the release-only repository `bnfy/blanc-player`.

## Before the first release (once)

1. Create `bnfy/blanc-player`: public, with one commit on its default branch
   (a README saying it holds Blanc Player's releases and that the source is
   in `bnfy/blanc`). Turn off issues and the wiki if you like; nothing else is
   needed. The release script refuses to run until it exists.
2. Merge the PR that adds `scripts/release-player.sh`, so the release tooling
   is on `main`.
3. In Terminal, run `scripts/make-player-install-key.command` once. It saves
   the private key in the Dev vault under Blanc Player Install Signing.
   Commit only `build/player-install-key.pub`. The fork needs that public key.
4. Choose a public stable Blanc release that has the updater policy. The first
   is `v1.56.1`. It doesn't need to contain the public key, which only the
   release tooling and the fork read; if it has one, it must be the same.
   Use its version for the release notes, site data and claims ledger. Leave
   published tags unchanged.
5. Have a clean checkout at `origin/chromium/next` with the repository owner
   commands and the same Linux repository public key as the release source.
6. Publish stable Blanc for Linux first. Installed alone, Player adds stable
   Blanc's repository (`https://pkg.blanc.day/stable/`), and until that exists
   every apt and dnf refresh would report an error. The script refuses Linux
   packages while it is missing.

The first release is Mac and Windows only (owner, December 22, 2026):
`BLANC_PLAYER_PLATFORMS=mac,windows`, without
`BLANC_PLAYER_REPOSITORY_CHECKOUT`. Steps 5 and 6 and the Linux parts below
wait for stable Blanc for Linux. When Linux joins, put its packages back on
the page and in its claims (they are in this repository's history before
December 22, 2026).

## Each release

Use Terminal on an Apple Silicon Mac with a clean checkout of `origin/main`.
Set `VERSION` to the eligible release number without the v, `REPOSITORY_ROOT`
to the absolute path of the repository checkout, and the two Sigstore
variables to the identity and issuer used for Blanc releases.

```bash
BLANC_PLAYER_SOURCE_TAG="v$VERSION" \
BLANC_PLAYER_REPOSITORY_CHECKOUT="$REPOSITORY_ROOT" \
BLANC_PLAYER_PLATFORMS=mac,windows,linux \
BLANC_EVS_PYTHON="$HOME/.config/evs/venv/bin/python" \
EVS_CONFIG_FILE="$HOME/.config/evs/config.json" \
EVS_CACHE_FILE="$HOME/.config/evs/cache.json" \
BLANC_COSIGN_IDENTITY="$BLANC_COSIGN_IDENTITY" \
BLANC_COSIGN_OIDC_ISSUER="$BLANC_COSIGN_OIDC_ISSUER" \
npm run release:player
```

It needs `docs/press/release-notes/player-v<version>.md` on `main`, an
installed Blanc at `/Applications/Blanc.app` (or `BLANC_PLAYER_BLANC_APP`) for
the side-by-side check, and Blanc's release record for the source version.

What it asks of you, in order:

1. **1Password** (Touch ID), once at the start and once for notarization.
2. **Review deployments** on the native run's Windows job (`ecs-signing`); the
   script prints the run's link. Nothing signs on Windows until you approve.
3. **Linux signing** after the native build. The script verifies the build
   attestations and keeps the unsigned RPM in `output/player-release/` in
   the build worktree. The repository command signs and verifies a separate
   copy. The published checksums cover the signed RPM and the deb.
4. **Sigstore** in Safari for the checksum file.
5. **Install signing** after the draft passes read-back. The script reads the
   private key from the vault and signs the Mac zip and Windows installer
   details in `install/player-install.json` in the build worktree. The file
   and its detached `.sig` stay there until the website change.

If it stops before the `player-v<version>` tag is pushed, nothing public has
changed: move `~/blanc-player-release-<version>` aside and run it again. After
the tag exists, a Player version is never redone: fix the cause and release
the next Blanc version as Player.

## After it publishes

- From a fresh download of every asset: `shasum -a 256 -c SHA256SUMS`,
  `cosign verify-blob` with the pinned identity, and on the Mac Gatekeeper and
  strict `codesign` on the app inside the DMG.
- In the repository checkout, run
  `chromium/linux/owner/player-repository.command --stable "$VERSION"` for
  stable Blanc's repository, then the same command without `--stable` for
  Blanc Beta's. Follow each through its staging and update checks and
  production verification before opening downloads on the site. On Linux,
  system updates deliver Player. A stable browser update still rolling out has
  to reach everyone first; the command says so.
- Record the release in `docs/release-incidents/<date>-player-v<version>.md`.
- Website, in one website-only PR: copy `preview` in
  `site/src/data/blanc-player.json` into `release` with the release's
  `publishedAt` and actual URLs. Set `release.installFiles` to the two
  `mac-arm64` and `windows-x64` records with `url`, `size` in bytes and
  `sha256` from the verified release assets. Use the Mac zip for installation
  and the DMG for the page. Copy `install/player-install.json` and
  `install/player-install.json.sig` unchanged into `site/public/`.
  In `docs/website-blanc-player-<version>-claims.json` turn
  every `releaseBacked` claim to `verified` with the release's evidence (run
  ids, the incident record) and set `approvedOn` to the day the owner approves
  the copy. `test/unit/site-blanc-player.test.js` refuses a named release
  before that. Preview it first with `BLANC_SITE_PLAYER_PREVIEW=1 npm run
  site:build`. Merge, deploy, and check `https://blanc.day/player`.
- Only then pin the install key in `player_install_key.h` and flip
  `kBlancPlayerPublic` on `chromium/next`, for Mac and Windows only while Player
  has no Linux version; the next beta carries
  the handoff. Once that beta is published, set `handoff` to `true` and verify
  the handoff claim in another website PR so the page explains why the
  beta sent people there.
