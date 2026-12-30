# Android build server

The Android lane builds only on x86-64 Linux. Its machine is a rented Hetzner
EX63-1 (Intel Core Ultra 7 265, 20 cores, 64 GB RAM, 2 × 1 TB NVMe, Ubuntu
24.04 LTS, Helsinki), used by a non-root build user over SSH. The server never
holds the Play upload key or the Play API credential: signing and upload run
from the owner's Mac through `op run` (A7).

## What lives where

| Path | What |
| --- | --- |
| `~/depot_tools` | depot_tools at the commit pinned in `bootstrap.sh` (`DEPOT_TOOLS_UPDATE=0`). |
| `~/chromium-android/src` | Chromium for Android at `chromium/lanes/android.json`'s `upstream`, without history (`gclient sync --no-history`), with the lane's Blanc source applied. A new pin is fetched the same way. |
| `~/chromium-android/src/out/AndroidDebug` | arm64 debug build (`args/debug-arm64.gn`), for the Pixel. |
| `~/chromium-android/src/out/AndroidDebugX64` | x86_64 debug build (`args/debug-x64.gn`), for the emulators. |
| `~/chromium-android/src/out/AndroidRelease` | arm64 release bundle (`args/release-arm64.gn` plus the build's version), built by `release-build.sh` for Play. |
| `~/chromium-android/src/out/AndroidReleaseX64` | x86_64 release APK (`args/release-x64.gn` plus the version), built by `release-build.sh --gates` for emulator checks. |
| `~/chromium-android/src/out/AndroidNightlyX64` | x86_64 release APK named `0.0.0-nightly` (`args/release-x64.gn` through `nightlyArgs`), built by the nightly (below). |
| `~/blanc-evidence/android/` | Raw evidence (gate reports, screenshots, NetLogs) and `apply.py` backups. Never in Git. |

## Setting up

`bash chromium/android/server/bootstrap.sh --dry-run` prints every action it
would take and changes nothing. Without `--dry-run` it runs them; the first
real run downloads the whole Android checkout and is part of the owner's
approval for A0's cold build. Re-running it is safe: it skips what is already
in place, never deletes an output folder, and stops if an `args.gn` differs
from the tree's.

## The blocker's bundle

ZXing core 3.5.3 (`blanc/android/zxing/core-3.5.3.jar`, sha256 in `blanc/android/BUILD.gn`) isn't in git either: keep it in `~/blanc-assets/zxing/` and copy it into the checkout after `apply.py`.

`blanc/android/blocker_assets/engine.js` isn't in git. Keep the bundle in `~/blanc-assets/blocker-20261212/` (the December 12, 2026 lists; the July bundle stays in `~/blanc-assets/blocker/` for trees older than that)
and copy it into the checkout after `apply.py` (`mkdir -p blanc/android/blocker_assets`); a missing
file fails the build. It comes from
`experiments/chromium-extension-spike/native/blocker/bundle.mjs`, and Blanc refuses any bytes but
`kBlancBlockerBundleSha256` (`blanc/services/blocker/bundle_hash.h`).

## Two emulators

The server runs two emulators of the same AVD (`android_36_google_apis_x64`, 4 cores and 4 GB each),
so two checks can run at once. `bash chromium/android/server/emulators.sh` starts any that aren't
running, each in its own tmux session:

| Emulator | tmux session | Data |
| --- | --- | --- |
| `emulator-5554` | `emulator` | Kept across runs (`--no-read-only`). |
| `emulator-5556` | `emulator2` | Read-only: what a run changes is gone when the emulator stops. |

With both running, plain `adb` refuses to guess ("more than one device"), so every check names
its emulator with `ANDROID_SERIAL`, which adb and every script here follow:

```
ANDROID_SERIAL=emulator-5554 BLANC_EVIDENCE=~/blanc-evidence/android/run-a bash chromium/tests/android/a4-gate.sh
ANDROID_SERIAL=emulator-5556 BLANC_EVIDENCE=~/blanc-evidence/android/run-b bash chromium/tests/android/a5a-gate.sh
```

Give each run its own evidence folder. Ports on this server follow the emulator
(`chromium/tests/android/support/host-ports.mjs`): `emulator-5556`'s runs use every host port plus
100 (DevTools 9433, the acceptance fixtures 8865), because adb forward and adb reverse silently take
over a host port another run is using. A check that adds a host port takes it through `hostPort()`.
The outbound check runs on its run's emulator, not merely the first of that AVD. Both emulators run
the APK from the same `out/AndroidDebugX64`, so don't rebuild while either is running a check.

A fresh emulator can start more than 20 seconds slow, and shows the welcome card. A slow clock makes
Sync drop edits made on the phone as the older ones, so checks fail with the old data. Every check
that uses `startFixtures()` sets the clock to the server's and keeps the card away first
(`chromium/tests/android/support/prepare-emulator.mjs`), on emulators only, never on a phone.
A release build ignores that file, so the acceptance steps and the outbound check mark the card finished
in its preferences instead (`chromium/tests/android/support/welcome.mjs`).

### Splitting a gate across both

`bash chromium/tests/android/split-gate.sh a5a-gate.sh [evidence dir]` runs a whole gate on both
emulators at once: lane 2 (`emulator-5556`) takes the steps named in its `LANE2` (the slow sync and
Spaces checks), lane 1 everything else, including any step added to a gate later. Every gate's
`run()` asks `gate-lib.sh` whether its run takes a step (`BLANC_GATE_ONLY`, `BLANC_GATE_SKIP`), and
lower gates always run so the choice reaches the whole chain. Each lane keeps its own evidence
(`lane1/`, `lane2/` and their logs), and the split passes only when both lanes do.
`chromium/tools/android-split-gate.test.mjs` checks that the two lanes add up to the whole gate.

The A5c gate split this way on November 14, 2026 took 102 minutes, against about 3 hours run in
order: lane 1 finished in 96 and lane 2 (sync, Spaces, Shared Spaces, blocking) in 102. Rebalance
`LANE2` from each lane's step logs if one lane starts finishing well after the other.

## A second source tree

Feature work builds in `~/chromium-android-dev/src`, a copy of the shared checkout made on
December 10, 2026, so a release or the nightly holding `~/chromium-android` doesn't block it. Its
Blanc source comes from the clone `~/blanc-dev`; its outputs are its own (`out/AndroidDebugX64`
first), built through the same guard with `--local-jobs=8` at `nice 19` while another build runs, so
the release on the shared tree keeps most of the 20 cores. For the Android lane the guard (and `release-build.sh`)
refuse only a competing build in the same tree, and so does the nightly, which changes only the
shared tree. `dev-tree.sh` refuses to apply or regenerate while a build runs in the second tree. The
nightly's release gate uses `emulator-5554`, so feature checks run on `emulator-5556`.
`dev-tree.sh apply COMMIT` applies a commit over the tree's own `.blanc-applied-commit` and
`dev-tree.sh gen OUTPUT` writes that commit's arguments and runs `gn gen`; build with the applied
commit's own `build.mjs` and the tree's own Node (`third_party/node/linux/node-linux-x64/bin/node`). Nothing release-bound builds there: release
builds, the nightly and `.blanc-applied-commit` stay on `~/chromium-android`. The two trees share
the emulators, so a check names its emulator with `ANDROID_SERIAL` and installs the APK from the tree
it built. A Chromium pin move has to reach both trees (copy the shared tree again after its sync
rather than running `gclient sync` twice).

## A second server (fallback)

If both trees still queue, a second rented server removes the wait. It was priced on December 10,
2026 at €149 a month plus €74 setup (Hetzner EX63, before VAT; the owner orders it). Then:

1. In Robot, order the EX63 with Ubuntu 24.04 and the Mac's `~/.ssh/id_ed25519_blanc_android.pub`
   as the root key.
2. As root, once: `bash harden.sh "$(cat ~/.ssh/id_ed25519_blanc_android.pub)"` (copy the script over
   with `scp`). It makes the `blanc` user, turns off root and password logins and enables the
   firewall. Check a key login as `blanc` before closing the root session.
3. As `blanc`: clone the repository to `~/blanc`, copy `~/blanc-assets/{zxing,blocker}` from the
   first server, then `bash chromium/android/server/bootstrap.sh --dry-run` and, after reviewing it,
   without `--dry-run`. The first sync downloads about 70 GB.
4. Prepare each output by hand as under "Release builds" (args, `gn gen`, the guard's
   `--record-environment`, one `--allow-large-build`), then `bash emulators.sh`.

Its address stays out of this repository, like the first server's. Release builds stay on the first
server unless the owner moves them.

## Release builds

`release-build.sh TAG --previous-map COMMIT [--dry-run] [--gates]` builds the
Android release from a tag. `COMMIT` is the Blanc commit last applied to the
server's shared Chromium checkout, not its Chromium upstream pin. The script
uses a dedicated blobless `~/blanc-release` clone; it never changes `~/blanc`
or requires the script's own checkout to be clean or on the release tag.
A real run creates the dedicated clone if missing, fetches the named tag and
checks it out detached after refusing any local changes. A dry run needs that
clone already prepared at the tag: it verifies the clean commit and ledger,
prints the actions, and changes nothing. Both modes refuse any host other than
x86-64 Linux and any competing Siso build before changing the shared checkout.

The tag must match an entry in `chromium/android/release/ledger.json` with
state `built` (pending), or be the next code and name permitted by the ledger.
An absent entry allows the first tagged build with the initial empty ledger;
the builder does not edit the ledger. Ensure `COMMIT` is available in the
dedicated clone's object database before running. The previous map combines
that commit's Android upstream/file hashes with its canonical source hashes.
`apply.py` refuses cached source it cannot recognize and preserves changed
preimages in a durable backup. ZXing and the blocker bundle come from the
asset folders described above; no dependency installation or hooks run here.

The arm64 target is `chrome_public_bundle`, producing
`out/AndroidRelease/apks/ChromePublic.aab`. `--gates` also builds
`out/AndroidReleaseX64/apks/ChromePublic.apk` for emulator checks. Each output
uses its tagged release args template plus three version arguments:
`blanc_android_version_name`, `android_override_version_name` and
`android_override_version_code` (all GN strings). The generated
`gen/blanc/android/org/chromium/blanc/BlancRelease.java` must report the tag's
version before the build is recorded.

Every compile runs through `chromium/tools/build.mjs --lane=android --build`
with the corresponding `--out`. **Cold outputs need explicit operator setup:**
review the tagged arguments, generate GN with those arguments, inspect the
selected toolchain, and deliberately pin each output's environment using
`build.mjs --record-environment`. The builder can write a missing `args.gn`
but refuses to overwrite differing arguments. It never generates GN, records
an environment or passes `--allow-large-build`. Review any large dry-run plan
separately and authorize its intentional first build through the guard before
rerunning this script; preserve all outputs, toolchains and Siso caches.
When a version changes the args, review and prepare that change explicitly.

Evidence lives in `~/blanc-evidence/android/release/TAG/`. Each attempt gets a
fresh `attempt-*` directory containing its tagged source export, previous map
and apply backup. A stopped guard or failed build leaves those files intact;
a rerun creates another attempt without overwriting them. Only success writes
`build.json` with schema 1, the tag/commit, `appliedOver`, upstream, version,
args digest, bundle digest/size and UTC build time; `--gates` adds the APK
digest. An existing `build.json` blocks another build for that tag. The script
does not sign or upload anything.

The server dry run, first official release build, emulator build and wall-time
measurement are **pending**; local verification uses fixtures and stubs only.

## The nightly

Every night at 01:00 US Eastern a systemd user timer builds `main`'s Android lane and runs the
release gate on it, so a beta can start from a night that already passed
(`docs/android/channels.md`). `nightly.sh` moves the dedicated `~/blanc-nightly` clone to `main`'s
tip and runs that commit's `chromium/android/release/nightly.mjs`, which:

- skips the night (recording why) while the desktop checkout's lock
  (`~/chromium-desktop/.blanc-checkout.lock`) exists or any Siso build runs, while the Android
  checkout is in use, at or after 03:15 Eastern (the Windows nightly starts at 04:00 and skips while
  a Siso build runs), when `main` hasn't changed since the last passing night, or when
  `~/chromium-android/.blanc-applied-commit` is missing;
- holds `~/chromium-android/.blanc-android.lock` (a release build holds it too) while it applies the
  commit to `~/chromium-android/src`, writes the night's arguments (the tagged
  `release-x64.gn` with the version `0.0.0-nightly`, which no release can use) and regenerates GN,
  then builds `out/AndroidNightlyX64` (the APK and its bundle) through `build.mjs` at `nice 10`, without
  `--allow-large-build`, so after a Chromium pin move it fails until that output has been rebuilt once
  by hand (`docs/android/rebase.md`, step 5);
