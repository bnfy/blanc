# Favorites Layout Sync in the Forks, Shared Part: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (the owner prefers inline execution). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move both Chromium forks' Sync runner to shipping v1.56.1 and give it one call that keeps a fork's bookmark folders and shipping's Favorites layout alike.

**Architecture:** The runner bundle is shipping's own Sync code from a tag, wrapped by shims. A new shim, `favorites-mirror.js`, compares the folders a fork describes with shipping's tree and layout store, writes local changes through shipping's functions, and answers with folders to create, remove and reorder. Shared C++ describes Chromium's model and applies the answer. Nothing calls it yet: the desktop and Android steps are their own plans.

**Tech Stack:** CommonJS shims run in bare V8; `node --test`; C++ against Chromium's `components/bookmarks`; one Java call site.

**Spec:** `docs/superpowers/specs/2026-12-24-fork-favorites-layout-sync-design.md`

## Global Constraints

- `bundleTag` becomes `v1.56.1`; `shippingTag` stays `v1.49.1`.
- Shipping modules stay byte for byte the tag's. Changes go only in shims and `build-sync-bundle.mjs`.
- The shim never writes a clock: only `favorites-layout.js` `setLayout()` and `mergeFromSync()` stamp the value.
- `setManagerLive(false)` stays in the bundle.
- A `chromium/blanc/` edit carries `python3 chromium/tools/refresh-source-map.py` in the same commit; a shim edit carries the rebuilt bundle.
- Commits and the PR name no AI model, with no `Co-Authored-By` trailer.
- One PR to `main`. Only the owner merges it. No auto-merge.
- Never run Electron tests on this Mac. Pass literal file names to `node --test`.

## Review Focus

1. Two native folders with one path, or a path over 100 characters: skipped, never published, removed or reordered. (Task 4)
2. The bookmarks model loads empty or partly after a crash: folders first seen last run are not read as deleted. (Task 6)
3. Folder names such as `constructor` and `__proto__`: treated as plain names. (Task 4)
4. A different Sync account: nothing agreed under the old one is used. (Task 6)
5. A favorite the runner spells `https://example.com` and Chromium `https://example.com/`: one favorite, ordered by the runner's key. (Task 4)

## File Structure

- `chromium/tracker.json`: the tag.
- `chromium/tools/build-sync-bundle.mjs`: known settings, the new shim, its startup call.
- `chromium/blanc/services/sync_runner/shims/api.js`: `phone.saveFavorite`, `favorites.*`, the notes of local saves, the layout event, `__adoptKeptLayout`.
- `chromium/blanc/services/sync_runner/shims/favorites-mirror.js`: the whole comparison (new).
- `chromium/blanc/browser/sync/favorites_mirror.{h,cc}`: describe and apply (new).
- `chromium/tools/favorites-mirror.test.mjs`: the rules (new).
- `chromium/tools/favorites-layout-sync.test.mjs`: several runners against the local Worker (new).

---

### Task 1: Android's add-favorite call

**Files:** Modify `shims/api.js`, `ProfileSync.java` (`addToRunner` loop), `ProfileSyncTest.java`; Test `chromium/tools/sync-bundle.test.mjs`

**Interfaces:** Produces runner method `phone.saveFavorite(url, title, folder|null) -> boolean`: saves at the top, then places by stored path. A folder that isn't a storable path saves nothing and answers `false`.

- [ ] **Step 1: Failing test** `a favorite the phone adds keeps the folder it was given`: with `Work › Clients` already in use, `phone.saveFavorite(u, 'T', 'Clients')` leaves folder `Clients`; `'C++ > Rust'` stays one folder of that name; `null` is the top; 101 characters answers `false` and saves nothing.
- [ ] **Step 2:** Run `node --test chromium/tools/sync-bundle.test.mjs`. Expected: FAIL, `no method phone.saveFavorite`.
- [ ] **Step 3:** Add it to `PHONE`, using `saveFavorite(url, title)` then `setBookmarkFolder(id, folder)`. Point `ProfileSync` at it (`[url, title, folder]`) and change the Java tests' method name.
- [ ] **Step 4:** Rebuild the bundle, rerun. Expected: PASS at v1.46.0 too.
- [ ] **Step 5:** Refresh the source map and commit.

### Task 2: The tag move

**Files:** Modify `tracker.json`, `build-sync-bundle.mjs`, `api.js`, `favorites-manager-guard.test.mjs` (its header says why the manager stays off); regenerate the sync, import and profile-import bundles; Test `sync-bundle.test.mjs`

