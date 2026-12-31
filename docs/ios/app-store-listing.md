# Blanc for iPhone and iPad · App Store listing

The [2.0 screenshots](#screenshots) replace the earlier artwork for the
default English (US) product page. The listing copy and capture instructions
below document earlier releases.

**Original 1.0 release boundary.** Every claim below
is checked against TestFlight build **0.1.0 (202610292048)**, uploaded from
`38d17cc61`, unless it says otherwise. Claims marked **1.0 only** come from M18
work merged after that build (or still in review) and must be checked again
in the 1.0 build before this text goes live. Follow
[`docs/marketing-claims.md`](../marketing-claims.md): no AI wording, blocking
isn't the pitch, and nothing about default browser or passkeys until both
are verified on a real iPhone in a released build (Apple granted the
entitlement on 2026-11-04).

## Fields

**Name** (set): Blanc: Web Browser

**Subtitle** (30 max, 30 used):

> Your Blanc tabs, on iPhone too

**Promotional text** (170 max, 151 used):

> Pair Blanc for iPhone with Blanc on your Mac or PC by scanning a code. Your
> computer's tabs and the Spaces you share come along, kept the same on both.

**Description:**

> Blanc for iPhone is the companion to Blanc, the minimal browser for Mac,
> Windows and Linux. Pair it with Blanc on your computer, and your browsing
> comes with you.
>
> PAIR IN A FEW SECONDS
> On your computer, open Blanc's Settings → Sync → Connect your iPhone. In
> Blanc for iPhone, tap Pair with desktop Blanc and scan the code. You can also
> type a code or use a sync name and passphrase. Sync is end-to-end
> encrypted: Blanc stores only data it can't read.
>
> YOUR COMPUTER'S TABS, ON YOUR PHONE
> See the tabs open on each of your Blanc devices, under their groups, and
> open any of them on your iPhone.
>
> SHARED SPACES
> A Space is a set of tabs you name, like Work or Trip. Turn on Shared Spaces
> and the Spaces you choose stay the same on your computer and your iPhone:
> open, close or move a tab on one, and the other follows. It's off until you
> turn it on, and works with Blanc 1.45 or later on your computer.
>
> SEND A TAB
> Send the page you're reading to another of your Blanc devices, and find
> pages sent to you waiting on your iPhone.
>
> ONE BAR, THE ISLAND
> The Island at the bottom of the screen is only as wide as it needs to be:
> Back, the site you're on and New Tab. Swipe it to switch tabs, or tap it
> and it grows into a panel where you can search your tabs, Favorites and
> History, or type a slash command such as /private or /find.
>
> BROWSING, THE WAY YOU EXPECT
> Private tabs that keep no history, Favorites, History, Recently closed,
> Reader Mode, Find in page, and tab groups you name. Ads and trackers are
> blocked by default with the EasyList and EasyPrivacy lists, and you can
> allow a site from the shield in one tap.
>
> OPEN SOURCE
> Blanc is open source under the MIT License. The Blanc name and logo stay
> Bananify Creative's.

**Keywords** (100 max, 97 used):

> browser,tabs,sync,private,ad blocker,minimal,desktop,companion,spaces,reader,send tab,open source

**Support URL:** https://blanc.day/support

**Marketing URL:** https://blanc.day

**What's New in 2.1.1** (release notes; owner-approved 2026-12-31)

> • The Island is slightly bigger and easier to read over the Start Page artwork.
> • One to three Start Page shortcuts are now centered.
> • Sunrise Dark is no longer a separate app icon, because Sunrise already looks the same in Dark.

**What's New in 2.1** (release notes; owner-approved 2026-12-30)

> • Glance comes to iPhone. Hold a link and choose Open Link in Glance to read it in a card over the page you're on. Swipe the top of the card up to open it as a tab, or down to go back.
> • Customize your Start Page with live previews of your changes.
> • Find in Page now sits in the Island, and page zoom adjusts right where you are.
> • Reader Mode, Favorites, History, Spaces, Site Protection and Settings have a refreshed look, and pages that can't load explain why more clearly.

**What's New in 2.0** (release notes approved by the owner)

> Reader Mode now shows article dates in a format that matches your language.

**What's New in 1.3** (release notes approved by the owner)

> The Start Page has a new look with the Kickturn wallpaper, a bolder clock and compact shortcut tiles. The orange 2 now appears in the Island. You can still choose your own wallpaper and clock style.

**What's New in 1.2** (release notes; owner-approved 2026-12-13, "your
iPhone" changed to "your device" because the same text shows on iPad):

> Blanc has a new look: a new typeface, new icons, and eight themes to
> choose from in Settings, from Champagne to Midnight, in Light, Dark or
> matching your device. Settings is easier to read, and the page menu now
> says Allow Ads or Block Ads for the site you're on.

**What's New in 1.1.1** (release notes; owner-approved 2026-12-11):

> • Ad and tracker blocking is updated with the latest EasyList and
> EasyPrivacy filter lists.
> • Blanc now removes its old copy of the blocking rules after an update,
> freeing about 50 MB.

**What's New in 1.1** (release notes; owner-approved 2026-11-21, with the
Island section above):

