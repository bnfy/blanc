# Chromium upgrade schedule

When each public Chromium build of Blanc moves to a new Chromium, from
December 2026 through June 2027. This is a plan: the dated calendar below
comes from chromiumdash's milestone schedule as of December 15, 2026.
[`chromium-updates.md`](chromium-updates.md) holds the deadline rule and the
watch that enforces it.

## Owner decisions, December 15, 2026

1. **Blanc follows Chrome stable every two weeks.** This was option 1 of
   three. The others were Extended Stable every eight weeks, and every other
   milestone with hand-ported security fixes.
2. **Blanc Beta ends when Blanc 2.0 ships.** After that there is one desktop
   release line, stable, on Mac, Windows and Linux.
3. **Until then, Blanc Beta keeps moving ahead.** It moves to 161 by
   December 23, despite the holidays.
4. **A standing approval covers scheduled moves.** It covers the downloads,
   checkout moves, environment re-records and large rebuilds of any move on
   this calendar (see "Approvals").
5. **Blanc 2.0.0 ships on Chromium 161, and 161 is the betas' last move.**
   See "Blanc 2.0.0 and the last beta".

Still open: Android (decision 5 below); see "What this plan still needs".

## Why this plan exists

**Chrome's new cadence.**

- Chrome moved from a four-week to a two-week release cycle with Chrome 153
  on September 8, 2026, on every platform.
- Each milestone's first Chrome Beta ships about three weeks before its
  stable date.
- Extended Stable keeps its eight-week cycle, but only on Mac and Windows:
  chromiumdash lists no Extended releases for Linux or Android.
