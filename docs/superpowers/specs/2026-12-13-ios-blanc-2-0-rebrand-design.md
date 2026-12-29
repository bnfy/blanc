# Blanc 2.0 rebrand for the iPhone and iPad app

Date: December 13, 2026. Status: approved by the owner on December 13, 2026.

## Intent

The Blanc 2.0 rebrand (owner decisions of December 11, 2026; plan
`docs/design-system/BLANC-2.0-REBRAND-SCOPING.md` on `chromium/next`) gives
the desktop betas, the website, email and Android's Start Page Blancmail's
visual language: the Allo typeface, eight color themes with Champagne first,
the sculpted Blanc wordmark and the open-sea Start Page. The iPhone and iPad
app (`ios/Blanc/`) has only the rebrand's Hairline icons (#1945). This design
brings the rest of the rebrand to it, so Blanc looks like one product on
every device a person uses, and a theme chosen on one device follows them to
the others.

## Decisions already made

- **All eight themes** (owner, December 13, 2026): Champagne, Golden,
  Monochrome, Midnight, Sage, Terracotta, Obsidian and Muted Blues, each in
  Light and Dark, chosen in Settings and synced.
- **Colors come from the shared tokens** (owner, December 13, 2026):
  `tokens/tokens.json`'s `visualThemes`, the same source as the desktop
  pages, the fork's Settings and Android's Start Page. Not a copy of
  Blancmail's `MailThemeTokens.swift`.
- Rebrand decisions that already bind every platform: Allo Variable 1.2.3
  (SIL OFL 1.1) replaces Instrument Sans; the wordmark is the custom
  `B-l-a-n-c` lettering with the unaltered gold Sunrise
  (`docs/design-system/wordmark/`, `assets/sunrise-mark.lock.json`); no
  tagline anywhere (retired December 12, 2026); Hairline icons (done).

## Goals

1. Every Blanc-drawn surface on iPhone and iPad draws in the chosen theme:
   the Island and its menus, the palette (⌘L-equivalent) sheet, tab grid,
   Spaces, Glance, notices, Settings and its pages, the welcome walkthrough,
   load-failure views, and the web pages the app serves (Start Page,
   History, Favorites, Shortcuts).
2. Allo replaces Instrument Sans in all of that text, with the rebrand's
   type roles (`docs/design-system/DESIGN-SYSTEM.md` §2), scaled with
   Dynamic Type as today.
3. Settings → Appearance offers the eight themes beside Light, Dark and
   System, with the same names as the desktop.
4. The theme syncs as `visualTheme`, the key the desktop fork already syncs
   (`chromium/blanc/browser/sync/desktop_sync_settings.cc`), both ways.
5. The new Start Page (Allo clock, open-sea wallpaper, Champagne) on iPhone,
   keeping the iPhone's Liquid Glass clock.
6. The Blanc wordmark appears where people meet the brand: the first card of
   the welcome walkthrough and Settings → About.
7. Ships in one App Store version (the first after 1.1.1, expected 1.2) with
   retaken App Store screenshots.

## Non-goals

- The desktop's closed-Island design (Direction D site-icon tiles). The
  iPhone's Island is an address capsule and stays one.
- Replacing Liquid Glass on iOS 26. The Island and its floating surfaces stay
  glass; the theme colors what sits on and behind them.
- App icon changes. The icon catalog (Sunrise default, #1947) is separate.
- Blancmail's card on the iPhone Start Page (still suppressed).
- Changing the shipping Electron app's pages (`src/renderer/pages/`), which
  must keep their current look.

## Anti-goals (a failure even if it works)

- A second copy of the palette in Swift that has to be kept in step by hand.
- Any text or control below WCAG AA in any theme and appearance
  (4.5:1 text, 3:1 UI), including the Island's text over glass.
- A theme that changes on one device and silently fails to apply, or bounces
  back, on another.
- Labels clipped by Allo's wider setting in any shipped language (de, es,
  fr, it, pt-BR).
- A public claim about any of this before the App Store version ships it.

## Constraints

- **Source of truth lives on `chromium/next`.** The iPhone builds from
  `main`; `tokens/tokens.json`'s `visualThemes`, the fork's pages and the
  Android Start Page copy reach `main` with beta.19's tag-to-`main` merge.
  This work starts after that merge. The shared generator changes
  (`tokens/build.mjs`, `settings-schema`) land on `main` right after it, and
  `main` is merged back into `chromium/next` as after every tag merge.
