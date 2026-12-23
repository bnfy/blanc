# Blanc Player's reduced role: a video window, not a second Blanc

## December 23, 2026 amendment: a dark Island with round ends, and no first-visit line

The owner watched Netflix in Player 1.0.0 with the Mac in light mode: "I don't
like how the island stays so noticeable", then "make the island always in dark
mode and let's totally round the ends". For the Island only, these replace two
points of the December 22 amendment below:

- **The Island is always dark**, whatever the system appearance, in Blanc's own
  dark-mode colors. The line that can appear under it matches. Player's
  recent-sites window and Settings still follow the system.
- **Its ends are fully round** instead of Blanc Beta's iPhone-style corners. Its
  height and its button, address and site icon sizes are still the beta's.
- **No first-visit line** (owner: "do we need this notice at all?"). A site
  opens with nothing under the Island. The short lines for a finished download
  and a ready update stay. This replaces "The first-visit line" below.

## December 22, 2026 amendment: no branding of its own, and no Blanc button

The owner stopped Player's first release to change its look, tried a new icon
and color scheme, then decided: "I don't want any special branding for the
Player." These replace decision 5, parts of decisions 1, 3 and 4, and the
contents, material and Blanc button of "The Island" below:

- **Player's icon is Blanc's own Sunrise** on every platform. The two apps are
  told apart by name (the owner's choice over a separate mark or a play badge).
- **Player looks like Blanc**, light or dark with the system: Blanc's Island
  colors, and the warm palette of Blanc's Settings for the recent-sites window
  and Player's Settings. The Island shows no app name and no mark.
- **The Island's geometry is Blanc Beta's**, not Electron Blanc's (owner): the
  closed size, 19.5px iPhone-style corners, button, address and site icon sizes
  of 2.0.0-beta.28. `test/unit/player-island-look.test.js` compares them with
  the fork's own stylesheet.
- **The Island has no Blanc button** (owner: "we don't need this"). It ends at
  the site. Blanc is still one click away through **Open Blanc** in the
  recent-sites window, and links to other sites still open in Blanc.

Design approved by the owner on November 30, 2026. Decisions in the Decisions
section are the owner's, from a brainstorm with mockups on the same day; every
other choice is marked as Claude's call, and the owner approved those with the
document. No implementation plan yet.

## Why

Blanc 2.0, the Chromium fork, replaces Electron Blanc in place and ships
without protected video (owner decision D3, November 29, 2026). Protected
video (Netflix, Spotify, and other Widevine sites) plays in **Blanc Player**,
the Electron build under its own identity
(`docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md`, merged
in bnfy/blanc#1816). Blanc 2.0 sends pages to Player through its notice:
**Open in Blanc Player**, or **Always for *site***
(`docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md`
on `chromium/next`).

Today Player shows the whole Blanc interface: the Island with its address
field, tab dots, groups, Spaces, profiles, the Start Page and its widgets,
Favorites, History, Mahjong, slash commands, the ⌘L panel, and every Settings
section. The flavor value (`src/main/flavor.js`) only switches things off
behind the scenes: Sync, telemetry, Bananify services, What's New, browser
registration, the icon catalog, passkeys, tab handoff and the Bowser data copy.

The owner asked on November 30, 2026: "Should the Blanc Player get a simplified
Island design so it doesn't confuse people?" People must never mistake Player
for a second Blanc, start browsing in it, or wonder which app holds their
tabs, Favorites and Spaces.

This is G1's step "The Electron build's reduced role as that companion … and
what Blanc 2.0 tells them about it" in
`docs/chromium-replacement/2026-11-28-stable-readiness-plan.md` on
`chromium/next` (target January 9, 2027; the owner approves the copy).

## Decisions (owner, November 30, 2026)

1. **A video window, not a browser.** Player shows only the sites Blanc hands
   it. Its Island has Back, Forward, Reload, the site, and a **Blanc** button;
   no address field. A link to another site opens in Blanc. Chosen over "a
   small browser" (address field, tabs, History and Favorites kept) and "full
   Blanc, labeled".
2. **A window per site.** No tabs. Each site gets its own window; handing
   Player a site that's already open loads it in that window and brings it
   forward. Chosen over one window with tabs, and one window showing one page.
3. **The Blanc button brings Blanc forward.** It switches to Blanc (opening it
   if needed) and leaves the page playing in Player. It never hands the page
   back: Blanc 2.0 sends **Always** sites straight back to Player, so a
   handback would bounce. Chosen over handing the page back, and over both.
4. **Opened directly, Player lists its recent sites.** From the Dock, Start
   menu or Spotlight, Player opens a small window: the Picture Reel, one line
   saying what Player is, the sites it has played, and **Open Blanc**. Chosen
   over an explainer alone, and over switching straight to Blanc.
5. **The Picture Reel Island.** Blanc's Island shape and behavior in the
   icon's warm black and gold, with "Blanc Player" written out (mockup B).
   Chosen over Blanc's neutral Island with the reel (A) and a plain title bar
   (C).
6. **No shield chip.** Blanc Blocker stays on quietly. Turning it off for a
   site moves to the menu (**Allow Ads on *site***) and Settings. Chosen over
   no blocking in Player.
7. **The first-visit line and the recent-sites window, as drawn** (mockups
   below). The rest of this design, the Settings, menus, look, downloads and
   what's removed, was played back to the owner, who answered "Nothing's
   missing, write the spec."
8. **No handoff from private tabs.** In a private tab, Blanc 2.0's notice
   offers only **Not now**, so nothing from private browsing reaches Player,
   which has no private mode. Chosen over keeping the button with a warning
   that Player isn't private, and over a private Player window (a new handoff
   protocol in both apps). This amends the approved handoff design (below).

![The approved mockups: the Picture Reel Island with the first-visit line, and
the recent-sites window](2026-11-30-blanc-player-reduced-role-mockups.jpg)

The mockups' page, favicons and site names are stand-ins.

## Goals

- Anyone who sees a Player window knows at a glance it is Blanc Player, not
  Blanc, and that their tabs, Favorites and Spaces are in Blanc.
- Player can't be used to browse: no address field, no new tab, no search, no
  page Player wasn't sent to except a site's own redirects and pop-ups.
- Protected video plays exactly as in Electron Blanc today, signed in, with
  1Password fill, full screen and Picture-in-Picture.
- Every Blanc feature Player doesn't keep is unreachable in Player by any
  path (menu, shortcut, command, internal message, internal address), not only
  hidden.
- Security fixes still land in Blanc and Player together from one source.

## Non-goals

- Changes to Blanc 2.0, except one: decision 8. Its notice, **Always** list
  and Settings list are otherwise settled in the handoff design, and this
  design relies only on Blanc accepting being brought forward.
- The `blanc.day/player` page's copy. It is written and approved with Player's
  first public release; this design lists only what it must say (below).
- Electron Blanc as Blanc (Intel Macs, and everyone until the cutover). Every
  change here applies only to the Player flavor; Blanc keeps every feature.
- Player's identity, packaging, updates and release gates (the identity spec).

## Anti-goals: this fails if

- a Player window offers any way to type an address, search, or open a page
  other than by Blanc's handoff, the recent-sites list, or the site's own
  pages;
- a removed feature is merely hidden and still answers a shortcut, menu item,
  slash command or internal message in Player;
- Player sends a page to Blanc without a click, or a click on a link to
  another site stays in Player;
- a site's sign-in breaks because its redirect or pop-up went to another
  domain (Hulu signs in at `auth.hulu.com`, Prime Video at `amazon.com`);
- a page from a private tab reaches Player;
- Player keeps running with no window, or reopens yesterday's windows;
- any of this leaks into Electron Blanc.

## Constraints

- Same source as Electron Blanc (identity spec): the Player flavor switches
  things off; it never forks the code.
- Shipping Electron rules still hold: chrome documents load once per window,
  `blanc-chrome://` and `blanc://` documents carry their own CSP, every string
  lives in `copy/messages/` and every interface language is updated in the
  same PR (de, es, fr, it, pt-BR), `browser-api/contract.json` matches the
  preload, and design tokens stay guarded by `tokens:check`.
- Nothing about Player is public before a release backs it
  (`docs/marketing-claims.md`).

## Approaches considered

- **A Player mode of the existing app (chosen, Claude's call; the owner handed
  over the how).** Player windows are ordinary window runtimes with a Player
  flag, the way mini windows carry `runtime.mini`. The strip and overlay
  documents draw a Player variant, and one pure allowlist module decides which
  commands, menu items, overlay modes, internal pages and IPC channels exist in
  Player, refusing everything else. One source; security fixes reach both
  apps; the acceptance harness can drive Player.
- *A separate, slim Player main entry* reusing the lower modules (tab views,
  blocking, permissions, updater, 1Password). Cleanest surface, but it
  duplicates `main.js`'s window and tab lifecycle, which those modules depend
  on, and the two would drift.
- *Hiding Blanc's features with CSS only.* Rejected: shortcuts, menus, slash
  commands and IPC would still reach them, which the anti-goals forbid.

## The design

### What a site is

A **site** is a page's registrable domain (`netflix.com` for
`www.netflix.com`, `spotify.com` for `open.spotify.com`), the same meaning the
handoff design uses. A host with no registrable domain (an IP address,
`localhost`) is its own site. Only `http` and `https` pages are ever opened.

