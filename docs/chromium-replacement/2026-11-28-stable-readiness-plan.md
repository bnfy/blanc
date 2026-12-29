# Stable readiness plan: from Blanc Beta to the replacement release

Written November 28, 2026, at the owner's request ("Write the readiness
plan"). It turns the release gates in §10 of
[the replacement spec](2026-10-30-desktop-replacement-spec.md) into dated
work with one owner each, so the first stable fork release can replace the
Electron builds. It changes no gate and records no decision; every decision
below stays the owner's until they make it.

## Where things stand (December 16, 2026)

Updated December 1 and 2, 2026 (owner: "Yes, update it"), and again on
December 15, 2026 at the owner's request, after the betas moved to Chromium
160 and the owner settled the upgrade schedule
(`docs/chromium-upgrade-schedule.md`, bnfy/blanc#1996). Updated again on
December 16, 2026, once a Mac night passed with the Liquid Glass fixes
(owner: "update the readiness plan when the next Mac night passes").

- **Public betas on Chromium 160**, all on one pin, 160.0.8195.19 (Chrome
  Beta, December 9):
  - Mac: 2.0.0-beta.23 (from `3ca52b543`, December 16), after beta.21
    (`33d131e56`) and beta.22 (`e92423467`) on December 15.
  - Windows: 160.0.8195.952 (from `211075ef7`, December 14).
  - Linux: 160.0.8195.951 (from `7d0ade4f5`, December 14; 950 proof only).
- **The betas move to Chromium 161 by December 23, and that is their last
  move.** Chrome 161's first beta is due December 16. Blanc Beta ends when
  Blanc 2.0 ships, and 2.0.0 ships on 161 (owner, December 15, 2026; see
  G8 and "The release candidate").
- **Suite (latest passing full runs on 160).**
  - Mac: night `20261216-1154` (`3ca52b543`, beta.23's source), 638 pass,
    0 fail, 29 excluded, none rerun.
  - Windows: night `20261214-0400` (`211075ef7`), all 636 judged cases on
    the first try.
  - Linux x64 and arm64: night `20261214-0400` (`211075ef7`), 637 pass on
    each, none rerun.
  - **Resolved December 15: the Liquid Glass failures.** The Mac night
    `20261215-0700` at `63fa96b7a` (the December 14 download-button,
    Extensions and Liquid Glass changes) failed 10 cases:
    - find-favorites-history :7;
    - glance :73;
    - island-and-commands :107 and :295;
    - permissions-and-auth :6 and :13;
    - split-view :68, :158, :200 and :243.

    **Cause:** it was the first night with Liquid Glass on by default
    (`95dab044c`, December 14). With Liquid Glass on, the Island lives in
    its own child window, and several paths still looked for it in the
    browser window. Those paths are:
    - the permission prompt;
    - Glance's focus listener;
    - the test hooks for stacking and clicks;
    - the active-window check behind the snapshot and Auto-hide's reveal;
    - the split pin's key-window hand-back;
    - `focusWindow`, which then refused extension popups.

    **Fixes:** `654ada2a4` (the Island keeps working in its own glass window)
    and `6a6f19cb8` (`focusWindow` brings the browser window forward under
    glass), both on December 15. **They held:** every Mac night since
    carries them.
    - `20261215-1800` (`33d131e56`, beta.21) and `20261215-2029`
      (`e92423467`, beta.22) passed all 638 cases with Liquid Glass on,
      none rerun.
    - `20261216-0700` (`e4bff360f`) passed, with vertical-tabs :34 passing
      only on its rerun.
    - `20261216-1045` (`3ca52b543`, Liquid Glass off again) failed
      island-and-commands :49 alone. The night started again at the same
      commit, `20261216-1154`, and passed all 638.

    Mac nights at `4eb95ec45` (December 12), `42525a494` (December 13) and
    `430956515` (December 14) also failed. Each was followed by a passing
    run (`20261213-1439`, `20261214-1307`) before the next Mac beta.
- **Feature rows** (`chromium/tracker.json`, 81 rows on each platform),
  unchanged since the December 1 assessment:
  - macOS: 70 Integrated and 8 Implemented.
  - Windows: 67 Integrated and 11 Implemented.
  - Linux: 65 Integrated and 13 Implemented.
  - On every platform, 2 not started by owner decision (F38, F42), and 1
    still in research (X1 uBO).
  - A Windows or Linux row is never staged above its Mac row
    (`chromium/tools/platform-rows.mjs`). So their Implemented rows are the
    Mac's eight, plus N7 passkeys, N10 default browser and N18 About on both
    (each checked by a native script or by hand, not by the suite). Linux
    also has two more:
    - F13, where permissions-and-auth :13 (the capture chip) failed on arm64;
    - F59, whose real-key Ctrl+Tab check hasn't run on the current
      candidates.

    The capture-chip case passed only on rerun in the night behind Windows
    922, so it is a flaky case to fix, not a fork gap. Its failure in the
    December 15 Mac night had a different cause, Liquid Glass (above). The rows were assessed on
    159 candidates and haven't been reassessed on 160.
  - **None is Verified on any platform**, because the manual accessibility
    and visual check hasn't been run for any row.
- **Built on the Mac, not yet proven end to end** (Implemented):
  - N3 screen sharing: Chromium's own picker; real devices unchecked.
  - N15 local HTML: no `public.html` association or isolated preview window.
  - N20 tab import and handoff pages: the `blanc-import:` link works; the
    pages are half done.
  - F22 updates: beta channel only.
  - F51 What's New.
  - R2 and R3: Sync with a real iPhone.
  - X2, the protected-video notice and its handoff to Blanc Player. The Mac
    was checked with a real handoff. Windows and Linux pass the same 25
    checks of `native-protected-media.mjs` with Player installed by the test
    (Windows run 46697713349, Linux runs 46745151850 and 46745157073, all
    December 1), but the real handoff to a signed Player hasn't run there.
- **Integrated on the Mac**, though the November 28 list called them
  unbuilt:
  - N2 capture indicator;
  - N16 trust receipt and diagnostics (the Windows beta shows the receipt
    too, since 158.0.8127.904);
  - N18 Dock menu, badge and Check for Updates.
- **The automatic import on first launch is built** (December 2, patch 0127,
  G5).
  - On the release channel, the first launch checks for Electron Blanc's
    data and imports it from Settings → About, with **Try again** and **Skip
    automatic import**.
  - Evidence on the Mac Studio: `native-profile-import-first-launch.mjs`, 9
    of 9.
  - The betas keep the Settings command only. On Windows and Linux they
    don't show it, because the import hasn't run on a real install there.
- **Not built:**
  - a full stable build on any platform. The update channels' code is in (Mac
    December 18, patch 0147; Windows and Linux December 21, patch 0151), but no
    stable build has been compiled in full, installed or updated;
  - the stable release commands for Windows and Linux (G6);
  - the Electron bridge release (G4, January 9).
- **Rebrand (G9), in progress on `chromium/next`.**
  - Eight profile themes in Appearance settings (December 11).
  - Blanc colors and type on error pages, security warnings, the PDF viewer,
    the Extensions page, the default-browser dialog and Print Preview
    (December 11–12).
  - The wordmark on About, and a stable Mac icon catalog (December 12).
  - A setting for the closed Island's tab icons (December 13).
  - **Liquid Glass is off by default again** from beta.23 (owner,
    December 16, 2026: "it's not ready yet"; `3ca52b543`), so G9's
    "non-blocking behind its flag" holds again;
    `--enable-features=BlancMacLiquidGlass` turns it on. It was on by
    default in beta.21 and beta.22 (owner, December 14, `95dab044c`). It
    applies on macOS 26 or later with Reduce transparency off. The owner
    decided not to check macOS 26 itself, because both Macs run 27.3.
  - Fixed on `chromium/next` on December 16 (glass still off by default):
    the cool gray top of the open Island (the glass sampled what sits
    behind the window) and its smudged side edges above the band. Settings
    keeps the same flat sheet with glass on as with it off (the owner turned
    down its tabs and Close floating on glass the same day). The dark capsule on dark
    pages was confirmed in pixels. The same day the Extensions icon on dark
    glass (1.18:1, now 8.12:1) and the address text on mid-gray pages
    (3.29:1 and 3.69:1, now 7.76:1 and 7.44:1) were fixed, measured on flat
    pages at 1x on the Mac Studio. The Start Page's band now lets the glass
    shadow continue (`fba307329`), and the owner confirmed the visual issues
    resolved on the MacBook Pro (macOS 27.4, 2x) the same day. Still open for
    Liquid Glass: a check on the MacBook Neo (A18 Pro, 2x), where the
    smudged edges were seen, and photos or moving pages under the Island.
- **Blanc Player**, the Electron build as the protected-video companion, is
  merged with its identity (#1816) and reduced role (#1828), with private
  candidates only. Its first release is still ahead, and with it the switch
  in `protected_media.inc` (`kBlancPlayerPublic`) that turns the betas'
  notice over to Player.
- **Data import.** Blanc Beta's importer worked on the owner's real Electron
  profile on November 24, 2026. Otherwise it has run only on synthetic
  fixtures and the first-launch checks above.
- **Standing waiver that a stable release cannot carry:**
  `production-sync-real-device`. It is still active in
  `chromium/release/standing.json`, since beta.5. Protected video is no
  longer a waiver: the owner decided on November 29 to ship without it (G1),
  and the `no-drm-handoff` gate passes on each beta.
- **Intel Mac support ends when Blanc 2.0 is out** (owner, December 23,
  2026, replacing the November 29 decision to keep them on Electron). The
  replacement is Apple Silicon only on the Mac; see G3.

## The critical path: protected video

The Electron builds play Netflix, Spotify and other protected video through
castLabs' free EVS signing, which covers only unmodified ECS releases. The
fork needs castLabs' commercial Widevine certification, an audit of the
application and its code. castLabs confirmed that route on October 26, 2026,
and the owner signed its NDA the same day. castLabs has since sent its
pricing, and the owner decided it was too expensive to pursue for now (as the
owner recorded on November 28, 2026). The terms are NDA-covered and stay out
of this repository. Google has not answered the direct Widevine application
of October 23.

So certification isn't coming soon, and a full phase-out of Electron with
protected video intact isn't possible now. Replacing Electron without it
would take protected video away from everyone who updates. The question left
is D3 for the replacement:

1. **Ship without protected video.** The replacement takes over from
   Electron for everything else. Electron Blanc stays installable, and the
   X2 notice and handoff open protected-video pages there. Electron is
   reduced to a player for those sites, not phased out, and still needs its
   security releases.
2. **Wait.** The replacement doesn't ship until protected video is possible:
   the owner revisits certification, Google answers, or the price changes.
   The betas carry on meanwhile.

Linux needs its own answer in either case. It has no VMP, and the Electron
Linux build plays protected video through ECS today.

No date in this plan can move ahead of that decision. Everything else is
scheduled so that it's ready when the owner makes it.

## Gates, owners and targets

The owner of each gate is Claude unless it says owner. "Owner" means a
decision, a sign-off, or a check only a person can run on screen. Dates are
targets, not promises; each moves only with a recorded reason.

### G1. Protected video (the critical path)

| Step | Owner | Target |
| --- | --- | --- |
| Decide D3 for the replacement: ship without protected video (Electron kept for those sites), or wait | Owner | Decided Nov 29: ship without it |
| Build the X2 notice and handoff to Electron Blanc (needed in either case, and for the betas) | Claude | Dec 19. Built for Blanc Player Nov 30 (Mac checked, real handoff included; Windows and Linux pass the 25 notice and handoff checks with Player installed by the test, Dec 1, the real handoff to a signed Player still to run): `chromium/STATUS.md`, design `docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md` |
| Owner hand check of X2 on live sites, with the real handoff | Owner | Dec 22 |
| Decide the protected-video companion: because Blanc 2.0 takes over Electron Blanc's identity (G4), the update replaces the Electron app in place, so the handoff needs the Electron build as a separate companion app with its own identity, installed beside 2.0 | Owner | Decided Nov 29: a companion app |
| Name the companion and give it its own identity (bundle ID, Windows publisher entry, Linux package), separate from Blanc 2.0's | Owner named it Nov 29: **Blanc Player**; Claude sets the identity | Done Nov 30: merged in bnfy/blanc#1816, candidates checked (below); icon Picture Reel |
| The Electron build's reduced role as that companion (still updated, opened by the handoff), how people get it, and what Blanc 2.0 tells them about it | Claude, owner approves the copy | Jan 9 |

**Blanc Player's identity (November 29–30, 2026; merged in bnfy/blanc#1816).**
The Electron build, built as Blanc Player (spec
`docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md`):
`me.bnfy.blanc.player`, npm name `blanc-player`, data folder `Blanc Player`,
updates from `bnfy/blanc-player`, Apple Silicon only on the Mac, never a
browser (no schemes, file types, browser registration, `blanc-import` handler
or WebBrowser category), no passkeys, Sync, telemetry, Bananify services or
What's New. Icon: Picture Reel, a gold film reel on a warm black tile (owner's
pick from a Codex design round). Private candidates only; nothing about it is
public.

A whole-branch review found that the first candidates would have installed
Player into Blanc's Windows folder (electron-builder names it after the npm
name) and claimed `blanc-import`; both were fixed, with each app's updater now
refusing the other's update. The candidates rebuilt after the fixes passed on
November 30, 2026:

