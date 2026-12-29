# Desktop fork: move to Chromium 160 Implementation Plan

**Goal:** Move the desktop lane (Mac, Windows and Linux) from Chromium 159.0.8154.33 to the newest Chromium 160 beta and ship the first 160 betas on all three by January 12, 2027, a week after 160 goes stable (January 5).

**Architecture:** As for 159 (`docs/superpowers/plans/2026-11-22-desktop-fork-chromium-159.md`): one pin, one patch list and one `chromium/blanc/` tree for the three platforms. Stage 1 rebases the pin and patches on the side branch `chromium/rebase-160` against a sparse copy of 160, with no build tree touched, while `chromium/next` keeps shipping 159. Stage 2 moves the Mac Studio and Linux server checkouts in one window the owner approves, with the nightlies paused. The Android lane has its own pin and is not touched.

**Spec:** Owner rule, November 24, 2026: fork betas move to each milestone on its newest Chrome Beta build and are on it within a week of that milestone's stable date. 160 stable is January 5, 2027, the move starting in mid-December; this plan's Stage 1 ran early, on December 5.

## Global Constraints

Everything in the 159 plan's Global Constraints holds, with 159 read as 160 and 158 as 159. In particular: one revision for all three platforms; builds only through `build.mjs`, one at a time per machine; owner approval for each checkout move and sync, each environment re-record, each plan over 1000 actions; never touch the Android checkout; the Mac Studio checkout stays at `~/Projects/Blanc/src`; build numbers never reset; once a 160 build is public on a platform there is no going back to 159.

New for 160:

- Take 159's stable point release (about December 8) first if the owner wants it (159 plan, Task 8). Then merge `chromium/next` into `chromium/rebase-160` before Stage 2, and rerun `refresh-upstream.py --patched-only`, `check-patches.py` for both lanes and the unit suite.
- No desktop release is between preflight and publish when Stage 2 starts; hold the checkouts still from the last nightly to the first 160 build.

## Review Focus

The 159 plan's five points, plus:

1. **Blanc's command overrides now run through Actions.** Cmd+Shift+N, Favorites, History, Downloads, Settings and About are intercepted in `InterceptBrowserActions` (`blanc_prototype_ui.cc`). Check each from the menu bar, its accelerator and the Island on all three platforms, and that a non-Island window (a popup, an app window) still gets Chromium's behavior.
2. **The About page and Settings rail under 160's `settingsRefresh2026`.** Where Blanc's About rows (import, Patron, Windows updates) appear, in both modes.
3. **The RPM repository timer.** On Fedora, `systemctl list-timers` shows `blanc-beta-repo.timer` after install and not after removal; the key-rotation job runs from it.
4. **The DEP-11 catalog across the move.** The first 160 Linux package installs `usr/share/metainfo/blanc-beta.metainfo.xml`; `metadata.py` reads either path, and App Center must still list the update.

---

### Task 1: Pick the revision and read what it needs — done 2026-12-05

160.0.8195.7 at `1247e6224261`, the newest Beta on all three platforms. Toolchain: clang, Rust, Siso and GN changed; macOS official SDK 27.0 → 27.2 (`26B118`); Windows toolchain, ninja and sysroots unchanged. Record: `chromium/reports/rebase-160-preflight.md`.

### Task 2: Refresh the pin and rebase the patches — done 2026-12-05

Every desktop patch applies to 160; `check-patches.py` passes for both lanes; the unit suite passes (1763/0/16). Command overrides moved to Actions (0019 deleted, 0012 one getter, 0011/0076/0086 smaller). `policy.mjs`, release fixtures, the Linux repository's metainfo path and the L1/L3 footprints follow the pin. Ledger row open in `chromium/rebase-ledger.json`.

If a newer 160 Beta replaces .7 before Stage 2, rerun `refresh-upstream.py --lane desktop --src <sparse copy> --version <new>` on this branch; expect only context changes.

### Task 3: Move the Mac Studio and build — done 2026-12-05

The 159 plan's Task 4, Steps 1–7, with commit `1247e6224261`, plus:

- [ ] **Before Step 1:** restore SSH from the agent's session to the Mac Studio, or run each step from the owner's Terminal; read free disk and `xcrun --show-sdk-build-version` (expect `26B118`). If Xcode there lacks SDK 27.2, stop and ask the owner.
- [ ] Expect the environment diff to show clang, Rust, Siso and GN, and the SDK build.
- [ ] First compile targets to watch: `blanc_prototype_ui.cc` (the new Actions code), then everything else the 160 headers moved.

### Task 4: Move the Linux server and build Windows and Linux — done 2026-12-05

The 159 plan's Task 5 without its Step 1 (no Windows toolchain change), with commit `1247e6224261` and the checkout lock held throughout. Six outputs, one at a time, Windows first.

### Task 5: Prove 160 on all three platforms — done 2026-12-06 (record: `chromium/reports/rebase-160-preflight.md`)

The 159 plan's Task 6. Baselines are the latest 159 nights in `chromium/STATUS.md` (Windows 636 and Linux 637 per architecture on 2026-12-01; the Mac's latest night). Add the Review Focus checks above. The passkey check comes due only if a `webauthn` path in `standing.json` changed (it did not in Stage 1).

### Task 6: Land it and ship the first 160 betas

The 159 plan's Task 7: merge into `chromium/next` with a merge commit, update the docs that state the pin as current (`docs/chromium-beta-release.md`, `chromium/PLATFORMS.md`'s re-checked claims, `chromium/linux/identity.md`; `CLAUDE.md`/`AGENTS.md` in the next tag-to-`main` PR), turn the nightlies back on, ship each platform's first 160 beta with its cross-milestone update proof (Sparkle handoff, Windows N-to-N+1, apt and dnf upgrades), and close the ledger row.

### Task 7: Fewer patches (owner's standing goal, not blocking)

From the preflight report's "More room to shrink": an About-rows element with one hook; whether Blanc's Settings can host its own sections instead of patching Chromium's templates; the remaining `BrowserCommandController` hunks as action callbacks. Each is its own change on `chromium/next` after the move, with the unit suite and a run.
