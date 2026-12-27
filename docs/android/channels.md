# Blanc for Android: betas and stable on Google Play

How Blanc for Android keeps shipping betas once a stable version is on Play's production track,
and how a beta becomes the next stable. The plan and its reasons are in
`docs/superpowers/plans/2026-11-23-android-beta-train.md` (decisions D1–D8, Claude's calls of
2026-11-23 for the owner to check). The release tool's stages are in [release.md](release.md), and
moving to a new Chrome stable is in [rebase.md](rebase.md).

**Since December 2026, stable only.** The owner plans no further Android betas (December 10,
2026), and on December 15, 2026 decided that every Chrome stable move goes straight to production
every two weeks ([`../chromium-upgrade-schedule.md`](../chromium-upgrade-schedule.md)). "The weekly
beta" below is kept for the record and isn't used; "The stable release, every two weeks" replaces
the four-week cycle and its beta soak.

## Blanc 2 launch

Use `2.0.0` for Blanc 2 on Android to match iOS 2.0 and the desktop release.
When cutting the release tag, take the next available code from the ledger with
`nextRelease(ledger, '2.0.0')`. The tag supplies both the app version and the Android
package version.

## The rules

- **One app, several tracks.** `me.bnfy.blanc` is the only package. Betas go to a testing track
  and stable goes to production. Beta and stable can't be installed side by side. A second package
  would be a new app on a personal Play account, with its own 12-testers-for-14-days rule, listing,
  Data safety and declarations.
- **Betas carry Blanc's new work first, on the same Chrome stable as production.** No Android
  build follows Chrome Beta. A Chrome stable rebase lands on `main` once and reaches both channels.
- **Names and codes.**
  - Stable is `MAJOR.MINOR.PATCH` (`1.0.0`, `1.1.0`, `1.1.1`).
  - A beta is named after the stable it leads to: `1.1.0-beta.1`, `1.1.0-beta.2`, and so on.
  - Every build takes the next version code from `chromium/android/release/ledger.json`, so each
    upload is above every earlier one. Tags stay `android-v<name>-<code>`.
  - A stable release is a **new build of the soaked beta's commit under the stable name**, with a
    new code. The beta bundle is never promoted, because Play shows the version name to everyone.
  - Testers receive each stable build (its code is higher) until the next beta arrives.
- **Owner approval per action.** Every upload, promotion and rollout step is the owner typing its
  exact phrase in a foreground Terminal on the Mac. The upload key and the Play credential stay in
  1Password.
- **The desktop lane comes first on the build server.** The Android nightly runs only between
  midnight and 03:15 US Eastern, and never while the desktop checkout is locked or a Siso build
  runs.
- **Notes are claims.** Release notes for `alpha`, `beta` and `production` are approved by the
  owner first ([`docs/marketing-claims.md`](../marketing-claims.md)). They are en-US, 1–500
  characters (Play's limit), and kept as a file in the release's `WORK` folder.

## Tracks

| Phase | Betas | Stable |
|---|---|---|
| Until production access | `internal`, then closed testing (`alpha`, the signup list) | none yet |
| After production access | open testing (`beta`) | `production`, staged |

When production access is granted, betas move to open testing and closed testing is retired. The
signup list gets the open-testing link once, in an email the owner approves. The `/android-beta`
page changes in its own website-only PR.

## Every night

The build server builds `main`'s Android lane and runs the release gate on it
(`chromium/android/server/README.md`, "The nightly"). Each night is recorded in
`~/blanc-evidence/android/nightly/<stamp>/result.json`. `LAST-PASS` names the newest passing
night, and its `sourceCommit` is the commit a beta starts from.

## The weekly beta

At most twice a week, normally on Tuesday, and only when the Android lane changed since the last
beta:

1. Read `LAST-PASS` on the server. Its `sourceCommit` is the beta's commit.
2. Pick the name: the next `X.Y.Z-beta.K` for the stable it leads to. Tag
   `android-v<name>-<code>` at that commit, with the code `ledger.json` gives next.
3. On the server, run `release-build.sh TAG --previous-map "$(cat ~/chromium-android/.blanc-applied-commit)" --gates`,
   then run the release gate, the packet capture and the licence handoff as before
   ([release.md](release.md)).
4. On the Mac, write `WORK/config.json` with `"track": "alpha"` (`"beta"` after production access)
   and `"notes": "release-notes.txt"`, both **before `fetch`**, because the stages bind the config
   from then on. Put the owner-approved notes in `WORK/release-notes.txt`.
5. Have the owner run `status`, `fetch`, `verify`, `sign`, `attest` and `upload`. The upload asks
   for `upload 1.1.0-beta.1 (7) to alpha`.
6. Commit the ledger (the row is now `uploaded`, with its `published` entry) and merge it before
   the next tag.

## The stable release, every two weeks

Owner decision, December 15, 2026. Chrome ships a new milestone every two weeks, and the lane
moves to each new Chrome stable for Android within 7 days of its stable date
([`../chromium-upgrade-schedule.md`](../chromium-upgrade-schedule.md) has the calendar; the first
is 160, due January 12, 2027).

1. **Rebase** with [rebase.md](rebase.md). Stage 1 can start on the milestone's first Chrome Beta,
   three weeks early; the pin moves to the stable build on its stable date.
2. **Build** the next `X.Y.Z` from the merged rebase: the server build and gates as in
   [release.md](release.md). There is no beta soak.
3. **Upload** to production with `"rollout": 20` and owner-approved notes. The owner types the
   upload phrase.
4. **Roll out.** Within the 7 days, and once Android vitals show no rise in the crash rate, run
   `release.mjs rollout WORK complete`. A crash report or a vitals rise stops it:
   `release.mjs rollout WORK halt`.
5. Commit the ledger after each step.

## Security releases

The existing Chromium release watch (`.github/workflows/chromium-release-watch.yml`,
`scripts/chromium-release-watch.mjs`, `docs/chromium-updates.md`) checks Chrome stable for Android
every day against `chromium/lanes/android.json`. While the lane is behind, it keeps one issue open,
titled "Chromium update due: Blanc for Android", with the due date:

- **7 days** from the first newer stable;
- **72 hours** when Google's Chrome for Android post says an exploit exists in the wild.

To ship it:

1. Rebase with [rebase.md](rebase.md) and merge the PR.
2. Build the patch release `X.Y.(Z+1)` from it.
3. Upload it to production.
   - Normally at 20%, then `rollout WORK complete` within the clock.
   - When exploited in the wild, go straight to `"rollout": "complete"`.
4. The rebase is on `main`, so the next beta carries it too.

A missed clock goes in `chromium/STATUS.md` with its reason. Two misses in a quarter open the
kill-criteria review (design §8.4). The issue closes itself when the pin reaches the newest stable.

## Before production access

- Play requires 12 testers opted in to the closed test for 14 days in a row. Play Console shows the
  count under Dashboard → Production. After that, the owner applies for production access.
- The owner grants the service account `blanc-play-upload@…` **Release to production** for Blanc in
  Play Console → Users and permissions. Until then, production uploads fail with a Play error and
  nothing is recorded.
- The first stable is `1.0.0`, built from the last `1.0.0-beta.K` that passed its soak.

## Where each build is

Every upload, promotion and rollout change appends to the build's `published` list in
`ledger.json`: `{track, status, fraction?, date, editId}`. The newest build whose last production
entry isn't `halted` is what production users get. A change made by hand in Play Console has no
edit ID, so add its entry yourself with `"source": "play-console"` in place of `editId`, using the
time from Play Console's activity log. The tool refuses to send an older build to a
testing track, because its testers would silently get production's higher code instead.
