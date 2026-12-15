# Chromium upgrade schedule: stable and beta

When each public Chromium build of Blanc moves to a new Chromium, from
December 2026 through June 2027. This is a plan: the dated calendar below
comes from chromiumdash's milestone schedule as of December 15, 2026.
[`chromium-updates.md`](chromium-updates.md) holds the deadline rule and the
watch that enforces it.

Owner decision, December 15, 2026: **Blanc stable follows Chrome stable
every two weeks, and Blanc Beta tests the next milestone ahead of it**
(option 1 of three; the other two were Extended Stable every eight weeks and
every other milestone with hand-ported security fixes).

## Why this plan exists

Chrome moved from a four-week to a two-week release cycle with Chrome 153 on
September 8, 2026, on every platform. Each milestone's first Chrome Beta ships
about three weeks before its stable date. Extended Stable keeps its eight-week
cycle, but only on Mac and Windows: chromiumdash lists no Extended releases
for Linux or Android. Sources: [Chrome's two-week release
cycle](https://developer.chrome.com/blog/chrome-two-week-release), [The
two-week release cycle is here](https://developer.chrome.com/blog/chrome-two-week-start).

The gap from 159 (December 8, 2026) to 160 (January 5, 2027) is four weeks
only because of the holidays. From 161 on, a new milestone reaches stable
every two weeks.

Three things follow:

- `chromium-updates.md` said Chrome ships a new milestone every four weeks.
  It now says two.
- The readiness plan builds Blanc 2.0.0 on 160 (stable January 5), but 161
  reaches stable on January 19. Under the 7-day rule, a 2.0.0 on 160 that
  isn't public by January 26 would be overdue on the day it ships. The
  2.0.0 section below handles this.
- The last three desktop pin moves took 43.9, 60.3 and 48.5 hours of wall
  time (`chromium/rebase-ledger.json` on `chromium/next`). One milestone move
  every two weeks, plus a stable move, is the normal workload from now on.

## The lanes

| Build | Follows | Now on | Covered here |
| --- | --- | --- | --- |
| Blanc Beta (Mac, Windows, Linux) | Chrome Beta, one milestone ahead of stable | 160.0.8195.19 | Yes |
| Blanc 2.0 stable (Mac Apple Silicon, Windows, Linux) | Chrome Stable | not public yet; first release planned on 160 or 161 | Yes |
| Blanc for Android (Google Play production) | Chrome Stable for Android | 159.0.8154.80 (1.0.1) | Yes |
| Electron Blanc and Blanc Player | castLabs ECS releases | ECS 45.5.0 (Chromium 156) | No: they move when castLabs ships, under the R2 provenance review |
| Blanc for iPhone and iPad | WebKit | — | No |

## The rules

All three Chromium lanes use the same two clocks:

- **7 days** from the first qualifying Chrome release newer than the lane's
  pin.
- **72 hours** when Google's release post says a fixed flaw "exists in the
  wild".

What qualifies differs by lane.

### Blanc stable (desktop 2.0 and Android)

- **What qualifies:** the newest Chrome stable build of the newest milestone
  whose scheduled stable date has passed. That covers a new milestone and a
  security update within a milestone. Early Stable builds, which chromiumdash
  lists weeks before the stable date, don't count (as in
  `chromium-updates.md`).
- **Desktop stable takes a milestone only after Blanc Beta shipped it.**
  Because Blanc Beta reaches milestone N about four weeks before N's stable
  date, stable's move to N is a move within a milestone. The patches already
  apply, and what's left is the upstream refresh, the builds, the gates and
  the release. That is the 160.0.8195.7 to .19 kind of move (48.5 hours, no
  conflicts), not a rebase.
