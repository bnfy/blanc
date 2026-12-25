# Blanc for Android: Favorites with folders

Date: December 10, 2026. Status: design, awaiting the owner's approval.
Lane: Android (`chromium/blanc/android/`), merges to `main`.

## Why

On December 10, 2026 a Blanc for Android 1.0.0 user (the beta tester who
also reported the Windows Sync problem) wrote that Favorites on Android is
"not great": every favorite sits in one list with little sorting or
organizing, folders are only headings, and Move doesn't work. He asked for
something in line with Chrome's and Edge's Android bookmark managers.

The Move bug is fixed separately, as a small 1.0.x fix, in bnfy/blanc#1924
(branch `claude/android-favorites-move`). This design replaces the page that
fix patched, and builds on it.

## What exists today

- **The page** is shipping's v1.47.1 `bookmarks.js`, copied byte for byte by
  `chromium/tools/android-pages.mjs` from the commit pinned in
  `chromium/blanc/android/pages.json` and checked by `--check`. It draws the
  flat list: folders A–Z as headings, favorites newest first, a Move picker.
  Its text comes from the pinned `strings.<lang>.js` copies.
- **The adapter** (`pages-adapter/android-pages-adapter.template.js`) gives
  the page `window.bowserPages` from `browser-api/bridges.json` and marks it
  with the iPhone's phone layout (`ios-pages.css`).
- **The browser side** (`browser/blanc_pages_ui.cc`, `PagesHandler`) answers
  `bookmarks.list`, `capabilities` (`{editable: true, import: false, pins:
  false}`, no `tree`), `remove`, `clearFavicon`, and after #1924 `setFolder`.
  Every other bookmarks call is refused with `not-yet`.
- **Storage** is Chromium's bookmark model. Folders are flat children of
  Mobile bookmarks. `bookmarks.list` reports only a favorite's direct
  parent's title.
- **Sync** (`browser/sync_bridge.cc`, `SyncedFavorites.java`) lists
  favorites the same flat way and files incoming ones with #1924's
  `FavoriteFolder` (`browser/favorite_folder.h`): the folder of exactly that
  title under Mobile bookmarks, made if missing. A desktop path such as
  "Work › Clients" therefore becomes one folder whose name is literally
  "Work › Clients". Titles match exactly; desktop matches without case.
- **Desktop and iPhone** store a folder path in a favorite's `folder` string,
  names joined by " › " (F63, `docs/superpowers/specs/2026-11-16-favorites-manager-design.md`).
  The desktop fork maps those paths onto Chromium's bookmark tree with
  `chromium/blanc/browser/sync/favorite_helpers.h` (header-only, its own
  `favorite_helpers` source set: `SplitPath`, `JoinPath`, `CleanSegment`,
  `ValidFolderPath`, `StoredFolderPath`, `FindChildFolder`,
  `FindOrCreateFolderPath`, `FolderPathOf`, `FavoriteFolderPath`,
  `NormalizeFavoriteFolders`, `MergeFolderInto`) and implements the folder
  operations in `chromium/blanc/browser/ui/utility_sheet_ops.inc`
  (`favorites_page::`), rooted at Other bookmarks.

## Decisions the owner made (December 10, 2026)

1. **Sorting is a sort menu only:** Newest, Oldest, A–Z, Z–A. It changes how
   this phone shows the list and is never synced. No manual (drag) order.
   *Amended December 25, 2026 (owner):* a fifth choice, **Your order**, shows
   a folder in the order arranged on a computer, folders and favorites mixed,
   which Sync now keeps on the phone. The phone still can't rearrange it, and
   Newest stays the default.
2. **Layout A, "Chrome for Android"** (of three rendered mockups): one folder
   at a time with a back arrow and the folder's name as the title; search,
   sort and ⋮ in the top bar; a quiet line under the title with the path and
   the sort; folders lead the list, favorites follow; ⋮ on every row. The
   mockup is `docs/superpowers/specs/assets/2026-12-10-android-favorites-layouts.png`
   (left phone).
