# iPhone and iPad Blanc 2.0 Rebrand Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the iPhone and iPad app the Blanc 2.0 look (eight synced themes with Champagne first, Allo, the new Start Page, the wordmark) from the same tokens and pages the desktop betas and Android use.

**Architecture:** `tokens/build.mjs` gains a typed Swift palette (`BlancVisualTheme`, `BlancPalette`) generated from `tokens/tokens.json` `visualThemes`; `BrowserStyle` reads it through a SwiftUI environment value set at `WindowRoot`; the chosen theme is a `SettingsStore` field that syncs as `visualTheme`; web pages get the theme as `data-visual-theme` and the shared `visual-themes.css`. Allo is bundled as a TTF built by the existing `scripts/build-allo-fonts.py` from the pinned release.

**Tech Stack:** Swift/SwiftUI (iOS 18.4+), WKWebView pages, Node generators (`tokens/build.mjs`, `settings-schema/build.mjs`), Python fontTools, XCTest, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-13-ios-blanc-2-0-rebrand-design.md` (approved December 13, 2026).

## Global Constraints

- Starts after beta.19's tag-to-`main` merge. Task 1 is committed on that merge PR's branch; Tasks 2–9 on a branch cut from `main` after it merges, and `main` is merged back into `chromium/next` afterwards.
- iOS 18.4 minimum. Liquid Glass (`glassEffect`) only on iOS 26; earlier systems use the solid fallback.
- Theme ids, exactly: `champagne`, `golden`, `monochrome`, `midnight`, `sage`, `terracotta`, `obsidian`, `muted-blues`. Default `champagne`. Aliases read, never written: `neutral`→`monochrome`, `sunrise`→`champagne`.
- Theme names, untranslated in every language (as `chromium/blanc/settings-strings.json` `themeNames`): Champagne, Golden, Monochrome, Midnight, Sage, Terracotta, Obsidian, Muted Blues.
- Private tabs are always dark: the theme's `privatePlanes` laid over its `dark` plane.
- Allo Variable 1.2.3, source SHA-256 `6a83a31e89f416bf843ec00ca03c54c85747409e2a4ec8c763313ae0feb75df2`. UI text `ROND 50`; display role weight 900, `ROND 10`; `clig` and `calt` off; `tnum` for numbers that line up.
- Sync key `visualTheme`: send only canonical ids; accept aliases; an unknown value is neither applied nor overwritten.
- No tagline anywhere. The wordmark uses the fixed light and dark files.
- Contrast: text 4.5:1, UI parts 3:1, in every theme × Light/Dark/private.
- JS tests run only as `node --test -- <files named literally>`; never a glob, never a whole suite, never anything that launches Electron. iOS tests run with `xcodebuild test -project ios/Blanc/Blanc.xcodeproj -scheme Blanc -destination 'platform=iOS Simulator,name=iPhone 17' -only-testing:BlancTests/<Class> CODE_SIGNING_ALLOWED=NO`.
- Commit messages carry no model names and no Co-Authored-By line.
- No public claim (site, App Store text, posts) until the App Store version ships it.

## Review Focus

1. **A synced theme this build doesn't know** (a ninth theme from a newer desktop): the iPhone keeps its current theme, keeps the value, and never syncs a different value back over it. Test in Task 3.
2. **Private tabs under every theme**: the Island, palette and pages of a private tab stay dark, whichever theme and system appearance are chosen. Test in Task 4.
3. **Changing the theme with pages open**: an open Start Page, History page and every other window repaint without a reload. Test in Task 7.
4. **German at the largest Dynamic Type size before the accessibility sizes**: Island domain, palette rows, Settings rows and walkthrough labels don't clip. Test in Task 9.
5. **iOS 18 (no Liquid Glass)**: the Island's solid fallback meets contrast in every theme. Test in Task 4.

---

### Task 1: The fork Start Page's arrival, the clock and Allo (on the tag-to-`main` merge branch)

The merge brings `chromium/blanc/android/pages/start/` with `.jpg` wallpapers, no Instrument/Inter/Caveat `.woff2` and a Customize that writes `newtabClockFont: "allo"`. The Xcode project references that folder directly (`project.pbxproj:66`).

**Files:**
- Modify: `scripts/build-allo-fonts.py` (add a TTF output)
- Create: `ios/Blanc/Blanc/Fonts/AlloVariable.ttf` (built), `ios/Blanc/Blanc/Fonts/allo-OFL.txt` (copy of `src/renderer/pages/allo-OFL.txt`)
- Modify: `ios/Blanc/Blanc/Fonts/README.md`, `ios/Blanc/Blanc.xcodeproj/project.pbxproj` (add the TTF and licence; remove `ClockInstrument.ttf`, `ClockInter.ttf`)
- Modify: `ios/Blanc/Blanc/BrowserServices.swift:58` (`start-page-sunrise` `jpg`)
- Modify: `ios/Blanc/Blanc/StartAppearanceStore.swift` (defaults, `sanitizeClock`)
- Modify: `ios/Blanc/Blanc/NativeClockOverlay.swift:60-62`, `ios/Blanc/Blanc/SettingsSheet.swift:55-56`, `ios/Blanc/Blanc/StartPage/ios-start.css:240`
- Test: `ios/Blanc/BlancTests/NativeClockOverlayTests.swift`, `ios/Blanc/BlancTests/MobileStartPageTests.swift`, `test/unit/ios-allo-font.test.js` (new)

**Interfaces:**
- Produces: `BrowserStyle.alloPostScriptName: String` (the TTF's name-table ID 6, read with fontTools when built) and the TTF registered with the app's other fonts; `StartAppearanceStore.defaults == ["newtabClockFont": "allo", "newtabClockHeight": 100, "newtabClockStyle": "glass", "newtabClockWeight": 450]`; clock font values are exactly `"allo"` and `"flex"`.

- [ ] **Step 1: Write the failing tests**

```swift
// NativeClockOverlayTests
func testClockFacesAreAlloAndFlex() {
    for font in ["allo", "flex"] { XCTAssertNotNil(NativeClockOverlay.font(named: font, size: 80), font) }
}
// MobileStartPageTests
func testOldClockFacesBecomeAllo() {
    for old in ["instrument", "condensed", "inter", "allo"] {
        XCTAssertEqual(StartAppearanceStore.sanitizeClock(["newtabClockFont": old])["newtabClockFont"] as? String, "allo")
    }
    XCTAssertEqual(StartAppearanceStore.sanitizeClock(["newtabClockFont": "flex"])["newtabClockFont"] as? String, "flex")
    XCTAssertNil(StartAppearanceStore.sanitizeClock(["newtabClockFont": "caveat"])["newtabClockFont"])
}
func testDefaultClockIsAllo() {
    XCTAssertEqual(StartAppearanceStore.defaults["newtabClockFont"] as? String, "allo")
}
func testAppStoreWallpaperIsBundled() {
    XCTAssertNotNil(Bundle.main.url(forResource: "start-page-sunrise", withExtension: "jpg", subdirectory: "start"))
}
```

`test/unit/ios-allo-font.test.js`: `python3 scripts/build-allo-fonts.py --check` exits 0, and `ios/Blanc/Blanc/Fonts/AlloVariable.ttf` exists, starts with the TrueType tag `00 01 00 00`, and the pbxproj lists it and not `ClockInstrument.ttf`/`ClockInter.ttf`. Change `NativeClockOverlayTests.swift:8` and `MobileStartPageTests.swift:106` loops to `["allo", "flex"]`.

- [ ] **Step 2: Run them and see them fail**

Run: the `xcodebuild test … -only-testing:BlancTests/NativeClockOverlayTests -only-testing:BlancTests/MobileStartPageTests` command; then `node --test -- test/unit/ios-allo-font.test.js`.
Expected: FAIL (no `"allo"` face, defaults are `flex`, no TTF).

- [ ] **Step 3: Implement**

- `build-allo-fonts.py`: `build_font(source, output, flavor)`; write the same subset with `flavor=None` to `ios/Blanc/Blanc/Fonts/AlloVariable.ttf` and include it in `--check`. Run it with `--zip` pointing at the Allo 1.2.3 release.
- `sanitizeClock`: `allo|instrument|condensed|inter`→`"allo"`, `flex`→`"flex"`, as `billboard_clock_settings.inc:7-9`. Run it over saved values on load too, so stored `instrument` reads as `allo`.
- `NativeClockOverlay`: `"allo"`→Allo, `"flex"`→`ClockFlex`; delete the other cases and their files, the `SettingsSheet` labels and the `ios-start.css` `condensed` rule.
- `BrowserServices.swift:58`: `withExtension: "jpg"`.

- [ ] **Step 4: Run them and see them pass**

Same commands. Expected: PASS. Also build the app (`xcodebuild build … CODE_SIGNING_ALLOWED=NO`), launch it in the simulator and capture the Start Page in Light and Dark.

- [ ] **Step 5: Commit on the merge branch**

```bash
git commit -m "iPhone: the fork Start Page's clock, Allo and wallpapers"
```

### Task 2: A typed Swift palette from the tokens

**Files:**
- Modify: `tokens/build.mjs` (`genSwift`)
- Regenerate: `tokens/generated/Tokens.swift`
- Test: `test/unit/tokens-swift-palette.test.js` (new)

**Interfaces:**
- Produces, in `Tokens.swift`:
  - `public enum BlancVisualTheme: String, CaseIterable { case champagne, golden, monochrome, midnight, sage, terracotta, obsidian, mutedBlues = "muted-blues" }` with `public init?(syncValue: String)` (canonical id or alias), `public static let defaultTheme: BlancVisualTheme` (`.champagne`), `public var name: String` (the untranslated names above).
  - `public struct BlancPalette { public let accent, canvas, glyph, ink, mutedSurface, onAccent, paper, rowHover, secondary, selected, separator, surface, toggleOn: String }` (hex strings) and `public static func palette(_ theme: BlancVisualTheme, _ plane: BlancTheme) -> BlancPalette` on `BlancTokens`. `.privateBrowsing` is `dark` with `privatePlanes` keys replaced.
  - The existing `visualThemes` dictionary and every other output stay byte-identical (Kotlin, CSS untouched).

- [ ] **Step 1: Write the failing test**

`tokens-swift-palette.test.js` reads `tokens/tokens.json` and `tokens/generated/Tokens.swift` and asserts: one `case` per theme id (`mutedBlues = "muted-blues"`); for every theme × plane the generated `palette` returns each role's hex from the JSON (private: `privatePlanes` value when present, else `dark`); no role value in the struct is a non-hex string; `name` matches `chromium/blanc/settings-strings.json` `themeNames` in order.

- [ ] **Step 2: Run it**

Run: `node --test -- test/unit/tokens-swift-palette.test.js`
Expected: FAIL (no `BlancVisualTheme`).

- [ ] **Step 3: Implement `genSwift` additions**

Emit the enum, struct and `palette` switch from `spec.visualThemes`, skipping roles whose values aren't `#RRGGBB`. Names come from a `name` added beside each theme in `tokens/tokens.json` (so `tokens.json` stays the one source; the test checks them against `settings-strings.json`). Run `npm run tokens:build`.