- Mac 1.53.0 (notarized, from `d4c74c3c8`): DMG SHA-256 `f64c3c9f…`, zip
  `b51d5873…`. Every packaged check passed; the packaged `package.json` names
  `blanc-player` and `app-update.yml` the cache `blanc-player-updater`;
  protected playback played with the CDM in `Blanc Player Helper (Plugin)`,
  sandboxed; ECS production and installed-uBO acceptance passed; it ran beside
  Blanc 1.53.0 with its own window, bundle ID and data folder; macOS drew its
  icon in the Dock without a legacy frame.
- Updates on the Mac: Player 1.53.0 updated itself to `1.53.1-staging.1`
  through its real updater; Player refused Blanc's update by its own check
  before downloading; a copy of Blanc 1.53.0 refused Player's update (Squirrel
  found no bundle with Blanc's identifier). The installed Blanc stayed 1.53.0
  and validly signed. This smoke needs the privileged installer: run it from
  the owner's Terminal; from an agent's sandboxed shell Player never quits to
  install.
- Windows (run 46345654640, signed, Bananify Creative): Player installed into
  its own folder, launched once and uninstalled beside the public Blanc, with
  Blanc's executable and `app.asar`, its browser registration and its
  `blanc-import` handler unchanged throughout. Linux (run 46341511665): ECS
  identity, fuses, and a desktop entry under AudioVideo with no MIME claims.