**Interfaces:** Produces `__adoptKeptLayout()`: moves `kept.favoritesLayout` from `settings-unknown.json` into the layout store, saves it, then drops the kept copy. Runs after `__sealFlush()`.

- [ ] **Step 1: Failing tests**
  - `the runner is Blanc, never Blanc Player`: `__require('src/main/flavor.js').FLAVOR === 'blanc'` and `bananifyServiceAllowed('https://sync.bnfy.me/')` is true.
  - `a layout an older runner kept is adopted once`: stores written by a `bundle('v1.46.0')` peer holding `favoritesLayout` at clock 5 open under the new bundle with `favoritesLayout.exportForSync().at === 5` and no `favoritesLayout` left in `settings-unknown.json`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Set the tag, add `favoritesLayout` to the known list and to the two keys the "value it can't hold" check skips, add `__adoptKeptLayout`, rebuild every bundle that reads the tag.
- [ ] **Step 4:** Run the fork unit suite. Expected: PASS.
- [ ] **Step 5:** Refresh the source map and commit.

### Task 3: Several runners agree on one value and one clock

**Files:** Test `chromium/tools/favorites-layout-sync.test.mjs`

- [ ] **Step 1: Tests**, each against `createSyncFixture()`: a stand-in for shipping (new bundle, `setManagerLive(true)`), a fork (new bundle) and an old fork (`bundle('v1.46.0')`).
  - `an old fork carries the layout whole and never undoes it`
  - `edits on two devices end on one value and one clock`: each reorders a different folder; after the passes both orders are on both, all three clocks are equal, and three more rounds change no clock.
- [ ] **Step 2:** Run. These guard shipping's behavior, so they pass at once; as a positive control, replace `nextClock(Math.max(localAt, remote.at))` with `localAt` in the bundle text and check the second test fails.
- [ ] **Step 3:** Commit.

### Task 4: The mirror, order

**Files:** Create `shims/favorites-mirror.js`; Modify `api.js`, `build-sync-bundle.mjs`; Test `chromium/tools/favorites-mirror.test.mjs`

**Interfaces:** Produces two runner methods.

```
favorites.mirror({run, root, folders: [{id, name, children: [{id, url?, folder?: true}]}]})
  -> {token, create: [path], remove: [id], order: [{id, children: [id]}]}
favorites.mirrored(token) -> true
```

`run` names this browser process. `children` lists every child in Chromium's order; `url` is present only for a favorite Sync carries. `order[].children` is the folder's whole new child list, so native reorders only if the set still matches. With Sync off, or nothing to do, the lists are empty and `token` is null.

State, `/sync/favorites-mirror.json`: `{account, saved: [url], left: [pathKey], created: [pathKey], token, folders: {id: {path, order: [token], stamp, orders: [[token]], run, seenBefore, quiet, waiting}}}`. A child token is `u:<uuid>:<key>` for a favorite and `n:<uuid>` for a folder.

Placement for one folder, over the children both sides hold there:

1. *Remote changed* when the layout entry has an order and its `at:tie` differs from `stamp`. *Reordered here* when the children in both `order` and the native list changed relative order.
2. Base is shipping's order if remote changed, else native's. It holds the children already agreed (all of them when nothing was agreed).
3. Children that arrived through Sync go after their predecessor in shipping's order, or first.
4. Children saved here go after their native predecessor, or first.
5. A folder nobody ordered, and not reordered here, keeps native's order as it is.
6. Publish when reordered here and not remote changed, or when the folder has an order and step 4 placed something. The published list is shipping's whole list with the shared children's places refilled, so a favorite this device leaves out keeps its place.

- [ ] **Step 1: Failing tests**
  - `a folder nobody ordered is left alone and nothing is published`
  - `an order chosen elsewhere is applied here`
  - `a reorder here is published and reaches another device`
  - `another device's order wins over a reorder made here at the same time`
  - `a favorite saved here into an ordered folder keeps its place and is published`
  - `a favorite that arrives in an ordered folder goes where shipping puts it, and nothing is published`
  - `children Sync doesn't carry keep their places`
  - `one address spelled two ways is one favorite`
  - `folders named constructor and __proto__ are plain folders`
  - `a repeated path and a path over 100 characters are left alone`
  - `with Sync off nothing is compared or written`