3. **Blanc's own page**, in Blanc's warm Sunrise colors and fonts, not
   Chrome's built-in Android bookmark manager (which would have looked like
   Chrome and needed its Google features kept off).

## Goals

- Browse into folders and back out, at any depth.
- Sort each folder's favorites Newest, Oldest, A–Z or Z–A.
- Move favorites and folders between folders.
- Create, rename and delete folders.
- Edit a favorite's name and address.
- Select several favorites by long press and move or remove them together.
- Search all favorites.
- Built for touch: every control is a tap target of at least 44 px, nothing
  depends on hover, and the soft keyboard never closes what you're doing.
- Folders inside folders sync with desktop and iPhone as the same paths.

## Non-goals

- Manual order (drag to reorder) and syncing `favoritesLayout`. Android
  keeps leaving that value untouched in the runner, as it does today.
- Import (HTML file, other browsers) and Start Page pins on Android:
  `import` and `pins` stay false.
- Changing desktop, iPhone or the desktop fork. Outside the Android lane
  the only changes are the new `android.favorites.*` messages in
  `copy/messages/`; as with earlier `android.*` keys (for example
  `android.settings.more`), `copy:build` also writes them into Electron's
  generated `src/renderer/pages/strings.*.js`, which no Electron page reads.
- A grid ("visual") view of favorites.

## Anti-goals

- **No favorite is ever lost or silently moved.** Folder changes made here
  must sync as moves, never as a remove on other devices.
- **No Google surface.** Nothing from Chrome's own bookmark manager
  (Reading list, account bookmarks, price tracking) appears.
- **Nothing the keyboard can close.** The reported Move bug must not come
  back in any new picker or field.

## Approaches

Considered for how it gets built (the owner picked the page, December 10):

1. **Chrome's own Android bookmark manager, renamed and trimmed.** Least
   code, and it already has folders, sort, search, select and Move. Rejected
   by the owner: it looks like Chrome's Material UI, not Blanc, and its Google
   features (Reading list, account bookmarks, price tracking) would need to
   be kept off through every Chromium update. Patch 0105 deliberately sends
   Favorites to Blanc's page instead, as on the iPhone.
2. **Blanc's own page with Android-only folder operations (chosen).** A new
   Android-owned page in layout A. Its folder operations are new Android code
   rooted at Mobile bookmarks, built on the shared `favorite_helpers.h`
   unchanged. No desktop code is touched; the cost is roughly 400 lines of
   native code that resemble `favorites_page::`.
3. **Blanc's own page, sharing the desktop fork's operations.** Lift
   `favorites_page::` out of `utility_sheet_ops.inc` into a shared file with
   the root as a parameter. Less repeated code, but an Android PR would then
   change desktop beta code, need desktop builds and tests on the Mac Studio,
   and conflict with `chromium/next` until the next tag-to-`main` merge.
   Not chosen (my call, within the owner's choice of approach 2 or 3's page).

## Design

### 1. Where folders live and what the top level is

- The top level of Favorites is **Mobile bookmarks**. Everything Android
  creates goes under it, as today.
- If Bookmarks bar or Other bookmarks hold anything (an older import, a
  restored profile), each shows at the top level as a folder named after
  Chromium's title for it, made distinct from Mobile bookmarks' own folders
  the way `FixedRootNames` does on desktop (with Mobile and Other swapped).
  These two folders can't be renamed, moved or deleted, and they and their
  sub-folders are not Move to… targets (shown disabled in the picker), so
  nothing new is ever filed where it would sync as a different place than it
  shows. What's already in them can be moved out, edited and removed. Their
  favorites sync as their path within their own root, as the desktop fork
  reports them (`FavoriteFolderPath`). Blanc for Android never puts anything
  there itself (Sync and the page file under Mobile bookmarks, and import is
  off), so on nearly every phone both are empty and never show.
