# The protected-video notice hands off to Blanc Player

Design approved by the owner on November 30, 2026. Plan:
`docs/superpowers/plans/2026-11-30-protected-video-player-handoff.md`.

**Amended December 13, 2026.** The one-click install design in
`docs/superpowers/specs/2026-12-13-player-one-click-install-design.md`
replaces decision 1, the missing-Player buttons in decision 3 and the
non-goal about installing Player inside Blanc. Once enabled, the notice
offers **Install Blanc Player** on supported computers and **Get Blanc
Player** elsewhere. A page asking for protected video never starts an
install. The person must click Install or Try again. Each tab that requested
the install can hand off its current page only if it still shows the same
site. The tab stays open and the choice does not create an Always rule.
The private-tab rule below still applies. The public switch remains off.

**Amended November 30, 2026 (owner, Blanc Player reduced-role spec,
decision 8):** in a private tab the notice hands nothing to Player. It says
"Protected video doesn't play in private tabs." and offers only **Not now**,
whether or not Player is installed (no **Open in Blanc Player**, no **Get
Blanc Player**), because Player has no private mode. See
`docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md` on
`main`. Beta builds still showing the released-Blanc notice are unchanged.

## Why

Blanc 2.0 is the Chromium fork that replaces Electron Blanc in place. It ships
without protected video (owner decision D3, November 29, 2026). Netflix,
Spotify and similar sites need Widevine, which only the castLabs build of
Electron has. That Electron build lives on as **Blanc Player**, a small
companion app with its own identity
(`docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md`).
Blanc 2.0 has to tell a person when a page can't play, and get the page to
Player in one click. This is the X2 step of G1 in
`docs/chromium-replacement/2026-11-28-stable-readiness-plan.md`: the target
is December 19, and the owner checks it on live sites by December 22.

What exists today (patch 0091, November 16, 2026):
- When a page asks for protected playback, Blanc Beta shows a card under the
  Island: "Blanc Beta can't play this video yet".
- On the Mac, **Open in released Blanc** hands the page to Electron Blanc
  (`me.bnfy.bowser`).
- Windows and Linux have no handoff.

Once Blanc 2.0 *is* `me.bnfy.bowser`, that handoff would open the page in
2.0 itself. So 2.0 must hand off to Player instead.

## Decisions (owner, November 30, 2026)

1. **Player not installed:** the notice offers **Get Blanc Player**, which
   opens a Player page on blanc.day in a new tab. Blanc never downloads or
   runs an installer.
2. **Later visits:** the notice shows on each visit. It also offers a third
   choice, **Always for netflix.com**; after that, the site goes straight to
   Player with no notice. Settings can undo it.
