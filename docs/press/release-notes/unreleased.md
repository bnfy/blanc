# Unreleased notes

v1.56.1 is the current public release ([notes](v1.56.1.md)). Changes merged
since then are below as they're recorded.

## Added

- **Export Favorites.** The Favorites page has an **Export Favorites…**
  button. It saves all your favorites, with their folders and order, as a
  bookmarks file (HTML) that other browsers can import. Icons aren't
  included.

- **Update to Blanc 2 from inside Blanc.** Once Blanc 2.0 is out, **Check for
  Updates…** and Settings → About offer it. Blanc downloads it, asks, and moves
  only when you click **Update to Blanc 2**. **Not Now** asks again in a week.
  On Linux it shows the command that installs the package. Nothing is offered
  until Blanc 2.0 is public.

- **A notice on Intel Macs.** Blanc 2 needs Apple silicon, so this is the last
  version for Intel Macs. Blanc says so once, and Settings → About keeps
  saying it.

## Fixed

- **Sync no longer uploads Favorites that didn't change.** With two devices
  on, each upload made the other download them and upload in turn, about
  every 15 seconds. That used up requests the rest of Sync was waiting for,
  so shared Spaces and settings took longer to arrive.

- **Check for Updates… says "Downloading" only when something is.** It
  compared version numbers, so an update Blanc wasn't allowed to install read
  as a download.

- **Reader Mode shows a readable date.** The line under an article's headline
  could read `2026-12-25T21:14:34.173Z`. It now reads December 25, 2026, in
  your own format.

- **Two unused scripts that antivirus apps flagged are gone.** The uBlock
  Origin source files that come with Blanc included two scripts from other
  projects that Avast, AVG and Kaspersky warned about. Blanc never ran them.

## Still open

- **Moving to Blanc 2** end to end. This release must not be public before the
  rehearsal in `docs/superpowers/plans/2026-12-28-blanc-2-move-installer.md`
  passes on Windows, a Mac, Ubuntu and Fedora, and the owner approves the new
  wording listed in `2026-12-28-blanc-1-offers-blanc-2.md`.
- **The website's privacy page** says "Blanc 1 checks GitHub for app updates".
  On release day it must add that Blanc 1 also asks blanc.day whether Blanc 2
  is ready, and that blanc.day sees ordinary request details such as the IP
  address.
- **A scan of the finished installers** with Avast, AVG and Kaspersky. The
  two changed source archives scanned clean in October 2026; no signed
  installer has been scanned with them.
- **Importing the exported file into Chrome, Safari and Firefox** by hand,
  and the real save dialog on macOS, Windows and Linux. Tests read the file
  back with Blanc's own importer.

## Still open from 1.56.1