- A folder's identity is its path under its root, compared without case
  (`FindChildFolder`). Two sibling folders whose names differ only by case
  are one folder: `NormalizeFavoriteFolders` merges them.

### 2. Sync: changes made on the phone must reach other devices

**Found in review.** Android's Sync today never sends a change to an
existing favorite. `SyncedFavorites.plan()` puts the runner's entry into
`retitleModel` whenever the phone and the runner hold the same address with
a different title or folder, so the runner always wins
(`SyncedFavoritesTest.aRemoteRenameComesHere`,
`aRemoteFolderMoveComesHere`), and `ProfileSync` sends the runner only adds
(`bookmarks.saveFavorite`, add-only) and removes. A Move, rename or edit made
on the phone is therefore undone at the next sync pass, and other devices
never see it. This already applies to #1924's Move; The Betas was told on
December 10.

**Owner of the fix: #1924.** The Betas took the three-way merge into
#1924 on December 10, 2026, because the Move fix does nothing for anyone who
syncs without it. This design builds on it and doesn't touch
`SyncedFavorites.java`, `ProfileSync.java` or their tests until #1924
merges. What #1924 is expected to provide:

**A three-way merge, as the desktop fork has** (`sync_merge`'s
`FavoriteDirection`):

- `seen` grows from a set of addresses to each address's last-agreed title
  and folder (stored where `blanc.sync.favorites.seen` is today; an old
  set-only value reads as "agreed on the address, nothing else", so the
  first pass after the update changes nothing on either side).
