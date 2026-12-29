# Blanc Player's first public release

## December 22, 2026 amendment: released on its own, with its own version

Owner: "we should be able to release a Player build without releasing a full
Blanc Browser Electron build." This replaces decisions 1, 2 and 3 below, and
the v1.56.1 source in the earlier amendment of the same day:

- **Source:** the reviewed `origin/main`, not a published Blanc tag. The source
  tag in `bnfy/blanc` is still `player-vX.Y.Z`.
- **Version:** Player's own, `VERSION` in `build/player.config.cjs`, starting at
  1.0.0. The packaged app, the native workflow, the SBOM and the release script
  read it there. The script refuses one that isn't newer than every published
  Player, because Player's updater would never offer it.
- **Checks in place of Blanc's press gate:** main's CI must have passed on the
  exact commit, and Player's own gate must pass on it
  (`scripts/release-gate.mjs --flavor player`). That gate leaves out Blanc
  features Player refuses, such as Favorites, the wallpaper and Reader. Its
  passes never count as Blanc's.
- **Unchanged:** decisions 4 to 8: every packaged check, notarization, Windows
  signing approval, provenance, Sigstore, the draft read back before it is
  published, and no public page before a release exists.

## December 22, 2026 amendment: Mac and Windows first, from v1.56.1

Owner, December 22, 2026: Player's first release is for Mac and Windows, built
from Blanc `v1.56.1`. The source release no longer has to contain the install
public key, because Player never reads it. Linux waits for stable Blanc for
Linux, whose repository would carry Player's updates. This replaces the parts of
the December 13 amendment that say otherwise.

## December 13, 2026 amendment for one-click installation

Use a published stable Blanc tag containing the install public key and the
Linux packaging changes. The original v1.56.0 tag lacks both. Keep the same
version as the selected tag and leave its source unchanged.

Linux x64 ships as `blanc-player_<version>_amd64.deb` and
`blanc-player-<version>.x86_64.rpm`. The packages add the shared Blanc
repository for system updates. The workflow checks sandboxed playback on
Ubuntu and installation and removal on Debian and Fedora. It attests the
unsigned RPM. After verifying provenance, the owner signs that RPM through
the repository checkout before the release checksums are written.
Repository publication follows the GitHub release and must pass staging
and production verification before the site goes live.

Mac and Windows keep their own updater metadata. After draft verification
and before publication, the release command signs the install file for
both platforms. Publish the file and detached signature only with the
approved website change that names the release.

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
   that is already a published, stable Blanc release. This replaces the identity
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
   `bnfy/blanc`.** The identity spec put Player's Windows and
   Linux files on "the usual draft" in `bnfy/blanc`. Releasing Player alone,
   that draft would be a Player-only release in the repository whose latest
   release Blanc's updater reads, one click from being published there. The
   release run instead keeps the native files as seven-day artifacts of the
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
8. **The website page is not deployable until the release exists.**
   `blanc.day/player` is built only when
   `site/src/data/blanc-player.json` names a published release; a draft can
   be previewed with `BLANC_SITE_PLAYER_PREVIEW=1`. It is noindex, outside
   the sitemap, and nothing links to it. A merge to `main` and a routine site
   deploy therefore publish nothing about Player.

## Not covered

- The Player-to-Player update: the first release has no earlier Player to
  update from (as the identity spec said). It applies from the second release.
- Windows Hello, a real Netflix or Spotify sign-in, and KDE: hand checks the
  owner may choose to run on the signed files before the beta's switch flips.