- Open: the Windows updater handoff (a second signed Windows build and a real
  Restart Now on the VM) before Player's first release.

### G2. Parity on all three platforms (spec §10.1)

| Step | Owner | Target |
| --- | --- | --- |
| Build N2, N3, N16, N18 and N20, Mac first, then Windows and Linux | Claude | Dec 31 |
| Review each platform's suite exclusions (30 Mac, 32 Windows, 31 Linux) and keep only those with an owner decision | Claude, owner signs off | Signed off Nov 29 (below) |
| A custom search engine must use `https:`, as shipping requires (owner, Nov 29, amending V12); then drop navigation-and-context-menu :83 from all three exclusion lists, so it runs and passes | Claude | Done Nov 29: patch 0123 (`STATUS.md`) |
| A row-by-row tracker for Windows and Linux like the Mac's | Claude | Done Dec 1: every row assessed (`a81ca9fcb` Windows, `27f9a6ab2` and `b89a90f21` Linux, by `chromium/tools/platform-rows.mjs`) |
| Close the Windows known limits: last-window process exit, version resources naming The Chromium Authors | Claude | Dec 19 |
| Manual accessibility and visual check of every Integrated row, per platform (VoiceOver, Narrator, Orca, keyboard only), which is what moves a row to Verified | Owner, with Claude preparing each session's list | Jan 15 |