- [ ] **Step 2:** Run. Expected: FAIL, `no method favorites.mirror`.
- [ ] **Step 3:** Implement. `__call` notes addresses whose folder a `bookmarks.*` or `phone.saveFavorite` call changed (`saved`), and the folders those calls took one from (`left`).
- [ ] **Step 4:** Rebuild, run. Expected: PASS.
- [ ] **Step 5:** Refresh the source map and commit.

### Task 5: The mirror, folders

**Files:** Modify `favorites-mirror.js`; Test `favorites-mirror.test.mjs`

- [ ] **Step 1: Failing tests**
  - `an empty folder made here is published; one from elsewhere is created once`
  - `a folder already empty at the first pass is not published`
  - `a folder that holds only what Sync leaves out is not published as empty`
  - `a folder emptied here stays everywhere`
  - `a folder another device emptied and dropped is removed here`
  - `an empty folder deleted here goes everywhere`
  - `a folder removed elsewhere is removed here only when empty`
  - `a folder made again after it was deleted comes back`
  - `a folder renamed here keeps its order, and its sub-folders' orders`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement in this order: renames (`movePrefix`, outermost first), deletions (`removeFolderEntry`, only when shipping's tree has no favorite under it and the layout lists it), empty folders (`ensureFolder`), one `setLayout`, then creates and removes from the fresh tree, then Task 4's placement.
- [ ] **Step 4:** Rebuild, run. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 6: The mirror, crashes and accounts

**Files:** Modify `favorites-mirror.js`; Test `favorites-mirror.test.mjs`

- [ ] **Step 1: Failing tests**
  - `an order lost with an unsaved bookmark file is applied again, not published`: apply, `mirrored`, then a new `run` whose folder is back at the old order; `order` is answered again and the layout's clock is unchanged.
  - `an answer the browser never applied is given again`: no `mirrored`, same run, same old order.
  - `a drag made just before quitting is published in the next run`
  - `a folder created here and lost in a crash is created again, not deleted elsewhere`
  - `another account starts with nothing agreed`
  - `losing the mirror's own store publishes nothing`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. `orders` keeps at most 4 lists per folder and is cut to the agreed one when a new run finds the folder at the agreed order.
- [ ] **Step 4:** Rebuild, run the whole fork unit suite. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 7: Describe and apply in C++

**Files:** Create `chromium/blanc/browser/sync/favorites_mirror.{h,cc}`; Modify both lanes' `BUILD.gn` lists that hold `favorite_helpers.h`

**Interfaces:** Produces, in `namespace blanc::favorites`:

```cpp
// The `folders` argument of favorites.mirror, for `root` and what is under it.
base::DictValue DescribeFolders(bookmarks::BookmarkModel* model, const bookmarks::BookmarkNode* root,
                                const std::string& run,
                                base::FunctionRef<bool(const bookmarks::BookmarkNode*)> carried);
// Carries out an answer. Each part is checked against the model as it is now;
// what no longer fits is skipped. Returns whether anything changed.
bool ApplyMirror(bookmarks::BookmarkModel* model, const bookmarks::BookmarkNode* root,
                 const base::DictValue& answer);
```

Create uses `FindOrCreateFolderPath`; remove needs an editable folder under `root` with no children; order uses `BookmarkModel::ReorderChildren` and needs the same set of children.

- [ ] **Step 1:** Write both, using `ChildNodes()` so 159 (Android) and 161 (desktop) compile.
- [ ] **Step 2:** Compile for both lanes without touching a shared checkout. Expected: no errors.
- [ ] **Step 3:** Refresh the source map and commit.

### Task 8: The pull request

- [ ] **Step 1:** Run the fork unit suite and `check-patches` for both lanes. Expected: PASS.
- [ ] **Step 2:** Run Android's Robolectric Sync tests and the emulator Sync checks on the build server, if it is free. Expected: PASS.
- [ ] **Step 3:** Merge the branch into a scratch copy of `chromium/next`, rebuild the bundle there and run the suite, so the later merge holds no surprise. Expected: PASS.
- [ ] **Step 4:** Check no commit has a trailer, push, open the PR for the owner.

## Next plans

- **Desktop** (`chromium/next`, after the owner merges this PR): the pass step between Favorites and Settings, folder events, real-build checks on the Mac Studio.
- **Android** (its own PR to `main`): the pass step in `ProfileSync`, the bridge calls, Robolectric and emulator checks.
