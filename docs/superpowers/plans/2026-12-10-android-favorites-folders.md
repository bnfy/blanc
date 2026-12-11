# Android Favorites with folders: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Blanc for Android's flat Favorites list with a touch folder manager (layout A: one folder at a time), backed by real nested folders that sync with desktop and iPhone as " › " paths.

**Architecture:** An Android-owned page (`bookmarks.html`, `bookmarks.js`, a pure `favorites-model.js`, `favorites.css`) talks over `window.bowserPages` to `PagesHandler` in `blanc_pages_ui.cc`, which calls new Android-only folder operations (`favorites_ops.{h,cc}`) rooted at Mobile bookmarks and built on the shared `//blanc/browser/sync:favorite_helpers` path rules. Sync's native side (`sync_bridge.cc`) moves from flat folder titles to full paths before the page can make nested changes; the three-way merge that carries phone-side moves comes from bnfy/blanc#1924, and Task 2 extends it to names, duplicates and over-long paths.

**Tech Stack:** Chromium C++ (BookmarkModel, WebUI message handler, JNI), plain JS pages, node:test with `node:vm` for pure page logic, Robolectric for `SyncedFavorites`, emulator checks over DevTools plus `adb shell input`.

**Spec:** `docs/superpowers/specs/2026-12-10-android-favorites-folders-design.md` (approved December 10, 2026), including its "Additions after the plan review". Read it before any task.

## Global Constraints