- removes Blanc from emulator-5554 (a night's version code, 1, is below every released beta) and
  runs `chromium/tests/android/release-gate.sh` on the APK and the bundle there, the emulator release
  gates use (the bundle is installed as Google Play's split APKs and must still block);
- writes `~/blanc-evidence/android/nightly/<YYYYMMDD-HHMM>/result.json`
  (`verdict` pass, fail or skip, `sourceCommit`, `apkSHA256`, `bundleSHA256`, the gate's results) and, on a pass,
  `LAST-PASS`.

After a night, the shared checkout holds that night's commit: `.blanc-applied-commit` names it,
and the next release build's `--previous-map` is that commit.

**Setting it up (owner approval):** the first `out/AndroidNightlyX64` is a cold build, prepared
by hand like any output: write its arguments with the version above, run `gn gen`, review the
plan, record its environment with `build.mjs --record-environment`, and build it once with
`--allow-large-build`. The first release build after this change writes
`.blanc-applied-commit` (or write the last applied commit there by hand); a night fetches that
commit by its id when `main` doesn't have it (a squash-merged PR's head). Then:

The service runs `nightly.sh` from the nightly's own clone, never from `~/blanc`, which other work
checks out on other branches:

```sh
git clone --filter=blob:none "$(git -C ~/blanc remote get-url origin)" ~/blanc-nightly
mkdir -p ~/.config/systemd/user
cp ~/blanc-nightly/chromium/android/server/blanc-android-nightly.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload && systemctl --user enable --now blanc-android-nightly.timer
loginctl enable-linger "$USER"
```

## Disk cleanup

`cleanup.mjs` runs daily at 00:15 US Eastern (`blanc-server-cleanup.timer`), from the nightly's
clone, so a change to it takes effect the day after it reaches `main`. In `~/blanc-evidence` it removes:

- `export` in `android/dev-tree/apply-*`, except in the newest three complete ones and any from the last day;
- `attempt/source`, `ChromePublic.apk` and `ChromePublic.aab` in `android/nightly/*`, except in the
  newest five nights and the one `LAST-PASS` names. Without a last pass, no night is touched.

Results, logs, backups, releases, test builds made by hand and the `out/` folders stay. So does
everything in `linux/` and `windows/`: those nightlies remove their own apps, and only the Mac Studio
knows which night passed last. It skips links and anything a running program has open or names on its command line. Look first, or see what it did:

```sh
~/chromium-android/src/third_party/node/linux/node-linux-x64/bin/node ~/blanc-nightly/chromium/android/server/cleanup.mjs
journalctl --user -u blanc-server-cleanup.service
```

To set it up, or after changing its unit files:

```sh
cp ~/blanc-nightly/chromium/android/server/blanc-server-cleanup.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload && systemctl --user enable --now blanc-server-cleanup.timer
```
