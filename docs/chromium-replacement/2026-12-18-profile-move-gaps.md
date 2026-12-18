# What moves from Blanc 1.x to Blanc 2.0

December 18, 2026. The owner: "When we move users from Blanc 1.0 on Electron to
2.0 on Chromium we need to make sure all their content from their profiles
automatically move over", and then "Close all gaps". That reverses two decisions
of November 16: website sign-ins (O3) and the downloads list (P2) move too. This
is a requirement for 2.0 (readiness gate G5).

**State: written, not proven.** The plan and its rules are tested, and the C++
compiles against Chromium 161 with the Mac's flags. Nothing here has been linked
into an app or run. "Moves" below means "is written to move".

## Moves, for every profile

Favorites with their folders, order and empty folders; history with site icons;
Start Page pins; archived tabs; Spaces; site permissions (camera, microphone,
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

## Still to prove

1. A build: the GN dependencies, and the Windows and Linux branches, have only
   been read. Then the import checks, with the new
   `chromium/tests/native-profile-import-sign-ins.mjs`.
2. A first launch on a release build, restart included, then the update to the
   next build.
3. Real installs of 1.x on Windows and Linux; the import has never run on one.
4. Passkeys, on an owner-signed release build.
5. The owner's own profile, after a backup.