- [ ] **Step 4: Run the test and the guard**

Run: `node --test -- test/unit/tokens-swift-palette.test.js` then `npm run tokens:check`.
Expected: PASS; `tokens:check OK`.

- [ ] **Step 5: Commit**

```bash
git commit -m "Tokens: a typed Swift palette of the eight themes"
```

### Task 3: The theme setting and its sync

**Files:**
- Modify: `settings-schema/schema.json` (`defaults.visualTheme: "champagne"`), `settings-schema/build.mjs` (check it equals `tokens.json` `defaultVisualTheme`; emit `BlancSettingsDefaults.visualTheme: BlancVisualTheme`)
- Modify: `ios/Blanc/Blanc/SettingsStore.swift` (field, `knownKeys`, load/save, `update(visualTheme:)`)
- Modify: `ios/Blanc/Blanc/BrowserServices.swift` (`applySettingsPatch`, the `settingsSink`)
- Test: `ios/Blanc/BlancTests/ThemeTests.swift`, `ios/Blanc/BlancTests/Sync/` settings tests

**Interfaces:**
- Consumes: `BlancVisualTheme(syncValue:)`, `.defaultTheme` (Task 2).
- Produces: `SettingsStore.visualTheme: BlancVisualTheme` (observable, `private(set)`); `applySettingsPatch(["visualTheme": String])`; `TabsManager.settingsDidChange()` fires on a change.