- Per address: if only the runner changed since the last agreement, apply it
  to the phone (today's behavior). If only the phone changed, publish it to
  the runner. If both changed, the newer edit wins by shipping's clock rule
  (equal clocks keep the runner's), which `bookmarks.mergeFromSync`
  arbitrates. Adds and removes work as today.
- Publishing uses the runner's existing `bookmarks.mergeFromSync` with the
  favorite's new title or folder and a fresh `updatedAt`, as the desktop
  fork's `DesktopSyncService` does, never a forced overwrite. The phone
  then reads the winner back.
- A renamed, moved or deleted folder reaches other devices as a new folder
  for each favorite inside it (same address), never as a remove.
- The rule is the desktop fork's; Android's copy is Java in
  `SyncedFavorites` (the plan is pure and Robolectric-tested), with the
  desktop fork's `sync_merge` test cases ported as its cases.

### 2b. Sync: paths, not flat names

- **Outgoing** (`JNI_SyncBridge_FavoritesList`): a favorite's `folder` is
  `FavoriteFolderPath(node)`, the full path joined with " › ", "" or null at
  the top level exactly as today's flat value is written. A favorite whose
  path can't be written (over 100 units) keeps today's behavior: the nearest
  ancestor path that fits. *(Builder: confirm what desktop's fork does with
  such a node and match it.)*
- **Incoming** (`JNI_SyncBridge_FavoritesApply` add and retitle): the
  `folder` string is read with `StoredFolderPath` and filed with
  `FindOrCreateFolderPath` under Mobile bookmarks, replacing
  `FavoriteFolder`'s flat lookup. The page's Move uses the same path rule, so
  a moved favorite syncs to the folder it shows in (the property #1924 set
  out to keep).
- **One-time repair.** On the first load after this ships,
  `NormalizeFavoriteFolders` runs over the model: every folder Sync made with
  a literal "A › B" title becomes B inside A, and same-named siblings merge.
  Favorites and their order inside each folder are kept. It runs again
  whenever the page asks for the tree (as the desktop fork does), so a folder
  that arrives flat from an older client is repaired too. Because
  `FolderPathOf` reads a "›" title as the path it stands for, Sync reports
  the same paths before and after the repair, so the repair itself syncs as
  no change.
- **Empty folders** exist only on this phone. Blanc's Sync has no record of
  a folder with nothing in it (desktop keeps those in `favoritesLayout`,
  which Android doesn't read or write). A folder you create here appears on
  other devices once something is in it. Desktop's empty folders don't
  appear here. This is accepted, and the page says nothing about it.
- **An incoming change leaves a favorite where it is** when its current
  path (relative to its own root) already equals the incoming one; it moves
  only when the path differs. So a favorite under Bookmarks bar or Other
  bookmarks isn't pulled into Mobile bookmarks by a rename from elsewhere.

### 3. Browser calls the page uses

`bookmarks.capabilities` reports `{editable: true, import: false, pins:
false, tree: true}`. `PagesHandler` answers these, all on the regular
profile's model, all refusing while the model isn't loaded:

| Call | Does |
|---|---|
| `tree()` | runs `NormalizeFavoriteFolders`, then returns the folder tree with each folder's favorites: path, name, key, children (folders and favorites, each favorite with id, title, url, favicon, addedAt, lastOpened if available) |
| `createFolder(parent, name)` | refuses a name already in that folder (without case), answers the existing folder's path instead |
| `renameFolder(path, name)` | renaming onto a sibling's name merges the two |
| `moveFolder(path, parent)` | never into itself or below itself; onto a same-named folder merges |
| `removeFolder(path)` | moves its favorites and sub-folders up one level, then removes it; nothing is deleted (desktop's rule) |
| `move(ids, folder)` | moves favorites to a folder path, "" for the top |
| `setFolder(id, folder)` | one favorite, kept for #1924's callers |
| `remove(id)`, `removeMany(ids)` | removes favorites |
| `edit(id, {title, url})` | an address change keeps the favorite's place and folder |
| `undo()` | reverses the page's last remove, removeMany or removeFolder (see §5) |

Paths cross the bridge as the " › "-joined strings desktop uses, read with
`ValidFolderPath` (a typed name with "›" in it becomes ">" through
`CleanSegment`). `browser-api/bridges.json` already lists every member but
`undo` for the `bookmarks` host. `bridges.json` is shared with Electron, and
`browser-api:check` requires each member there to exist in Electron's
preload and handler, so `undo` does **not** go there: the adapter template
gains a short Android-only member list (`bookmarks.undo`, host `bookmarks`),
merged with `bridges.json`'s members by `android-pages.mjs` and covered by
`android-pages-adapter.test.mjs`. The call shapes and results follow the
desktop fork's `favorites_page::` functions, so the two stay alike; the
Android versions are new code in the Android lane (approach 2).

### 4. The page

`bookmarks.html` and `bookmarks.js` become **Android-owned** files: moved
from `pages.json`'s pinned `files` to its `local` list, so
`android-pages.mjs --check` stops expecting shipping's copy. The page keeps
loading the pinned `pages.css` and `ios-pages.css`; its own rules go in a new
local `favorites.css`, scoped to the page, using the Sunrise tokens. No
inline styles.

**Screen (layout A).**

```
[Island]
‹  Work                         🔍  ⇅  ⋮
   Favorites › Work · Newest first
┌────────────────────────────────────────┐
│ 📁 Clients          5 favorites      ⋮ │
│ 📁 Reference       12 favorites      ⋮ │
│ L  Linear           linear.app       ⋮ │
│ F  Figma            figma.com        ⋮ │
└────────────────────────────────────────┘
```

- At the top level the title is "Favorites" and there is no back arrow.
- The path line's earlier parts can be tapped to jump up.
- Tapping a folder opens it; tapping a favorite opens it in the current tab
  (as today's title link does).
- Folders are always above favorites, A–Z, except in Your order.
- Android's system Back goes up one folder before it leaves the page: each
  folder is a history entry (`#path` in the address, `pushState`), so Back,
  reload and a link from elsewhere all land in the right folder.
- **Sort** (⇅) opens a small menu: Newest, Oldest, A–Z, Z–A, with a check on
  the current one. The choice applies to every folder and is remembered on
  this phone (the page's `localStorage`). Newest is the default.
- **⋮ in the top bar:** New folder, Select.
- **Empty states:** an empty Favorites says what today's page says; an empty
  folder says it's empty and offers New folder.

**Row menus** (⋮), as a bottom sheet, each item a full-width row:
- Favorite: Open in new tab, Edit…, Move to…, Remove.
- Folder: Rename…, Move to…, Delete.

**Edit…** is a full-screen form with Name and Address fields and Save.
**New folder…** and **Rename…** are a small dialog with one field. Both keep
themselves open when the keyboard resizes the window and scroll their field
into view.

**Move to…** is a full-screen folder picker: it opens at the item's current
folder, lists that folder's sub-folders, can go up and into folders, has
"New folder here", and a "Move here" button that names the folder. It
doesn't list the item's own folder as a target when moving a folder into
itself would be refused; such folders are shown disabled.

**Select** (long press on a row, or ⋮ › Select) replaces the top bar with:
× (leave), the count, Move to…, Remove. Tapping rows adds or drops them.
Folders can be selected only for Move to…; Remove is for favorites.

**Search** (🔍) turns the title into a field; results are every favorite whose
title or address matches, flat, each with its folder path under it, in the
current sort. Clearing the field or Back returns to the folder.

**Undo.** After Remove, removing several, or Delete folder, a bar at the
bottom says what happened with an Undo button, for about 5 seconds or until
the next change. Undo restores the favorites to their folders and positions,
and a deleted folder with its contents.

**Live updates.** The page listens for `bookmarks.onChanged` (already in
`bridges.json`) and redraws the open folder when Sync or another tab changes
Favorites, keeping the open folder if it still exists, else the nearest
ancestor.

**Accessibility.** Rows are buttons or links with names; ⋮ buttons are
named "More for <title>"; menus and dialogs trap focus and return it; the
selection count is announced. A labelled `div`/`span` gets a role
(`test/unit/aria-label-roles.test.js`'s rule).

**Text.** All new text is new `android.favorites.*` keys in
`copy/messages/en.json`, with de, es, fr, it and pt-BR in the same PR. Like
the licenses page, the page loads a generated, Android-local catalog
(`favorites-strings.js`, written by a generator alongside
`tools/android-notices.mjs`'s `licenses-strings.js`) after the pinned
`strings.js`, so the pinned copies and their pin don't move. The wording
says "favorites" and "folders", never "bookmarks".

### 5. Undo

`undo()` reverses only the page's own last destructive change and is
forgotten after the next change from the page or after 30 seconds. The
browser keeps what it needs (for a removal: title, address, folder path,
position, date added; for a folder delete: the folder's name, parent,
position and the ids it moved up) in memory only. Restored favorites get
their original date added, so Newest still sorts them where they were.
Sync sees an undone remove as a remove followed by an add of the same
address; the addresses' tombstones are cleared the way any re-added
favorite's are today.

### 6. Testing

- **Page tests** (node, `chromium/tools/`): a fake `bowserPages` drives the
  page in a DOM (jsdom or the existing harness the other `android-*.test.mjs`
  use): navigation and Back, sort orders, folders-before-favorites, select,
  search, Move to… picker (including the keyboard-resize case), undo bar,
  live update keeping the open folder, every string from the catalog.
- **Native**: the folder operations are pure functions over a
  `BookmarkModel`; unit tests in the lane's existing C++ test target (or
  Robolectric through JNI if that's what the lane has) cover create, rename
  and merge, move-into-self refusal, remove-folder moving up, path round
  trips with `FavoriteFolderPath`, normalization of "A › B" folders, and Sync
  add/retitle filing nested paths.
- **Robolectric**: `SyncedFavorites` with nested paths (a folder change
  arrives as retitle, not remove/add).
- **Emulator, real touch** (`adb shell input` taps, swipes and long presses,
  never CDP input): browse, sort, move a favorite with the keyboard up,
  create/rename/delete a folder, select and remove several, undo, and a
  nested folder arriving from a desktop Sync peer
  (`android-sync-peer` test support) showing as nested. Screenshots in
  light and dark go in the PR.
- **Pages check**: `chromium/tests/android/pages-phone.mjs` still passes in
  every language (no sideways scroll, no script errors).
- Build and test only on the Android build server, as
  `chromium/android/server/README.md` describes.

## Order of work and release

- Builds on #1924 once it merges: its three-way merge (§2) is the base, its
  `favorite_folder.h` is replaced by the path rules (§2b), and its adapter
  keyboard guard stays for any page that still needs it.
- Then Sync's path rules (§2b), the native calls (§3), and the page (§4).
- It doesn't hold up Android 1.0.1 (the 159.0.8154.80 pin move). It ships in
  the Android production update after that, once the emulator checks pass,
  like 1.0.0 (no beta track, per the owner's plan).

## Additions after the plan review (December 10, 2026)

Codex reviewed the plan against this design and the code. These follow
desktop's existing rules and settle what the review found:

- **Paths too long for Sync.** A favorite whose full path is over 100
  units (a legacy one, or one arriving that way) stays where it is and is
  kept out of Sync's reconciliation in both directions, as the desktop
  fork's sync does (`desktop_sync_service.cc` marks it blocked). It is never
  reported under a shorter path. Renaming or moving a folder is refused
  ("That name would make a folder path too long") if any favorite or folder
  inside it would go over 100.
- **The same address saved twice.** Sync matches favorites by address, so
  an address held by more than one favorite on this phone is kept out of
  Sync's reconciliation, as on desktop. Editing a favorite's address to one
  already saved is refused ("That address is already in Favorites").
- **Renaming a favorite syncs.** #1924's merge carries folder moves only;
  the runner has no title-rename call. A name edited on the phone is
  published to the runner through `bookmarks.mergeFromSync` with a fresh
  `updatedAt`, and the agreed record grows a title, so the next pass
  doesn't put the old name back.
- **Undo is checked before it runs.** Undo restores favorites to the folder
  paths and positions they had, recreating a folder if it's gone. It runs
  only if nothing it would touch changed since (from the page, another tab
  or Sync); otherwise it says it couldn't undo. A remove that reached
  Sync before Undo is restored as a fresh add that wins over the removal.
- **The tree's shape.** `tree()` returns each folder as `{path, name,
  fixed, folders: [...], favorites: [...]}`, folders and favorites in
  separate lists (the page draws folders first in any case). Favorite icons
  are filled the way `bookmarks.list`'s are today before it answers.

## My calls (for the owner to check)

- Changes made on the phone win over older ones from other devices, and the
  newer edit wins when both changed, as on desktop.

- Folders always sort A–Z above favorites; the sort menu orders favorites.
- The sort is one choice for every folder, remembered on this phone.
- Tapping a favorite opens it in the current tab; "Open in new tab" is in its
  menu. No "Open in private tab".
- Deleting a folder moves its contents up a level and deletes nothing, as on
  desktop, with Undo.
- Folders can be moved but not removed from Select mode.
- Bookmarks bar and Other bookmarks, when not empty, show as two fixed
  folders at the top level; you can move things out of them but not into
  them.
- Undo is an Android-only bridge call, so the shared desktop contract
  doesn't change.
- Empty folders stay on this phone until something is in them.
- Undo lasts about 5 seconds on screen.
- Duplicate addresses and over-long paths stay out of Sync, as on desktop.

## Left to the builder

- The file layout of the new native code (a new `favorites_ops` file in
  `chromium/blanc/android/browser/` is suggested) and its test target.
- Icons: hairline icons consistent with the lane's (see the hairline-icon
  work on `origin/android/hairline-icons`).
- Exact spacing, motion and colors within `pages.css`'s Sunrise tokens, in
  light, dark and the private theme; final mockups of the menus, picker,
  select bar and undo bar go to the owner before the PR is marked ready.
- The short note for the reporter, for the owner to approve before it is
  sent. Nothing public is said about this before a release ships it.
