# Favorites Layout Sync, Android Step: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Blanc for Android syncs empty Favorites folders, and keeps the order chosen inside a folder on another device.

**Architecture:** `ProfileSync` gains one step, `folders()`, between a confirmed Favorites step and `settings()`. It asks the native side for the folders under Mobile bookmarks, hands them to the runner's `favorites.mirror`, has the native side carry out the answer, and reports it with `favorites.mirrored`. Every rule is in the shared shim, and describing and applying are the shared `favorites_mirror.h`.

**Tech Stack:** Java and C++ in Chromium's Android build, the Sync runner bundle, Robolectric, the emulator checks.

**Spec:** `docs/superpowers/specs/2026-12-24-fork-favorites-layout-sync-design.md`

## Global Constraints

- Its own pull request to `main`; only the owner merges it.
- A `chromium/blanc/` edit carries `python3 chromium/tools/refresh-source-map.py` in the same commit, and a shim edit the rebuilt bundle.
- Commits name no model. No public claim until a release ships it.
- Nothing here writes a clock or decides an order.

## Decisions

- **Mobile bookmarks only.** Android files every favorite there. A favorite under Bookmarks bar or Other bookmarks syncs by its folder's name, as before; the runner treats it as one this phone holds but doesn't place.
- **Two new bridge calls,** `foldersDescribe` and `foldersApply`. `favoritesApply` answers nothing, and the runner must hear only about work that was done.
- **Not before the first sync.** Until the account's folders have come down once, this phone's would read as the newer word. `settings()` already waits for the same thing.
- **A failure goes on to `settings()`,** and a later pass asks again.
- **The page isn't changed.** It sorts folders A–Z and favorites by its own menu, by the owner's choice, so an order from elsewhere is kept and not shown.
- **Two fixes in the shared rules come along** from the desktop step, which found them: a folder Sync was never told about stays unnamed when it is emptied, and an empty folder renamed to a name Sync can't use counts as deleting the old name.

- **What both sides hold is remembered at once** (found by check 1). It was written down only about 10 seconds after a favorite arrived, and at the pass after one was saved here. A folder renamed in between was put back, and with this step its empty copy would have gone to every device.

## Review Focus

- A favorite under Bookmarks bar shares a folder's name: its place survives, and the folder isn't taken away while it is there. (Task 1, Node; Task 2.)
- Something is moved on the phone while the runner answers: nothing is applied or reported. (`ApplyMirror` compares first; Task 1.)
- Android ends the app after an order is applied, before Chromium saves: the old order isn't published. (Task 2.)
- The runner dies mid-step: settings still sync. (Task 1.)
- Two devices at rest don't upload against each other. (Task 2.)

---

### Task 1: The step

**Files:**
- Modify: `ProfileSync.java`, `SyncBridge.java`, `SyncTestDriver.java` (`test.folders`), `sync_bridge.cc`, `shims/favorites-mirror.js`
- Test: `ProfileSyncTest.java`, `chromium/tools/favorites-mirror.test.mjs`

**Interfaces:**
- Consumes: `favorites::DescribeFolders(model, root, run, carried)`, `favorites::ApplyMirror(model, root, described, answer, carried)`, runner calls `favorites.mirror(described)` and `favorites.mirrored(token)`.
- Produces: `@Nullable String foldersDescribe()`, `boolean foldersApply(String describedJson, String answerJson)`.

- [ ] Robolectric: the step runs after the favorites were saved and before settings; no token means nothing is applied or reported; an answer not carried out in full isn't reported; a refusal goes on to settings; nothing before the first sync, and nothing after a refused favorite.
- [ ] Node: a favorite the fork keeps under another top folder holds its place and keeps the folder.
- [ ] Refresh the source map and run the fork suite.

### Task 2: The emulator

**Files:**
- Modify: `chromium/tests/android/sync.mjs`, `support/sync-device.mjs`, `support/sync-worker-thread.cjs`

1. An order and an empty folder arrive; an empty folder goes; removals go both ways; a rename keeps its order; a favorite saved here stays last; one under Bookmarks bar does no harm; at rest nothing is published.
2. An order survives Blanc ending before Chromium saved it.
3. A folder deleted elsewhere stays deleted when Blanc ends before Chromium saved it.

- [ ] Run them on the same build with the step skipped and see them fail (the control).
- [ ] Run all Sync, Spaces and Shared Spaces checks and Robolectric on the new build.

### Task 3: Land it

- [ ] Independent code review; fix what it confirms.
- [ ] Open the pull request to `main`.
