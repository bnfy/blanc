# Android Favorites with folders: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Blanc for Android's flat Favorites list with a touch folder manager (layout A: one folder at a time), backed by real nested folders that sync with desktop and iPhone as " › " paths.

**Architecture:** An Android-owned page (`bookmarks.html`/`bookmarks.js` plus a pure `favorites-model.js` and `favorites.css`) talks over `window.bowserPages` to `PagesHandler` in `blanc_pages_ui.cc`, which calls new Android-only folder operations (`favorites_ops.{h,cc}`) rooted at Mobile bookmarks and built on the shared `//blanc/browser/sync:favorite_helpers` path rules. Sync's native side (`sync_bridge.cc`) switches from flat folder titles to full paths; the three-way merge that lets phone changes reach other devices comes from bnfy/blanc#1924.

**Tech Stack:** Chromium C++ (BookmarkModel, WebUI message handler), plain JS pages (no framework, no inline styles), node:test with `node:vm` for pure page logic, emulator checks over DevTools plus `adb shell input`, Robolectric only where Java changes.

**Spec:** `docs/superpowers/specs/2026-12-10-android-favorites-folders-design.md` (approved by the owner December 10, 2026). Read it before any task.

## Global Constraints

- Base: `main` **after bnfy/blanc#1924 merges**. Rebase this branch on it before Task 1. Never edit `SyncedFavorites.java`, `ProfileSync.java` or their tests (#1924 owns them).
- Touch nothing in the Electron app, iPhone, or desktop fork (`chromium/blanc/browser/**`, `chromium/blanc/island/**`, `src/**`) except what `copy:build` regenerates in `src/renderer/pages/strings.*.js`.
- `browser-api/bridges.json` is shared with Electron: don't add members to it. Android-only members go in the adapter template's own list (Task 2).
- Folder paths cross the bridge as strings joined by `" › "` (U+203A with a space each side); `""` is the top level. Max 100 UTF-16 units for a whole path; names compared without case (`favorite_helpers.h`).
- Top level is Mobile bookmarks. Bookmarks bar and Other bookmarks appear only when non-empty, as `fixed` folders: never renamed, moved, deleted or used as Move targets (their sub-folders neither).
- Deleting a folder moves its contents up one level; nothing is deleted.
- Sort ids `newest | oldest | az | za`, default `newest`, stored in `localStorage` key `blanc.favorites.sort`, never synced. Folders always A–Z above favorites.
- Every user-visible string is an `android.favorites.*` key in `copy/messages/en.json`, with `de`, `es`, `fr`, `it`, `pt-BR` in the same commit (`npm run copy:ack -- <locale> <keys>` after translating). Say "favorites" and "folders", never "bookmarks".
- No inline styles; CSS lives in `favorites.css` using the Sunrise tokens from `pages.css`. Tap targets ≥ 44 px. Hairline icons (1.5 px stroke), matching `origin/android/hairline-icons`.
- A labelled `div`/`span` needs `role` (`test/unit/aria-label-roles.test.js`).
- Build and run anything native only on `blanc-android-build` (`chromium/android/server/README.md`): build through `chromium/tools/build.mjs --lane=android --out=AndroidDebugX64`, emulator checks with `ANDROID_SERIAL` set and their own evidence folder, never while another Siso build runs. Never run Electron on the owner's Mac.
- Commits: one per task, readable, no model names in the message body beyond the Co-Authored-By trailer.

## Review Focus

1. **The soft keyboard** opening in any dialog, the Move picker's "New folder here" or search must not close it or lose the typed text (the reported bug). Tested in Task 6's touch script.
2. **A folder renamed or removed by Sync while it's open** must leave the page in the nearest folder that still exists, not on an empty or broken view. Tested in Task 3 (`nearestFolder`) and Task 6 (live update).
3. **A favorite whose address is saved twice** (two nodes, one URL; Sync merges by URL) must move, edit and undo by its own id without touching the other. Tested in Task 4's bridge check.
4. **Names with "›", leading/trailing spaces, 100+ characters, or differing only by case from a sibling** must be cleaned, refused or merged as desktop does, never create a second look-alike folder. Tested in Tasks 4 and 5.
5. **Undo after the page or Sync changed something else** must not resurrect stale state: it is forgotten after the next change from the page or 30 s. Tested in Task 4.