> • A new Island: smaller, shaped like Blanc's Island on the Mac, and only as
> wide as what's in it: Back, the site's icon and the site, and New Tab.
> • Tap the site and the Island grows into a panel just above the keyboard. It
> starts with the page's address: tap it to edit, hold it to copy the link.
> • In a private tab the Island turns dark, and Close Private Tab is first in
> the page menu.

**What's New in 1.0** (release notes):

> The first release of Blanc for iPhone: pair with Blanc on your computer,
> see its tabs, share Spaces, send tabs, and browse with the Island.

## Claims and their evidence

| Claim (as worded above) | Kind | Evidence | Qualification that travels | Verdict |
|---|---|---|---|---|
| Pair by scanning a code from Settings → Sync → Connect your iPhone | Blanc | `PairScanner.swift`, `SyncSettingsView.swift` at `38d17cc61`; desktop Connect your iPhone since v1.45.0 (`docs/marketing-claims.md`, Connect your iPhone); #1235 | Needs Blanc 1.45 or later on the computer for the QR; typing a code works with earlier versions | verified |
| Type a code or use a sync name and passphrase | Blanc | `SyncSettingsView.swift` (`settings.syncCode`, `settings.syncHandle`) at `38d17cc61` | none | verified |
| Sync is end-to-end encrypted; Blanc stores only data it can't read | Blanc | `ios/Blanc/Blanc/Sync/SyncCrypto.swift` (AES-GCM, CryptoKit); the v1 Worker stores ciphertext only (`cloudflare/sync-worker/README.md`); App Privacy item 16 in `app-store-connect.md` | Don't say Blanc can recover a lost sync | verified |
| See the tabs open on each device, under their groups | Blanc | M7a (#1068) tab sync; groups in the snapshot; `TabsManager` remote devices at `38d17cc61` | Only devices with Blanc Sync on and tab sharing on | verified |
| Shared Spaces: chosen Spaces stay the same; off until turned on; Blanc 1.45+ | Blanc | #1247 (M17c) in build 202610292048; desktop Shared Spaces shipped in v1.45.0 (`docs/release-incidents/2026-10-29-v1.45.0.md`); `SharedSpacesSheet.swift` | Desktop: Personal profile only, up to 25 Spaces. Two-device check passed 2026-10-29 | qualified |
| Send the page to another Blanc device; pages sent to you wait on the iPhone | Blanc | `/send` in `SlashCommand.swift`; "Sent to this device" (`copy/messages/en.json`); M7b (#1096, #1088) | Only between devices in the same Sync | verified |
| The Island holds the address and tabs; swipe it to switch tabs | Blanc | `IslandSwipe.swift`, M11 (#1131) | none | verified |
| Palette searches tabs, Favorites and History; slash commands such as /private and /find | Blanc | `QuickSwitcher.swift`, `SlashCommand.swift` at `38d17cc61`; M10 (#1221) | none | verified |
| Private tabs keep no history | Blanc | M9 (#1110): non-persistent `WKWebsiteDataStore`, never in history, session, sync or Recently closed | none | verified |
| Favorites, History, Recently closed, Reader Mode, Find in page, named tab groups | Blanc | `HistoryStore.swift`, `RecentlyClosedStore.swift`, `ReaderMode.swift`, `findInteraction` in `ContentView.swift`, `GroupNameSheet.swift` at `38d17cc61` | none | verified |
| Ads and trackers blocked by default with EasyList and EasyPrivacy; allow a site from the shield | Blanc | `ContentBlocker.swift` (`WKContentRuleList` from `adblock/generated/`), `AdblockExceptions.swift`, the shield chip (M10) | It's a content-rule list with Apple's rule cap (divergence D1–D14 in `spec/`), not desktop's engine; don't compare blocking strength | qualified |
| Open source under MIT; the name and logo stay Bananify Creative's | Blanc | `LICENSE`, `ASSET-LICENSE.md` | Never describe the whole repository as blanket MIT | verified |
| Companion to Blanc for Mac, Windows and Linux | Blanc | Current public desktop release v1.45.0 on all three | none | verified |

**Left out on purpose:** the default browser and passkeys (not in the 1.0 build),
the walkthrough, six languages, Background App Refresh and the share sheet
(M18, merged or in review after build 202610292048: add them only once the
1.0 build has them and they're checked), memory or speed claims, and any
comparison with another browser.

## Screenshots

### Version 2.0

Use eight screenshots each for the 6.9-inch iPhone, 6.3-inch iPhone and
13-inch iPad. The iPhone Duo set starts with five open views followed by
five closed views, bringing the total to 34. Keep the existing app preview.
The files in `app-store/` below belong to the earlier design.

### Version 1.2.1

Use these 34 PNGs in numeric order within each folder. The two Duo folders
share a single App Store Connect set. Place the open display first, as in
1.2. Keep the existing preview video and custom product pages.

| Display | Folder | Pixels | Images |
| --- | --- | --- | --- |
| iPhone 6.9″ | [6.9](app-store/6.9/) | 1320 × 2868 | 8 |
| iPhone 6.3″ | [6.3](app-store/6.3/) | 1206 × 2622 | 8 |
| iPad 13″ | [ipad-13](app-store/ipad-13/) | 2752 × 2064 | 8 |
| iPhone Duo open | [duo-open](app-store/duo-open/) | 2853 × 2007 | 5 |
| iPhone Duo closed | [duo-closed](app-store/duo-closed/) | 1398 × 2034 | 5 |

The artwork uses Champagne and warm ink for the text and background,
with gold and orange striped suns. The headlines and captions have a
14.70:1 contrast ratio. The simulator captures use the iOS app at
`b24f929ad`, sample tabs and Spaces, a simulated paired Mac, and custom
pear wallpapers. The phone sizes share captures. The iPad and both Duo
displays have separate captures.

The checked-in PNGs are the approved exports. The older canvas and
`ios:app-store-screenshots` commands below reproduce the previous designs
and can overwrite these files. Keep their output separate from this set.

### Earlier iPhone screenshots

Six screenshots, designed on the Claude Design canvas **Blanc for iPhone App
Store Screenshots** (<https://claude.ai/artifact/Axk4cZzuRm1ywRbrnxUbhk>,
private) in direction C, "dawn to day", which the owner chose on November 2,
2026: each shot is a step later in one sunrise, headlines in Allo Display (Blubird until December 12, 2026),
the real app in a plain dark frame. The canvas's files are copied in
`docs/ios/app-store/design/` (see its README for changing them).

`npm run ios:app-store-screenshots` captures every phone screen from the real
app (`AppStoreScreenshotsUITests`, from the `-BlancUITestAppStore` seed) on an
iPhone 17 Pro Max simulator, iOS 26.5 by default (27.2+ when that runtime
isn't installed), light, English, then
composes the set (`scripts/ios-app-store-compose.mjs`) at Apple's 6.9" size,
1320 × 2868, in `docs/ios/app-store/6.9/`, and the same design at 6.3",
1206 × 2622, in `docs/ios/app-store/6.3/`. The captures are in
`docs/ios/app-store/captures/`; the script clears only that folder, never
`captures/duo-closed/` or `captures/duo-open/`, which are captured and
composed separately (see iPhone Duo screenshots below).

Re-captured for **1.0.1** on 2026-11-07 against build 202611070455
(`c4d9df3b7`, iOS 27.2, device AB83F495-4C93-4FCE-A5FA-EF8BE662B58F),
after #1402 removed the grid header, Done button and card focus border
(screenshot 5 and the app preview). The iPhone Duo set (below) still shows
the old grid and needs a manual re-capture.

Re-captured for **1.1** on 2026-11-21, every set and the app preview, from
`main` at `f631010dd` (the Island redesign #1682, the address pill #1691 and
the Duo centering #1695), owner-approved the same day. The first screenshot's
Start Page shows the sunrise artwork with the clock solid black and
stretched (owner: the marketing clock is always solid black and stretched),
and no shortcuts or Sent to this device card: the `-BlancUITestAppStore` seed
hands the page the bundled `start-page-sunrise.png` as its photo
(`StartAppearanceStore.seedAppStorePhoto`) and its Start Page answers no top
sites or sent pages (`StartPageBridge`, DEBUG only). The scripts now reinstall
the app before capturing, so an earlier run's Start Page never leaks in, and
skip an on-the-hour status bar time, which `simctl status_bar` refuses.

| # | Headline | Subtitle | The capture |
|---|---|---|---|
| 1 | Everything in one bar | Blanc for iPhone keeps your address and tabs in one bar at the bottom of the screen: the Island. | The Start Page (the time over a sunrise) with the Island |
| 2 | Your computer’s tabs, on your iPhone | Pair with Blanc on your Mac or PC to open its tabs here and get the pages it sends you. | The palette: two pages a MacBook Pro sent, and the MacBook Pro's open tabs |
| 3 | A Space for each part of your day | Keep Work and Trip tabs apart, and share a Space to keep it the same on your computer. | The Spaces menu over a Van Gogh: This iPhone, Work, and Trip shared |
| 4 | Slash commands in the Island | Type / for commands like /private and /history, or type anything to search your tabs, Favorites and History. | The palette listing slash commands |
| 5 | Every tab at a glance, in named groups | See your tabs as cards, and keep the ones that belong together in a group, like Museum day. | The tab grid: paintings from The Met, three in a "Museum day" group |
| 6 | Private tabs keep no history | And ads and trackers are blocked by default, in private tabs too. | A private tab on Van Gogh's Sunflowers, the Island's menu showing Ad & tracker blocking on |

**Pages in the shots:** public-domain paintings from The Met's open-access
collection (metmuseum.org, the owner's choice on November 2, 2026, as for
the desktop Media page) and blanc.day. Never Wikipedia (owner, November 2,
2026). The seeded MacBook Pro, its tabs and sent pages, and the Spaces are
test data in the app's own UI; no sync account or person's data appears.

### Caption claims

Checked against the 1.0 build (`84f861dfc`, TestFlight 1.0 (202611030404)),
under [`docs/marketing-claims.md`](../marketing-claims.md). None mentions the
default browser, website passkeys, or Blanc for iPhone being on the App Store.

| Claim | Evidence | Qualification that travels | Verdict |
|---|---|---|---|
| “Everything in one bar” (replaced the retired tagline, owner, December 12, 2026) | The Island holds the address and tabs, below | none | verified |
| The Island holds the address and tabs, at the bottom | `ContentView.swift` Island (`pill.palette`, `pill.tabs`), `IslandSwipe.swift` | none | verified |
| Pair with Blanc on a Mac or PC; open its tabs; get the pages it sends | Table above: pairing, other devices' tabs, Send a tab | The computer needs Blanc 1.45+ for the QR code and its tab sharing on | qualified |
| Keep Work and Trip apart; share a Space so it stays the same on the computer | Spaces (M17), Shared Spaces (#1247, desktop v1.45.0) | Shared Spaces is off until turned on; Blanc 1.45+ on the computer | qualified |
| Type / for commands like /private and /history; search tabs, Favorites and History | `SlashCommand.swift`, `QuickSwitcher.swift` | none | verified |
| Tabs as cards; named groups | `TabGridView.swift`, `GroupNameSheet.swift` | none | verified |
| Private tabs keep no history | M9 (#1110) | none | verified |
| Ads and trackers blocked by default, in private tabs too | `BlancSettings.adblockEnabled = true`; `TabsManager.createTab` adds the rule list to private tabs too | EasyList and EasyPrivacy as a content-rule list (Apple's rule cap); don't compare blocking strength | qualified |
| Pull down to reload (preview) | F56, #1321 (`TabModel.swift` refresh control), in `84f861dfc` | none | verified |

## App preview

One 6.9" app preview, `docs/ios/app-store/preview/blanc-preview.mp4`
(886 × 1920, 30 fps, H.264 about 11 Mbps, silent stereo AAC, 15 to 30 s), made
by `npm run ios:app-store-preview`: `AppStorePreviewUITests` plays a tour of
the real app on the same simulator while `simctl` records it, and
`scripts/ios-app-store-preview-cut.mjs` cuts it, speeding it up evenly only
if it runs past 29 s, and sets the captions in
`docs/ios/app-store/preview/captions.json` over it in Allo Display. The tour: the
Island on a Van Gogh, swiping it between tabs, pull to refresh, the tab
grid, switching to the Trip Space, the MacBook Pro's tabs and sent pages, and
the Start Page. Its poster frame is `blanc-preview-poster.png`. Re-recorded
for 1.0.1 on 2026-11-07, same build and device as the screenshots above;
`previewFrameTimeCode` was kept at `00:00:05:01` for the App Store Connect
thumbnail.

## iPhone Duo screenshots

See [version 2.0](#screenshots) for the new set. Earlier versions follow.

Apple's `APP_IPHONE_DUO` set holds both Duo displays, ten shots at most:
five unfolded (inner display, landscape, 2853 × 2007: the Start Page,
Spaces, slash commands, the tab grid, private tabs) and five folded (outer
display, 1398 × 2034: the Start Page, your computer's tabs, Spaces, the tab
grid, private tabs). They're artboards on the canvas's "iPhone Duo"
page (`docs/ios/app-store/design/project/Duo*.dc.html`), with the iPhone
shots' captions and skies, and `scripts/ios-app-store-compose.mjs` renders
them with the rest, sorting each artboard into a set by its size. The captures are in
`docs/ios/app-store/captures/duo-closed/` (from `AppStoreScreenshotsUITests`
on an iPhone Duo simulator) and `duo-open/`. XCUITest screenshots of the
unfolded inner display come out black, so those were taken with Device Hub's
Screenshot button while the test waited (`BLANC_SHOTS_BY_HAND=1`); for 1.1
the Claude Code iOS Simulator tool's screenshot, which captures the inner
display at 2853 × 2007, stood in for Device Hub. The
unfolded "your computer's tabs" shot is left out: the test can't yet scroll
the unfolded palette panel to the MacBook Pro's tabs.

The App Store header and search-results art (`blanc-app-store-header-5244x2950.png`)
was removed from the listing on November 3, 2026, at the owner's request.

## iPad screenshots

See [version 2.0](#screenshots) for the new set. Earlier versions follow.

Seven 13" iPad screenshots (Apple's `APP_IPAD_PRO_3GEN_129` set, landscape
2752 × 2064), for the first App Store version that supports iPad. App Store
Connect accepts an iPad build for review only with these, and once a version
supports iPad no later version can drop it. The owner chose the layout on
November 12, 2026 (layout C of three mockups: landscape, the caption
centered above a large iPad) and asked for the Start Page clock in solid
color rather than Liquid Glass, which the App Store seed now sets. Same
direction as the iPhone set: dawn to day across the seven, Allo captions,
the real app in a plain dark frame.

`npm run ios:app-store-screenshots -- --ipad` captures every screen from the
real app (`AppStoreIPadScreenshotsUITests`, from `-BlancUITestAppStoreIPad`:
the iPhone seed plus three more paintings loose before the group, so the
wider grid fills a row) on its own "Blanc App Store iPad 13" simulator (iPad
Pro 13-inch (M5), iOS 27.2) set to Full Screen Apps, turned to landscape,
light, English, then composes the canvas copy's iPad artboards
(`docs/ios/app-store/design/project/IPad*.dc.html`) alone into
`docs/ios/app-store/ipad-13/`; the iPhone and Duo sets are not touched. The
captures are in `docs/ios/app-store/captures/ipad-13/`.

| # | Headline | Subtitle | The capture |
|---|---|---|---|
| 1 | Everything in one bar | Blanc for iPad keeps your address and tabs in one bar at the bottom of the screen: the Island. | The Start Page (the time in solid color over a sunrise) with the Island |
| 2 | Two tabs, side by side | Split View shows two pages at once and keeps them together as one. | Split View: Wheat Field with Cypresses beside Under the Wave off Kanagawa |
| 3 | Look without leaving the page | Glance opens another tab in a card over the one you’re on. | Sunflowers in a Glance card over Wheat Field with Cypresses |
| 4 | Your computer’s tabs, on your iPad | Pair with Blanc on your Mac or PC to open its tabs here and get the pages it sends you. | The palette panel: this iPad's tabs and the MacBook Pro's open tabs |
| 5 | Every tab, in named groups | See your tabs as cards, and keep the ones that belong together in a group, like Museum day. | The tab grid: eight paintings from The Met, three in a "Museum day" group |
| 6 | A Space for each part of your day | Keep Work and Trip tabs apart, and share a Space to keep it the same on your computer. | The Spaces menu over a Van Gogh: This iPad, Work, and Trip shared |
| 7 | Private tabs keep no history | And ads and trackers are blocked by default, in private tabs too. | A private tab, the Island's menu showing Ad & tracker blocking on |

**Pages in the shots:** as for the iPhone set (The Met's public-domain
paintings, blanc.day; never Wikipedia), plus The Harvesters, The Dance Class
and The Card Players, each public domain in The Met's collection API on
November 12, 2026. The private tab shows noddingoffapp.com, as on the
iPhone.

### iPad caption claims

Captions 1 and 4 to 7 are the iPhone set's, with "iPad" for "iPhone"; their
evidence and qualifications are in the iPhone table above. New for iPad,
checked against Blanc for iPad (bnfy/blanc#1479, main at `65428e44a`), which
1.0.3 ships:

| Claim | Evidence | Qualification that travels | Verdict |
|---|---|---|---|
| Split View shows two pages at once and keeps them together as one | `SplitModel.swift` ("two tabs side by side, kept as one item"), `SplitViewUITests` | Wide layouts only (an iPad, the Duo's inner display); two panes | verified |
| Glance opens another tab in a card over the current page | `GlanceCard.swift`, `GlanceUITests` | Wide layouts only | verified |
| The Island holds the address and tabs at the bottom, on iPad | `IslandLayout.swift` (the iPad Island matches the iPhone's since #1479) | none | verified |
| The palette shows a paired computer's tabs on iPad | `AppStoreIPadScreenshotsUITests.test4Palette` | As on iPhone: Blanc 1.45+ on the computer, its tab sharing on | qualified |

None mentions the default browser, website passkeys, or an App Store release
of Blanc for iPad.

**Sign-off:** the owner approved this set of seven, as committed in
`docs/ios/app-store/ipad-13/`, on November 12, 2026 ("Approve the set"), for
iPhone/iPad 1.0.3, the first version with iPad support. Captured that day on
iOS 27.2 (24B8117) from `claude/ios-ipad-support` at `4db9ce32e` (#1479's
last commit) plus this set's seed changes; #1480, merged after it, changes
only the left and right page insets, which are zero on iPad. Not uploaded to App Store Connect from here.

## Custom product pages

Three custom product pages, each for a place that sends people to the App
Store, so the first screenshots they see answer what brought them. Each page
keeps the default page's design (dawn to day, Allo captions, the real app
in a plain dark frame) and the same captures, in a different order with
captions for that audience. They're on the screenshots canvas, one canvas
page each ("Custom page · …"), and render into
[`app-store/custom-pages/`](app-store/custom-pages/) (its README says how).
Drafted and approved by the owner on November 3, 2026, and uploaded to App
Store Connect the same day as drafts (not submitted):

| Page | Page id | State on November 3, 2026 |
|---|---|---|
| Blanc on your computer | `de631766-0439-4f00-afe3-8d95512942f0` | Prepare for Submission |
| Spaces and groups | `b6d854a6-9fbd-4cbf-ab4e-08feb5af8019` | Prepare for Submission |
| Private browsing | `ade1d24b-9477-4ac3-8a64-d425d35177f0` | Prepare for Submission |

Each link is `https://apps.apple.com/us/app/blanc-web-browser/id6828027794?ppid=<page id>`,
which works only once the page is approved and 1.0 is released.

| Page (reference name) | For | Promotional text (170 max) |
|---|---|---|
| Blanc on your computer | People who already use Blanc on a Mac or PC: blanc.day's iPhone links, the desktop app's Connect your iPhone, What's New pages, the newsletter, r/blancbrowser | Use Blanc on your Mac or PC? Scan the code in its Settings → Sync, and your computer’s tabs, the pages it sends and the Spaces you share are on your iPhone too. (160) |
| Spaces and groups | People who keep a lot of tabs: blanc.day's Spaces and Arc alternative pages, posts about organizing tabs | Give each part of your day a Space, like Work or Trip. Keep tabs that belong together in named groups, and share a Space to keep it the same on your computer. (158) |
| Private browsing | People looking for a private browser: blanc.day's private tabs and privacy pages, privacy-minded communities | Private tabs keep no history, and their cookies and site data go when the last one closes. Ads and trackers are blocked by default, and Sync is end-to-end encrypted. (165) |

**Shot order.** Headlines in order; the captures are the default page's.

| # | Blanc on your computer | Spaces and groups | Private browsing |
|---|---|---|---|
| 1 | Pair with Blanc on your computer (desktop Connect your iPhone + your computer's tabs) | A Space for each part of your day (Spaces) | Private tabs keep no history (private tab) |
| 2 | Share a Space with your computer (Spaces) | Tabs that belong together, in a group (tab grid) | Everything in one bar (Start Page) |
| 3 | Everything in one bar (Start Page) | Your computer’s tabs, on your iPhone | A private tab is a /private away (slash commands) |
| 4 | Slash commands in the Island | Slash commands in the Island | Every tab at a glance, in named groups |
| 5 | Every tab at a glance, in named groups | Everything in one bar | A Space for each part of your day |
| 6 | Private tabs keep no history | Private tabs keep no history | Sync that Blanc can’t read (your computer's tabs) |

The first shot of "Blanc on your computer" sets the desktop's own capture of
Connect your iPhone (`site/public/feature-captures/connect-your-iphone-v1.45.0.png`,
Blanc 1.45.0 on a Mac) behind the iPhone's palette with the MacBook Pro's
tabs. Captions repeated from the default page keep its evidence (Caption
claims, above).

### Custom page claims

The claims that are new on these pages, checked against the 1.0 build
(`84f861dfc`) and `docs/marketing-claims.md`. None mentions the default
browser, website passkeys, or the App Store.

| Claim | Evidence | Qualification that travels | Verdict |
|---|---|---|---|
| Scan the code in Blanc's Settings → Sync on a Mac or PC | Connect your iPhone, desktop v1.45.0 (`docs/marketing-claims.md`); `PairScanner.swift` | Blanc 1.45 or later on the computer | qualified |
| Then the computer's tabs, the pages it sends and the Spaces you share are on the iPhone | Claims table above: other devices' tabs, Send a tab, Shared Spaces | Tab sharing on; Shared Spaces off until turned on | qualified |
| Choose the Spaces to share; open, close or move a tab on one device and the other follows | `SharedSpacesSheet.swift`, #1247; desktop Shared Spaces v1.45.0 | Never "instantly" or "in real time": the computer checks every 15 seconds while a window is in front (v1.46.0) | qualified |
| Switch between Spaces from the Island | `SpaceMarkButton` in the Island (`ContentView.swift`), the Spaces menu | none | verified |
| Name a group, like Museum day, and see every tab as a card | `GroupNameSheet.swift`, `TabGridView.swift` | none | verified |
| Private tabs' cookies and site data go when the last one closes | `TabsManager.privateDataStore`: one `WKWebsiteDataStore.nonPersistent()` for every private tab, dropped when the last private tab closes and when Blanc quits | none | verified |
| A private tab is a /private away; type it in the Island | `/private` in `SlashCommand.swift`, the palette | none | verified |
| Sync is end-to-end encrypted, so Blanc stores only data it can't read | Claims table above (SyncCrypto, the v1 Worker) | Never say Blanc can recover a lost sync | verified |
| Ads and trackers are blocked by default (private promotional text) | Claims table above | Content-rule list with Apple's rule cap; don't compare blocking strength | qualified |

### Putting them in App Store Connect

Only with the owner's yes, and they can't be seen until 1.0 is released.
Steps 1 and 2 were done through the API on November 3, 2026; step 4's
submission waits for the owner.

1. For each page, Create Custom Product Page from blank, with its reference
   name above, English (U.S.) only.
2. Promotional text from the table; the 6.9" set from
   `custom-pages/<page>/6.9/` and the 6.3" set from `custom-pages/<page>/6.3/`,
   in file order. iPhone Duo gets the default page's Duo sets unchanged
   (`duo-closed/`, `duo-open/`), as no page-specific Duo shots exist yet. No
   app preview for now (my call): the default page's preview opens on the
   Island, not on each page's subject.
3. No deep link: Blanc for iPhone has no link that opens pairing or a
   Space, so Open lands on the app as usual.
4. Submit the three for review together. Once approved, each has a link
   (`https://apps.apple.com/app/id6828027794?ppid=<page id>`); add a
   campaign token (`&ct=<channel>`) per place it's posted, so App Analytics
   can tell blanc.day, the desktop app and Reddit apart.

**Version 2, for 1.1 (November 22, 2026).** Once 1.1 was on sale, each page got
a new version through the API with its promotional text unchanged: the 1.1
renders of its own 6.9" and 6.3" sets (#1698, in file order) and 1.1's ten Duo
shots. 1.1 supports iPad, so App Review now requires a 13" iPad set on each
page too; none exists per page, so each takes the default page's seven
(`ipad-13/`), its own subject first (my call): Your computer's tabs, Private
tabs, Spaces, then the rest in file order. Every upload was checked against
the local files by checksum and order, and the three were submitted together
on November 22, 2026 (review submission
`19db3167-a1f8-4255-a191-95e82026eda6`). App Review approved all three by
November 23, 2026, as the owner reported that day: each version 2 reads
Approved and each version 1 Replaced with New Version, and all three pages are
visible.

| Page | Version 2 id |
|---|---|
| Blanc on your computer | `ccef8cc3-123b-40c3-903f-7c05e005adc4` |
| Private browsing | `de92ade8-7977-45b2-b5b4-8cd3a1d4ff2d` |
| Spaces and groups | `ac4e9552-87ef-4305-b432-575a7ee549eb` |