### Player windows

- **One window per site.** A handoff (an address arriving from Blanc through
  `open-url`, the command line or `second-instance`) for a site that has a
  window loads in that window and brings it forward; otherwise Player opens a
  new window for it. A handoff while a video plays in that site's window
  replaces the page, because the person asked for it in Blanc.
- **Size and place (Claude's call):** a new window is 1100 × 720 or 80% of the
  work area, whichever is smaller, centered on the display under the pointer.
  Player remembers each site's last window size and place in its own data
  folder and reuses it when that site opens again.
- **No tabs.** The window has one page. The Island has no tab dots.
- **Pop-ups (Claude's call):** windows the page opens itself (sign-in pop-ups,
  `window.open` with features, OAuth) open as plain Player pop-ups with their
  opener intact, as Blanc's pop-ups do today, whatever their domain.
- **Links to another site go to Blanc** (the exact rule is Claude's call,
  after the builder check). Electron reports no user activation on a
  navigation, so Player uses the signal Blanc already has: a trusted click or
  Enter on an `<a>`/`<area>` in the top-level page, reported by a main-frame
  preload with its exact address (`link-route-preload.js` does this today for
  link routing). Such a link goes to Blanc when all three hold:
  - the page it was clicked on is on the window's own site (so once a sign-in
    has moved to `accounts.google.com`, everything there stays in Player,
    "Forgot password" included);
  - its target's site differs from the window's;
  - its target isn't a sign-in host on a short pinned list (for example
    `accounts.google.com`, `appleid.apple.com`, `www.facebook.com`,
    `login.microsoftonline.com`, `login.live.com`, `www.amazon.com/ap/` paths),
    so "Continue with Google" anchors keep working. The list lives in the pure
    navigation module and is pinned by tests; adding to it is a reviewed
    change.

  Player cancels the navigation (or new-window request) and opens the address
  in Blanc (see Finding Blanc); the window stays on its page. Navigations a
  script starts without an anchor stay in Player, which is accepted: the
  person can't type an address, so this can't become browsing. If Blanc isn't
  installed, the address opens in the system's default browser.
