# Blanc Player's first public release

Status: built December 13, 2026 on `claude/blanc-player-first-release`; not
yet run. Owner decisions below are quoted from the session that asked for it.

## Why now

Blanc 2.0 (the Chromium fork) ships without protected video, so Blanc Beta's
protected-video notice is to hand those pages to Blanc Player
(`kBlancPlayerPublic` in `chromium/blanc/browser/ui/protected_media.inc` on
`chromium/next`, false until Player's first release). Player has never been
released, and nothing about it may be public before a release backs it.

## Decisions

1. **Released on its own, from a public Blanc version (owner, December 13,
   2026).** Electron Blanc plays protected video itself, so Player's release
   need not wait for an Electron Blanc release: it is built from a source tag
   that is already a published, stable Blanc release (the first is `v1.56.0`,
   commit `c28ba86ee403cb34b6574712983ad55ecbec1063`, which carries Player's
   identity, #1816, and reduced role, #1828). This replaces the identity
   spec's "always paired" rule for releases made this way; a later paired
   release through `release.sh` stays possible.
2. **Same version as its source.** Player `X.Y.Z` is built from Blanc
   `vX.Y.Z` unchanged. Its source tag in `bnfy/blanc` is `player-vX.Y.Z` on
   that same commit (the identity spec's naming); its release is `vX.Y.Z` in
   `bnfy/blanc-player`, the tag form `electron-updater` expects. Both are
   immutable: the release refuses either if it exists.
3. **Inherited press gate.** The press gate, including Player's acceptance
   scenarios (F64), already ran on the source commit before Blanc's release.
   `scripts/release-player.sh` requires that release's record
   (`docs/release-incidents/*-vX.Y.Z.md`) to name the commit and quotes its
   press-gate line, and does not rerun the gate.
4. **Player-only checks on the packaged builds.** Mac: ECS release identity,
   `verify-player-candidate.mjs` (Gatekeeper, strict signature, pinned leaf,
   stapled ticket, Apple Silicon only, bundle ID, no profile, keychain group,
   URL or document types, fuses, blocker payload), compliance payload, side
   by side with an installed Blanc, and protected playback after a handoff
   (`test/desktop/player-drm-smoke.mjs`, castLabs' VMP lab, the same
   assertions as Blanc's ECS smoke). Windows and Linux: the existing Player
   jobs' checks plus the same playback smoke, in validation and release runs.
5. **Native files come back as Actions artifacts, not a draft in
   `bnfy/blanc` (Claude's call).** The identity spec put Player's Windows and
   Linux files on "the usual draft" in `bnfy/blanc`. Releasing Player alone,
   that draft would be a Player-only release in the repository whose latest
   release Blanc's updater reads, one click from being published there. The
   release run instead keeps the signed files as seven-day artifacts of the
   run (no `contents: write` in any Player job), and a separate
   `player-attest` job, holding no signing credential, records their build
   provenance in `bnfy/blanc`. The script downloads them, checks provenance
   (`gh attestation verify --signer-workflow …/release-windows-linux.yml`),
   and publishes from the owner's `gh` sign-in. No new credential.
6. **Updates can't mix.** Before anything is published,
   `verify-player-update-metadata.mjs` runs the apps' own rule
   (`src/main/update-flavor.js`) on every `latest*.yml`: Player's updater
   accepts it, Blanc's refuses it, and every file it names is in the release
   with the size and SHA-512 it promises.
7. **Draft, read back, then publish.** The draft in `bnfy/blanc-player` is
   downloaded again and verified (manifest, checksums, Sigstore, updater
   metadata) before it becomes that repository's latest release.
8. **The website page is not deployable until the release exists (Claude's
   call).** `blanc.day/player` is built only when
   `site/src/data/blanc-player.json` names a published release; a draft can
   be previewed with `BLANC_SITE_PLAYER_PREVIEW=1`. It is noindex, outside
   the sitemap, and nothing links to it. A merge to `main` and a routine site
   deploy therefore publish nothing about Player.

## Not covered

- The Player-to-Player update: the first release has no earlier Player to
  update from (as the identity spec said). It applies from the second release.
- Windows Hello, a real Netflix or Spotify sign-in, and KDE: hand checks the
  owner may choose to run on the signed files before the beta's switch flips.