- **The download button clearing by itself** (#1994) watched in a packaged
  build on macOS. A desktop smoke checks it with a real download on the Mac
  Studio and in CI on Linux and Windows.
- **Fill Login from 1Password on SDK 0.6.0** (#2020) with a real account:
  an exact-domain fill, the multiple-match picker, and the message when
  1Password isn't running. On a signed 1.56.1 candidate, Settings Verify
  connected to the owner's account; the fill steps need the test window in
  front and weren't run. The owner chose to ship as is (December 18, 2026).

## Still open from 1.56

- **Swipe between pages with a real trackpad** (#1638). A desktop test
  drives it in the dev app with simulated trackpad scrolling (Back, Forward,
  one long swipe stepping once, a page that scrolls sideways or keeps the
  wheel). Nobody has tried it with a real trackpad: how far a swipe has to
  travel, a Mac's coasting after the fingers lift, and Windows and Linux
  touchpads. A horizontal mouse wheel at a page's edge may also
  navigate.
- **Restart uBlock Origin after a real failure** (#1901) in a packaged
  build. Unit and desktop tests cover the restart, the later retry, the
  blocked page's Restart and Reload, and the tabs reloading; nobody has
  seen a real outage recover in a signed build.

## Still open from 1.55.1

- **The Blancmail capsule and the crowded Start Page** by hand in a packaged
  build, with a real mouse: the card on a Start Page with twelve shortcuts
  and a tall clock, minimizing it to the footer capsule, and opening it
  again. They were checked in a development build on macOS and on the fork's
  prototype, and acceptance covers each state (F35-20 to F35-22).
- **The widget columns scrolling with the page** on Windows and Linux.

## Still open from 1.55

- **The Blancmail card** by hand in a packaged build on Windows and Linux,
  and with a real mouse: minimizing it, opening it again, and Reserve. It was
  checked on macOS in a development build and in the fork's prototype, and
  acceptance covers each state.
- **The continuous Island corners** (#1865) on Windows and Linux, with
  Auto-hide's floating Island and vertical tabs.
- **Protected playback on real sites** (Spotify, Netflix) on the ECS 45.5.0
  runtime. The signed packages passed the playback check on all four targets.

## Still open from 1.54

- **Switch to tabs and Spaces from a mini window** (#1734) by hand in a
  packaged build: a tab in another window, a tab in a Space set aside, and a
  Space by name. Acceptance covers all three.
- **Links from other apps in a mini window** (#1734) by hand in a packaged
  build: from Mail or Messages on macOS, and from another app on Windows and
  Linux (the command line), with the setting on and off, and with a link rule.
- **Choosing the download folder** (#1780) with the real folder dialog on
  macOS, Windows and Linux, and whether macOS asks for access to a folder such
  as Desktop or Documents. CI saves real downloads into a chosen folder and
  back into Downloads with the dialog stubbed.
- **Use hardware video decoding** on a physical Windows PC with the flicker.
  The setting was checked in a Windows 11 VM; the reporter's GPU or driver
  behind the flicker is still unknown.
- **The calmer closed Island** on Windows and Linux, with Auto-hide's
  floating Island and vertical tabs. It was captured on macOS in light, dark
  and private at all three sizes.

## Still open from 1.53

- **Move a mini window to a Space** (#1734) by hand in a packaged build, with
  a real mouse: the Island's Spaces button, the move-mode menu, and File →
  Move to Space ▸. Acceptance covers moving to a saved Space, to one on
  screen, to a new Space, and the private-tab refusal.
- **Opening local HTML files on Linux** (#1630) by hand from a file manager's
  Open With (GNOME Files and Dolphin) with the AppImage, at launch and while
  Blanc is running. CI opens a file in the static preview from the packaged
  AppImage's command line, as a `file:///` URI at launch and as a path handed
  to a running Blanc.

## Still open from 1.52

- **Download peek with Auto-hide on**, by hand in a packaged build on macOS
  and Windows: a real click on a download link shows the hidden Island in both
  the float and push styles. CI checks it with real downloads on Linux and
  Windows; nobody has watched it on screen yet.
- **Opening local HTML files on Windows** (#1630) by hand from Explorer's
  Open with in an installed build, including Settings' Set default button.
  CI checked the rest on a signed ECS package on a Windows runner (run
  44658492309): the installer's registration and its removal, and a file
  opening in the static preview at launch and when handed to a running
  Blanc.
- **The Windows passkey fix** on a PC with Windows Hello set up, and on real
  sites. On November 21, 2026 a signed ECS package of `main` (`4c8f5d02f`,
  run 44887227876) was checked in the Windows VM (no Windows Hello) with a
  local test page: a quiet passkey request no longer started Windows'
  passkey dialog, a passkey request the page made directly still did, and
  public 1.51.0 still showed the bug. A sign-in form inside an iframe can
  still open the dialog.
- **The message for a refused local HTML file** in a packaged build on macOS
  and Windows. Unit tests cover the reasons and the text; nobody has seen the
  dialog on screen yet.
- **Closing a real Proxmox console window** (#1477) on macOS and Windows.
  The issue's reporter confirmed it with a real Proxmox server on Linux
  (Bazzite 45, KDE Plasma) on November 22, 2026 in 1.52.0; on the other
  platforms it was checked only in the acceptance suite, with a page that asks
  before it's left.

## Still open from 1.51

- **The one Start Page** (from the fork's V24) by hand in a packaged build on
  macOS, Windows and Linux: dragging cards with a real mouse and finger,
  resizing them, and the light-or-dark text over a real photo.
- **The wallpaper behind the Island** (#1622) by hand on Windows and Linux,
  where the window buttons sit over the photo, and with a Space's color wash.
  It was checked on macOS by hand and in the desktop checks there.
- **Customize at the smallest windows:** the clock gives way down to half
  size; below that Customize scrolls, and at 640×480 with a tall clock it
  can still get short (it never covers the clock, by the owner's rule).
- **The Favorites page** (#1614) by hand in a packaged build on macOS,
  Windows and Linux: Edit… with a real address change, the ⋮ menu, and
  dragging with a real mouse.

## Still open from 1.50

- **Whether macOS asks for Downloads access the first time** Blanc saves a
  download without asking (#1591). The packaged check on November 17, 2026
  saw no prompt, but it ran with the same signing identity as an installed
  Blanc that may already have had access. Saving to the real Downloads folder
  was checked in signed packaged builds on macOS and Windows.
- **Favorites drag and drop with a real mouse** in a packaged build on macOS,
  Windows and Linux. The checks so far drive drags with page events only.
- **The Favorites menu's nested folders** by hand in a packaged build on
  each platform.

## Still open from 1.49.1

- **New Tab reuse** (#1505) in a packaged build on macOS, Windows and Linux,
  including a quiet unused new tab and the Settings switch.

## Still open from 1.49

- **The pop-out certificate fix** (#1478) against a real local console, such
  as Proxmox's noVNC and xterm.js windows, after **Continue**, on macOS and
  Windows. On Linux, #1477's reporter used Proxmox's separate console window
  after **Continue** in a public release (their November 19, 2026 report
  about closing it).
- **Mahjong** in a packaged build: the three tile sets, the match trail and
  board-cleared celebration (and the reduced-motion glow), in light and dark
  mode.

## Still open from 1.48

- **Glance over a split hands-on checks** (#1444) in a packaged build on
  macOS, Windows and Linux: the card drawing above both panes and their
  corner tabs (Linux especially), clicking between panes, and closing a pane
  under the card. It has only run in the acceptance suite on Linux.
- **The WebSocket certificate fix** (#1442) against a real local console,
  such as Proxmox's, after **Continue**, on macOS and Windows. #1477's
  reporter used Proxmox's consoles on Linux after **Continue**.

## Still open from 1.47.1

- **The certificate crash fix** (#1424) held on the published Apple Silicon
  app. It hasn't been run in Blanc on Linux or Windows.

## Still open from 1.47

- **The update-restart change in #1405:** the macOS and Windows updater
  handoffs were confirmed on November 7, 2026, and the owner reported
  everything fine after the Mac update. How many windows were open wasn't
  recorded, so a multi-window restart is still unproven.
- **Page zoom** in a packaged ECS build on Windows and Linux, and its PDF,
  private-tab, sign-in popup and second-profile cases in a packaged build.
- **1Password fill** misses forms in iframes, shadow DOM or hidden behind a
  button, as it did in v1.46.0.
- **The first release on ECS 45.2.1** has no native-source review (waived).

## Still open from 1.46

- **Mini Window:** not hand-checked on Linux, with several displays, or for
  the hour-long close.

## Still open from 1.45

- **Link routing:** the published 1.45.0 was checked on October 29
  ([record](../../reviews/2026-10-29-link-routing-real-app-checks.md)).
  Links handed over by the OS open in the rule's profile or Space, cold and
  warm, on macOS (`open -a`), Linux (`xdg-open` as the default browser, and
  the OpenURI portal) and Windows (the registered protocol command). The
  new-tab option passes on macOS and Linux. Still open:
  - The new-tab option's background-window focus bug the checks found is
    fixed in v1.45.1; recheck it on Linux's window manager.
  - **Windows default-browser handoff:** `start` and clicks in other apps
    weren't proven. The test VM can't hand links to any default browser but
    Edge (see the record).
  - **A click in Mail or Slack on macOS:** not tried, because it needs Blanc
    to be the default browser.
- Leave out what notes don't cover on purpose: the iOS changes belong to the
  iPhone app's notes, and the CI, test, website and spec changes aren't
  user-visible.