- **Everything else stays in the window:** redirects, script navigations,
  form posts and sign-in hops, whatever their domain, so sign-in never breaks.
  The window keeps its site; the Island shows the page's current domain.
- **Same-site new windows (Claude's call):** a click that asks for a new tab
  on the window's own site loads in the same window, since Player has no tabs.
- **Quitting (Claude's call):** Player quits when its last window closes, on
  the Mac too, so it never sits idle in the Dock. It restores nothing on the
  next launch: no `session.json`, no reopened windows. Sign-ins, cookies and
  site data stay.
- **Single instance:** a second launch with an address is a handoff; without
  one, it brings forward the recent-sites window (opening it if needed).

### The Island (mockup B without the shield)

```
┌───────────────────────────────────────────────────────────────────┐
│ 🎞 Blanc Player │ ◀ ▶ ⟳  [favicon] netflix.com │ [☀ Blanc]          │
└───────────────────────────────────────────────────────────────────┘
```

- **Contents, in order:** the Picture Reel and "Blanc Player"; a divider;
  Back, Forward, Reload (Stop while loading); the page's favicon and domain; a
  divider; the **Blanc** button (the Sunrise mark and "Blanc").
- **Material:** the Picture Reel's warm black and gold (mockup B: a warm
  near-black face, a thin gold edge, cream text, the Blanc button on a gold
  tint). Exact values are new tokens in `tokens/tokens.json`, chosen by the
  builder from the icon's own colors and contrast-checked (text at least 4.5:1
  on the face). Player's chrome is always this dark material, whatever the
  system appearance; pages keep their own colors.
- **Behavior kept from Blanc's Island:** its size, position, proximity rise,
  the window controls on Windows and Linux, the drag areas, and full screen
  hiding it.