**Exclusion review, November 29, 2026.** The counts are each platform's own
list (`chromium/tests/{macos,windows,linux}-fork-exclusions.mjs`: 24, 26 and
25 cases) plus six scenarios the spec itself marks mobile-only
(`chromium/scenarios/inventory.json`, `desktopApplicability: excluded`:
platform-services :30 and :42, quiet-tabs :130, tab-gestures :9, :18 and :28),
which shipping skips too. Every fork exclusion has a recorded decision:

- Owner product decisions, all three platforms: no 1Password SDK fill
  capsule, the Web Store extension instead (9 cases, Nov 2); Chromium's
  Reading Mode (3, Nov 2); no built-in Dark Reader (4, Nov 2); no updater in
  the test build, proven instead by each platform's update gate
  (platform-services :25; Mac Nov 17, Windows as the Mac, Linux by apt and
  dnf at L3); and a private-window passkey left to each platform's hand check
  (private-tabs :40; Mac Nov 17, Windows W2 decision 2 Nov 18, Linux L2
  decision 4 Nov 21).
- Owner decisions for Windows and Linux: no app icon catalog (3 cases each,
  Oct 19, W2 B4 Nov 18, L2 decision 5), and native caption buttons with no
  floating window controls (island-and-commands :320, W1 Nov 17, L2
  decision 6).
- Approved spec decisions: V18, Chromium's profile management, whose delete
  dialog has Cancel and Remove instead of typing the profile's name
  (local-profiles :17); and V12, Chromium's search-engine checks, which
  accept an `http:` custom engine that shipping refuses
  (navigation-and-context-menu :83).
