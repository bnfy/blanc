# Desktop fork: move to Chromium 161 Implementation Plan

**Goal:** Move the desktop lane (Mac, Windows and Linux) from Chromium 160.0.8195.19 to Chromium 161's newest Chrome Beta build and have all three Blanc Beta builds public on 161 by Wednesday, December 23, 2026.

**Architecture:** As for 159 and 160 (`docs/superpowers/plans/2026-11-22-desktop-fork-chromium-159.md`, `2026-12-05-desktop-fork-chromium-160.md`): one pin, one patch list and one `chromium/blanc/` tree for the three platforms. Stage 1 rebases the pin and patches on the side branch `chromium/rebase-161` against a sparse copy of 161, with no build tree touched, while `chromium/next` keeps shipping 160. Stage 2 moves the Mac Studio and Linux server checkouts, with the nightlies paused, builds the eight desktop outputs through the guard, and ships the first 161 betas. The Android lane has its own pin and is not touched.

**Spec:** Owner decisions, December 15, 2026 (`docs/chromium-upgrade-schedule.md`, bnfy/blanc#1996): Blanc Beta moves to each next milestone within 7 days of its first Chrome Beta; 161's first Beta is due Wednesday, December 16, so the betas are due on 161 by December 23 (kept despite the holidays). 161 is the betas' last milestone move: Blanc Beta ends when Blanc 2.0 ships, and Blanc 2.0.0 ships on 161 stable (January 19, 2027). The same day the owner gave a standing approval for the downloads, checkout moves, environment re-records and large rebuilds of moves on that calendar; toolchain changes (clang, Rust, SDK, Visual Studio), signing and publishing are still asked for every time, and the guard's own reviews (the environment diff before a re-record, the dry-run plan before `--allow-large-build`) still happen.

## Global Constraints

Everything in the 159 plan's Global Constraints holds, with 160 read as 161 and 159 as 160, except that the standing approval above replaces the per-step owner approvals for the download, the checkout moves, the re-records and the large builds. In particular: one revision for all three platforms; builds only through `build.mjs`, one at a time per machine; never touch the Android checkouts (`~/chromium-android`, `~/chromium-android-dev`) or their depot_tools; the server's desktop checkout lock is shared with the Windows and Linux nightlies, so never take it while a night holds it; the Mac Studio checkout stays at `~/Projects/Blanc/src`; build numbers never reset; once a 161 build is public on a platform there is no going back to 160.

New for 161:

- Stage 1 ran first on December 15 against the 161 branch head (`refs/branch-heads/8212`), a day before the first Beta, so the conflicts were known early. On Beta day the pin moves to the Beta's commit with `refresh-upstream.py`; expect only context changes from the branch head.
- Any toolchain change the preflight lists (clang, Rust, the macOS SDK or Xcode, the Windows toolchain package) is asked for before Stage 2 moves a checkout, because a sync downloads it.

## Review Focus

The 159 plan's five points (updating across the milestone, new outbound traffic, a 160 profile opened by 161, version strings derived from the pin, the nightly against a half-moved tree), plus anything the preflight report (`chromium/reports/rebase-161-preflight.md`) flags.

---

### Task 1: Pick the revision and read what it needs

As the 159 plan's Task 2. Record: `chromium/reports/rebase-161-preflight.md`.

### Task 2: Refresh the pin and rebase the patches

As the 159 plan's Task 3, on `chromium/rebase-161` from `chromium/next`. Ledger row opened in `chromium/rebase-ledger.json`.

### Task 3: Move the Mac Studio and build

The 159 plan's Task 4 (BlancPrototype and BlancBeta), under the standing approval.

### Task 4: Move the Linux server and build Windows and Linux

The 159 plan's Task 5 (BlancWinPrototype, BlancWinBeta, BlancLinuxPrototype, BlancLinuxArm64Prototype, BlancLinuxBeta, BlancLinuxArm64Beta), holding the checkout lock throughout.

### Task 5: Prove 161 on all three platforms

The 159 plan's Task 6, against the latest 160 nights' counts in `chromium/STATUS.md`.

### Task 6: Land it and ship the first 161 betas

The 159 plan's Task 7: merge into `chromium/next` with a merge commit, update the docs that state the pin as current, turn the nightlies back on, ship each platform's first 161 beta with its cross-milestone update proof (owner signs and publishes each), the website PR and the tag-to-`main` PR (merge commits) with the `CLAUDE.md` desktop-beta status line, and close the ledger row.
