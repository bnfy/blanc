# Favorites folder order and empty folders in the Chromium forks' Sync

December 24, 2026. Status: **approved.** The owner chose the recommended
answer to all four questions the same day:

1. The runner moves to **v1.56.1**.
2. A folder nobody ordered elsewhere is **left alone on each device** until
   someone reorders it.
3. A favorite saved on a fork into an ordered folder **stays where the fork
   put it**, and that is published.
4. The shared part lands first as **a pull request to `main`** that the owner
   merges; `main` is then merged into `chromium/next`.

Refined while planning (marked "Refined" where they apply): empty folders
that existed before the first pass aren't published; a folder another device
emptied goes here too; the runner itself remembers which favorites were saved
on this device, so the forks don't have to say.

## What this is for

Shipping Blanc (v1.50.0 and later) syncs two things about Favorites besides
the favorites themselves: the order a person chose inside a folder, and
folders that hold nothing. Both travel in one value, `favoritesLayout`, inside
the settings part of Sync.

The two Chromium forks (Blanc Beta on the desktop, Blanc for Android) carry
that value but never read or write it. So on a fork:

- an order chosen on another device doesn't show, and an order chosen on the
  fork never leaves it;
- an empty folder made on another device doesn't appear, and one made on the
  fork never leaves it.

This design makes both forks read and write the value, so order and empty
folders sync between forks and with shipping Blanc.

## What is true today

Checked on December 24, 2026 against `chromium/next` at `455441a0b` and `main`
at `1444b8cf5`.

**The forks already keep the value safe.** The brief for this work said the
fork's runner drops `favoritesLayout` and can make a newer desktop restore it.
That is not what the code does, and a test run confirmed it: the runner's
unknown-settings shim (`__keepUnknownSettings` in `shims/api.js`) stores any
setting it doesn't know, whole, under its clock, and publishes it again. With
a v1.46.0 runner paired to a v1.56.1 one against the local test Worker, the old
runner carried the layout at the same clock, took a newer layout in one pass,
and uploading a setting of its own left the layout and its clock untouched on
the other device. So nothing is being lost today. What is missing is only the
reading and writing.

**The runner is shipping's Sync code from tag v1.46.0** (`bundleTag` in
`chromium/tracker.json`), built by `chromium/tools/build-sync-bundle.mjs` into
one file both forks load. v1.46.0 predates the layout, so the three modules
that hold its rules (`favorites-layout.js`, `favorites-layout-model.js`,
`favorites-tree.js`) aren't in the bundle.

**Both forks keep Favorites in Chromium's own bookmark model**, which already
has what the layout describes: every folder keeps its children in an order,
and a folder can be empty. The desktop syncs what is under Other bookmarks
(`desktop_sync_service.cc`); Android syncs what is under Mobile bookmarks
(`ProfileSync.java`, `SyncedFavorites.java`). Both pass a favorite's folder to
the runner as a whole path (`Work › Clients`) and nothing else about folders.
Both share the path helpers in `chromium/blanc/browser/sync/favorite_helpers.h`.

**How each side orders a folder differs.** Shipping lists the children nobody
ordered first (folders A to Z, then favorites newest first), followed by the
ordered ones in their order. Chromium simply keeps the order things were put
in. So the same folder can read differently on a fork and on shipping Blanc
today even when nobody chose anything.

**The Mac beta already applies a layout once.** Its import from the regular
Blanc reads `favorites-layout.json` and puts the folders and order into
Chromium's model (`profile_import.inc`). Sync would keep doing what the import
does once.

## Goals

1. An order chosen in a folder on any device shows on every fork device, and
   an order chosen on a fork shows everywhere else.
2. An empty folder made anywhere appears everywhere; one deleted anywhere goes
   everywhere.
3. A folder renamed or moved on a fork keeps its order on other devices.
4. Nobody's existing arrangement is reshuffled or published just because a
   build with this feature was installed.

## Not in this work

- Favorites outside the synced root (the desktop's bookmarks bar, Android's
  Bookmarks bar and Other bookmarks) stay out of Sync, as now.
- A way to reorder on Android, or to show an order there. Its Favorites page
  sorts folders A–Z and favorites by its own menu (owner decision, December
  10, 2026); Android keeps an order chosen elsewhere without showing it.
- The desktop's one-favorite-per-pass speed, and the other open Sync faults
  from the December 24 audit.
- The iPhone app, which keeps the value whole and doesn't apply it.
- Any public claim. Nothing is said until a release ships it.