- Not applicable, no decision needed: an outline row asserting Electron's own
  listener counts (quiet-tabs :28, example 45); Linux's Arc file import on Mac
  and Windows (arc-spaces-import :53); and Windows/Linux-only window controls
  on the Mac (island-and-commands :320, vertical-tabs :239).

The owner signed off on November 29, 2026, with one change: Blanc 2.0
requires `https:` for a custom search engine, as shipping does, amending
V12, so navigation-and-context-menu :83 leaves the lists once the fork
enforces it. Every other exclusion stays. A stable release can't carry the nights' known failures, which are bugs and
gaps, not exclusions. The Mac's were all stale, and its list is empty since
November 29, 2026: platform-services :25 and private-tabs :40 are excluded, and
vertical-tabs :58 (the rail reopening at its narrow cap after a relaunch) and
supporter-and-session :12 (once undefined, for want of a fork step adapter)
had passed every full Mac night since November 20; the one night both failed,
`20261128-1556`, lost 519 cases to a candidate identity mismatch. Windows'
list is empty too, from the same day: supporter-and-session :18 had passed in
all nine Windows nights, and F41 :203 (the Spaces menu fading at the wrong
place) had passed every night since its one failure on November 24, its cause
never found; if it returns, the night fails and `40cf3f206` records the menu.
No platform carries a known failure now.

### G3. Intel Macs

| Step | Owner | Target |
| --- | --- | --- |
| Measure the Intel share of active Macs | Claude | Done Nov 29 |
| Decide: build Intel, or drop Intel at the cutover (Electron stays for Intel Macs, with notice) | Owner | Decided Nov 29: Electron stays. **Changed Dec 23: Intel is dropped once 2.0 is out** |
| End Intel support at the cutover: the bridge release never offers 2.0 to an Intel Mac, and it carries the in-app notice for Intel Macs that updates are ending (copy approved Dec 23, below) | Claude | Jan 9 |
| Prove it on an Intel build of the bridge: the notice shows, and the updater offers nothing once 2.0 is the latest release | Claude | Jan 15 |
| When 2.0 is public, take the Intel download and the Intel claims for Blanc off blanc.day and the README; the last Intel version stays on GitHub | Claude, owner approves the copy | With 2.0 |

**Measured November 29, 2026.** The ping Worker keeps no architecture count
(launch pings send `arch`, but the Worker only forwards it to Google
Analytics), so the share comes from aggregate counts. Over v1.49.1 to v1.53.0,
53 of 373 Mac update zips (14%) and 85 of 378 DMGs (22%) were Intel; each
release's own verification downloads every asset a few times, which inflates
the Intel share at these counts, so updating Intel Macs are about 10–14%. Of
all Mac launches counted, 61% ran macOS 27, which has no Intel support, so at
most about a third can be Intel.

**Decided November 29, 2026 (owner: "Leave Intel Macs on Electron").** No x64
fork build: the replacement is Apple Silicon only on the Mac, and Intel Macs
keep Electron Blanc.