- **Removed:** the address field and everything the Island opens on click
  (the ⌘L panel, Quick Switcher, slash commands, tab dots, Spaces mark,
  shield chip, favorite, downloads, close-tab and private chip). Clicking the
  domain does nothing (Claude's call: no panel to open).
- **Blanc button:** brings Blanc forward (Finding Blanc). Its accessible name
  is "Switch to Blanc". It is hidden when Blanc isn't installed.
- **Auto-hide and Island size** aren't offered; the defaults apply (Claude's
  call: fewer settings, and full screen already gives the video the window).

### The first-visit line (approved as drawn)

The first time Player opens a page, a line shows under the Island, in the same
material, until the person presses **Got it**:

> **Blanc Player plays protected video for Blanc.** Your tabs, Favorites and
> Spaces stay in Blanc. [Got it]

It never takes focus, so the video keeps playing and keys reach the page. It
shows once per Player installation (a device-local flag in Player's data
folder). It is the only card Player shows under the Island, apart from the
update and download lines below.

### The recent-sites window (approved as drawn)

Shown when Player is opened directly with no address. Closing the last site
window doesn't show it; Player quits instead.

```
┌──────────────────────────────────────┐
│                 🎞                    │
│            Blanc Player              │
│  Plays protected video for Blanc.    │
│  Sites open here when Blanc sends    │
│  them.                               │
│                                      │
│  [N] Netflix      netflix.com     ✕  │
│  [S] Spotify   open.spotify.com   ✕  │
│                                      │
│                       [☀ Open Blanc] │
└──────────────────────────────────────┘
```

- **The list:** the sites Player has opened, newest first, at most 20, each
  with its favicon, a name (the page title's site name, else the domain), and
  the host it last opened. Clicking a row opens that site's window at the
  site's origin (`https://` + the host last used, path dropped; Claude's call:
  Player stores no page addresses). ✕ removes the row only; sign-ins stay
  until the site's data is cleared in Settings.
- **Stored** device-local in Player's data folder, never synced, written only
  by Player's main process.
- **Before any site:** the list is replaced by "Open a protected video in
  Blanc and it will play here."
- **Open Blanc** brings Blanc forward, and is hidden when Blanc isn't
  installed. Opening a site from the list closes this window.
- A small fixed window (420 wide), centered, not resizable, in the same warm
  dark material; reached from the Window menu as **Recent Sites** too.

### Settings

One short page in Player's material, opened from the app menu (**Settings…**,
⌘, on the Mac) in its own window (Claude's call: Player has no sheet to open
it over). Sections:

- **Sites:** the recent-sites list, and for each site **Clear Site Data**
  (signs out of it).
- **Blocking:** Blanc Blocker on or off, and the sites allowed to show ads,
  each with **Remove**. uBlock Origin isn't offered in Player.
- **Permissions:** remembered camera, microphone, notification and
  local-network choices, each removable.
- **1Password:** fill on or off and the account, where 1Password fill is
  available today.
- **Language:** the interface language, applied after a relaunch as in Blanc.
- **About:** version, **Check for Updates**, licenses and third-party notices.

Not in Player: Sync, Profiles, Patron, Spaces, Appearance (theme, app icon,
wallpaper, Start Page, Island size, auto-hide), search engines, link routing,
tab settings, Diagnostics and Help.

### Menus and keys

- **App menu (Mac) / File menu (Windows, Linux):** About Blanc Player, Check
  for Updates…, Settings…, Quit (Exit on Windows).
- **Edit:** as in Blanc.
- **View:** Reload, Find…, Actual Size, Zoom In, Zoom Out, Enter Full Screen,
  **Allow Ads on *site*** / **Block Ads on *site***, Fill Login from 1Password
  (where available).
- **Window:** Minimize, Zoom, Recent Sites, and the open windows.
- **Help:** "About Blanc Player" (for now the version and notices; a link to
  `blanc.day/player` once that page exists).
- **Removed:** the File menu's New Tab, New Window, New Private Window, New
  Mini Window, New Profile Window, Open Location; the History, Favorites,
  Profiles and Spaces menus; Developer tools stay only in unpackaged builds.