- Sources: [Chrome's two-week release
  cycle](https://developer.chrome.com/blog/chrome-two-week-release), [The
  two-week release cycle is here](https://developer.chrome.com/blog/chrome-two-week-start).

The gap from 159 (December 8, 2026) to 160 (January 5, 2027) is four weeks
only because of the holidays. From 161 on, a new milestone reaches stable
every two weeks.

**What follows for Blanc.**

- `chromium-updates.md` said Chrome ships a new milestone every four weeks.
  It now says two.
- The readiness plan builds Blanc 2.0.0 on 160 (stable January 5), but 161
  reaches stable on January 19. Under the 7-day rule, a 2.0.0 on 160 that
  isn't public by January 26 would be overdue on the day it ships. See
  "Blanc 2.0.0 and the last beta".
- The last three desktop pin moves took 43.9, 60.3 and 48.5 hours of wall
  time (`chromium/rebase-ledger.json` on `chromium/next`). One milestone move
  every two weeks is the normal workload from now on.

## The lanes

| Build | Follows | Now on | Covered here |
| --- | --- | --- | --- |
| Blanc Beta (Mac, Windows, Linux), until Blanc 2.0 ships | Chrome Beta, one milestone ahead | 160.0.8195.19 | Yes |
| Blanc 2.0 and later (Mac Apple Silicon, Windows, Linux) | Chrome Stable | not public yet | Yes |
| Blanc for Android (Google Play production) | Chrome Stable for Android | 159.0.8154.80 (1.0.1) | Yes |
| Electron Blanc and Blanc Player | castLabs ECS releases | ECS 45.5.0 (Chromium 156) | No: they move when castLabs ships, under the R2 provenance review |
| Blanc for iPhone and iPad | WebKit | none | No |

## The clocks

Every Chromium lane uses the same two clocks:

- **7 days** from the first qualifying Chrome release newer than the lane's
  pin.
- **72 hours** when Google's release post says a fixed flaw "exists in the
  wild".

**For Blanc 2.0 and Android, what qualifies is Chrome stable.**

- It means the newest stable build of the newest milestone whose scheduled
  stable date has passed.
- That covers both a new milestone and a security update within one.
- Early Stable builds, which chromiumdash lists weeks before the stable
  date, don't count (as in `chromium-updates.md`).

**For Blanc Beta, until it ends, what qualifies is the next milestone's
first Chrome Beta.**

- The betas move to milestone N+1's newest Chrome Beta build within 7 days
  of N+1's first Chrome Beta. This is the owner's November 24, 2026 rule,
  now on a two-week beat.
- A newer beta build of the same milestone carries no clock, unless it fixes
  a flaw exploited in the wild. Then the 72-hour clock applies to the Chrome
  Beta build that carries the fix.

## How a milestone move works without betas

Without a public beta, stable takes each new Chrome milestone first. The
early warning moves to work done privately in the three weeks between a
milestone's first Chrome Beta and its stable date.

| When | Chrome | Blanc |
| --- | --- | --- |
| Wed, about 3 weeks before N's stable date | first Chrome Beta of N | **Stage 1:** rebase every desktop patch to N on the side branch `chromium/rebase-N`, with no build tree touched, then run the fork unit suite. Android does the same for its lane. |
| The following week | newer N betas | **Private Mac build** (my call): build N's newest beta from `chromium/rebase-N` in a second source folder on the Mac Studio, which has 1.1 TB free, and run the Mac suite there. This catches most build and runtime breakage weeks early. Nothing from it is published. |
| Tue, N's stable date | N reaches stable | **Stage 2:** move the rebase to N's stable build, and merge it into `chromium/next`. Move the Mac Studio's release folder and the Linux server's desktop checkout, build every release output, run the nightly suite on all three platforms, then release. Android moves at the same time. |
| N's stable date + 7 days | | **Deadline:** Blanc on N on Mac, Windows and Linux, and Android on N |

What this leaves uncovered, which the owner accepted on December 15, 2026:

- **Build and runtime problems that show only on Windows or Linux** surface
  in the 7-day window, not before.
  - 159 needed fixes to GN targets.
  - 160 stopped building the four Aperitif signing helpers.
  - The Fedora install check failed on .19.
- **New Blanc features and each new Chrome version** reach everyone with no
  public testing first. The staged rollout is the remaining guard.

The Linux build server holds one desktop checkout, as today. The Mac
Studio's second folder holds only the private early build.

## Rollout

My call; it ties into readiness gate G4's update channel.

- **Desktop:** a milestone move or a routine security update goes to about
  25% of installs on day 0, and to everyone on day 2 unless crash reports
  rise. A rise halts the rollout until the cause is understood.
- **Fixes exploited in the wild** go to everyone at once.
- **Android:** Play's staged rollout, 20% then `complete` within the clock
  (`docs/android/channels.md`, "Security releases"). The owner plans no
  further Android betas (December 10, 2026), so Android moves straight from
  Chrome Stable for Android through [`docs/android/rebase.md`](android/rebase.md).

## Branches

- **`chromium/next` stays the desktop line.** It carries the betas until
  Blanc 2.0 ships, and stable after that.
  - Each move is rebased on `chromium/rebase-N` and merged when stage 2
    starts, as today.
  - Releases start from a passing night, as today.
- **No long-lived stable branches.** With one release line, a release
  builds from `chromium/next` at the night that passed.
  - A fix needed between milestones lands there too.
  - It ships with the next security update or milestone move, or in its own
    release if it can't wait.
- **Android** stays on `main`'s Android lane.

## Calendar

Dates are Chromium's schedule. "By" adds 7 days. Each date moves if Google
moves its schedule. The release watch reads the live schedule; this table
doesn't.

| Milestone | First Chrome Beta (stage 1 starts) | Chrome stable | Blanc and Android on it by |
| --- | --- | --- | --- |
| 160 | Dec 2 | Jan 5 | Jan 12 (Android; desktop see below) |
| 161 | Dec 16 | Jan 19 | Jan 26 |
| 162 | Jan 13 | Feb 2 | Feb 9 |
| 163 | Jan 27 | Feb 16 | Feb 23 |
| 164 | Feb 10 | Mar 2 | Mar 9 |
| 165 | Feb 24 | Mar 16 | Mar 23 |
| 166 | Mar 10 | Mar 30 | Apr 6 |
| 167 | Mar 24 | Apr 13 | Apr 20 |
| 168 | Apr 7 | Apr 27 | May 4 |
| 169 | Apr 21 | May 11 | May 18 |
| 170 | May 5 | May 25 | Jun 1 |
| 171 | May 19 | Jun 8 | Jun 15 |
| 172 | Jun 2 | Jun 22 | Jun 29 |

**Betas until 2.0.**

- **Blanc Beta on 161 by December 23.** Its first beta arrives Wednesday,
  December 16, so stage 1 starts that day. Stage 2 runs under the standing
  approval, and the owner signs the three releases during December 17–23.
- **No beta move to 162.** 161 is the betas' last milestone (owner,
  December 15, 2026).