**Changed December 23, 2026 (owner: "I don't want to support Intel Macs once
2.0 is out").** There is still no x64 fork build, and Electron Blanc no longer
goes on for Intel Macs after 2.0.0 is public: no Intel builds and no Intel
security releases. This also replaces decision 6 of
`docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md`; Electron
releases after the cutover are Blanc Player's alone.

- **Last Intel version:** the last Electron release before 2.0.0, planned as
  the bridge release. A security release needed between the bridge and 2.0.0
  still ships for Intel, and then that one is the last. It must carry the
  notice too, because nothing can be added to an Intel Mac's Blanc afterward
  without another Intel release.
- **What Intel users are told:** that updates are ending, and to move to a
  browser that still gets them. Their Blanc keeps working without security
  fixes, and neither Blanc 2.0 nor Blanc Player runs on an Intel Mac.
- **The notice (wording approved by the owner December 23, 2026),** on Intel
  Macs only, once after the update, with a permanent line in Settings → About:

  > **Blanc is ending support for Intel Macs**
  >
  > This is the last version of Blanc for Intel Macs. It will keep working,
  > but it won't get any more updates, including security fixes. We recommend
  > moving to a browser that still supports your Mac.
  >
  > You can export your Favorites from the Favorites page to take them with you.
  >
  > **Export Favorites…**  **OK**

  A later Intel security release shows it again. The owner approved the export
  line and button for when Blanc can export Favorites. It can since
  bnfy/blanc#2101 (merged December 23, 2026, unreleased), so the last Intel
  version must include that change.

### G4. Moving existing users (spec §8, §10.4)

| Step | Owner | Target |
| --- | --- | --- |
| Decide the replacement's version number and channel, and confirm it takes Electron's identity (`me.bnfy.bowser`, the Windows publisher, the Linux desktop entry) | Owner | Decided Nov 29 (below) |
| The replacement update channel on each platform: Sparkle (Mac), the fork's Windows updater, and `.deb` and `.rpm` packages from Blanc's own repository (Linux, in place of the AppImage), with staged rollout and a way to withdraw a release. The code is in for all three (Mac December 18, `docs/superpowers/specs/2026-12-18-mac-stable-update-channel-design.md`; Windows and Linux December 21, `docs/superpowers/specs/2026-12-21-windows-linux-stable-update-channels-design.md`). Windows x64, Linux x64 and the Mac built in full on December 21, and each ran unsigned without being installed. **Still to prove:** each platform signed, installed and updated. About shows 2.0.0 since patch 0152 | Claude | Dec 31 |
| The Electron bridge release: a normal Electron release that installs the fork through `electron-updater` | Claude | Jan 9 |
| Cutover and rollback rehearsal on each platform, Electron → fork → rollback → fork, showing every identity outcome in §8.1 and Electron's data folder byte-identical before and after | Claude, owner on the Mac and Windows machines | Jan 15 |

**Decided November 29, 2026 (owner).**

- **Identity:** the replacement takes over Electron Blanc's identity and
  updates it in place: the name Blanc, macOS bundle ID `me.bnfy.bowser` and
  the same Developer ID team, the Windows publisher and uninstall entry, and
  the Linux desktop entry. Each outcome in spec §8.1 is still shown by the
  cutover rehearsal, never assumed.
- **Version:** Blanc 2.0.0 on every platform, following the Mac beta's
  2.0.0-beta numbering. Windows installers and Linux packages keep Chromium's
  four-part number underneath, as the betas do, with 2.0.0 as the name
  people see.
- **Channel:** 2.0.0 is the normal latest release and blanc.day's download;
  the bridge release moves existing users by staged automatic update (for
  example 10%, then 50%, then everyone), pausable and withdrawable at each
  step. ~~Blanc Beta stays the channel for early builds.~~ Changed December
  15, 2026 (owner): Blanc Beta ends when Blanc 2.0 ships, and the desktop
  has one release line after that (`docs/chromium-upgrade-schedule.md`,
  bnfy/blanc#1996).

### G5. Data migration (spec §7, §10.3)

| Step | Owner | Target |
| --- | --- | --- |
| The automatic import on the replacement's first launch | Claude | Dec 19 |
| Everything in a 1.x profile moves by itself (owner, December 18). The owner chose to close every gap, website sign-ins and the downloads list included (December 18, reversing O3 and P2). **Passes 40 of 40 import checks in a Mac test build (December 18)**; Windows, Linux, a release build and real data are still to come: `2026-12-18-profile-move-gaps.md` | Claude | Jan 9 |
| Passkeys made in 1.x on the Mac still work in 2.0, on an owner-signed release build | Owner, with Claude driving | Jan 9 |
| Fixture profiles from v1.40 to the current release, imported on Mac, Windows and Linux | Claude | Jan 9 |
| The owner's real profile on the replacement build, after a backup, with the real Keychain prompt and Sync | Owner | Jan 15 |

### G6. Privacy, security and signing (spec §6, §10.2, §10.6–7)

| Step | Owner | Target |
| --- | --- | --- |
| Privacy gate (§6.1) on all three platforms, including the outbound check on a signed build | Claude | Jan 12 |
| Shipping's static guards that still apply (copy, adblock, substrate) and the signing, SBOM, Sigstore and provenance steps of `release.sh`, on the replacement's release path | Claude | Jan 12 |
| The 7-day security rule: ~~159 stable rebuild shipped by Dec 15, 160 stable by Jan 12~~ (superseded December 15, 2026: the betas run 160 and 161 beta builds, and 2.0.0 skips 160). Blanc 2.0.0 ships on Chromium 161 stable (Chrome's stable date Jan 19), so on time if public by Jan 26; after that, every two weeks per `docs/chromium-upgrade-schedule.md` | Claude | Jan 26 |

### G7. Sync on a real device

| Step | Owner | Target |
| --- | --- | --- |
| Production Sync with a real iPhone, including pairing by QR, on a signed build of each desktop platform (R2, R3), which retires `production-sync-real-device` for the replacement | Owner, with Claude driving | Jan 15 |

### G8. A clean milestone move (spec §10.8)

| Step | Owner | Target |
| --- | --- | --- |
| Move all three betas to Chromium 160's first beta build as soon as it exists (around Dec 9) | Claude, owner approves checkout moves and large builds | Done Dec 7 (160.0.8195.7), then .19 by Dec 11 (`chromium/rebase-ledger.json`) |
| Move all three betas to Chromium 161's newest beta build, the betas' last milestone move (owner, Dec 15): first 161 beta Dec 16 | Claude, under the owner's standing approval for scheduled moves; owner signs the releases | Dec 23 |
| No open severity-1 bug in the betas through the 161 cycle | Claude | Jan 19 |

### G9. Visual rebrand (Blanc 2.0)

Scoped in `docs/design-system/BLANC-2.0-REBRAND-SCOPING.md` and `docs/design-system/DESIGN-SYSTEM.md` (merged in bnfy/blanc#1934). On December 11, 2026 the owner decided that **Phases 1–3 ship together in Blanc 2.0.0** (Decision #6), so a slip in Phases 1–3 delays the January 15 RC and cutover rehearsal. Identity mechanics (bundle ID, Windows publisher/uninstall entry, Linux AppImage replacement, update channels) remain G4's; G9 supplies the artwork, wording and UI that G4's builds carry.

| Step | Owner | Target |
| --- | --- | --- |
| **Phase 1:** 8-theme tokens (Champagne default), reproducible Allo 1.2.3 font build, custom `B-l-a-n-c` wordmark masters (`S2`/`H3`/`H4`), and stable artwork/wording for G4 (`Icon` Mac release catalog, Windows updater BMPs, Linux `.desktop`/AppStream text) | Claude, owner approves captures | Dec 29 *(feeds G4's Dec 31 update-channel builds)* |
| **Phase 2:** unpin `chromium/blanc/island-renderer.json` from Electron `v1.49.1` (Decision #7), ship Allo 1.2.3 (switching Android's Start Page and deleting retired `.woff2` files), Champagne/8-theme grounding, Direction D closed-Island indicators (retiring `6px` dots; keeping Beta's `--shadow-island-resting`), Start Page (Allo clock + `roboto-flex-clock.woff2` stretch + *Pure Open Sea* 4-phase dynamic wallpaper with 2.0 True-Phase wash, Decision #8), Vertical Tabs, utility sheets and onboarding | Claude, owner approves desktop and Android captures | Jan 5 |
| **Phase 3:** one grouped Chromium rebuild — `BlancColorMixer` (`0135`), Settings Take A 8-theme Appearance grid (`0038`), `cr_shared_vars` styling for `chrome://extensions` and Print Preview, error/interstitial pages without the dino mascot (`0136`), and PDF viewer chrome (`0137`) | Claude, owner approves large build and captures | Jan 9 *(lands ahead of the Jan 15 release candidate on 161, the G2 visual/a11y check and the G4 rehearsal, and of the 161 stable rebuild after Jan 19)* |
| **Phase 5:** `blanc.day` website unification onto Champagne + Allo 1.2.3 + `H3`/`S2` wordmarks, refreshed `/download` platform tiles, and 2.0 release notes/feeds | Claude, owner approves copy and captures | Jan 15 |
| **Phase 4 (non-blocking):** macOS 26 native `NSGlassEffectView` Liquid Glass spike behind `kBlancMacLiquidGlass` (4 Go/No-Go checks on Mac Studio) | Claude, owner approves | Non-blocking for 2.0.0 *(ships only if all 4 checks pass before freeze; otherwise 2.0.1)* |

**Decided December 11, 2026 (owner; PR #1934).**

- **Visual direction:** Blanc 2.0 adopts Blancmail's visual language — **Champagne** default across Blancmail's 8 themes, **Allo Variable 1.2.3** (OFL) across WebUI, `blanc.day`, email and Android's Start Page (retiring Instrument Sans, UI Inter, Caveat, unused Newsreader and Blubird; keeping Reader Mode fonts and 11 KB `roboto-flex-clock.woff2` for tall Billboard clock stretch), custom sculpted `B-l-a-n-c` wordmarks (`S2`/`H3`/`H4`) with the `T2a` tagline for Blanc (no tagline for Blancmail), and 100% Hairline icons.
- **Cutover and scope (Decisions #1–#8):** Stable macOS bundle icon is `Icon` (Sunrise ivory) while Beta keeps `BlancDK` (Sunrise Gold); closed Island uses Direction D only (retiring `6px` dots) and preserves Beta's `--shadow-island-resting`/`--shadow-island-float`/`--shadow-popover` shadows verbatim; Start Page adopts the *Pure Open Sea* 4-phase dynamic wallpaper with 2.0 True-Phase wash; Windows/Linux native Chromium Views keep OS system fonts while WebUI uses Allo; macOS 26 Liquid Glass is non-blocking behind `kBlancMacLiquidGlass`; Android's Start Page switches to Allo in Phase 2 so legacy `.woff2` files are deleted immediately; **Phases 1–3 all gate 2.0.0**; and `chromium/blanc/island-renderer.json` unpins from Electron `v1.49.1` before Phase 2 (later Island fixes made in Electron Blanc are ported to `chromium/blanc/island/` by hand).

## The release candidate

Every gate (G1–G9) is targeted for January 15, 2027. The owner decided on November
29, 2026 to ship without protected video, and on December 11, 2026 to ship
rebrand Phases 1–3 (plus the Phase 5 website and download-page cutover) in
2.0.0, so the first replacement release candidate, Blanc 2.0.0, carries the
completed rebrand and goes out by staged rollout through the bridge release
in the second half of January 2027, with protected-video sites handed to the
Electron companion.

**Chromium 161 (owner, December 15, 2026).** 2.0.0 builds on Chromium 161,
not 160. The January 15 release candidate is built on 161's newest Chrome
Beta build, the same version the betas run from December 23, and rebuilt on
161 stable once Chrome releases it (stable date January 19). Chrome moved to
a two-week cycle, so 2.0.0 on 161 is on time if it is public by January 26;
a 2.0.0 on 160 published after January 26 would have been overdue the day it
shipped. 162 then reaches Blanc
within 7 days of its stable date (February 2, so by February 9), and every
milestone after it the same way (`docs/chromium-upgrade-schedule.md`,
bnfy/blanc#1996).

## Decisions this plan needs from the owner

1. ~~D3 for the replacement: ship without protected video and keep Electron
   for those sites, or wait (G1).~~ Decided November 29, 2026: ship without
   it.
5. ~~The protected-video companion (G1).~~ Decided November 29, 2026: the
   Electron build lives on as a small separate companion app with its own
   name and identity, offered the first time Blanc 2.0 meets a
   protected-video site, which then opens there; it keeps castLabs' EVS
   signing and gets security releases, on Mac, Windows and Linux. The owner
   named it **Blanc Player** the same day.
2. ~~Intel Macs: build them, or leave them on Electron (G3).~~ Decided
   November 29, 2026: leave them on Electron. Changed December 23, 2026:
   Intel support ends once 2.0 is out.
3. ~~The replacement's version, channel and identity (G4).~~ Decided
   November 29, 2026: it takes over Electron's identity, as Blanc 2.0.0, by
   staged automatic update.
4. ~~Each exclusion that stays in a platform's suite (G2).~~ Signed off
   November 29, 2026: all stay, except that custom search engines must use
   `https:` (V12 amended).
6. ~~Rebrand scope, 2.0 cut line, and Island renderer pin (G9).~~ Decided
   December 11, 2026 (#1934): ship Phases 1–3 (plus Phase 5 website/download
   cutover) in 2.0.0, keep Phase 4 Liquid Glass non-blocking behind its flag,
   and unpin `island-renderer.json` from Electron `v1.49.1` before Phase 2.
   On December 14, 2026, after the Phase 4 go/no-go checks, the owner turned
   Liquid Glass on by default for 2.0 (`95dab044c`). On December 16 they
   turned it off again ("it's not ready yet"; `3ca52b543`), so it is back
   behind its flag.
7. ~~2.0.0's Chromium version and the future of Blanc Beta (G4, G6, G8).~~
   Decided December 15, 2026: 2.0.0 ships on Chromium 161; 161 is the betas'
   last milestone move (by December 23); Blanc Beta ends when 2.0 ships; Blanc
   follows Chrome stable every two weeks after that
   (`docs/chromium-upgrade-schedule.md`, bnfy/blanc#1996).

## Not in this plan

- Android and iPhone, which already ship as their own apps.
- General extension support in the Electron build, which stays out of scope.
- Public claims: nothing here is a claim. The website and marketing say
  nothing about a replacement until a release backs it
  (`docs/marketing-claims.md`).