- **Entry condition:** bnfy/blanc#1924 is merged to `main` and this branch is rebased on it. Before Task 1, confirm on `main` that #1924's tests cover: an old set-only `seen` migrating with no writes, a phone-only move published through `bookmarks.setBookmarkFolder`, a both-sides change, and a second pass with no writes. Any missing case goes back to #1924's owner (The Betas), not into this branch.
- Touch nothing in the Electron app, iPhone or desktop fork (`chromium/blanc/browser/**`, `chromium/blanc/island/**`, `src/**`) except files `copy:build` regenerates.
- `browser-api/bridges.json` is shared with Electron: add no members. Android-only members go through Task 3's `ANDROID_MEMBERS`.
- Paths cross the bridge as strings joined by `" › "` (U+203A, a space each side). `""` is the top level and is handled explicitly (it is not a `ValidFolderPath`). Max 100 UTF-16 units per whole path; names compared without case (`favorite_helpers.h`).
- Top level is Mobile bookmarks. Bookmarks bar and Other bookmarks show only when non-empty, as `fixed` folders. Native code refuses (`fixed`) renaming, moving or deleting them and any create or move **into** them or their sub-folders; moving things **out** is allowed.
- Deleting a folder moves its contents up one level; nothing is deleted.
- Sort ids `newest | oldest | az | za`, default `newest`, `localStorage` key `blanc.favorites.sort`, never synced. Folders always A–Z above favorites.
- Strings: `android.favorites.*` keys in `copy/messages/en.json` with `de`, `es`, `fr`, `it`, `pt-BR` in the same commit (`npm run copy:ack -- <locale> <keys>`); commit every file `copy:build` writes (Electron's `src/renderer/pages/strings.*.js`, `copy/generated/ios/Localizable.xcstrings`, `copy/generated/android/**`). Say "favorites" and "folders", never "bookmarks".
- No inline styles; CSS in `favorites.css` with the Sunrise tokens from `pages.css`. Tap targets ≥ 44 px. Hairline icons (1.5 px stroke) as on `origin/android/hairline-icons`. A labelled `div`/`span` needs a `role`.
- **Source maps every task:** any task that changes a file under `chromium/blanc/` runs `python3 chromium/tools/refresh-source-map.py` and commits `chromium/source-map.json`; any change to an Android patch updates `chromium/source-map-android.json` in the same commit; check with `python3 chromium/tools/refresh-source-map.py --check` before any server apply.
- **Server build** (only on `blanc-android-build`, never while another Siso build runs), from the Chromium checkout with `BLANC_TREE` at this branch: `node "$BLANC_TREE/chromium/tools/build.mjs" "$PWD" --lane=android --out=AndroidDebugX64 --check`, then the same with `--build`. Robolectric: `out/AndroidDebugX64/bin/run_blanc_android_junit_tests`. Emulator checks: `ANDROID_SERIAL=emulator-5556`, their own `~/blanc-evidence/android/favorites/<step>` folder.
- Test fixtures that the page can't create (literal "A › B" titles, items in Bookmarks bar and Other bookmarks, two favorites with one address, deep ancestor/descendant chains, over-long paths) come from a test-hooks-only native seeding call, `test.favoritesSeed`, added in Task 1 beside `test.favorites` and compiled only with `blanc_enable_test_hooks`.
- Decide pass/fail on each command's own exit status; never gate on `cmd | tail`.
- One readable commit per task, ending with the Co-Authored-By trailer.

## Review Focus

1. **The soft keyboard** in any dialog, the Move picker's "New folder here" or search must not close it or lose typed text. Task 6's touch script opens each with the IME verified up.
2. **The open folder renamed, moved or removed elsewhere** (Sync, another tab) must leave the page in the nearest folder that still exists, with any dialog's typed text kept. Tasks 4 (`nearestFolder`) and 6.
3. **One address saved twice** must never be moved, renamed or removed as a pair, locally or by Sync. Tasks 1, 2 and 5.
4. **Names with "›", outer spaces, over 100 characters, or differing from a sibling only by case**, and renames that push a descendant's path over 100, are cleaned, refused or merged as desktop does. Tasks 1 and 5.
5. **Undo after anything else changed** refuses rather than restoring stale state, and an undone remove that already reached Sync comes back on other devices. Tasks 2 and 5.

---

### Task 1: Sync files favorites by full path

**Files:**
- Modify: `chromium/blanc/android/browser/sync_bridge.cc` (`JNI_SyncBridge_FavoritesList`, `JNI_SyncBridge_FavoritesApply`, `FavoritesWatch`)
- Delete: `chromium/blanc/android/browser/favorite_folder.h` (#1924); move its callers to the path rules
- Modify: `chromium/blanc/android/BUILD.gn` (`:sync_bridge` deps gain `//blanc/browser/sync:favorite_helpers`), `chromium/blanc/android/browser/blanc_pages_ui.cc` (`SetFolder` only, see Interfaces)
- Modify: `chromium/blanc/android/java/src/org/chromium/blanc/sync/SyncTestDriver.java` and its stub (add `test.favoritesSeed`)
- Replace: #1924's `chromium/tools/android-favorites-move.test.mjs` source assertions with behavior assertions on the new code
- Test: `chromium/tests/android/sync.mjs` gains a nested-folders case (A4 gate step `sync`)

**Interfaces:**
- `FavoritesList` entry: `{url, title, folder}` where `folder` is `FavoriteFolderPath(node)` (`""` written as JSON null, as today), plus `blocked: true` when the path is over 100 units (`FavoriteFolderPath` returns nullopt) or the URL is held by more than one node. Task 2 makes Java skip blocked entries; until then they're listed as today minus the path change.
- `FavoritesApply` `add`/`retitle`: parse `folder` with `StoredFolderPath`; on `retitle`, skip any URL held by more than one node; compare the node's current path (`FolderPathOf(parent, PermanentRootOf(node))`, per-segment without case) with the incoming path first, and only when they differ resolve `FindOrCreateFolderPath(model, model->mobile_node(), path)` and move.
- Repair: a function `RepairFavoritesOnce(model)` runs `NormalizeFavoriteFolders` the first time the model is seen loaded by either Sync's list or the page (a process-wide flag), and again from `tree()`.
- `bookmarks.setFolder(id, folder)` keeps #1924's contract: `null` is the top level, a typed name is created if missing then the favorite moves there (now as a path under Mobile bookmarks), failure rejects the promise.
- `test.favoritesSeed` (test hooks only): takes JSON `{nodes: [{root: 'mobile'|'bar'|'other', folderTitles: [string], url, title}]}` and adds each with raw titles (no cleaning), so legacy and fixed-root fixtures can be built.

- [ ] **Step 1:** Extend `sync.mjs` with case `nested-folders`: a desktop peer saves `https://example.com/a` in `Work › Clients`; the phone's model has folder `Clients` inside `Work` (read via `test.favorites` plus a new `parentPath` field, or `tree()` once Task 5 lands; use the model path here); the phone (via `bookmarks.setFolder`) moves it to `Work`; the peer reads `Work`; a seeded flat `Work › Old` folder becomes nested and the peer receives no write for its favorites; a seeded favorite under Bookmarks bar › `Clients` stays there when the peer retitles it, and no empty `Clients` appears under Mobile bookmarks; a seeded over-long path and a seeded duplicate address are listed `blocked`.
- [ ] **Step 2:** Rewrite `android-favorites-move.test.mjs` to the new behavior (no assertions about `favorite_folder.h`); run `node --test chromium/tools/android-favorites-move.test.mjs`. Expected: FAIL until Step 3.
- [ ] **Step 3:** Implement; refresh source maps.
- [ ] **Step 4:** Server build; `run_blanc_android_junit_tests`; `ANDROID_SERIAL=emulator-5556 node "$BLANC_TREE/chromium/tests/android/sync.mjs" --apk out/AndroidDebugX64/apks/ChromePublic.apk --evidence ~/blanc-evidence/android/favorites/sync`. Expected: all pass, including #1924's existing cases.
- [ ] **Step 5:** Commit "Android Sync: favorites keep their full folder paths".

### Task 2: Sync carries names, skips ambiguous favorites, and restores undone removes

**Files:**
- Modify: `chromium/blanc/android/java/src/org/chromium/blanc/sync/SyncedFavorites.java`, `ProfileSync.java` (as merged from #1924)
- Test: `chromium/blanc/android/junit/src/org/chromium/blanc/sync/SyncedFavoritesTest.java` (and add it to `BUILD.gn`'s junit sources if absent); `sync.mjs` case `names-and-ambiguity`

**Interfaces:**
- `Entry` gains `boolean blocked` (from Task 1's list). `plan(...)` leaves a blocked URL out of every list on both sides and out of `agreed`, and keeps its existing agreement untouched.
- The agreed record (#1924's `blanc.sync.favorites.folders`) becomes `{url: {folder, title}}`; a value that is a bare string reads as `{folder: <it>, title: null}` (no write on first pass). A title that differs only on the phone since the last agreement goes into a new `publishInRunner` list; `ProfileSync` sends it as `bookmarks.mergeFromSync` with that favorite's URL, title, folder and `updatedAt = now`, then reads the runner's winner back as #1924 does for moves. Both changed: the runner's merge decides (newer `updatedAt` wins, equal keeps the runner's).
- A favorite re-added on the phone whose URL is in `seen` but absent from the runner is published as an add (`updatedAt = now`) rather than removed from the model when it is newer than the last pass: a person saving it again (node date added newer than the last pass's time) or an Undo (Undo keeps the original date added and stamps the node's meta info `blanc.restoredAt` with the time in ms, `favorites_ops::kRestoredAtKey`; Task 1's list passes it on as `restoredAt`). Record the pass time beside `seen`.

- [ ] **Step 1:** Robolectric tests in `SyncedFavoritesTest`: `aPhoneRenameIsPublished`, `bothRenamedTheRunnerDecides`, `aBareFolderAgreementMigratesWithoutWrites`, `blockedUrlsAreNeverPlanned`, `aReAddAfterRemoveIsPublished`, `aSecondPassWritesNothing`.
- [ ] **Step 2:** Run on the server: `run_blanc_android_junit_tests --gtest_filter=*SyncedFavoritesTest*` (or the binary's filter flag). Expected: the new cases FAIL.
- [ ] **Step 3:** Implement; refresh source maps.
- [ ] **Step 4:** Rebuild; junit tests pass; `sync.mjs` case `names-and-ambiguity` (phone renames, peer sees it; peer renames, phone sees it; a duplicate address on the phone changes nothing on the peer; remove, sync, re-add, sync: the peer has it) passes on `emulator-5556`.
- [ ] **Step 5:** Commit "Android Sync: names, duplicates and re-adds".

### Task 3: Strings, the page's ownership, and the undo bridge member

**Files:**
- Modify: `copy/messages/{en,de,es,fr,it,pt-BR}.json` and every file `npm run copy:build` regenerates
- Modify: `chromium/tools/android-notices.mjs` (generalize `strings()` to `strings(prefix)`; also write `favorites-strings.js` for `android.favorites.`)
- Modify: `chromium/blanc/android/pages.json` (`files` drops `bookmarks.html`, `bookmarks.js`; `local` gains them plus `favorites-strings.js`, `favorites-model.js`, `favorites.css`)
- Modify: `chromium/tools/android-pages.mjs` (exported `ANDROID_MEMBERS`, merged by `adapterMembers()`), `pages-adapter/android-pages-adapter.template.js`, regenerated `android-pages-adapter.js`
- Test: `chromium/tools/android-notices.test.mjs`, `android-pages.test.mjs`, `android-pages-adapter.test.mjs` (update their pin/member assertions to allow exactly these Android-owned files and `bookmarks.undo`)

**Interfaces:**
- `favorites-strings.js` sets `window.blancStrings` for `android.favorites.*` from `window.__blancUiLanguage`, exactly like `licenses-strings.js`. The new `bookmarks.html` loads `ui-language.js`, `favorites-strings.js`, `i18n.js` in that order (as `licenses.html` does) and uses only `android.favorites.*` keys.
- `ANDROID_MEMBERS = [{name: 'bookmarks.undo', kind: 'invoke', hosts: ['bookmarks']}]`.
- Keys (English; plurals in the catalog's ICU form), each with a `note` naming where it shows: `title` "Favorites" · `back` "Back" · `search` "Search favorites" · `searchClose` "Close search" · `sort` "Sort" · `sort.newest` "Newest" · `sort.oldest` "Oldest" · `sort.az` "A to Z" · `sort.za` "Z to A" · `pathLine` "{path} · {sort}" · `more` "More options" · `moreFor` "More for {title}" · `newFolder` "New folder" · `select` "Select" · `folderCount` "{count, plural, one {# favorite} other {# favorites}}" · `empty` "No favorites yet. Tap the heart on a page to save it here." · `emptyFolder` "This folder is empty." · `openNewTab` "Open in new tab" · `edit` "Edit…" · `moveTo` "Move to…" · `remove` "Remove" · `rename` "Rename…" · `deleteFolder` "Delete" · `name` "Name" · `address` "Address" · `save` "Save" · `cancel` "Cancel" · `folderName` "Folder name" · `create` "Create" · `moveHere` "Move to {folder}" · `newFolderHere` "New folder here" · `selected` "{count, plural, one {# selected} other {# selected}}" · `closeSelection` "Done selecting" · `removed` "{count, plural, one {Removed # favorite} other {Removed # favorites}}" · `folderDeleted` "Deleted {folder}" · `undo` "Undo" · `undoFailed` "Couldn't undo. Favorites changed since." · `noResults` "No favorites match." · `error.exists` "There's already a folder with that name here." · `error.invalid` "Folder names can be 1 to 100 characters." · `error.tooLong` "That would make a folder path too long." · `error.address` "Enter a web address." · `error.duplicate` "That address is already in Favorites." · `error.fixed` "Favorites can't be added to this folder." · `error.failed` "That didn't work. Try again."

- [ ] **Step 1:** Tests: `favorites strings follow the page language` (run `ui-language.js` set for each of the six locales, then `favorites-strings.js`, then `i18n.js` in one `vm` context; `blancI18n.t('android.favorites.title')` is that locale's text); `undo is an Android-only member on the bookmarks page`; `bookmarks page files are local`; `--check` fails when `favorites-strings.js` is stale.
- [ ] **Step 2:** Run `node --test chromium/tools/android-notices.test.mjs chromium/tools/android-pages.test.mjs chromium/tools/android-pages-adapter.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Add keys and translations, ack, `copy:build`; generators; `pages.json`; template. The page files themselves stay as today until Task 6 (placeholders for `favorites-model.js` and `favorites.css` only if `--check` requires them now).
- [ ] **Step 4:** Run those tests, `npm run copy:check`, `npm run browser-api:check`, `node chromium/tools/android-pages.mjs --check`, `node chromium/tools/android-notices.mjs --check`, `python3 chromium/tools/refresh-source-map.py --check`. Expected: all pass.
- [ ] **Step 5:** Commit "Android Favorites: strings, page ownership and the undo member".

### Task 4: Pure page model

**Files:**
- Create: `chromium/blanc/android/pages/favorites-model.js`
- Test: `chromium/tools/android-favorites-model.test.mjs`

**Interfaces:**
- Consumes the wire format pinned in Task 5: `Folder = {path, name, fixed, folders: Folder[], favorites: Favorite[]}` (root: `path: ""`, `name: ""`, `fixed: false`); `Favorite = {id, title, url, favicon, addedAt}`.
- Produces `globalThis.BlancFavoritesModel`: `SORTS`; `readSort(storage)`, `writeSort(storage, sort)`; `findFolder(tree, path)`; `nearestFolder(tree, path)`; `sortFolders(folders, locale)`; `sortFavorites(favorites, sort, locale)`; `crumbs(path)`; `search(tree, query, sort, locale) -> [{favorite, path}]`; `moveTargets(tree, {folders, favorites}) -> [{path, name, depth, disabled}]` (disabled: fixed or under fixed, equal to or under a moving folder); `hashFor(path)`, `pathFromHash(hash)`. No DOM.

- [ ] **Step 1:** Tests with these cases: `sortFavorites` on `[{title:'b',addedAt:1},{title:'A',addedAt:3},{title:'c',addedAt:2}]` → `A,c,b` (newest), `b,c,A` (oldest), `A,b,c` (az), `c,b,A` (za), input unchanged; `findFolder(tree,'work › CLIENTS')` finds `Work › Clients`; `nearestFolder(tree,'Work › Gone › Deeper')` is `Work`; `moveTargets` moving `Work` disables `Work`, `Work › Clients`, the fixed `Bookmarks bar` and its child, not `Recipes`; `crumbs('Work › Clients')` is root, Work, Work › Clients; `search(tree,' HUB ')` finds `GitHub` with its path and `search(tree,'')` is `[]`; `pathFromHash(hashFor('Work › A&B'))` round-trips and `pathFromHash('#')` is `""`; `readSort({getItem:()=>'bogus'})` is `newest`.
- [ ] **Step 2:** Run `node --test chromium/tools/android-favorites-model.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement (an IIFE setting `globalThis.BlancFavoritesModel`).
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Commit "Android Favorites: page model".

### Task 5: Native folder operations and the bridge

**Files:**
- Create: `chromium/blanc/android/browser/favorites_ops.h`, `favorites_ops.cc`
- Modify: `chromium/blanc/android/browser/sources.gni`; patch 0105's `configs` deps gain `//blanc/browser/sync:favorite_helpers` (update `chromium/patches/android/0105-android-blanc-pages.patch` and `source-map-android.json`; confirm `gn check` passes on the server before going on)
- Modify: `chromium/blanc/android/browser/blanc_pages_ui.cc`
- Create: `chromium/tests/android/fixtures/favorites-tree.json` (the pinned wire format: a tree, each call's success and failure replies)
- Test: `chromium/tests/android/favorites-bridge.mjs` (emulator, real `BookmarkModel` through the real bridge), its checker in `chromium/tools/android-favorites-bridge.test.mjs`; add to `a5a-gate.sh` as step `favorites-bridge`

**Interfaces:**
- Namespace `blanc::android::favorites_ops`, each on a loaded model; results `{ok: true, ...}` or `{ok: false, error}`, `error` ∈ desktop's codes `invalid | missing | too-long | cycle | exists` (an address another favorite holds) `| invalid-url` plus Android's `fixed | stale`. A folder argument of `null` or `""` is the top level, as on desktop (built December 10, 2026: `favorites_ops.{h,cc}`):
  - `base::DictValue Tree(model)` (folder tree without icons; `PagesHandler` fills `favicon` for every favorite with the existing `WithIcons` before replying). Runs `RepairFavoritesOnce` and `NormalizeFavoriteFolders` first. Fixed roots named as `FixedRootNames` does, with Mobile bookmarks in Other bookmarks' place.
  - `CreateFolder(model, parent, name)` → `{ok, path, existed}`; `RenameFolder(model, path, name)` → `{ok, path}`; `MoveFolder(model, path, parent)` → `{ok, path}`; `RemoveFolder(model, path, UndoRecord*)` → `{ok}`; `MoveFavorites(model, ids, folder)` → `{ok, moved}`; `RemoveFavorites(model, ids, UndoRecord*)` → `{ok, removed}`; `EditFavorite(model, id, {title, url})` → `{ok}`; `base::DictValue Undo(model, const UndoRecord&)` → `{ok}` or `stale`.
  - Rename and move refuse `tooLong` when any descendant's path would exceed 100 units (check the deepest first). Every destination, including "New folder here", is resolved natively and refused `fixed` if it's a fixed root or under one. `EditFavorite` refuses `address` for non-http(s), `duplicate` when another node holds the new URL.
  - `UndoRecord`: for each affected favorite its node id (if still alive), url, title, date added, original folder path and index; for a deleted folder its name, parent path and index. `Undo` first checks every affected favorite is exactly where the operation left it (or still absent for removes); any mismatch → `stale`, nothing changes. Restores recreate missing folders with `FindOrCreateFolderPath` and reinsert at the recorded indices (clamped).
- `PagesHandler`: `kAnswered` gains `bookmarks.tree, createFolder, renameFolder, moveFolder, removeFolder, move, removeMany, edit, undo`; `capabilities` adds `tree: true`; `remove` goes through `RemoveFavorites` with the recorder. One `std::optional<UndoRecord>`; cleared when the handler makes another change, after 30 s, or on any model change not caused by this handler's own call (a flag set around its own mutations). The Favorites page subscribes to the model on its first `bookmarks.*` call (as `WatchStart()` does for the Start Page), retries a `tree()` asked before load when loading finishes, pushes `__blancEmit('bookmarks.onChanged', null)` once per task on change, and detaches on `OnJavascriptDisallowed`.

- [ ] **Step 1:** Write `favorites-bridge.mjs`. Seed with `test.favoritesSeed`: a literal `Work › Old` folder; `Work › Clients › Acme`; a top-level `Clients`; two favorites with one address in different folders; items under Bookmarks bar; a path of 95 units. Assert: `tree()` matches the fixture's shape and shows `Work › Old` nested; `createFolder('', 'work')` → `existed`; rename `Work › Clients` → `Accounts`; `moveFolder('Work','Work › Accounts')` → `intoItself`; renaming so a descendant passes 100 → `tooLong`; `createFolder('Bookmarks bar','X')` and moving into it → `fixed`, moving out of it works; moving one duplicate by id leaves the other; edit to a saved address → `duplicate`, to `javascript:x` → `address`; `removeFolder('Work')` with top-level `Clients` present merges, and `undo()` puts every favorite back at its path and index; remove, then another tab's change, then `undo()` → `stale`; cold start straight into the page (adb `am start` the URL before the model loads) answers `tree()`.
- [ ] **Step 2:** Unit-test the checker: `node --test chromium/tools/android-favorites-bridge.test.mjs`. Expected: PASS.
- [ ] **Step 3:** Implement; update patch 0105 and both source maps.
- [ ] **Step 4:** Server build (`--check`, then `--build`); run `favorites-bridge.mjs` on `emulator-5556`. Expected: no problems.
- [ ] **Step 5:** Commit "Android Favorites: folder operations for the page".

### Task 6: The page (layout A)

**Files:**
- Rewrite: `chromium/blanc/android/pages/bookmarks.html`, `bookmarks.js`; create `favorites.css`
- Test: `chromium/tests/android/favorites-touch.mjs` (emulator, real input; add to `a5a-gate.sh` as `favorites-touch`), checker in `chromium/tools/android-favorites-touch.test.mjs`; an Android ARIA check added to `chromium/tools/android-pages.test.mjs` (labelled `div`/`span` in Android-owned pages need a role); `pages-phone.mjs` unchanged and passing

**Interfaces:**
- Consumes Tasks 3–5. `bookmarks.html` loads `ui-language.js`, `favorites-strings.js`, `i18n.js`, `pages.css`, `ios-pages.css`, `favorites.css`, `row-icon.js`, `favorites-model.js`, `bookmarks.js`; keeps `body.sheet`; same CSP.
- DOM ids: `#favBar` (`#favBack`, `#favTitle`, `#favSearch`, `#favSort`, `#favMore`), `#favPath`, `#favList` (`.fav-row[data-kind=folder|favorite][data-key]` with `.fav-more`), `#favSheet`, `#favDialog`, `#favPicker`, `#favSelectBar` (`#favSelCount`, `#favSelMove`, `#favSelRemove`, `#favSelClose`), `#favUndo` (`#favUndoBtn`), `#favStatus` (`role=status` for announcements).

What the spec leaves open, fixed here:
- Navigation: `history.pushState` with `hashFor(path)`; `popstate` renders `nearestFolder`. Search is its own history entry, so Back closes it first. Root has no back arrow.
- Long press: 500 ms with < 10 px movement enters Select with that row; a folder row in a selection disables Remove (Move only).
- Dialogs, picker and search ignore `resize` while they hold focus and `scrollIntoView({block: 'nearest'})` their field; a live refresh never closes them or clears typed text; focus returns to the row's ⋮ on close; selection count and undo messages go to `#favStatus`.
- Undo bar: 5 s, replaced by the next; shows `undoFailed` when `undo()` returns `stale`.
- `bookmarks.onChanged`: re-read `tree()`, render `nearestFolder(current)`, keep scroll when the folder is unchanged.

- [ ] **Step 1:** Write `favorites-touch.mjs`: install, seed through `test.favoritesSeed`, then drive with `adb shell input tap/swipe/text/keyevent` only. Calibrate: read the WebView's screen origin (`screen` offsets plus the view's top from `dumpsys window` or a tap-probe), and check after each keyboard step that the IME is shown (`dumpsys input_method` `mInputShown=true`). Steps: open `Work`, system Back to root; sort A–Z, reload, still A–Z; ⋮ › Move to… on a favorite, New folder here, type a name with the IME up, Create, Move here; long-press two favorites, Remove, Undo; long-press a folder and a favorite, Move works and Remove is disabled; ⋮ › Rename… a folder; ⋮ › Delete, Undo; search `hub`, Back closes search; open Rename…, type, then a bridge call renames the open folder from DevTools: page lands in its parent, dialog keeps its text. Screenshots of every screen in light and dark (and in a private tab if the page opens there) into the evidence folder. Export and unit-test `touchProblems(report)`.
- [ ] **Step 2:** Run the checker unit test and the new ARIA test. Expected: checker PASS, ARIA test FAIL until Step 3.
- [ ] **Step 3:** Implement the page; refresh source maps.
- [ ] **Step 4:** Server build, install on `emulator-5556`, capture the menu sheet, Move picker, select bar, undo bar and edit dialog in light and dark from the built page; send them to the owner and adjust until approved.
- [ ] **Step 5:** Run `favorites-touch.mjs`, then `pages-phone.mjs` (six languages, no sideways scroll, no script errors). Expected: no problems.
- [ ] **Step 6:** Commit "Android Favorites: folder manager page".

### Task 7: Gate, records and PR

**Files:** `chromium/tests/android/a5a-gate.sh`, `chromium/tests/android/split-gate.sh` (`LANE2` gains nothing new unless a lane runs long), `chromium/STATUS.md` (a dated Android line with evidence folders)

- [ ] **Step 1:** `node --test chromium/tools/android-split-gate.test.mjs`. Expected: PASS.
- [ ] **Step 2:** Locally: `node --test chromium/tools/*.test.mjs chromium/tests/*.test.mjs`, `npm run copy:check`, `npm run browser-api:check`, `node chromium/tools/android-pages.mjs --check`, `node chromium/tools/android-notices.mjs --check`, `python3 chromium/tools/refresh-source-map.py --check`, `node test/unit/aria-label-roles.test.js` via `node --test`. On the server: `run_blanc_android_junit_tests`. Expected: all pass.
- [ ] **Step 3:** `bash chromium/tests/android/split-gate.sh a5a-gate.sh` on both emulators. Expected: both lanes pass.
- [ ] **Step 4:** Commit; push; open a PR to `main` with the evidence summary, light/dark screenshots and a "Not checked by hand" list; bind it in the app; arm nothing.
- [ ] **Step 5:** Draft a short note for the reporter in plain words, with no release date, and give it to the owner for approval; send nothing.