- **Keys kept:** ⌘W / Ctrl+W closes the window, ⌘Q quits, ⌘R reload,
  ⌘[ ⌘] Back and Forward, ⌘F Find, ⌘+ ⌘− ⌘0 zoom, full screen, ⌘, Settings,
  ⌥⌘P / Ctrl+Shift+P 1Password fill. Every other Blanc shortcut does nothing
  in Player (⌘T, ⌘N, ⌘L, ⌘⇧T, ⌘⇧N, ⌘1–9, Ctrl+Tab and the rest).
  `menu-accelerators.js`'s no-clash test covers Player's table too.

### Removed from Player

Unreachable by any path, enforced by the allowlist (below), not only hidden:

- tabs, groups, pinning, Split View, Glance, Quiet Tabs, Reopen Closed Tab,
  Tab Archive, private windows, mini windows, tab handoff;
- Spaces and Shared Spaces, profiles, link routing;
- the Start Page and its widgets, Mahjong, Favorites, History, the Downloads
  page, Reader, the shortcuts page, What's New;
- the ⌘L panel, Quick Switcher, slash commands, bangs and search;
- Dark websites, the capture chip and popover (the system's own camera and
  microphone indicators remain), the app-icon catalog, Patron;
- the default-browser offer and status, already off by flavor.

Kept: Blanc Blocker (quiet), permission prompts, 1Password fill, the
local-network prompt, the Windows quiet-passkey guard, page zoom, Find, full
screen, Picture-in-Picture, the context menu's page actions (Back, Reload,
Copy, Inspect in unpackaged builds; its link items follow the link rule above:
**Open Link in Blanc** replaces Open Link in New Tab), certificate warnings
and the updater.

### Downloads (Claude's call)

Rare on these sites. A download from a click saves to the Downloads folder (or
asks, by the same rules Blanc uses), with no Downloads page. A short line
under the Island, in the first-visit line's style, says "Saved to Downloads"
with **Show** for a few seconds.

### Updates (Claude's call)

The updater works as it does now. When an update is ready, the same kind of
line under the Island offers **Restart to Update**, and About shows it. No
What's New opens afterwards.

### Finding Blanc

The **Blanc** button, **Open Blanc**, and links to other sites all need
Blanc. "Blanc" is any of these, found per platform (Claude's call, after the
builder check):

