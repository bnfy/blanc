# What moves from Blanc 1.x to Blanc 2.0

December 18, 2026. The owner: "When we move users from Blanc 1.0 on Electron to
2.0 on Chromium we need to make sure all their content from their profiles
automatically move over", and then "Close all gaps". That reverses two decisions
of November 16: website sign-ins (O3) and the downloads list (P2) move too. This
is a requirement for 2.0 (readiness gate G5).

**State: works in a Mac test build, with invented data.** On December 18 the
import checks passed, 40 of 40 in six files, on BlancPrototype
`macos-89c31c838b2efe0f` (Chromium 161.0.8219.4, Mac Studio; results in
`evidence/foundation/profile-import-all-20261218` there). The Windows
and Linux (x64) test apps build with it, but it has not run on Windows or Linux,
in a release build, or on a real person's data.

## Moves, for every profile

Favorites with their folders, order and empty folders; history with site icons;
Start Page pins; archived tabs; Spaces; the names given to tabs, pinned tabs'
home addresses and the mark on tabs a restricted page opened; site permissions (camera, microphone,
location, notifications); zoom set for a site; Reader's colors, typeface and
size; the downloads list (the files stay where they are); open windows with
their groups, pins and splits (up to 10); words added to the spelling dictionary
(Windows and Linux; macOS keeps its own).

**Website sign-ins and sites' data:** cookies that outlive a restart, Local
Storage, IndexedDB, service workers and their caches, and sites' private files.
Mahjong's games and records, shortcuts hidden from the Start Page and the folders
left open on the Favorites page move with them, to their 2.0 address.

## Moves, for Personal

Every setting 2.0 has, secure DNS and call IP protection included, link rules,
mouse gestures and device names; the Start Page's layout, widgets, clock and
wallpaper; the week's blocked count; the install ID; the Patron license; and Sync
with its key, on the Mac, Windows and Linux.

1.x's settings belonged to the whole computer. 2.0 keeps most of them per
profile, and a named profile starts on 2.0's defaults (owner, November 16). Worth
asking again: someone with several profiles will find their choices in Personal
only.

## How sign-ins move

1.x seals cookies with a key the system keeps: the Keychain on the Mac, the
Windows account, or the Linux keyring. 2.0 reads that key, opens a copy of the
cookie database and gives each cookie to Chromium. Sites' storage is copied as
files, which Chromium can only take up before it opens a profile:

- A named profile is created with its storage already in place.
- Personal is already open, so **Blanc restarts once, by itself, during the first
  launch** and then opens the saved windows, signed in.
- Personal in use (it has a cookie of its own) keeps its storage and sign-ins, and
  gets cookies only for sites it has none for. No restart. On a first launch this
  doesn't happen; it is for people who import into Blanc Beta by hand.
- If the key can't be read, everything else still moves, Settings says sign-ins
  couldn't be copied, and Try again brings only them. An import cut short there
  finishes at the next launch.

Chromium 161 keeps a new profile's Local Storage in an SQLite file
(`LocalStorage`), where 1.x has a LevelDB folder (`Local Storage`). In one of its
modes the new file hides the old folder, so the import removes that file before
the folder goes in. If a later Chromium reads only SQLite files, 1.x's data would
go unseen; `native-profile-import-sign-ins.mjs` fails then.

1.x's folder is only read, so going back to 1.x finds everything as it was.

## Passkeys saved in Blanc (Mac)

A passkey made with Touch ID in 1.x is in the Keychain under 1.x's own group, with
its details sealed by a secret in the profile. The release channel now uses that
same group (`TEAM.me.bnfy.bowser`), and the secret moves with the profile. Only an
owner-signed release build and a real finger can show that it works. **If it
doesn't, people must be told before they update.**

## Doesn't move

| What | Why |
| --- | --- |
| Dark websites and its exceptions | 2.0 has no such mode (owner, November 2) |
| The 1Password setting | 2.0 uses 1Password's own extension (owner, November 2) |
| uBlock Origin's choice and its data | Waits on decision X1 |
| Following a Space's color on the Start Page | 2.0 can't do it yet |
| Site icons on the closed Island (off) | 2.0 always shows them (owner, December 11) |
| Reader's monospace typeface and text width | Chromium's Reading Mode has neither |
| Sign-ins that end when the browser quits | 1.x forgets them at quit too |

The Patron license arrives, but 2.0 has nowhere to enter or check one yet. The
home page arrives as 2.0's home page, and a new tab still opens the Start Page.

## The check for new gaps

`chromium/tools/profile-import-gaps.test.mjs` reads the Electron app's source and
fails on any stored file or setting without a decision in
`chromium/profile-import-stores.json` or `chromium/settings-keys.json`. It found
nothing undecided at v1.56.1. The fork suite runs it, and `main`'s CI doesn't, so
a new 1.x setting is caught when `main` is next merged here.

On December 19 it was shown to miss fields inside a store it counts as decided:
tabs' given names and restricted marks were left behind, and a moved Space lost
its pinned tabs' home addresses about a second later, to the Shared Spaces pass.
All three are fixed and checked on the Mac (`macos-b68e9110a59a4c63`), in
`native-profile-import.mjs`.

## Still to prove

1. The import checks on Windows and Linux. The checks
   don't cover downloads, zoom, link rules or gestures on screen, only their
   counts and stored values. The test restarts the browser itself, so the automatic
   restart on a first launch has not been seen either.
2. A first launch on a release build, restart included, then the update to the
   next build.
3. Real installs of 1.x on Windows and Linux; the import has never run on one.
4. Passkeys, on an owner-signed release build.
5. The owner's own profile, after a backup.