## What must never happen

- A fork publishes an order nobody chose (for example the order favorites
  happened to arrive in) and it replaces the order on other devices.
- A fork reshuffles a folder a person arranged by hand, with no order from
  another device to justify it.
- Two devices upload against each other on every pass.
- A crash or a failed save turns into an order change or a folder deletion on
  other devices.
- The shared bundle changes Android's or the desktop's existing Sync behavior
  in a way nobody checked.

## Decision 1: which shipping tag the runner moves to

The layout's code first shipped in v1.50.0. The newest public release is
v1.56.1. I built the bundle from each in a scratch copy and ran the fork's
Sync unit tests (52 tests: pairing, favorites, settings, Shared Spaces, tabs,
the iPhone and Android peers): all 52 pass on v1.50.0 and on v1.56.1, as they
do on v1.46.0. Not run: the desktop Sync page's harness tests (they need
TypeScript, which only the Mac Studio has), Android's Robolectric and emulator
suites, and any real build.

**Recommended: v1.56.1.** It is what every updated desktop runs, and it has
the Favorites fixes made after 1.50.0. What changes in the files the bundle
takes, v1.46.0 to v1.56.1 (20 of 74 files; 67 files at v1.46.0):

| Area | Change | Effect on the forks |
|---|---|---|
| Shared Spaces, encryption, pairing, the request queue, tab sync, sent tabs, closed tabs | none: byte for byte the same | none |
| `sync.js` | wires the layout into the settings store; one test-only helper | the point of the move |
| `favorites-layout.js`, `favorites-layout-model.js`, `favorites-tree.js` | new | the point of the move |
| `bookmarks.js`, `bookmark-data.js` | folder paths, folder operations, edit; `saveFavorite`'s folder is now read as *typed* text | **needs a change on Android** (below) |
| `settings.js` | new device-local settings only; the synced list is identical | none; one harmless local write the first time (the Start Page widgets default) |
| `flavor.js` | new: decides Blanc or Blanc Player from `package.json` | the bundle's stand-in `package.json` keeps the name `Blanc`, so it resolves to Blanc; a test must pin this, because the other answer silently switches Sync's network calls off |
| `download-folder.js`, `start-widgets.js`, `page-zoom.js`, `island-autohide.js`, `mini-window.js`, `utility-pages.js`, `start-page-pins.js`, `bananify-services.js`, `app-icon-assets.js`, `chrome-layout.js`, `bookmark-validate.js` | additions the runner doesn't reach | none |

The import bundle reads the same tag. The five
modules the import bundle starts from are identical at both tags; one it uses
(`bookmark-validate.js`) gains two functions it never calls.

**The one behavior change found.** Android adds a favorite to the runner with
`bookmarks.saveFavorite(url, title, null, folder)`. At v1.56.1 that last
argument is treated as something a person typed in `/save`: a single name that
matches exactly one folder anywhere is sent to that folder, and `>` splits a
name into a path. So a new top-level folder `Clients` on the phone would be
filed under an existing `Work › Clients`, and a folder named `C++ > Rust`
would become two. Android must stop passing a folder there and place the
favorite with the call that takes a stored path (`setBookmarkFolder`, which
reads it with `validPath`), or add it through `bookmarks.mergeFromSync` as the
desktop does. The desktop is unaffected: it only uses `exportForSync` and
`mergeFromSync`, whose shapes didn't change.

**Kept off, as now:** the bundle already turns shipping's Favorites manager
behaviors off (`setManagerLive(false)`) when the tag has them. That stays. The
forks will publish empty folders from what Chromium's model actually holds,
not from the runner's guess.

**One cleanup with the move:** `favoritesLayout` joins the list of settings the
runner knows (as `startPagePins` did), and the copy the unknown-settings shim
has been keeping is handed to the layout store once and dropped, so there is
one copy, not two.

## Approaches considered

**A. One shared plan inside the runner, small native parts in each fork
(recommended).** The runner already holds shipping's rules for building the
tree, naming children, merging and clocks. A new shim uses them to compare
what Chromium holds with what Sync holds and answers with a short list of
things to do. Each fork only describes its folders and carries out the list.
One set of rules, tested once in Node, for both forks.

**B. Each fork works it out natively** (C++ on the desktop, Java on Android)
from the raw value. Two more copies of rules shipping already has (tree
order, child keys hashed from addresses, per-folder and whole-value clocks),
which then have to be kept equal by hand. Rejected: more code and a standing
risk of the forks disagreeing with shipping and each other.

