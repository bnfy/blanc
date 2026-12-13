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

## Each release

From a clean checkout of `origin/main` on an Apple Silicon Mac, in Terminal:

```bash
BLANC_PLAYER_SOURCE_TAG=v1.56.0 \
BLANC_PLAYER_PLATFORMS=mac,windows,linux \
BLANC_EVS_PYTHON="$HOME/.config/evs/venv/bin/python" \
EVS_CONFIG_FILE="$HOME/.config/evs/config.json" \
EVS_CACHE_FILE="$HOME/.config/evs/cache.json" \
BLANC_COSIGN_IDENTITY=<the identity Blanc's releases use> \
BLANC_COSIGN_OIDC_ISSUER=<its issuer> \
npm run release:player
```

It needs `docs/press/release-notes/player-v<version>.md` on `main`, an
installed Blanc at `/Applications/Blanc.app` (or `BLANC_PLAYER_BLANC_APP`) for
the side-by-side check, and Blanc's release record for the source version.

What it asks of you, in order:

1. **1Password** (Touch ID), once at the start and once for notarization.
2. **Review deployments** on the native run's Windows job (`ecs-signing`); the
   script prints the run's link. Nothing signs on Windows until you approve.
3. **Sigstore** in Safari, near the end.

If it stops before the `player-v<version>` tag is pushed, nothing public has
changed: move `~/blanc-player-release-<version>` aside and run it again. After
the tag exists, a Player version is never redone: fix the cause and release
the next Blanc version as Player.

## After it publishes

- From a fresh download of every asset: `shasum -a 256 -c SHA256SUMS`,
  `cosign verify-blob` with the pinned identity, and on the Mac Gatekeeper and
  strict `codesign` on the app inside the DMG.
- Record the release in `docs/release-incidents/<date>-player-v<version>.md`.
- Website, in one website-only PR: copy `preview` in
  `site/src/data/blanc-player.json` into `release` with the release's
  `publishedAt`; in `docs/website-blanc-player-<version>-claims.json` turn
  every `releaseBacked` claim to `verified` with the release's evidence (run
  ids, the incident record) and set `approvedOn` to the day the owner approves
  the copy. `test/unit/site-blanc-player.test.js` refuses a named release
  before that. Preview it first with `BLANC_SITE_PLAYER_PREVIEW=1 npm run
  site:build`. Merge, deploy, and check `https://blanc.day/player`.
- Only then flip `kBlancPlayerPublic` on `chromium/next`; the next beta carries
  the handoff. Once that beta is published, set `handoff` to `true` and verify
  the two handoff claims in another website PR, so the page explains why the
  beta sent people there and how Linux users let it find the AppImage.