## Blanc 2.0.0 and the last beta

**Why this needs a decision.** Ending the betas means one Chrome version per
build machine, so the 2.0.0 release candidate has to be on the same Chrome
version the betas and the nightly run. If the betas move to 162 on
January 20 while 2.0.0 is still being finished on 160 or 161, the Linux
server would need the second checkout the owner decided against.

**Decided December 15, 2026:**

- The betas' last milestone is 161 (December 23).
- 2.0.0 ships on 161 stable. 161's stable date is January 19, so a 2.0.0
  published by January 26 is on time, and one published later must be on
  the newest 161 stable build. 161 gets about four weeks of public beta
  testing before then.
- The January 15 release candidate is built from 161's newest Chrome Beta
  and rebuilt on 161 stable once Chrome releases it.
- 162 then reaches Blanc through stage 1 (from January 13) and stage 2 (due
  February 9), like every milestone after it.

## Security updates between milestones

Chrome stable usually ships one or two security updates during a
milestone's two weeks.

- Each one starts the 7-day clock, or the 72-hour clock when exploited in
  the wild, exactly as `chromium-updates.md` says.
- When a security update and a new milestone fall in the same week, the
  milestone move takes the newest build and satisfies both.

## Approvals

The owner's standing approval (December 15, 2026) covers the downloads,
checkout moves, environment re-records and large rebuilds of any move this
calendar schedules. Claude reports each move as it happens.

Still asked every time:

- toolchain changes (a new clang, Rust, SDK or Visual Studio);
- signing and publishing;
- anything outside a scheduled move, including setting up the Mac Studio's
  second folder.

The build guard's own reviews still happen: what changed before a
re-record, and the dry-run plan before `--allow-large-build`.

## Records and misses

- **Rebase ledgers.** Every desktop move gets a row in
  `chromium/rebase-ledger.json`. Every Android move gets a row in
  `chromium/android/rebase-ledger.json`.
- **Misses.**
  - A missed deadline goes in `chromium/STATUS.md` with its reason, as
    today.
  - Two misses in a quarter open the kill-criteria review (Android design
    §8.4). This plan extends that review to the desktop line.
- **Owner-declared holds,** such as a holiday or a release freeze, are
  recorded the same way before the deadline, and still count as misses.
  Holding a deadline open is allowed; hiding it is not.
- **Six-week review.** After three full cycles (the 163 move, due
  February 23), compare the ledger's hours with the two-week budget. If
  moves routinely run past five days, or a move's problems reach users,
  bring the owner Extended Stable for Mac and Windows again, along with
  what it would cost Linux.

## What this plan still needs

5. **Android:** confirm that it moves every two weeks with no beta soak,
   starting with the 160 deadline of January 12. That retires the
   four-week section of `docs/android/channels.md`.

## Work to set this up

| Work | Before |
| --- | --- |
| `chromium-updates.md`: two-week cadence, link to this plan, the standing approval | Done with this plan |
| Release watch counts the Android lane (`public: true` in `scripts/chromium-release-watch.mjs`); Android has been public since December 10, 2026 | Done with this plan |
| Release watch: open "Chromium rebase can start" when a milestone's first Chrome Beta appears, since stage 1 is now the main early warning | Jan 13 (162's first beta) |
| Mac Studio second source folder for the private early build (asked separately: it is setup, not a scheduled move) | Jan 13 |
| End of Blanc Beta: its own plan, with owner-approved copy (`docs/marketing-claims.md`). It covers the last beta per platform pointing people to Blanc 2.0; the beta downloads on `/download`, `/dl/beta*` on blanc-ping, the Sparkle beta feed, the Windows beta update server and the `blanc-beta` package on `pkg.blanc.day`; dropping the beta outputs from the nightlies; and whether beta users' data moves into 2.0 | Before 2.0.0 |
| Release watch: rename the desktop lane from "Blanc Beta" to "Blanc" | 2.0.0's release |
| `docs/android/channels.md`: replace the four-week stable section (after decision 5) | Jan 12 |
| Readiness plan on `chromium/next`: the release candidate on 161 (not 160), G8's betas ending at 2.0, and 161 as their last milestone | Next readiness-plan update |