3. **Wording** (English; the "Always" button names the page's site):
   - Title: **Blanc can't play this video**
   - Body: **Protected video plays in Blanc Player, a small companion app.**
   - Buttons with Player installed: **Not now**, **Always for netflix.com**,
     **Open in Blanc Player**.
   - Buttons without Player: **Not now**, **Get Blanc Player**.
4. **Shared sites:** **Always** isn't offered on big sites that host much
   more than video (Prime Video on amazon.com, movies on play.google.com and
   tv.apple.com, films on YouTube), so a rule can never send a site's
   shopping or search to Player. There the notice offers only **Not now**
   and **Open in Blanc Player**.

## Goals

- On Mac, Windows and Linux, a page that asks for protected playback in
  Blanc 2.0 shows the notice, and one click opens the page in Player.
- A person can make a site always open in Player, and can see and remove
  those sites in Settings.
- Nothing leaves Blanc without a click, except sites the person chose
  **Always** for.

## Non-goals

- Downloading or installing Player from inside Blanc.
- The `blanc.day/player` page itself. It goes live with Player's first public
  release, because nothing public is said about Player before a release
  backs it. Until then the link leads nowhere. That's acceptable: before
  then, the only builds with this notice that reach anyone are betas, and
  they keep their current notice (see below).
- Player's reduced role, and the copy explaining it (G1, January 9).
- Detecting which key system a page asks for. The signal stays Blink's use
  counter for `requestMediaKeySystemAccess`, so, as today, a page asking only
  for Clear Key gets the notice too.
  (Since December 26, 2026 the same frame must also have a video or audio element
  in its page that doesn't work, except in a dedicated video service's frame: bot
  checks and ordinary players ask too. A player kept out of the page, like
  SoundCloud's, gets the notice when it asks again after a click. Where only sound
  was blocked the notice says "Blanc can't play this song" and "Protected music
  plays in Blanc Player, a small companion app.")

## Anti-goals: this fails if

- a page goes to Player without the person's click or an **Always** rule they
  made;
- a private tab's page goes to Player automatically, or an **Always** rule is
  made from a private tab;
- Blanc 2.0 hands a page to itself (`me.bnfy.bowser`), or to anything but
  Player;
- an **Always** site becomes unreachable in Blanc when Player is missing.

## Approaches considered

- **Chosen: a separate per-profile list of Always sites**, read by a
  navigation throttle in the fork, with its own list in Settings → Privacy.
- *Reuse the fork's link routing* (patch 0066, pref `blanc.links.routes`).
  Rejected for two reasons:
  - those rules apply only to links from other apps and opted-in new tabs,
    not to typed addresses or Favorites;
  - their Settings editor mirrors Electron Blanc's, so a Player destination
    would change Electron Blanc too.
- *Register Player as a handler for web addresses.* Rejected: by its identity
  spec Player claims none, and the OS would then offer it as a browser.

## Design

### Which notice a build shows

The build channel decides (`BLANC_RELEASE_CHANNEL` and `BLANC_BETA_CHANNEL`
in `chromium/blanc/BUILD.gn`):

- **Release builds (Blanc 2.0) and prototype builds** show the Player notice
  above. Prototype builds behave like release so the suite covers 2.0's path.
- **Beta builds** get the whole Player path whenever Player is installed:
  the Player notice, **Always**, the throttle. When Player isn't installed,
  they keep today's beta notice and its handoff to Electron Blanc, unchanged,
  and their Always sites load in Blanc (the rules are kept). That lasts
  until Player's first public release. From then on, betas use the Player
  notice entirely; the switch is one line (`kBlancPlayerPublic`), flipped in
  the beta built after Player is published.
- **Settings** lists Always sites whenever there are any, on every channel.

The test hooks can set which channel's notice shows, so the suite runs both
paths on a prototype build.

### Finding and opening Player

Each platform answers two questions: is Player installed, and how to open an
address in it.

- Only `http` and `https` addresses are ever handed off.
- Test launches never start another app. They record what would have been
  handed off, and the hooks set whether Player counts as installed (as
  `TestElectronBlancInstalled` does today).

Per platform:

- **Mac:**
  - *Installed:* LaunchServices finds an app for the bundle ID
    `me.bnfy.blanc.player`.
  - *Opening:* `NSWorkspace` opens the address with that app, as
    `OpenInElectronBlanc` does.
  - *First task:* Player declares no `CFBundleURLTypes`. Its `open-url` and
    `second-instance` handlers already accept `http(s)` addresses (builder
    check, November 30), but whether LaunchServices delivers an address to
    an app that doesn't claim the scheme is proved on a real Player
    candidate first. If it doesn't, the fallback is launching Player with the
    address as an argument, which its single-instance handler forwards.
  - *Not counted as installed:* a copy in the Trash, or on a read-only
    volume such as a mounted disk image. LaunchServices keeps those
    registered under the bundle ID, so the first registered copy that is
    neither wins, and none means not installed.
- **Windows:**
  - *Installed:* the uninstall entry Player's per-user installer writes under
    `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\`. It's matched
    by Player's install GUID, which electron-builder fixes from the app ID
    `me.bnfy.blanc.player`, and checked by its `DisplayName` starting with
    "Blanc Player". The executable `InstallLocation\Blanc Player.exe` must
    exist.
  - *Opening:* run `"Blanc Player.exe" -- <address>`. The `--` is required,
    because Electron refuses a URL argument without it.
- **Linux:**
  - An AppImage has no install record. Player counts as installed when there
    is a desktop entry with `StartupWMClass=blanc-player`. Blanc looks in
    `$XDG_DATA_HOME/applications` and in the `applications` folder of each
    `$XDG_DATA_DIRS` entry, which is where AppImage integrators such as Gear
    Lever and AppImageLauncher write.
  - *Opening:* run that entry's `Exec`, with the address in place of its
    `%U` or `%u`, or added at the end if it has neither.
  - The entry counts only when the program its `Exec` names exists and is
    executable; an AppImage that was moved or deleted leaves its entry
    behind.

If a handoff still fails (the launch reports an error), Blanc loads the
address in a tab, in a new one if the original closed, and the notice
shows. A site is never left unreachable.
  - *Limit, recorded:* a Player AppImage that was never integrated isn't
    found, so the notice offers **Get Blanc Player**. The Player page will
    explain how to integrate it.

### The notice

It is unchanged from patch 0091 except its words and buttons:
- a card under the Island for the current tab's page, which never takes
  focus;
- an open Island panel, sheet or permission prompt takes its place;
- a new page load clears it.

Its buttons:

- **Not now** hides it for that site until Blanc quits (as today).
- **Open in Blanc Player** hands the page off and hides the notice for that
  site until Blanc quits. The tab stays as it is.
- **Always for *site*** does the same and adds the site to the Always list.
  It isn't shown in a private tab, when Player isn't installed, or on a
  shared site (below).
- **Get Blanc Player** opens `https://blanc.day/player` in a new tab and
  hides the notice for that site until Blanc quits.

Details:

- *Site* is the page's registrable domain: `netflix.com` for
  `www.netflix.com`. A host with no registrable domain (an IP address,
  `localhost`) is shown and stored whole.
- Three buttons may not fit the beta card's 380 px width. The card may widen
  to 440 px, and the buttons go to a second row before any label is cut. The
  site name is never shortened with an ellipsis.
- Whether Player is installed is checked each time the notice is about to
  show, so installing Player while Blanc runs takes effect at the next
  notice.

### Always sites

- **Storage:** per profile, in the pref `blanc.protected_media.player_sites`.
  It's a list of at most 100 registrable domains (lowercase,
  ASCII/punycode), not synced. Invalid entries are dropped on read.
- **Matching:** a main-frame navigation matches when its host's registrable
  domain equals an entry, so `www.netflix.com` and `netflix.com` both match
  `netflix.com`.
- **Shared sites:** a short built-in list, pinned by a test, of registrable
  domains that never get **Always**: every `amazon.*` and `google.*`
  domain (any public suffix, such as `amazon.co.uk`), `youtube.com`,
  `apple.com`, `microsoft.com` and `facebook.com`. The pref never stores
  them; one already stored is dropped on read. Video-only domains such as
  `primevideo.com` are not on it.
- **Which navigations it applies to:** only ones the person started: a typed
  address, a link they clicked, a Favorite, a link from another app. Not a
  session restore at launch, a reload (including a quiet tab waking), Back or
  Forward, or tabs opened by a Space or from synced tabs. Those load in Blanc,
  and the notice shows. So no tab ever closes, and Player never launches, on
  its own.
- **What happens on a match:**
  - A navigation throttle runs on those main-frame `http`/`https`
    navigations in ordinary (not off-the-record) tabs, and checks the start
    of each navigation and every redirect.
  - On a match with Player installed, it cancels the navigation and hands the
    address to Player (for a redirect, the redirect's target).
  - If the tab had no committed page (a new tab opened for the link), the tab
    closes. Otherwise it stays on its current page.
- **When it doesn't apply:**
  - in private tabs: the page loads and the notice shows, without **Always**;
  - when Player isn't installed: the page loads in Blanc and the notice shows
    with **Get Blanc Player**;
  - on Blanc's own pages.
- **Settings → Privacy:** a list titled **Sites that open in Blanc Player**,
  shown only when it has entries, each with **Remove**. It's built the way
  patch 0022's Blanc lists are (`blanc_settings_proxy.ts`).

### Strings

- New keys go in `chromium/blanc/fork-strings.json` under
  `protectedMedia.player.*`, in all six languages (en, de, es, fr, it,
  pt-BR): `title`, `body`, `open`, `always` (with a `{site}` placeholder),
  `get`, and the Settings list's title and **Remove**.
- As with the beta notice, the translations are written here and not
  reviewed by native speakers.
- The beta notice's existing keys stay for beta builds.

## Tests and evidence

`chromium/tests/native-protected-media.mjs` runs on a prototype build: on the
Mac Studio, and on the Windows and Linux candidates in their workflows. It
checks:

- **The release path:**
  - the Player wording and its three buttons;
  - **Open** records a handoff of the page's address and hides the notice;
  - **Always** records a handoff and adds the registrable domain;
  - a later navigation to the `www.` host of that site is cancelled and
    recorded;
  - a new tab opened for that site closes, and an existing tab stays on its
    page.
- **Player absent:**
  - the notice shows two buttons;
  - **Get Blanc Player** opens `https://blanc.day/player`;
  - an Always site loads in Blanc, with the notice.
- **A private tab:** no **Always** button, and an Always site loads with the
  notice instead of being handed off.
- **A shared site** (a test host treated as shared through a hook): no
  **Always** button.
- **Not started by the person:** a reload and Back to an Always site load in
  Blanc with the notice; nothing is handed off and no tab closes.
- **A failed handoff** (a hook makes the launch fail): the address loads in
  Blanc with the notice.
- **Settings:** it lists the site, and **Remove** takes it out.
- **The beta path** (set by a hook): today's eight checks, unchanged.

Also:

- **Unit tests** (`node --test chromium/tools/*.test.mjs …`): the new strings
  carry all six languages, and the `{site}` placeholder in each.
- **The real handoff, by hand, once per platform:** install a signed Player
  candidate (on Linux, integrated with Gear Lever), open a protected page in
  the fork candidate, and check that **Open in Blanc Player** opens it in
  Player.
- **The owner's live-site check** (G1, December 22): Netflix and Spotify,
  with the real Player.
- **The `no-drm-handoff` gate:** its carried evidence is due again, because
  the notice's code changes.

## Calls made in review (Claude, November 30, 2026)

A fresh reviewer read this design as a builder. The owner answered the
shared-sites question (decision 4). Claude settled three others, recorded
above:

- **Navigations nobody clicked** (restore, reload, Back/Forward, Spaces,
  synced tabs) load in Blanc with the notice, so the throttle never closes a
  tab or launches Player on its own.
- **A Player that looks installed but can't open:** copies in the Trash or on
  a disk image don't count, a Linux entry counts only when its program
  exists, and a failed launch loads the page in Blanc.
- **Betas** get the whole Player path whenever Player is installed, and fall
  back to their current notice when it isn't.

## Left to the builder

- Where the platform helpers live: next to `app_menus_mac.mm`'s Electron
  helpers on the Mac, and new files for Windows and Linux.
- How the throttle closes a new tab (posting the close after cancelling).
- The exact GUID derivation. Read it from an installed Player candidate or
  from electron-builder's code, and pin it with a test.