**C. Stay on v1.46.0 and copy the three layout modules into the shims.**
Avoids moving the tag, but the runner would no longer be shipping's code byte
for byte, which is what its tests rely on. Rejected.

**D. Make Sync's order the order everywhere, always.** Simple to state, but
on the first pass it has to choose: reshuffle every native folder to
shipping's default, or publish every native folder's order as if chosen.
Either breaks a "must never happen" above. Rejected; A uses a per-folder rule
instead.

## The design (approach A)

### The pieces

1. **The bundle moves to the chosen tag**, with the Android `saveFavorite`
   change and the cleanup above.

2. **A new shim, `favorites-mirror.js`**, with one call, `favorites.mirror`,
   for both forks. It takes the fork's folders and answers with what to do.

   The fork sends, for its synced root: every folder with a stable id
   (Chromium's bookmark UUID, which is saved with it), its name, and its children in Chromium's order, each
   either a folder or a favorite's address (the canonical one the fork
   already uses to match favorites). The top level counts as a folder. A
   favorite the fork leaves out of Sync (an address saved twice, a managed
   bookmark) is sent as an id with no address, so the shim knows the folder
   isn't empty and keeps its place.

   The shim compares that with shipping's own tree (`bookmarks.getTree()`) and
   with what the two sides last agreed (below), writes any change the fork
   made into the layout through shipping's own functions, and answers:
   - folders to create, each empty;
   - empty folders to remove;
   - folders to put in a given order.

3. **A native describer and applier, shared C++** next to
   `favorite_helpers.h`, used by the desktop service and by Android's Sync
   bridge. It lists the folders, creates folders, removes folders that are
   empty, and reorders. Only the children Sync carries move, among the places
   they already hold; anything else in the folder stays where it is.

4. **Each fork's pass gains one step** after its Favorites step: describe,
   call `favorites.mirror`, apply. A change to a folder (Chromium's bookmark
   observer) starts a pass, as a change to a favorite does now. The runner
   tells the fork when a merge changed the layout (one more line in
   `__listen`, which today reports favorites and settings but not this).

### What the two sides agreed

For each folder the shim keeps, per device, in a small store of its own
beside the runner's other stores:

- the folder's id and path, so a rename or move is recognized as one;
- the order last agreed, and the clock of the layout entry it came from;
- while an order is being applied, the order before and after.

It never syncs. Losing it is safe: with nothing agreed, the shim publishes
nothing (rule 1 below).

### The rules, per folder

1. **Nothing agreed yet** (first pass with this feature, or a new folder).
   If another device has an order for this folder, that order is applied
   here. If none has, the folder is left exactly as it is and nothing is
   published. The order now on both sides becomes what was agreed.
   *(Question 2.)*

2. **A person reordered it here.** The children both the agreed order and the
   folder still have are now in a different relative order. The folder's
   whole order is published.

3. **Another device changed it.** The layout entry's clock differs from the
   agreed one. Its order is applied here, by shipping's own rule for anything
   the entry doesn't name. If rule 2 also holds, the other device's change is
   applied first and the local one is dropped: the same "a remote change wins
   a simultaneous edit" the forks use for settings.

4. **A favorite or folder arrived in it or left it**, and nothing else. In a
   folder nobody ordered, nothing is published. In a folder that has an order,
   one that arrived through Sync is placed by shipping's rule; one saved on
   this device stays where it is and the order is published (answer 3).
   *Refined:* the runner tells the two apart itself. Every favorite this
   device publishes passes through one of its calls, so the shim notes the
   address there. One it has no note of is taken as arrived through Sync,
   which publishes nothing.

5. **Empty folders.** A folder with no children at all in Chromium, made or
   emptied on this device, is published as an empty folder. An empty folder
   Sync lists that Chromium lacks is created. A folder that only holds things
   Sync doesn't carry is not published as empty.
   *Refined:* two cases where an empty folder is not a person's empty folder.
   One that was already empty at the very first pass is left alone and not
   published: until now a folder renamed on another device left its old,
   empty copy behind on a fork, and publishing those would bring old names
   back everywhere. And one whose last favorite left through Sync, while no
   other device keeps the folder, is removed here, as it is there.
   *Refined in the desktop step:* a third case. A folder that only ever held
   favorites Sync leaves out (declined at the first upload, for one) isn't
   published when those are deleted: Sync was never given its name.