- [ ] **Step 1: Write the failing tests**

```swift
func testVisualThemeDefaultsToChampagne() { XCTAssertEqual(SettingsStore(directory: tmp).visualTheme, .champagne) }
func testVisualThemeSurvivesRelaunch() { /* update(visualTheme: .sage), flush, reload → .sage; file holds "sage" */ }
func testAliasIsAppliedAsCanonical() { /* applySettingsPatch(["visualTheme": "neutral"]) → .monochrome; outgoing value "monochrome" */ }
func testUnknownSyncedThemeIsKeptNotApplied() {
    // Review Focus 1: remote "aurora" → visualTheme unchanged, no localSettingChanged("visualTheme"),
    // and the stored settings file still carries "visualTheme": "aurora" for the next upload.
}
func testLocalChangeSyncsCanonicalId() { /* applySettingsPatch(["visualTheme": "muted-blues"]) → localSettingChanged("visualTheme", "muted-blues") */ }
```

- [ ] **Step 2: Run them**

Run: `xcodebuild test … -only-testing:BlancTests/ThemeTests -only-testing:BlancTests/SyncEngineTests` (put the sync cases in `SyncEngineTests.swift`, beside the existing `theme` cases).
Expected: FAIL.

- [ ] **Step 3: Implement**

Follow the `theme` field's path in both files; the sink copies `values["visualTheme"]?.text` into the patch. An unknown string leaves `visualTheme` alone and stays in `unknownKeys` so `save()` writes it back. Run `npm run settings:build`.