---

### Task 1: Favorites strings, generated for the page

**Files:**
- Modify: `copy/messages/en.json`, `de.json`, `es.json`, `fr.json`, `it.json`, `pt-BR.json`
- Modify: `chromium/tools/android-notices.mjs` (generate a second catalog)
- Create (generated): `chromium/blanc/android/pages/favorites-strings.js`
- Modify: `chromium/blanc/android/pages.json` (`local` gains `favorites-strings.js`)
- Test: `chromium/tools/android-notices.test.mjs`

**Interfaces:**
- Produces: `window.blancStrings` set from `favorites-strings.js` with `android.favorites.*` keys (same shape as `licenses-strings.js`), read through the pinned `i18n.js` as `blancI18n.t(key, params)`.

Keys (English text in quotes; plurals in the catalog's ICU form):
`title` "Favorites" · `back` "Back" · `search` "Search favorites" · `searchClose` "Close search" · `sort` "Sort" · `sort.newest` "Newest" · `sort.oldest` "Oldest" · `sort.az` "A to Z" · `sort.za` "Z to A" · `pathLine` "{path} · {sort}" · `more` "More options" · `moreFor` "More for {title}" · `newFolder` "New folder" · `select` "Select" · `folderCount` "{count, plural, one {# favorite} other {# favorites}}" · `empty` "No favorites yet. Tap the heart on a page to save it here." · `emptyFolder` "This folder is empty." · `open` "Open" · `openNewTab` "Open in new tab" · `edit` "Edit…" · `moveTo` "Move to…" · `remove` "Remove" · `rename` "Rename…" · `deleteFolder` "Delete" · `name` "Name" · `address` "Address" · `save` "Save" · `cancel` "Cancel" · `folderName` "Folder name" · `create` "Create" · `moveHere` "Move to {folder}" · `newFolderHere` "New folder here" · `selected` "{count, plural, one {# selected} other {# selected}}" · `closeSelection` "Done selecting" · `removed` "{count, plural, one {Removed # favorite} other {Removed # favorites}}" · `folderDeleted` "Deleted {folder}" · `undo` "Undo" · `noResults` "No favorites match." · `error.exists` "There's already a folder with that name here." · `error.invalid` "Folder names can be 1 to 100 characters." · `error.address` "Enter a web address." · `error.failed` "That didn't work. Try again." · `fixedNote` "From another browser"

Each key gets a `note` saying where it shows (Android Favorites page …).

- [ ] **Step 1:** Write test `favorites strings are generated from copy/messages` in `android-notices.test.mjs`: the generated `favorites-strings.js`, run in a `vm` context with `__blancUiLanguage` set to each of the six locales, sets `blancStrings.locale` to it and its `messages` holds exactly the `android.favorites.*` keys of that locale's catalog (no `android.licenses.*`), and `--check` fails when the file is stale.
- [ ] **Step 2:** Run `node --test chromium/tools/android-notices.test.mjs`. Expected: FAIL (file missing).
- [ ] **Step 3:** Add the keys and translations; run `npm run copy:ack -- <locale> <keys>` for each language; `npm run copy:build`.
- [ ] **Step 4:** In `android-notices.mjs`, generalize `strings()` to `strings(prefix, generatorName)` and write `favorites-strings.js` for `android.favorites.`; add it to `pages.json`'s `local`.
- [ ] **Step 5:** Run `node chromium/tools/android-notices.mjs`, then `node --test chromium/tools/android-notices.test.mjs`, `npm run copy:check`, `node chromium/tools/android-pages.mjs --check`. Expected: all pass.
- [ ] **Step 6:** Commit "Android Favorites: strings for the folder manager".

### Task 2: The page becomes Android's own; Android-only bridge members

**Files:**
- Modify: `chromium/blanc/android/pages.json` (move `bookmarks.html`, `bookmarks.js` from `files` to `local`; add `favorites-model.js`, `favorites.css`)
- Modify: `chromium/blanc/android/pages-adapter/android-pages-adapter.template.js` (an `ANDROID_MEMBERS` list)
- Modify: `chromium/tools/android-pages.mjs` (`adapterMembers()` merges `ANDROID_MEMBERS`)
- Test: `chromium/tools/android-pages-adapter.test.mjs`, `chromium/tools/android-pages.test.mjs`

**Interfaces:**
- Produces: `window.bowserPages.bookmarks.undo()` on the `bookmarks` host only; every `bridges.json` member unchanged.
- `ANDROID_MEMBERS = [{name: 'bookmarks.undo', kind: 'invoke', hosts: ['bookmarks']}]`, defined in `android-pages.mjs` (exported) and substituted into the template like `__BLANC_MEMBERS__`.

- [ ] **Step 1:** Tests: `undo is an Android-only member on the bookmarks page` (present for `chrome://blanc/bookmarks.html`, absent for `history.html`; `bridges.json` has no `bookmarks.undo`); `bookmarks page files are local` (`pinned().files` excludes `bookmarks.html`/`bookmarks.js`, `local` includes them and the two new files).
- [ ] **Step 2:** Run both test files. Expected: FAIL.
- [ ] **Step 3:** Implement; regenerate with `node chromium/tools/android-pages.mjs`. The existing `bookmarks.html`/`bookmarks.js` stay byte-identical in this task (they're replaced in Task 6); create empty-shell `favorites-model.js` and `favorites.css` only if `--check` needs them present, else add them to `local` in Task 3/6.
- [ ] **Step 4:** Run `node --test chromium/tools/android-pages-adapter.test.mjs chromium/tools/android-pages.test.mjs` and `node chromium/tools/android-pages.mjs --check`; `npm run browser-api:check` must still pass untouched. Expected: PASS.
- [ ] **Step 5:** Commit "Android Favorites: the page is Android's own; undo bridge member".

### Task 3: Pure page model

**Files:**
- Create: `chromium/blanc/android/pages/favorites-model.js`
- Test: `chromium/tools/android-favorites-model.test.mjs` (loads the file in `node:vm`)

**Interfaces:**
- Consumes the tree shape Task 4 produces:
  `Folder = {path: string, name: string, fixed: boolean, folders: Folder[], favorites: Favorite[]}`; root has `path: ""`, `name: ""`.
  `Favorite = {id: string, title: string, url: string, favicon: string, addedAt: number}`.
- Produces `globalThis.BlancFavoritesModel` with:
  - `SORTS = ['newest', 'oldest', 'az', 'za']`, `readSort(storage) -> string` (default `newest`, unknown → `newest`), `writeSort(storage, sort)`.
  - `findFolder(tree, path) -> Folder | null` (case-insensitive per segment).
  - `nearestFolder(tree, path) -> Folder` (deepest existing ancestor; root at worst).
  - `sortFolders(folders, locale) -> Folder[]` (A–Z, `localeCompare` with `sensitivity: 'base'`).
  - `sortFavorites(favorites, sort, locale) -> Favorite[]` (newest/oldest by `addedAt`, ties by title; az/za by title, ties by url). Never mutates input.
  - `crumbs(path) -> Array<{name, path}>` (root first, name `""` for root).
  - `search(tree, query, sort, locale) -> Array<{favorite, path}>` (title or url contains query, case-insensitive, whitespace-trimmed; empty query → `[]`).
  - `moveTargets(tree, moving: {folders: string[], favorites: string[]}) -> Array<{path, name, depth, disabled}>` in tree order: disabled when fixed or under a fixed folder, or equal to/under a moving folder.
  - `hashFor(path) -> string` and `pathFromHash(hash) -> string` (round-trip through `encodeURIComponent`; `#` alone is root).

- [ ] **Step 1:** Write tests, one per function, with these pinned cases: `sortFavorites` on `[{title:'b',addedAt:1},{title:'A',addedAt:3},{title:'c',addedAt:2}]` gives titles `A,c,b` (newest), `b,c,A` (oldest), `A,b,c` (az), `c,b,A` (za); `findFolder(tree,'work › CLIENTS')` finds `Work › Clients`; `nearestFolder(tree,'Work › Gone › Deeper')` returns `Work`; `moveTargets` with moving folder `Work` disables `Work` and `Work › Clients` but not `Recipes`, and disables the fixed `Bookmarks bar` and its child; `crumbs('Work › Clients')` = root, Work, Work › Clients; `search` for `HUB` finds `GitHub` with its path; `pathFromHash(hashFor('Work › A&B'))` round-trips; `readSort` of `'bogus'` is `newest`.
- [ ] **Step 2:** Run `node --test chromium/tools/android-favorites-model.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement in `favorites-model.js` (an IIFE setting `globalThis.BlancFavoritesModel`; no DOM access).
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Commit "Android Favorites: page model (sort, folders, search, move targets)".

### Task 4: Native folder operations and the bridge

**Files:**
- Create: `chromium/blanc/android/browser/favorites_ops.h`, `favorites_ops.cc`
- Modify: `chromium/blanc/android/browser/sources.gni` (add both), deps on `//blanc/browser/sync:favorite_helpers` (via patch 0105's `configs` deps if `gn check` needs it; if that dependency is refused, list `favorite_helpers.h` in `blanc_android_browser_sources` instead and record why in the commit)
- Modify: `chromium/blanc/android/browser/blanc_pages_ui.cc` (`kAnswered`, `capabilities`, dispatch, `bookmarks.onChanged` push, undo record)
- Test: `chromium/tests/android/favorites-bridge.mjs` (emulator), its pure checker exported and covered by `chromium/tools/android-favorites-bridge.test.mjs`

**Interfaces:**
- Consumes: `blanc::favorites::*` from `favorite_helpers.h` (`ValidFolderPath`, `FindChildFolder`, `FindOrCreateFolderPath`, `FolderPathOf`, `NormalizeFavoriteFolders`, `MergeFolderInto`, `CleanSegment`, `JoinPath`, `FavoriteFolderKey`).
- Produces, in namespace `blanc::android::favorites_ops`, each taking `bookmarks::BookmarkModel*` (loaded) and returning `base::DictValue` `{ok: true, ...}` or `{ok: false, error}` with `error` ∈ `invalid | exists | missing | fixed | into-itself | address`:
  - `base::DictValue Tree(model, FaviconLookup&)` → the `Folder` shape in Task 3 (runs `NormalizeFavoriteFolders` first). Fixed roots: Bookmarks bar, Other bookmarks when non-empty, named as `FixedRootNames` would with Mobile in Other's place, `fixed: true`.
  - `CreateFolder(model, parent_path, name)` → `{ok, path, existed}`.
  - `RenameFolder(model, path, name)` → `{ok, path}` (merges onto a same-named sibling).
  - `MoveFolder(model, path, parent_path)` → `{ok, path}`.
  - `RemoveFolder(model, path, UndoRecord*)` → `{ok}`.
  - `MoveFavorites(model, ids, folder_path)` → `{ok, moved}`.
  - `RemoveFavorites(model, ids, UndoRecord*)` → `{ok, removed}`.
  - `EditFavorite(model, id, title, url)` → `{ok}` (url must be http(s), else `address`; keeps folder and index).
  - `bool Undo(model, const UndoRecord&)`.
  - `struct UndoRecord` (removed favorites: title, url, folder path, index, date added; or a deleted folder: name, parent path, index, moved child ids; plus `base::TimeTicks made`).
- `PagesHandler`: `kAnswered` gains `bookmarks.tree, createFolder, renameFolder, moveFolder, removeFolder, move, removeMany, edit, undo`; `capabilities` adds `tree: true`; keeps one `std::optional<UndoRecord>` per handler, cleared by any other mutating call and when older than 30 s; pushes `__blancEmit('bookmarks.onChanged', null)` on `BookmarkModelChanged` (coalesced to one per task) when the page is `bookmarks`. `setFolder(id, folder)` from #1924 now calls `MoveFavorites` with a path.
- Ids are the node UUIDs `bookmarks.list` already uses.

- [ ] **Step 1:** Write `favorites-bridge.mjs` (pattern: `pages-phone.mjs`'s DevTools session on `chrome://blanc/bookmarks.html`, calls through `window.bowserPages.bookmarks.*`) asserting, on a fresh profile: create `Work`, `Work › Clients`, then `work` → `existed: true`; rename `Work › Clients` to `Accounts`; move `Work › Accounts` to top; move `Work` into `Work › X` → `into-itself`; two favorites with the same URL, moving one by id leaves the other; remove folder `Work` puts its contents at top; undo restores it with the same ids' children; undo after another change → `{ok:false}`; a name `"  A › B  "` creates `A > B`; a 101-char path → `invalid`; edit with `javascript:` → `address`; a seeded folder titled `Work › Old` appears as `Work` › `Old` after `tree()`; fixed `Bookmarks bar` refuses rename/move/delete with `fixed`. Export `bridgeProblems(report)` and unit-test it in `android-favorites-bridge.test.mjs` with a passing and a failing report.
- [ ] **Step 2:** Run the unit test locally (`node --test chromium/tools/android-favorites-bridge.test.mjs`): PASS for the checker. The emulator script fails until Step 4.
- [ ] **Step 3:** Implement `favorites_ops` and the `PagesHandler` changes.
- [ ] **Step 4:** On the server: apply, `build.mjs --lane=android --out=AndroidDebugX64 --check` then `--build`; install on `emulator-5556`; run `ANDROID_SERIAL=emulator-5556 node chromium/tests/android/favorites-bridge.mjs --apk out/AndroidDebugX64/apks/ChromePublic.apk --evidence ~/blanc-evidence/android/favorites/bridge`. Expected: no problems.
- [ ] **Step 5:** Commit "Android Favorites: folder operations for the page".

### Task 5: Sync files favorites by path

**Files:**
- Modify: `chromium/blanc/android/browser/sync_bridge.cc` (`JNI_SyncBridge_FavoritesList`, `JNI_SyncBridge_FavoritesApply`)
- Delete: `chromium/blanc/android/browser/favorite_folder.h` (from #1924), update `BUILD.gn` and every include to the path rules
- Test: `chromium/tests/android/favorites-sync.mjs` using `support/sync-peer.cjs` (pattern of `android-sync-peer`), checker unit-tested in `chromium/tools/android-favorites-sync.test.mjs`

**Interfaces:**
- List: `folder` = `FavoriteFolderPath(node)` (`""` → JSON null as today); a node whose path can't be written is listed under its nearest writable ancestor's path.
- Apply (`add`, `retitle`): read `folder` with `StoredFolderPath`; target = `FindOrCreateFolderPath(model, model->mobile_node(), path)`; on `retitle`, move only if `FolderPathOf(node->parent(), PermanentRootOf(node))` differs (case-insensitive per segment) from the incoming path.
- Load: `NormalizeFavoriteFolders` once when the model loads (in the existing `FavoritesWatch::BookmarkModelLoaded`).

- [ ] **Step 1:** Write `favorites-sync.mjs`: a desktop peer saves `https://example.com/a` in `Work › Clients`; on the phone `tree()` shows it in `Clients` inside `Work` (not a folder named `Work › Clients`); the phone moves it to `Work` (page call); the peer then reads folder `Work`; a phone with a pre-seeded flat folder `Work › Old` syncs with no change reported for its favorites. Export `syncProblems(report)` and unit-test it.
- [ ] **Step 2:** Run the checker unit test: PASS; emulator script fails until Step 4.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Build on the server; run the script on `emulator-5556` with its own evidence folder; run the existing sync gate step from `a5a-gate.sh` (the Favorites sync step) and `run_blanc_android_junit_tests` to confirm #1924's tests still pass. Expected: all pass.
- [ ] **Step 5:** Commit "Android Sync: favorites keep their folder paths".

### Task 6: The page (layout A)

**Files:**
- Rewrite: `chromium/blanc/android/pages/bookmarks.html`, `bookmarks.js`
- Create: `chromium/blanc/android/pages/favorites.css`
- Test: `chromium/tests/android/favorites-touch.mjs` (emulator, real input), checker covered by `chromium/tools/android-favorites-touch.test.mjs`; `chromium/tests/android/pages-phone.mjs` unchanged and passing

**Interfaces:**
- Consumes: Task 1 strings, Task 2 `bookmarks.undo`, Task 3 `BlancFavoritesModel`, Task 4 calls and `bookmarks.onChanged`.
- `bookmarks.html` loads, in order: `strings.js`, `favorites-strings.js`, `i18n.js`, `pages.css` (pinned), `favorites.css`, `row-icon.js` (pinned), `favorites-model.js`, `bookmarks.js`. CSP unchanged. Keeps `body.sheet` so `ios-pages.css` and the adapter's phone mark apply.
- DOM ids the touch script relies on: `#favBar` (title bar: `#favBack`, `#favTitle`, `#favSearch`, `#favSort`, `#favMore`), `#favPath`, `#favList` (rows `.fav-row[data-kind=folder|favorite][data-key]`, each with `.fav-more`), `#favSheet` (bottom sheet menus), `#favDialog` (name/address/folder forms), `#favPicker` (Move to…), `#favSelectBar` (`#favSelCount`, `#favSelMove`, `#favSelRemove`, `#favSelClose`), `#favUndo` (`#favUndoBtn`).

Behavior is the spec's §4 and §5; the step list fixes only what the spec leaves to the builder:
- Navigation pushes `history.pushState` with `hashFor(path)`; `popstate` renders `nearestFolder`. Root has no back arrow; the title is `android.favorites.title`.
- Long press = 500 ms without moving more than 10 px; it vibrates nothing; it enters Select with that row selected.
- Dialogs, picker and search ignore `resize` while they hold focus (as #1924's adapter guard does for its picker) and call `scrollIntoView({block: 'nearest'})` on their focused field.
- Undo bar shows 5 s, replaced by the next one; tapping Undo calls `bookmarks.undo()` and shows `error.failed` if it returns `{ok:false}`.
- On `bookmarks.onChanged`, re-read `tree()` and render `nearestFolder(current)`, keeping scroll position when the folder is unchanged.

- [ ] **Step 1:** Write `favorites-touch.mjs`: install the debug APK, seed favorites through the bridge, then drive with `adb shell input tap/swipe/text` only (coordinates from `getBoundingClientRect` read over DevTools, scaled by `devicePixelRatio`), checking state after each step over DevTools: open `Work`, Back goes to root (system Back key, `input keyevent 4`); sort A–Z then reload keeps A–Z; ⋮ › Move to… on a favorite, "New folder here", type a name with the keyboard up, Create, Move here, favorite is in the new folder; long-press two rows, Remove, Undo restores both; ⋮ › Rename… a folder; ⋮ › Delete a folder, contents move up, Undo; search `hub` finds GitHub with its path; Sync-style change (bridge call from DevTools renaming the open folder) leaves the page in its parent. Screenshots (`adb exec-out screencap -p`) of every screen in light and dark go to the evidence folder. Export `touchProblems(report)` and unit-test it.
- [ ] **Step 2:** Run the checker unit test: PASS.
- [ ] **Step 3:** Implement the page, `favorites.css` and `bookmarks.html`.
- [ ] **Step 4:** Render the menu sheet, Move picker, select bar, undo bar and an edit dialog in light and dark from the built page (screenshots from the emulator) and send them to the owner for sign-off before Step 5; adjust as asked.
- [ ] **Step 5:** On the server: build, run `favorites-touch.mjs` on `emulator-5556`, then `pages-phone.mjs` (all six languages, no sideways scroll, no script errors). Expected: no problems.
- [ ] **Step 6:** Commit "Android Favorites: folder manager page".

### Task 7: Gate, records and PR

**Files:**
- Modify: `chromium/tests/android/a5a-gate.sh` (add `favorites-bridge`, `favorites-sync`, `favorites-touch` steps; put `favorites-sync` in `split-gate.sh`'s `LANE2`)
- Modify: `chromium/STATUS.md` Android section (a dated line: what changed, evidence folder)
- Modify: `chromium/source-map.json` if `chromium/tools/check-patches` requires it after Task 4's patch/deps changes

- [ ] **Step 1:** Add the gate steps; run `node --test chromium/tools/android-split-gate.test.mjs`. Expected: PASS.
- [ ] **Step 2:** Run the full local fork unit suite (`node --test chromium/tools/*.test.mjs chromium/tests/*.test.mjs`), `npm run copy:check`, `npm run browser-api:check`, `node chromium/tools/android-pages.mjs --check`, `node chromium/tools/android-notices.mjs --check`, and on the server `run_blanc_android_junit_tests`. Expected: all pass (decide on each command's own exit status; no `| tail` on the deciding command).
- [ ] **Step 3:** Run `split-gate.sh a5a-gate.sh` on both emulators. Expected: both lanes pass.
- [ ] **Step 4:** Commit the gate and STATUS line; push the branch; open a PR to `main` with the evidence summary, light/dark screenshots and "Not checked by hand" list; bind it in the app and arm nothing.
- [ ] **Step 5:** Give the owner a short note for the reporter (plain words, no promises about release timing) for approval; send nothing.