6. **Deleted folders.** A folder that was agreed and is gone from Chromium is
   marked removed in the layout once Sync holds no favorite under it. A folder
   marked removed elsewhere is removed here only if Chromium has it empty.
   *Refined in the desktop step:* renaming a folder to something Sync can't
   name (a sibling's name, or a path over 100 characters) counts as deleting
   the old name.
   *Refined in the Android step:* a folder removed here for Sync is
   remembered until a later run has seen it gone. If Blanc ends before
   Chromium saves the removal, the folder is back at the next launch; it is
   removed again, not published as a new one.

7. **Renamed or moved here** (same id, new path). The layout's entries for
   the folder and everything under it follow to the new path
   (`movePrefix`), so the order survives. The favorites themselves keep
   moving the way they do now, one by one, through the Favorites step.

Folder names are matched without regard to case, and a favorite by its
address, as everywhere else in Favorites.

### The whole-value clock

`CLAUDE.md` requires that a merge whose result differs from the remote's
raises the layout's one clock above both before uploading, because the iPhone
and older forks keep the value whole by that clock.

The forks meet this by not having clock code of their own. Every write goes
through shipping's `favoritesLayout.setLayout()` (a local change: the clock
passes any seen) and every merge through shipping's
`favoritesLayout.mergeFromSync()` (which already raises the clock past both
sides when the result isn't the remote's, and adopts the remote's stamp when
it is). The shim never writes a clock.

A test proves it with three runners against the local Worker: a fork on the
new bundle, a stand-in for shipping Blanc, and a v1.46.0 runner that only
keeps the value whole. After edits on each side they must end on one value
and one clock, and further passes must upload nothing.

### Crash safety

Chromium saves bookmarks a moment after a change, so a crash can leave an
order applied in memory but not on disk. If the shim had already recorded the
new order as agreed, the next launch would see the old order, take it for a
person's reorder, and publish it over the newer one.

So the shim remembers, for each folder, the last few orders it had since the
browser started, and which run of the browser that was. The fork says when it
has applied an answer. In a later run, a folder back at one of those earlier
orders lost its save, and the agreed order is applied again; anything else is
a person's change. A folder that is missing in a later run, and was first
seen in the run before, was never saved, so its absence is not a deletion.
This is the same idea the desktop already uses for favorites (`incoming` in
its state).

### Limits

- The layout is capped at 128 KB by shipping, which empties the oldest order
  lists first when it is over. A folder whose list was emptied counts as one
  nobody ordered, so a fork leaves it as it is.
- At most 20,000 children per order list, shipping's limit.
- A path is at most 100 characters. A folder whose path is longer is already
  left out of Sync, and stays out.

### What an older fork build does

A fork build from before this work (any beta or Android release out today)
keeps carrying the value whole under its clock and publishing it again as it
came. It doesn't apply it and never edits it. Confirmed by the test run
above: no value lost, no restore, no upload loop. On such a build:

- orders and empty folders from other devices don't show (as today);
- an order chosen there stays there (as today);
- a folder emptied there stays in Chromium on that device while other devices
  drop it, since they see no favorite in it (as today).

Shipping Blanc older than 1.50.0 drops the value on upload. Newer shipping
builds put it back at most once every 10 minutes; a fork on the new bundle
does the same, because it is the same code.

### Calls I made (say so if any is wrong)

- **Android's page doesn't show the order.** (Corrected in the Android step:
  this said it would show the folders in their order, then the favorites in
  theirs.) The page sorts what it lists. Chromium's bookmark model holds the
  synced order, so nothing done on the phone disturbs it. The owner then
  added it as a sort, **Your order** (December 25, 2026).
- **The shared plan lives in the runner**, not in each fork.
- **Shipping's manager switch stays off** in the bundle.
- **Renames and moves are in scope** (goal 3), using Chromium's node ids.

## Order of work

1. **Shared: the tag move.** `tracker.json`, the rebuilt bundle and hash, the
   Android `saveFavorite` change, the known-settings cleanup, and tests: the
   Blanc-not-Player pin, the two `saveFavorite` cases, an updated-in-place
   runner (v1.46.0 stores opened by the new bundle), and the three-runner clock
   test. No behavior change for a person yet. Android's Robolectric suite and
   emulator Sync checks and the desktop's Sync checks run before it lands.
2. **Shared: the shim and the native applier**, with the rules above tested in
   Node against shipping's own modules, and the applier compiled for both
   lanes.