- **Blanc** (`me.bnfy.bowser` on the Mac: Electron Blanc before the cutover,
  Blanc 2.0 after; Blanc's per-user installation on Windows; Blanc's desktop
  entry on Linux, where Electron Blanc's AppImage may have none);
- **Blanc Beta** (`me.bnfy.blanc.beta` on the Mac; its Chromium per-user
  installation on Windows; the `blanc-beta` package's desktop entry on Linux),
  because betas send pages to Player once Player is public
  (`kBlancPlayerPublic` in the handoff design).

Which one: the one that's running; if several are, the one whose window was
frontmost last (where the platform can tell), else Blanc before Blanc Beta;
if none is running, Blanc before Blanc Beta. Copies in the Trash or on a
read-only volume don't count, as in the handoff design.

**Platforms (Claude's call):** the reduced role ships on Mac, Windows and
Linux together, since it is one source and Player's first public release
waits for G1 on every platform; the identity spec and G1 decide when each
platform's Player is published. Bringing Blanc forward launches it with no
address if it isn't running. A link is opened with that app and the address;
Blanc 2.0's own **Always** rule may send it back to Player, which then opens it
in that site's window, which is correct and can't loop (the link's site
differs from the window's, so it opens a different window).

### The allowlist

One pure module (for example `src/main/player-surface.js`, no
`require('electron')`, unit-tested) lists what exists in Player: the IPC
channels the strip, overlay, Settings and recent-sites documents may call;
the internal pages Player may load; the menu item ids; the browser command
ids; and the overlay modes. Every `chrome:*`, `pages:*` and `tabs:*` handler,
`buildMenuForRuntime`, the browser-shortcut table, `showOverlay` and
`openInternalPage` ask it in the Player flavor and refuse anything not
listed, so a feature added to Blanc later is absent from Player until someone
adds it to the list. In the Blanc flavor it allows everything and changes
nothing.

### What Blanc 2.0 tells people

Settled in the handoff design: the notice ("Blanc can't play this video …
plays in Blanc Player, a small companion app."), **Always**, and the Settings
list of sites that open in Player.

**Amended here (decision 8):** in a private tab the notice offers only **Not
now**, whether or not Player is installed (no **Open in Blanc Player**, no
**Get Blanc Player**). Its body there reads "Protected video doesn't play in
private tabs." (a new string, `protectedMedia.player.privateBody`, in all six
languages). The handoff design's private-tab test changes accordingly: no
handoff button, and nothing recorded. The fork session building that design
makes this change on `chromium/next`; its spec gets a line pointing here. Player's own words are the first-visit
line and the recent-sites window above. The `blanc.day/player` page, written
with Player's first public release and approved by the owner then, must say
at least: what Player is (a small companion app that plays protected video for
Blanc), that tabs, Favorites and Spaces stay in Blanc, how to get and install
it on each platform (on Linux, how to integrate the AppImage so Blanc finds
it), that people sign in to their video sites once in Player, and that Player
has no Sync and sends no usage data.

## Tests and evidence

- **Unit:** the allowlist (Player refuses every channel, page, menu id,
  command and overlay mode not listed; Blanc allows all); the site rule
  (registrable domain, user-activated cross-site links go to Blanc, redirects
  and pop-ups don't); the recent-sites store (cap, order, no paths); Player's
  menu and shortcut tables (no clash, nothing removed is present); the new
  strings in all six languages.
- **Acceptance (Cucumber, Player flavor):** the harness needs a test-only way
  to launch the dev app as Player (an env value read by `flavor.js` only when
  `!app.isPackaged && BLANC_TEST === '1'`). Scenarios: a handoff opens a site
  window with the Player Island and the first-visit line; a second handoff for
  the same site reuses the window, another site opens a second; a clicked
  cross-site link goes to Blanc (recorded by a hook, never launched) and the
  window stays; a redirect to another domain stays; a pop-up opens; ⌘T, ⌘L,
  ⌘N and the removed menus do nothing; the recent-sites window lists, opens
  and removes; closing the last window quits; Settings shows only its
  sections.
- **Packaged, by hand, once per platform:** a signed Player candidate opened
  from Blanc 2.0's notice (with Blanc 2.0 or a prototype on the Mac), the Blanc
  button bringing Blanc forward, a link to another site opening in Blanc, and
  Netflix and Spotify signed in and playing (the owner's live-site check).
- **Blanc unchanged:** the existing suite passes in the Blanc flavor.

### Release checks (Claude's call, after the builder check)

The identity spec let Blanc's press gate cover Player because Player only
switched things off. That no longer holds, so:

- the Player-flavor acceptance scenarios join the press gate and run on every
  Electron release, from the same commit as Blanc's;
- uBlock Origin stays packaged in Player, unchanged, so packaging, the
  compliance checks and its notices don't change; Player simply never selects
  it, and Player's release records the installed-uBO acceptance as not
  applicable, never as passed. Taking the payload out of Player's package is a
  later, separate change if its size matters.

## Calls Claude made (for the owner to check)

- Window size and placement, remembered per site.
- A handoff replaces a playing page in that site's window.
- Same-site new-tab clicks load in the same window.
- Player quits with its last window and restores nothing.
- Recent sites reopen at the site's origin; Player stores no page addresses.
- Settings opens in its own window; the sections listed.
- No Auto-hide or Island size options; the domain isn't clickable.
- Downloads and updates appear as short lines under the Island.
- If Blanc isn't installed, cross-site links open in the default browser and
  the Blanc buttons are hidden.
- The approach: a Player mode of the existing app, enforced by one allowlist.
- The link rule: clicked anchors only, only from the window's own site, with a
  pinned list of sign-in hosts that stay in Player.
- "Blanc" includes Blanc Beta, preferring whichever is running.
- The reduced role ships on all three platforms together.
- Player-flavor scenarios join the press gate; uBlock Origin stays packaged
  but unused, its acceptance recorded as not applicable.
- The private-tab notice's wording ("Protected video doesn't play in private
  tabs."), for the owner to change.

## Left to the builder

- The registrable-domain helper: Electron exposes none, so a pinned public
  suffix list (for example `tldts`, MIT) as a reviewed dependency, or the same
  data the fork uses; pin its behavior with tests.
- How the strip and overlay documents draw the Player variant (a
  `data-flavor="player"` scope in `styles.css`, as `data-mini-window` is
  scoped), and the exact token values.
- How the recent-sites and Settings windows are served (new flat files in
  `src/renderer/pages/`, or `settings.html` with sections gated by the
  allowlist), and the `browser-api` contract and `bridges.json` edits that
  follow.
- The per-platform "find Blanc" helpers, sharing what the handoff design
  builds for finding Player where the code allows.