- [ ] **Step 4: Run tests and the guard**

Same `xcodebuild` command, then `npm run settings:check`. Expected: PASS; `settings:check OK`.

- [ ] **Step 5: Commit**

```bash
git commit -m "iPhone: the theme setting, synced as visualTheme"
```

### Task 4: `BrowserStyle` draws the chosen theme

**Files:**
- Modify: `ios/Blanc/Blanc/BrowserStyle.swift`, `ios/Blanc/Blanc/WindowRoot.swift:56`, `ios/Blanc/Blanc/IslandSurface.swift`
- Test: `ios/Blanc/BlancTests/BrowserStyleTests.swift`, `ios/Blanc/BlancTests/IslandSchemeTests.swift`, `ios/Blanc/BlancTests/ThemeContrastTests.swift` (new)

**Interfaces:**
- Consumes: `BlancTokens.palette(_:_:)` (Task 2), `SettingsStore.visualTheme` (Task 3).
- Produces: `BrowserStyle(scheme: ColorScheme, visualTheme: BlancVisualTheme, isPrivate: Bool = false)` with no default theme, so the compiler finds all 17 call sites; fields `background`=`canvas`, `surface`=`surface`, `raised`=`paper`, `border`=`separator`, `text`=`ink`, `secondary`=`secondary`, `selection`=`selected`, `controlFill`=`toggleOn`, new `accent`, `onAccent`, `glassAccent` (accent mixed half with ink in Light, as the desktop's glass accent); `EnvironmentValues.blancVisualTheme: BlancVisualTheme` (default `.champagne`); each call site passes `@Environment(\.blancVisualTheme)`, and `BrowserStyle.adaptiveText` resolves through the same value.

- [ ] **Step 1: Write the failing tests**

- `BrowserStyleTests.testEveryRoleComesFromThePalette`: for each theme × light/dark, `text` equals `Color(blancHex: palette.ink)`, and so on for each mapped field.
- `IslandSchemeTests.testPrivateIsDarkInEveryTheme` (Review Focus 2): for every theme and `scheme: .light`, `isPrivate: true` gives the private palette's `canvas`/`ink`.
- `ThemeContrastTests`: for every theme × light/dark/private, `ink` on `paper`, `surface` and `canvas` ≥ 4.5; `onAccent` on `accent` ≥ 4.5; `toggleOn` on the surface it sits on ≥ 3.0; `glassAccent` on mid-gray `#808080` ≥ 3.0; and (Review Focus 5) `ink` on the pre-iOS 26 Island fallback (`paper`) ≥ 4.5.

- [ ] **Step 2: Run them**

Run: `xcodebuild test … -only-testing:BlancTests/BrowserStyleTests -only-testing:BlancTests/IslandSchemeTests -only-testing:BlancTests/ThemeContrastTests`
Expected: FAIL.

- [ ] **Step 3: Implement**

Set `.environment(\.blancVisualTheme, settingsStore.visualTheme)` beside `.preferredColorScheme` in `WindowRoot`. A failing contrast pair is fixed in `tokens/tokens.json` only with the owner's approval; otherwise record it and stop.

- [ ] **Step 4: Run them**

Same command. Expected: PASS. Build and capture the Island, palette sheet and tab grid in Champagne and Midnight, Light and Dark.

- [ ] **Step 5: Commit**

```bash
git commit -m "iPhone: BrowserStyle draws the chosen theme"
```

### Task 5: Allo in the native interface

**Files:**
- Modify: `ios/Blanc/Blanc/BrowserStyle.swift` (`font`, `registeredFonts`, new `display`), the 15 files using system fonts where they draw Blanc text (list: `git grep -n "\.font(\.\(system\|body\|headline\|caption\|title\|footnote\|subheadline\)" -- ios/Blanc/Blanc`)
- Delete: `ios/Blanc/Blanc/Fonts/InstrumentSans-Regular.ttf`, `InstrumentSans-SemiBold.ttf`, `OFL.txt` (Instrument's), from the project too
- Test: `ios/Blanc/BlancTests/BrowserStyleTests.swift`, `test/unit/ios-allo-font.test.js`

**Interfaces:**
- Consumes: `BrowserStyle.alloPostScriptName` (Task 1).
- Produces: `BrowserStyle.font(_ size: CGFloat, semibold: Bool = false, relativeTo: Font.TextStyle = .body) -> Font` returning Allo `wght` 400/600, `ROND` 50, `clig`/`calt` off; `BrowserStyle.display(_ size: CGFloat, relativeTo: Font.TextStyle = .title) -> Font` (wght 900, ROND 10); `BrowserStyle.numeric(_:semibold:relativeTo:) -> Font` adds `tnum`.

- [ ] **Step 1: Write the failing tests**

`BrowserStyleTests.testUIFontIsAllo`: the `UIFont` behind `font(17)` has the Allo family and variation `ROND` = 50, `wght` = 400; semibold `wght` = 600; `display(28)` `wght` = 900, `ROND` = 10; Dynamic Type: `font(17)` at `.accessibility1` is larger than at `.large`. `ios-allo-font.test.js` adds: no file under `ios/Blanc/Blanc` names `InstrumentSans`.

- [ ] **Step 2: Run them**

Run: `xcodebuild test … -only-testing:BlancTests/BrowserStyleTests`; `node --test -- test/unit/ios-allo-font.test.js`.
Expected: FAIL.

- [ ] **Step 3: Implement**

Build the descriptor with `kCTFontVariationAttribute` (`wght`, `ROND`; axis tags as four-char codes) and `kCTFontFeatureSettingsAttribute` (`clig` 0, `calt` 0, `tnum` 1 for `numeric`); scale with `UIFontMetrics(forTextStyle:)`. Move Blanc text drawn with system fonts onto these; leave text in controls Apple draws.

- [ ] **Step 4: Run them**

Same. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git commit -m "iPhone: Allo replaces Instrument Sans"
```

### Task 6: Hard-coded colors move onto the theme

**Files:**
- Modify: `SpaceTile.swift`, `SpaceEditor.swift`, `GroupHeader.swift`, `PaletteSheet.swift`, `SwipeToCloseRow.swift`, `WindowRoot.swift`, `IslandSurface.swift`, `NativeClockOverlay.swift` (all in `ios/Blanc/Blanc/`); `ios/Blanc/Blanc/Assets.xcassets/AccentColor.colorset` stays empty
- Test: `test/unit/ios-theme-colors.test.js` (new)

**Interfaces:**
- Consumes: `BrowserStyle` fields (Task 4).

- [ ] **Step 1: Write the failing test**

`ios-theme-colors.test.js` greps `ios/Blanc/Blanc/**/*.swift` (listed with `git ls-files`) and fails on `Color.black`, `Color.gray`, `Color.primary`, `Color.secondary`, `Color.accentColor`, `.systemBackground` and `Color(.systemGray` outside an allowlist of lines where Apple draws the control (each allowlisted line carries a `// system-drawn:` comment saying why). Space and group identity hexes stay.

- [ ] **Step 2: Run it**

Run: `node --test -- test/unit/ios-theme-colors.test.js` — Expected: FAIL, listing the current lines.

- [ ] **Step 3: Implement**

Map each to the role it means (`text`, `secondary`, `accent`, `background`); ink on space and group colors keeps the desktop's readability guard (`SpaceIdentity` ink).

- [ ] **Step 4: Run it, then build and capture Spaces and a group header in Sage and Obsidian Dark**

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git commit -m "iPhone: Blanc's own colors follow the theme"
```

### Task 7: The pages draw the theme

**Files:**
- Modify: `ios/Blanc/Blanc/BlancSchemeHandler.swift` (serve `visual-themes.css` to page hosts from the bundle root), `ios/Blanc/Blanc.xcodeproj/project.pbxproj` (file reference to `../../tokens/generated/visual-themes.css`, like `whats-new.js`)
- Modify: `ios/Blanc/Blanc/PagesBridge.swift:236-250` and `ios/Blanc/Blanc/StartPageBridge.swift` (set `document.documentElement.dataset.visualTheme` before page scripts; update open pages on change)
- Modify: `src/renderer/pages/ios-pages.css` (import `visual-themes.css`, Allo from `allo-variable-latin.woff2`, theme variables for the iPhone pages only, under `html[data-platform="ios"]`)
- Test: `ios/Blanc/BlancTests/PagesBridgeTests.swift`, `ios/Blanc/BlancTests/MobileStartPageTests.swift`, `test/unit/ios-pages-bridge.test.js`

**Interfaces:**
- Consumes: `SettingsStore.visualTheme` (Task 3).
- Produces: `PagesBridge.visualThemeScript(_ theme: BlancVisualTheme) -> String` (sets the attribute, guarded by host like the other injected scripts); `TabsManager.settingsDidChange()` evaluates it in every open Blanc page.

- [ ] **Step 1: Write the failing tests**

- `PagesBridgeTests.testThemeAttributeScript`: the script for `.mutedBlues` sets `dataset.visualTheme = 'muted-blues'` and runs only on `blanc:` hosts.
- `MobileStartPageTests.testThemeChangeRepaintsOpenPages` (Review Focus 3): load `blanc://newtab/` and `blanc://history/` in two windows, set `.golden`, and read `document.documentElement.dataset.visualTheme` and the computed `--accent` from both without reloading.
- `ios-pages-bridge.test.js`: `ios-pages.css` imports `visual-themes.css`, uses Allo, and every rule sits under `html[data-platform="ios"]` (the Electron app's pages must look the same).

- [ ] **Step 2: Run them**

Run: `xcodebuild test … -only-testing:BlancTests/PagesBridgeTests -only-testing:BlancTests/MobileStartPageTests`; `node --test -- test/unit/ios-pages-bridge.test.js`.
Expected: FAIL.

- [ ] **Step 3: Implement**

`BlancPageResolver.subdirectory` returns nil (bundle root) for `visual-themes.css` on every host but `newtab`, which has its own copy in `start/`.

- [ ] **Step 4: Run them**

Same. Expected: PASS. Capture the Start Page, History and Favorites in Champagne and Terracotta, Light and Dark.

- [ ] **Step 5: Commit**

```bash
git commit -m "iPhone: pages draw the chosen theme"
```

### Task 8: Theme choice in Settings and the wordmark

**Files:**
- Create: `ios/Blanc/Blanc/ThemeGrid.swift` (the 2×4 swatch grid)
- Modify: `ios/Blanc/Blanc/SettingsSheet.swift:154-167` (segmented Light/System/Dark labeled "Appearance" for VoiceOver, then the grid under "Theme"); the About section (wordmark H3 at its head); `ios/Blanc/Blanc/WalkthroughSheet.swift:99` (wordmark S2 in place of `AppIconPreview-AppIcon`)
- Create: `ios/Blanc/Blanc/Assets.xcassets/Wordmark{Stacked,Horizontal}.imageset` from `docs/design-system/wordmark/` light and dark files (Any/Dark appearances)
- Test: `ios/Blanc/BlancUITests/SettingsThemeUITests.swift` (new), `test/unit/ios-wordmark.test.js` (new)

**Interfaces:**
- Consumes: `BlancVisualTheme.allCases`, `.name`, `BlancTokens.palette` (Task 2); `applySettingsPatch(["visualTheme":])` (Task 3).
- Produces: accessibility identifiers `settings.appearanceMode`, `settings.visualTheme.<id>`.

- [ ] **Step 1: Write the failing tests**

- `SettingsThemeUITests.testChoosingAThemeAppliesIt`: open Settings, tap `settings.visualTheme.sage`, the tile is selected (`isSelected`), and after closing Settings the Island's accessibility value (or a debug probe) reports `sage`; VoiceOver label of each tile is its name.
- `ios-wordmark.test.js`: both imagesets exist with Any and Dark variants whose bytes equal the files in `docs/design-system/wordmark/`, and no Swift or page file under `ios/` contains "A little less browser".

- [ ] **Step 2: Run them**

Run: `xcodebuild test … -only-testing:BlancUITests/SettingsThemeUITests`; `node --test -- test/unit/ios-wordmark.test.js`. Expected: FAIL.

- [ ] **Step 3: Implement**

Tile: a miniature window in the theme's `canvas`, `paper` and `accent`, name below, selected ring in `accent`. Strings: "Theme" and "Appearance" use the existing keys `settings.general.theme.label` and `settings.general.cards.appearance`; theme names come from `.name`.

- [ ] **Step 4: Run them**

Same. Expected: PASS. Capture Settings → Appearance and the walkthrough's first card, Light and Dark, iPhone and iPad.

- [ ] **Step 5: Commit**

```bash
git commit -m "iPhone: choose a theme in Settings; the wordmark"
```

### Task 9: Truncation check, captures and App Store screenshots

**Files:**
- Create: `ios/Blanc/BlancUITests/RebrandTruncationUITests.swift`
- Modify: `ios/Blanc/BlancUITests/AppStore*UITests.swift` only if a selector changed
- Test: the new UI test

- [ ] **Step 1: Write the failing test** (Review Focus 4)

For each of `en`, `de`, `es`, `fr`, `it`, `pt-BR` at `UIContentSizeCategory.extraExtraExtraLarge`: launch with `-AppleLanguages` and `-UIPreferredContentSizeCategoryName`, open the Island on a long domain, the palette, Settings → Appearance and the walkthrough's first card, and assert no visible static text's frame is narrower than its label's intrinsic width (XCUIElement `frame` vs. the label measured by the app's debug probe, as the desktop's `native-allo-truncation.mjs` does).

- [ ] **Step 2: Run it** — Expected: FAIL before the fixes the run reveals, or PASS on the first run; either way read every failing label.

Run: `xcodebuild test … -only-testing:BlancUITests/RebrandTruncationUITests`

- [ ] **Step 3: Fix clipped labels** by layout (line limits, wrapping), never by shrinking Allo below its role sizes.

- [ ] **Step 4: Run it** — Expected: PASS.

- [ ] **Step 5: Before-and-after captures for the owner**

Capture iPhone 17 and iPad simulators, Light and Dark, Champagne plus two other themes: Start Page, Island open, palette, tab grid, Spaces, Settings → Appearance, walkthrough first card, History. Assemble a labeled sheet and send it for approval. Retake the App Store screenshots in Champagne (`npm run ios:app-store-screenshots`, then the iPad script) only after that approval.

- [ ] **Step 6: Commit**

```bash
git commit -m "iPhone: rebrand truncation check"
```