3. **Desktop:** the pass step, the observer, a real-build check on a Mac
   Studio prototype (two profiles syncing an order, an empty folder, a rename,
   and a crash between apply and save).
4. **Android:** the pass step, Robolectric tests, emulator checks against a
   desktop peer.

Where each step lands is question 4. `chromium/blanc/` edits carry
`refresh-source-map.py` in the same commit, shim edits carry a rebuilt
bundle, and no commit names a model.

Release effects: the next Mac beta's `desktop-sync` gate comes due (the
runner and `browser/sync/**` change). Windows and Linux build the same code
and get it from their next night.

## Left to the builder

- The exact JSON between a fork and `favorites.mirror`, and the store's name.
- How the desktop fits the step into its state file and its
  verify-before-commit habit.
- Whether Android's applier runs through the existing `favoritesApply` bridge
  call or a new one. (Two new ones: `foldersDescribe` and `foldersApply`.)
- Test names and where the three-runner test lives.

## Known limits

- **Dragged back just before a crash.** If a person drags a folder back to an
  order it had earlier in the same run and Blanc ends before the next pass,
  the next run can't tell that from a lost save, and applies the agreed order.
- **Switching Sync accounts.** Shipping keeps the profile's layout when a
  person turns Sync off and joins another account, and merges it there, as it
  does with Favorites. The forks inherit that. What the mirror agreed under
  the old account is dropped.
- **An older fork and two edits in the same millisecond.** Two devices that
  stamp the whole value at the same clock with different ties could trade
  uploads through a fork from before this change, until either changes the
  layout again or that fork updates. Shipping has this today; it was read in
  the code, not reproduced.
- **Android's other top folders.** Android sends favorites from the bookmarks
  bar by their folder's name alone, while the mirror covers Mobile bookmarks.
  Settled in the Android step: nothing is described from the other two, so a
  favorite there keeps its place in an order chosen elsewhere, keeps its
  folder's name in use, and has no place of its own to publish.

## Questions for the owner (answered December 24, 2026: the recommended answer to each)

**1. Which tag does the runner move to?**
- **v1.56.1 (recommended).** What every updated desktop runs; all 52 fork Sync
  tests pass on it. Brings one Android change (how a new favorite's folder is
  passed) and a pin that the runner reads itself as Blanc, not Player.
- v1.50.0. The first tag with the layout. A smaller step, the same Android
  change, no Player switch to pin; it leaves out six weeks of Favorites fixes
  and would have to move again later.

**2. The first time a fork sees a folder nobody ordered on another device,
what happens to its order?**
- **Leave it alone on each device until someone reorders it (recommended).**
  Nothing is reshuffled and nothing incidental is published. The cost: until
  someone drags something in that folder, it can read in a different order on
  a fork (the order things were added) and on shipping Blanc (folders A to Z,
  favorites newest first), as it does today.
- Publish the fork's order. Every device then matches the fork at once, but
  the order favorites happened to arrive in replaces shipping's default
  everywhere, for every folder, and a second fork device does the same with
  its own order.
- Rearrange the fork to shipping's default. Every device matches at once, but
  anyone who arranged bookmarks by hand in Blanc Beta, or imported them
  arranged from Chrome, loses that arrangement.

**3. A favorite is saved on a fork into a folder that has a chosen order.
Where does it go?**
- **It stays at the end, where the fork put it, and that is published
  (recommended).** What the person sees doesn't move, and other devices show
  it at the end too. A favorite saved on shipping Blanc into the same folder
  still shows first there, and then first on the forks, so where it lands
  depends on where it was saved. A little more to build: the fork has to tell
  the shim which favorites it saved itself and which arrived through Sync.
- It follows shipping's rule and shows first. Every device agrees without the
  fork publishing anything, but on the fork the new favorite jumps from the
  end of the folder to the top a few seconds after it was saved, and only in
  folders that have an order.

**4. Where does the shared part land first?**
- **A pull request to `main` that you merge, then `main` is merged into
  `chromium/next` (recommended).** The bundle is Android's runner too, so it
  reaches Android's branch as a reviewed change with Android's checks on it,
  not as a side effect of a Mac beta's tag merge. The desktop step then goes
  to `chromium/next`, and the Android step is its own pull request to `main`.
- `chromium/next` first. The desktop can start sooner and the next Mac beta
  can carry it, but Android's runner changes on `main` only when that beta's
  tag is merged there, and the Android checks would have to be run against
  `chromium/next` by hand before that merge.