- **Rollout (my call; ties into readiness gate G4's update channel).**
  - A milestone move or a routine security update goes to about 25% of
    installs on day 0 and to everyone on day 2, unless crash reports rise.
  - An in-the-wild fix goes to everyone at once.
  - Android uses Play's staged rollout the same way: 20%, then `complete`
    within the clock (`docs/android/channels.md`, "Security releases").
- **No soak between beta and stable.** The beta lane soaks milestone N for
  about four weeks before stable takes it, and that replaces a separate soak.
- **Android:** the owner plans no further Android betas (December 10, 2026),
  so Android stable moves straight from Chrome Stable for Android, every two
  weeks, through [`docs/android/rebase.md`](android/rebase.md). This
  supersedes "The stable release, every four weeks" and its seven-day beta
  soak in `docs/android/channels.md`.

### Blanc Beta (desktop)

- **Milestone moves:** the beta lane moves to milestone N+1's newest Chrome
  Beta build within 7 days of N+1's first Chrome Beta. That is the owner's
  November 24, 2026 rule ("each moves to the next milestone's newest Chrome
  Beta build"), now on a two-week beat.
- **Newer beta builds of the same milestone (my call):**
  - Normally no clock: they ride the next milestone move, at most two weeks
    away. The 160.0.8195.7 to .19 move shows they can be taken on purpose
    when a fix is wanted.
  - An in-the-wild fix brings the 72-hour clock: within 72 hours, the beta
    lane takes the Chrome Beta build that carries it.

## Branches

- **`chromium/next` stays the beta lane.** Nightlies, the beta releases and
  every milestone rebase work there, as today.
- **Stable gets a branch per milestone.** When the beta lane starts its
  rebase from N to N+1, cut `chromium/stable-N` from `chromium/next`'s last
  commit on N.
  - Desktop stable releases build from `chromium/stable-N`.
  - A stable-only fix lands on `chromium/next` first and is cherry-picked
    back.
  - `chromium/stable-N` is retired when stable moves to N+1.
- **Stable releases build per release, not nightly.** The beta lane keeps
  the nightly. A stable candidate runs the full suite and every release gate
  on its own build, as a beta candidate does.
- **Android** stays on `main`'s Android lane, as `docs/android/rebase.md`
  describes.

## The two-week rhythm

From 162 on, every milestone follows the same pattern:

| Day | Chrome | Blanc |
| --- | --- | --- |
| Mon, week 0 | N+1 branches | |
| Wed, week 0 | first Chrome Beta of N+1 | Beta lane starts the rebase to N+1 (stage 1 on a side branch, no build tree touched); `chromium/stable-N` is cut |
| Tue, week 1 | N reaches stable | Stable lane starts its move to N; Android starts its move to N |
| Wed, week 1 | | **Deadline:** Blanc Beta public on N+1 |
| Tue, week 2 | N's first stable security update, usually | **Deadline:** Blanc stable and Android public on N; the next cycle's branch day was the day before |

Two pin moves run in the same week, one on each lane. They contend for the
same two build hosts (the Mac Studio, and the Linux server's desktop
checkout). See "What this plan needs" for the second build tree that
requires.

## Calendar

Dates are Chromium's schedule. "By" columns add 7 days. Each
date moves if Google moves its schedule. The release watch reads the live
schedule; this table doesn't.

| Milestone | Branch | First Chrome Beta | Chrome stable | Blanc Beta on it by | Blanc stable and Android on it by |
| --- | --- | --- | --- | --- | --- |
| 160 | Nov 30 | Dec 2 | Jan 5 | Dec 9 (done Dec 7) | Jan 12 (Android; 2.0.0, see below) |
| 161 | Dec 14 | Dec 16 | Jan 19 | Dec 23 | Jan 26 |
| 162 | Jan 11 | Jan 13 | Feb 2 | Jan 20 | Feb 9 |
| 163 | Jan 25 | Jan 27 | Feb 16 | Feb 3 | Feb 23 |
| 164 | Feb 8 | Feb 10 | Mar 2 | Feb 17 | Mar 9 |
| 165 | Feb 22 | Feb 24 | Mar 16 | Mar 3 | Mar 23 |
| 166 | Mar 8 | Mar 10 | Mar 30 | Mar 17 | Apr 6 |
| 167 | Mar 22 | Mar 24 | Apr 13 | Mar 31 | Apr 20 |
| 168 | Apr 5 | Apr 7 | Apr 27 | Apr 14 | May 4 |
| 169 | Apr 19 | Apr 21 | May 11 | Apr 28 | May 18 |
| 170 | May 3 | May 5 | May 25 | May 12 | Jun 1 |
| 171 | May 17 | May 19 | Jun 8 | May 26 | Jun 15 |
| 172 | May 31 | Jun 2 | Jun 22 | Jun 9 | Jun 29 |

The first rows fall over the holidays:

- **161 for the betas.** Its first beta arrives Wednesday, December 16, so
  the deadline is December 23. Stage 1 (the rebase on a side branch) can
  start the same day. Stage 2 (checkout moves and cold builds) needs the
  owner's approval that week. The owner kept this deadline on December 15,
  2026, and will approve the build moves and sign the three releases during
  December 17–23.
- **160 for Android.** The 160 move is due January 12. 161 follows on
  January 26.

## Blanc 2.0.0

My call, for the owner to check against readiness gate G4 and the January 15
release candidate:

- **If 2.0.0 is public by January 26:** ship it on 160 stable as planned.
  2.0.1 moves to 161 stable by January 26, or within 7 days of whichever 161
  stable build is newest when 2.0.0 ships.
- **If 2.0.0 slips past January 26:** rebuild the release candidate on 161
  stable before release. The betas will have run 161 since December 23, so
  this is a move within a milestone, not a rebase.
- **Either way,** 2.0.0 is the first release on a `chromium/stable-N`
  branch, and the release watch gains its stable desktop lane on that day
  (see "Work to set this up").

## Security updates between milestones

Chrome stable usually ships one or two security updates during a milestone's
two weeks.

- **Stable lane:** each one starts the 7-day clock, or the 72-hour clock when
  exploited in the wild, exactly as `chromium-updates.md` says. When a
  security update and a new milestone fall in the same week, the milestone
  move takes the newest build and satisfies both.
- **Beta lane:** see the beta rules above.

## Records and misses

- **Rebase ledgers.** Every desktop move gets a row in
  `chromium/rebase-ledger.json`, beta and stable alike; add the lane to each
  row. Every Android move gets a row in `chromium/android/rebase-ledger.json`.
- **Misses.**
  - A missed deadline goes in `chromium/STATUS.md` with its reason, as today.
  - Two misses in a quarter open the kill-criteria review (Android design
    §8.4). This plan extends that review to the desktop lanes.
- **Owner-declared holds,** such as a holiday or a release freeze, are
  recorded the same way before the deadline, and still count as misses.
  Holding a deadline open is allowed; hiding it is not.
- **Six-week review.** After three full cycles (the 163 stable move, due
  February 23), compare the ledger's hours against the two-week budget. If
  moves routinely run past five days, bring the owner Extended Stable for Mac
  and Windows again, with what it would cost Linux.

## What this plan needs from the owner

1. **A standing approval for scheduled pin moves.**
   - Today every move asks for approval of downloads, checkout moves,
     environment re-records and large rebuilds (`CLAUDE.md`). At two moves a
     week, one approval per move becomes the slowest step.
   - Decided December 15, 2026: standing approval for those steps when they
     are part of a move this calendar schedules, on either lane. Claude
     reports each move as it happens.
   - Still asked every time: toolchain changes (a new clang, Rust, SDK or
     Visual Studio), signing, publishing, and anything outside a scheduled
     move. The build guard's own reviews (what changed before a re-record,
     the dry-run plan before `--allow-large-build`) still happen; the
     standing approval only removes the wait for the owner's OK.
2. **A second desktop build tree on each build host.**
   - Stable on N and Beta on N+1 can't share one source tree without a full
     rebuild on every switch, and Siso's cache is tied to the tree's path.
   - That needs a second tree on the Mac Studio and in `~/chromium-desktop`
     on the Linux server, like the Android lane's second tree (December 10,
     2026), or a second server.
   - Disk on the Mac Studio and the server needs checking before the 162
     cycle (January 11).