- **The merge itself changes the iPhone's Start Page.** The Xcode project
  references `chromium/blanc/android/pages/start/` directly (a folder
  reference, nothing is copied), so beta.19's merge brings the new page to
  any iPhone build from `main` at once: the old `.woff2` faces are removed,
  the wallpapers become `.jpg` (the App Store seeding in
  `BrowserServices.swift:58` loads `start-page-sunrise.png`), and Customize
  writes `newtabClockFont: "allo"`, which `StartAppearanceStore` drops.
  beta.19's tag-to-`main` PR carries the minimal iPhone fixes for those three
  (Claude's call), so `main` stays shippable; the rest of this design follows.
- `ios/Blanc/Tokens.swift` is a symlink to `tokens/generated/Tokens.swift`,
  already in the app target; app code uses only its `BlancTheme` type
  (`SettingsStore.resolvedTheme`). On `chromium/next` its `visualThemes` are
  string dictionaries with 19 roles per plane, six of them CSS strings
  (`rgb(… / 0.055)`, shadows) that `Color(blancHex:)` can't read, and the
  private set has only four planes, the rest coming from Dark. Its generator
  (`tokens/build.mjs`) is shared with the desktop and Android and guarded by
  `tokens/build.mjs --check` in `substrate:check`.
- iOS 18.4 minimum; Liquid Glass only on iOS 26 (`IslandSurface.swift`
  falls back to `style.raised` earlier).
- Private tabs are always dark (`IslandScheme.swift`); the tokens carry
  `privatePlanes` for that.
- Fonts are registered in code with `CTFontManagerRegisterFontsForURL`
  (`BrowserStyle.registeredFonts`), not `UIAppFonts`.
- Settings keys come from `settings-schema/schema.json`
  (`settings-schema/generated/BlancSettings.swift`, symlinked into the app).

## Approaches considered

1. **Shared tokens (chosen).** `BrowserStyle` becomes theme-aware and reads
   `BlancTokens.visualThemes`. One palette for every Blanc app; the contrast
   gate (`tokens/contrast.test.mjs`) covers the iPhone's values for free.
   Costs a richer Swift output from `tokens/build.mjs`.
2. **Blancmail's Swift theme code.** Fastest start and proven on iPhone, but
   a second copy of the palette in another repository; the Golden dark gold
   accent of December 13 already had to be changed in both. Rejected by the
   owner.
3. **iPhone-only palette.** Hand-tuned per platform. Drifts by design;
   rejected (anti-goal 1).

## The design

### Colors

- `tokens/build.mjs` emits, beside the existing dictionaries, a typed Swift
  palette: a `BlancVisualTheme` enum (the eight ids plus
  `visualThemeAliases`) and a struct per plane holding the hex color roles
  (`accent`, `canvas`, `glyph`, `ink`, `mutedSurface`, `onAccent`, `paper`,
  `rowHover`, `secondary`, `selected`, `separator`, `surface`, `toggleOn` and
  any other hex role), skipping the CSS-string roles. Private is Dark with the
  private planes laid over it, as the CSS does. `--check` guards it.
- `BrowserStyle` takes `(scheme, visualTheme, isPrivate)` and maps its
  existing fields onto token roles: `background`→`canvas`, `surface`→
  `surface`, `raised`→`paper`, `border`→`separator`, `text`→`ink`,
  `secondary`→`secondary`, `selection`→`selected`, `controlFill`→`toggleOn`,
  plus new `accent`/`onAccent`. Keep its field names so the 17 files that use
  it change only where they hard-code colors.
- The theme reaches views through the SwiftUI environment (one
  `EnvironmentValues` entry set at `WindowRoot`), so `BrowserStyle(scheme:)`
  call sites pick it up without threading a parameter.
- Hard-coded colors outside `BrowserStyle` (about 16 lines in 8 files:
  `Color.black/.gray/.primary/.secondary`, `.systemBackground`,
  `Color(.systemGray)`, `Color.accentColor`) move onto roles where they draw
  Blanc chrome; system controls Apple draws keep Apple's colors.
- Space and group colors keep their own identity hexes
  (`SpaceTile.swift`, `GroupHeader.swift`), with the desktop's readability
  guard for ink on them.
- Glass: on iOS 26 the Island stays `glassEffect(.regular)`; its text uses
  the theme's `ink`, and accents on glass take the desktop's deeper glass
  accent (half ink in Light, owner decision of December 13, 2026). Before
  iOS 26 the Island's solid fallback takes `paper` and `separator`.

### Type

- Bundle Allo as a TTF (Blancmail's iPhone app ships `Allo.ttf` and a
  SwiftUI type style that sets its axes: `native/MailMVP/Views/
  MailTypeStyle+SwiftUI.swift` in bnfy/blanc-mail, a reference for the axis
  handling only). Add a checksum test for it (none of the iPhone's fonts is
  pinned today; the desktop's `clock-font.test.js` is the pattern), and ship
  `allo-OFL.txt` in the app's notices.
- `BrowserStyle.font(_:semibold:relativeTo:)` keeps its signature and returns
  Allo at `ROND 50` with `clig`/`calt` off; add a small role API for the
  rebrand's display role (weight 900, `ROND 10`) used by sheet titles and the
  walkthrough. Numbers that line up in columns (counts, times) use `tnum`.
- Remove the Instrument Sans files once nothing uses them.
- Clock (Claude's call, following the Android Start Page the owner approved
  on December 13, 2026): the default face becomes Allo, as the fork's
  Customize has it; Roboto Flex stays offered; saved Instrument, Condensed
  and Inter choices map to Allo as the fork maps them, and `ClockInstrument`
  and `ClockInter.ttf` go. People who never chose a face move from the
  iPhone's tall Flex default to the fork's default. The clock stays Liquid
  Glass.

### Pages

- **Start Page:** it arrives with the merge (above); update `ios-start.css`
  where the new page's layout needs it. The page follows `data-visual-theme`
  on its root element (`newtab.js`), so the iPhone sets that attribute from
  the chosen theme (not `StartPageBridge.installedTheme`, which is the
  desktop's installed Web Store theme).
- **History, Favorites, Shortcuts** (Claude's call): keep today's pages and
  behavior, and theme them. They stay the bundled copies they are, and gain
  Allo and the eight themes through `ios-pages.css` and the shared
  `visual-themes.css`. Adopting the fork's desktop sheet pages instead would
  mean reworking the page bridge and adding Favorites folders on iPhone, a
  feature rather than a rebrand, for another time. Mahjong stays as today.
- The page bridge tells every page the theme (`data-visual-theme`) and
  updates open pages when it changes.

### Settings and sync

- Add `visualTheme` to `settings-schema/schema.json` (eight values, default
  `champagne`, aliases accepted on read), generated into Swift and Kotlin.
- Settings → Appearance: a Theme section with the eight themes as small
  swatch tiles (the desktop's 2×4 grid, adapted to the sheet's width), above
  the existing Light/Dark/System picker. Names match the desktop's strings in
  all six languages.
- Sync sends and receives `visualTheme` with the existing settings clock
  (`BrowserServices.swift` beside `theme`); an unknown value is ignored and
  kept, never overwritten.

### Wordmark

- The welcome walkthrough's first card shows the stacked wordmark (S2) in
  place of the app-icon preview, and Settings' existing About section is
  headed by the horizontal wordmark (H3). They use the fixed light and dark
  wordmark files from `docs/design-system/wordmark/` (lettering `#24211F` /
  `#F8F2E8`, the gold Sunrise embedded as an image), as the website and
  email do, not the theme's `ink` (Claude's call).

### App Store

- Retake the App Store screenshots (`BlancUITests/AppStore*UITests.swift`)
  in Champagne after the change; captions follow the website's Allo art
  (#1951). What's New text for the version is the owner's to approve.

## Verification

- Swift tests: palette lookup for every theme × appearance × private,
  `visualTheme` decode with aliases and unknown values, font registration
  and roles, `BrowserStyleTests` and `ThemeTests` updated.
- A Swift (or generated-token) contrast test for the iPhone's own pairings:
  `ink` on `paper`/`surface`/`canvas`, `onAccent` on `accent`, the switch's
  `toggleOn` track against the surface it sits on (at least 3:1; every theme
  is 3.4:1 or more), and glass-accent text against the mid-gray page the
  desktop's glass check used. The white knob on the track is not tested: it
  is about 2.9:1 in Champagne and Obsidian Dark, the state shows through the
  track, and Apple's own switch is about 2.2:1 there (Claude's call).
- Truncation: the iPhone UI tests in every shipped language at the largest
  non-accessibility Dynamic Type size, checking the Island, palette rows,
  Settings rows and walkthrough for clipped labels.
- `MobileStartPageTests` and `phone-start-clock.test.js` updated for the new
  page; a sync round trip of `visualTheme` with a desktop peer.
- Before-and-after captures on an iPhone and an iPad simulator, Light and
  Dark, for the owner's approval, as for the other platforms.

## Left to the builder

- Exact swatch tile size and layout in Settings.
- Which hard-coded system colors stay Apple's (pickers, disclosure chevrons,
  toggles' knobs) versus move to roles.
- Whether the type role API is an enum or static functions.
- Order of work, as long as each step builds and its tests pass.
