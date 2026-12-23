# Blanc for macOS: the stable update channel

December 18, 2026. Readiness gate G4, the Mac part (spec §8). Windows, Linux
and the Electron bridge release are separate pieces of G4.

## What it is

The release channel (`blanc_channel = "release"`) on the Mac is now a finished
app: Electron Blanc's identity (`me.bnfy.bowser`, team `XYGUCY4498`), its own
data folder (`Blanc Browser`), the embedded blocker engine, and updates through
the same pinned Sparkle 2.10.1 as Blanc Beta. Blanc Beta's behavior is unchanged.

- **Feed:** `https://blanc.day/updates/mac/arm64.xml`, compiled in. Nothing at
  run time can choose another. The feed is unsigned; the disk image carries the
  EdDSA signature Sparkle checks before it unpacks anything.
- **Like Electron Blanc:** it checks by itself, downloads by itself, offers
  **Restart Now** or **Later**, and otherwise installs when Blanc quits.
- **Build numbers** start at 2000, above every Electron Blanc's (1.56.1 is
  1561), and only go up.

## Rollout, withdrawal, rollback

Three elements of the feed's one item, which `stable_update_policy.h` reads:

| Element | Meaning |
| --- | --- |
| `blanc:rollout` | 0 to 100. Each Mac has a place from 0 to 99 for each release, from a random number that never leaves it. 0 stops the release for everyone, **Check for Updates…** included. Above 0, someone who checks by hand gets it at once. Missing or malformed counts as 0. |
| `blanc:withdrawnBuilds` | Builds taken back. A Mac running one says so in Settings → About and gets the replacement at once, whatever the rollout. |
| `blanc:rollback` | `yes` only when the item is an Electron Blanc (1.x) replacing a withdrawn 2.x. |

Sparkle never installs a lower build number, so **today's Electron builds can't
be the rollback**: it must be a newly signed Electron Blanc whose
`bundleVersion` is the next number after the 2.x it replaces.

These rules have to be in 2.0.0 itself. Copies already installed can't learn a
new rule before they update.

`chromium/release/stable-channel.mjs` writes the feed and changes it:
`rollout FEED PERCENT` and `withdraw FEED`. Neither needs a key or a new build;
each takes effect when the website is deployed.

## Limits

- An update a Mac has already downloaded still installs when Blanc quits, even
  if the release is paused or withdrawn after the download. The next check then
  shows the withdrawn notice and offers the replacement.
- A pause reaches a Mac at its next check, not at once (Sparkle's default is
  once a day).
- The rollout number, like Sparkle's own settings, is kept in the
  `me.bnfy.bowser` preferences, which Electron Blanc's identity shares.

## Build arguments

`blanc_channel = "release"`, `blanc_release_version`, `blanc_release_build`,
`blanc_blocker_bundle` and the three `blanc_sparkle_*` arguments, with
`mac_deployment_target` and `mac_min_system_version` at 13.0. The build refuses
Intel, a build below 2000, or a missing blocker or Sparkle stage.

## Proven, and not

Proven: the policy compiled and tested; the real `beta_updater.mm`, with
stand-ins for Chromium's headers, linked to the pinned Sparkle and given feeds
from `stable-channel.mjs` (a 25% rollout reached 25.1% of 2,000 simulated Macs;
paused, withdrawn, replacement and rollback feeds each did what the table says);
patch reconstruction for both lanes; the fork unit suite.

Built and run on December 21, 2026: a full `BlancRelease` build, unsigned. It
first stopped on two errors in `beta_updater.mm` that the stand-in headers had
hidden. The identity, version, feed address and About page are right
(`chromium/STATUS.md`).

Not proven: the restart prompt and the update row, a real 2000 → 2001 update, and
the rollback to a signed Electron Blanc (the G4 rehearsal).

Not built: `BlancReleaseVersion()` is still empty outside tests, so telemetry
and What's New stay off until the privacy gate (G6); and signing, notarizing and
publishing a stable release, because `release.mjs` accepts only Blanc Beta.
