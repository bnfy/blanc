# Favorites Layout Sync, Desktop Step: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the desktop fork syncs the order chosen inside a Favorites folder, and empty folders, with every other device.

**Architecture:** `DesktopSyncService` gains one step, `Folders()`, between a settled Favorites step and `Settings()`. It describes the folders under Other bookmarks, asks the runner's `favorites.mirror`, applies the answer to Chromium's bookmark model, and reports it with `favorites.mirrored`. Every rule is already in the shared shim; this step decides only when to ask and what Sync carries.

**Tech Stack:** Chromium C++, the Sync runner bundle, Node test runner, the fork's native fixture on the Mac Studio.

**Spec:** `docs/superpowers/specs/2026-12-24-fork-favorites-layout-sync-design.md`

## Global Constraints

- Lands on `chromium/next`, pushed only after a real build has passed.
- A `chromium/blanc/` edit carries `python3 chromium/tools/refresh-source-map.py` in the same commit.
- Commits name no model. No public claim until a release ships it.
- Nothing here writes a clock or decides an order.

## Decisions

- **Not before the first-upload answer.** While `consent` is `pending`, the step is skipped: a folder's name must not leave this computer before the person has agreed to upload Favorites.
- **Only when Favorites are settled.** `PlanFavorites` reaches the step only with nothing to publish and nothing to apply, so the runner and Chromium agree about favorites when their folders are compared.
- **What Sync carries** is a web favorite that isn't in the pass's `blocked` set or in `excluded`. Anything else is described by id alone.
- **No journal in `state.json`.** The shim keeps what was agreed and recovers a lost save itself.
- **An answer that couldn't be carried out in full isn't reported,** and the pass goes on to Settings. If the folders changed meanwhile, that change has already asked for another pass; a refusal waits for the 30-second one, so it can't spin.
- **The service doesn't watch its own folder changes.** `ApplyMirror` never touches a favorite, and rebuilding the favorites list for each of a few hundred folders would hold the UI thread.

## Review Focus

- A person drags something while the runner is answering: their order stands. (`ApplyMirror` compares first; checked in Node and in Task 2, check 5.)
- The browser is killed after an order is applied but before Chromium saves: the next launch doesn't publish the old order. (Task 2, check 6.)
- A favorite saved twice, or declined at first upload, sits in an ordered folder: it keeps its place. (Task 1.)
- Sync is on but the first-upload question is unanswered: no folder name is sent. (Task 1; Task 2, check 1.)
- Two devices at rest don't upload against each other. (Task 2, check 7.)

---

### Task 1: The step

**Files:**
- Modify: `chromium/blanc/browser/sync/desktop_sync_service.h`, `desktop_sync_service.cc`
- Test: `chromium/tools/desktop-sync.test.mjs`

**Interfaces:**
- Consumes: `favorites::DescribeFolders(model, root, run, carried)`, `favorites::ApplyMirror(model, root, described, answer, carried)`, runner calls `favorites.mirror(described)` and `favorites.mirrored(token)`.
- Produces: `void Folders()`, `bool Carries(const bookmarks::BookmarkNode*) const`, `void ApplyFolders(base::DictValue described, bool ok, const std::string& json)`, members `std::set<std::string> left_out_` and `const std::string run_`.

- [ ] Tests in `desktop-sync.test.mjs`: the settled pass goes to `Folders`, not `Settings`; `Folders` returns to `Settings` while consent is pending; `left_out_` holds the blocked and the excluded; `mirrored` is sent only when `ApplyMirror` returned true.
- [ ] Run them, see them fail, write the step, see them pass.
- [ ] Refresh the source map, run the fork suite, syntax-check the file with the Mac Studio's real flags, commit.

### Task 2: The real build

**Files:**
- Create: `chromium/tests/native-sync-favorites-folders.mjs CONFIG OUT`

One browser and one bundle peer against the local Worker:

1. before the first-upload answer, no folder name reaches the runner's layout;
2. an order dragged on the Favorites page reaches the peer;
3. an order chosen on the peer shows in Chromium's model;
4. an empty folder goes each way, and its removal goes each way;
5. a renamed folder keeps its order on the peer, and the peer sees one folder;
6. after an order is applied and the browser is killed, the next launch ends on the peer's order and the peer's order is unchanged;
7. at rest, several passes write nothing to the Worker.

- [ ] Run it on the build without Task 1 and see checks 2 to 5 fail (the control).
- [ ] Run it on the new build; run the existing Sync checks (`native-sync-favorites-batch`, `native-sync-turn-on-settings`, `desktop-sync`).

### Task 3: Land it

- [ ] Independent code review of the diff; fix what it confirms.
- [ ] Push to `chromium/next`; update the hand-over notes.