3. **The holiday stretch.** ~~The 161 beta deadline.~~ Decided December 15,
   2026: keep December 23. The Android 160 deadline (January 12) is part of
   decision 5.
4. **2.0.0's pin**, as described in the Blanc 2.0.0 section.
5. **Android without betas:** confirm that stable moves every two weeks with
   no beta soak, which retires the four-week section of
   `docs/android/channels.md`.

## Work to set this up

| Work | Before |
| --- | --- |
| `chromium-updates.md`: two-week cadence, link to this plan | Done with this plan |
| Release watch counts the Android lane (`public: true` in `scripts/chromium-release-watch.mjs`); Android has been public since December 10, 2026 | Done with this plan |
| Release watch: a beta-channel check that opens "Chromium update due: Blanc Beta" when a new milestone's first Chrome Beta is 7 days old, or an in-the-wild beta fix is 72 hours old | Dec 23 |
| Release watch: a desktop stable lane reading `chromium/lanes/desktop.json` on the current `chromium/stable-N` branch | 2.0.0's release |
| Second desktop build tree on the Mac Studio and the build server (after owner decision 2) | Jan 11 |
| Stable candidate build and gate path from `chromium/stable-N`, alongside the nightly | Jan 15 (the RC) |
| `docs/android/channels.md`: replace the four-week stable section (after owner decision 5) | Jan 12 |
| A `lane` field (`beta` or `stable`) in desktop rebase-ledger rows | First stable move |
