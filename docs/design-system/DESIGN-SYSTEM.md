# Blanc Visual Design System Specification

**Version:** 1.0 Draft (Phase 0 — December 11, 2026)  
**Scope:** Blanc Browser Chromium Desktop Forks (macOS, Windows, Linux), Chromium Android Fork, Blanc Browser iOS & iPadOS, `blanc.day` website / share cards / media kit, `inbox.day` webmail, and all Blanc Browser & Blancmail emails.  
**Excluded:** Electron Blanc (`src/`), still the shipping app, which keeps its current look until 2.0 replaces it, and Nodding Off (retains Marcellus + Hanken Grotesk).

---

## 1. Design Philosophy

Blanc Browser adopts **Blancmail’s stationery & correspondence visual language** so both flagship products feel authored by one studio:

1. **Warm Paper, Crisp Ink, Quiet Surfaces.** Interface chrome rests on refined, hue-coherent paper planes (`canvas`, `paper`, `surface`, `mutedSurface`) rather than sterile monochrome grays. Color lives in subtle atmospheric warmth and restrained accents — never noisy chrome.
2. **One Typeface Family Everywhere (Allo 1.2.3).** One variable sans-serif — **Allo Variable 1.2.3** (SIL OFL 1.1) — carries both commanding display headlines (`Black`, crisp `ROND 10`, single-story `a` + round dots) and calm, legible everyday UI (`Friendly ROND 50`, natural `0` tracking). Blubird, Instrument Sans, Newsreader, UI Inter, and Caveat are retired.
3. **Floating Chrome vs. Solid Content (Subtle Theme Grounding & Native macOS 26 Liquid Glass).** Content, settings, sheets, and docked rails sit on opaque Warm Canvas & Correspondence Card surfaces. Floating Island surfaces (resting/auto-hide pill, open panel, attached popovers) adopt subtle theme grounding — and on compatible macOS 26+ hardware, genuine AppKit `NSGlassEffectView` Liquid Glass (never imitated with CSS blur).
4. **Hairline Iconography Everywhere.** Every UI glyph across Desktop, Android, iOS, and Web uses **Hairline Icons** (MIT, canonical mapping in `chromium/blanc/hairline-map.json`), including **Extensions (`blocks` — three squares with a fourth set apart, Dec 11 `origin/chromium/next`)**, Site Protection (`shield-ban`), and Spaces (`orbit`). Blanc Browser’s fork uses **`1.75` on the 20px grid (`1.4` on the 16px grid)**, with non-scaling optical stroke balance (`1.4px` on screen) across the closed Island pill (`256e401ae`).
5. **Protected Brand & Game Artwork.** The brushed-gold Sunrise mark (`SHA-256 65374d768bc0831762f0072895566cc733f48a459349db862b6a0cc7caceb87f`) is never redrawn, traced, recolored, or rescaled out of proportion. Mahjong’s two-tile mark and tile artwork stay intact.

---

## 2. Typography — Allo 1.2.3 Two-Voice System

**Source:** `AlloVariable.ttf` v1.2.3 (`SHA-256 6a83a31e89f416bf843ec00ca03c54c85747409e2a4ec8c763313ae0feb75df2`, SIL OFL 1.1, no Reserved Font Name).  
**Variable Axes:** `wght` `100–900` · `opsz` `9–32` · `ROND` `0–100` (no `wdth` axis — `font-stretch: 98%` and `--text-width: 98` are retired).

### Role Table

| Role | Weight | `ROND` | `opsz` | OpenType Features | Size (Desktop / Web) | Tracking | Line Height | Usage |
|---|---|---|---|---|---|---|---|---|
| **Wordmark** | Custom SVG | — | — | Custom bezier paths (`B-l-a-n-c`) | Outlined SVG | Shared with Blancmail Dec 3 | — | Stacked & horizontal Blanc / Blancmail lockups (NOT Allo) |
| **Marketing Hero (`h1`)** | 900 | `10` | `auto` | `ss01`, `ss05`, `clig 0`, `calt 0` | `48–64px` | `-0.025em` to `0` | `1.04` | `blanc.day` page heroes, OG share cards |
| **Pane / Sheet Title** | 900 | `10` | `14` / `auto` | `ss01`, `ss05`, `clig 0`, `calt 0` | `26–30px` | `-0.020em` | `1.14` | `chrome://settings` pane titles, utility sheet titles, Onboarding |
| **Section / Dialog Title** | 700 | `50` | `auto` | `ss01`, `ss05`, `clig 0`, `calt 0` | `18–21px` | `-0.015em` | `1.22` | Stationery modal titles, Start Page / sheet section headings |
| **UI Primary / Row** | 500–600 | `50` | `auto` | `clig 0`, `calt 0` | `13.5–14px` | `0` | `1.38` | Island domain/omnibox, active tabs, Settings row titles, buttons |
| **UI Body / Copy** | 400 | `50` | `auto` | `clig 0`, `calt 0` | `13–15px` | `0` | `1.48` | Settings hints, dialog descriptions, web paragraphs, emails |
| **Metadata / Micro** | 400–500 | `50` | `auto` | `tnum 1`, `clig 0`, `calt 0` | `11.5–12px` | `0` | `1.35` | Section labels, timestamps, download counts, tab counts, shortcut keycaps |
| **Codes & Keys** | 500 | `50` | `auto` | `tnum 1`, `zero 1`, `clig 0`, `calt 0` | `13–16px` | `+0.04em` | `1.4` | Patron license keys, Sync pairing codes, verification codes |

### Mandatory Typography Rules
1. **Disable arrow ligatures globally:** `font-feature-settings: "clig" 0, "calt" 0;` (and CoreText `clig: 0, calt: 0`) on all UI, omnibox, tab, and mail text so typed `->` and `=>` never rewrite into arrows.
2. **Form control inheritance:** Chromium resets `font-family`, `font-variation-settings`, and `font-feature-settings` on `button, input, select, textarea`; inherit all three explicitly.
3. **Intentional content exceptions:**
   - **Reader Mode article font picker:** User-chosen **Source Serif 4** (Serif), **Allo** (Sans, replacing Instrument Sans), and **JetBrains Mono** (Mono). Reader toolbar/popovers use Allo.
   - **Billboard Clock:** **Allo** is the default clock face (full variable weight `100–900` & roundness); **Roboto Flex** remains available as an optional tall-stretch (`100–300%`) clock face.

---

## 3. Shared 8-Theme, 4-Plane Color System

Blanc is the default. Its shared roles follow Blancmail’s `blancPalette` (66308e9d), retaining the browser’s `golden` ID. Migrate Champagne and legacy `sunrise` once to Blanc. Preserve later Champagne choices and map legacy `neutral` to Monochrome.

### 3.1 Light & Dark Palettes

| Theme | Mode | `canvas` | `paper` | `surface` | `mutedSurface` | `selected` | `rowHover` | `ink` | `secondary` | `glyph` | `accent` | `onAccent` | `toggleOn` | `separator` |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Champagne** | Light | `#F5EFE1` | `#FDFCF9` | `#FFFFFF` | `#F8F4E9` | `#F6EFE0` | `#FAF6EC` | `#231C11` | `#645740` | `#463C2A` | `#825E16` | `#FFFFFF` | `#825E16` | `#EAE3D3` |
| **Champagne** | Dark | `#120E08` | `#15110A` | `#221C11` | `#2C2416` | `#2A2215` | `#1C170E` | `#F8F3E8` | `#C1B49C` | `#D7CDB9` | `#E5C57B` | `#181208` | `#B69140` | `#3A2F1C` |
| **Blanc** *(Default)* | Light | `#FCFCFB` | `#FCFCFB` | `#FFFFFF` | `#ECEEF0` | `#E0E3E7` | `#E9EBEE` | `#231C11` | `#605648` | `#433B30` | `#231C11` | `#FFFFFF` | `#F04A0A` | `#D5D7DB` |
| **Blanc** | Dark | `#151411` | `#151411` | `#26241F` | `#302D27` | `#3A362F` | `#2D2A24` | `#F5EFE1` | `#C9BEAD` | `#E1D8C8` | `#FFBD56` | `#151411` | `#F04A0A` | `#433F38` |
| **Monochrome** | Light | `#F1F1F2` | `#FCFCFC` | `#FFFFFF` | `#F5F5F5` | `#EFEFEF` | `#F6F6F6` | `#1B1B1B` | `#5D5D5D` | `#3F3F3F` | `#252525` | `#FFFFFF` | `#545454` | `#E4E4E4` |
| **Monochrome** | Dark | `#121212` | `#121212` | `#1E1E1E` | `#262626` | `#272727` | `#1C1C1C` | `#F5F5F5` | `#B5B5B5` | `#CACACA` | `#EFEFEF` | `#121212` | `#696969` | `#343434` |
| **Midnight** | Light | `#EAEFF6` | `#FAFCFE` | `#FFFFFF` | `#F3F6FA` | `#EBF0F7` | `#F3F6FB` | `#141E2E` | `#4B586B` | `#2E3C52` | `#1F3A60` | `#FFFFFF` | `#1F3A60` | `#DCE3EE` |
| **Midnight** | Dark | `#0B111B` | `#0D131E` | `#141D2C` | `#1B2639` | `#1B2639` | `#121A28` | `#EFF3FA` | `#9BAAC0` | `#BFCBE0` | `#9BB8E8` | `#0B121E` | `#5980BC` | `#26354B` |
| **Sage** | Light | `#ECEFE9` | `#FBFCFA` | `#FFFFFF` | `#F4F6F2` | `#EEF2EC` | `#F5F8F4` | `#1B241B` | `#505D4F` | `#354234` | `#3C5B40` | `#FFFFFF` | `#3C5B40` | `#DFE5DC` |
| **Sage** | Dark | `#0E140E` | `#101610` | `#171F17` | `#1F291F` | `#1E281E` | `#151D15` | `#F1F5F0` | `#A2B3A0` | `#C1D0BF` | `#9EC29B` | `#0E160E` | `#588759` | `#2C382B` |
| **Terracotta** | Light | `#F4ECE6` | `#FDFBFA` | `#FFFFFF` | `#F8F2EE` | `#F5EDE7` | `#FAF5F1` | `#261813` | `#665048` | `#47352F` | `#9A4930` | `#FFFFFF` | `#9A4930` | `#EAE0D9` |
| **Terracotta** | Dark | `#140E0B` | `#17100D` | `#241915` | `#2E211C` | `#2C1F1A` | `#1F1612` | `#F7F1EE` | `#BEACA4` | `#D5C6BF` | `#E6A388` | `#1B0F0B` | `#C46C4F` | `#3B2922` |
| **Obsidian** | Light | `#EEEDEB` | `#FCFCFB` | `#FFFFFF` | `#F5F4F2` | `#F0EFED` | `#F6F5F3` | `#151412` | `#595651` | `#3A3834` | `#1E1C19` | `#FFFFFF` | `#8A6722` | `#E4E2DE` |
| **Obsidian** | Dark | `#080807` | `#0A0A09` | `#161514` | `#201F1D` | `#21201E` | `#121210` | `#F6F4F0` | `#B2AEA7` | `#CDCAC3` | `#E0BD74` | `#110F0B` | `#B99446` | `#2B2926` |
| **Muted Blues** | Light | `#E8EDF4` | `#F9FBFE` | `#FFFFFF` | `#F3F6FA` | `#EEF0F3` | *none* | `#1E252E` | `#676C71` | `#3E4349` | `#2B55EC` | `#F9FBFE` | `#2B55EC` | `#DDE3EC` |
| **Muted Blues** | Dark | `#0B1117` | `#11181E` | `#1B242B` | `#141C23` | `#252741` | *none* | `#EEF2F7` | `#A3ADB6` | `#C2CCD4` | `#8BA4FF` | `#08101B` | `#4A6BE0` | `#2A3644` |

### 3.2 Private Appearance Derivation
Private tabs never apply a purple cast. Per theme, Private deepens `canvas`, `paper`, `surface`, and `mutedSurface` one perceptual step darker than Dark mode (e.g. Champagne Private: `canvas #0B0804`, `surface #18130B`, `mutedSurface #211A0F`), adds a dashed `1px` edge (`--raised-edge`) around private chips/cards, and displays the explicit **Private** badge.

### 3.3 Washes, Edges & Elevation
- `subtleFill`: `washBase` at `5.5%` (Light) / `7%` (Dark & Private)
- `hairline`: `washBase` at `14%`
- `cardBorder`: `washBase` at `9%` (Light) / `14%` (Dark & Private)
- `raisedEdge`: `secondary` at `18%` (Champagne, Blanc, Midnight, Sage, Terracotta, Obsidian); opaque `separator` in Monochrome; `cardBorder` in Muted Blues
- `cardShadow`: `0 4px 12px rgb(0 0 0 / 0.06)` (Light) / `rgb(0 0 0 / 0.22)` (Dark & Private)
- **Island Shadows (Preserved verbatim from current Beta `tokens/tokens.json`):** Keep the exact Beta resting, floating, and popover shadows — do not broaden or soften the resting pill shadow:
  - `--shadow-island-resting`: Light `inset 0 1px 0 rgba(255,255,255,.72), inset 0 -1px 0 rgba(14,14,14,.035), 0 5px 18px -12px rgba(14,14,14,.24)` · Dark `inset 0 1px 0 rgba(255,255,255,.10), inset 0 -1px 0 rgba(0,0,0,.2), 0 5px 18px -12px rgba(0,0,0,.5)` · Private `inset 0 1px 0 rgba(255,255,255,.07), inset 0 -1px 0 rgba(14,14,14,.035), 0 5px 18px -12px rgba(14,14,14,.24)`.
  - `--shadow-island-float` & `--shadow-popover`: preserved verbatim from `tokens/tokens.json` (including `#1849`'s dimmed 10%/7% dark and private top catch-lights).
- **Spaces Palette (Shared verbatim across Browser & Mail):** Sage `#426C4C`, Sky `#376694`, Iris `#6757A3`, Rose `#9B4761`, Clay `#974F2A`, Sand `#815C02`, Slate `#576471`, Graphite `#3A3A3A`.

---

## 4. Geometry, Layout & Component Grammar

### 4.1 Continuous Radius Scale (Squircle — `corner-shape: squircle`)
All rounded chrome containers (Open Island panel, attached popovers, pinned dock well, Start Page cards, and Settings correspondence cards) apply CSS `corner-shape: squircle;` alongside their token radius so corners stay continuous (matching `chromium/blanc/island/styles.css` / `#1865`). The **resting closed Island** takes the **iPhone Island's corners** (owner decision, December 13, 2026, replacing the December 11 `999px` pill): iOS draws a `44pt` Island with `17pt` continuous corners (`ios/Blanc/Blanc/ContentView.swift`), and fitted against that curve in Chromium the match is a `19.5px` radius with `corner-shape: superellipse(1.25)` at `44px`. The radius stays `0.4432 ×` the height at every Island size (`22.2px` Large, `24.8px` Extra Large; `--island-resting-corner` and `--island-resting-shape` in `chromium/blanc/island/styles.css`), with `10px` end padding. The `⌘L` panel's open and close morph starts and ends on that corner.

| Token | Value | Usage |
|---|---|---|
| `--radius-control` | `8px` | Buttons, inputs, small chips, sidebar items |
| `--radius-nested` | `10px` | Nested row highlights, inner cards, select dropdowns |
| `--radius-card` | `15px` | Settings correspondence group cards, compact popovers |
| `--radius-list-card` | `18px` | Start Page cards/widgets, Favorites/History/Downloads cards |
| `--radius-island-rest` | `0.4432 × height` (`19.5px` at `44px`), `superellipse(1.25)` | Resting & floating closed Island (the iPhone Island's corners; `10px` end padding) |
| `--radius-island-open` | `26px` | Open Island command panel (`corner-shape: squircle`), Stationery modal sheets |
| `--radius-pill` | `999px` | Action capsules, tags, segmented controls |

### 4.2 Surface Idioms
1. **Floating Island (Subtle Theme Grounding + macOS 26 Liquid Glass):**
   - *Resting Pill (`44px` tall, the iPhone Island's `19.5px` `superellipse(1.25)` corners):* Translucent over web content (site-tinted when enabled; theme surface tint otherwise) using the exact Beta `--shadow-island-resting` shadow and `10px` end padding. Controls follow the `origin/chromium/next` optical layout (with no Space mark in the resting pill — Spaces live in the Vertical Tabs rail and the open `⌘L` panel footer): nav chevrons, **Direction D tab indicators** (recessed tile well holding `20×20px` pinned site-icon tiles that raise onto `--surface` when active + capped frameless open-tab site icons with a slim `10px × 2px` `--accent` active underline and tabular `+N` overflow, dashed outline for private tabs; hidden automatically when Vertical Tabs are on so there is no duplication with the rail), domain, muted Blocker shield (`shield-ban`), `1px` separator, and trailing actions spaced `5px` apart (`Extensions` `blocks`, `Reload`, `Favorite`, `Close`). On macOS 26+ (flag `kBlancMacLiquidGlass`), backed by native interactive `NSGlassEffectView`.
   - *Open Panel (`26px` radius) & Attached Popovers (Site Protection, Extensions, Spaces, Quick Switcher):* Subtle theme grounding (`--surface` / `--muted-surface` / `--hairline` / `--selected`), or native regular `NSGlassEffectView` on macOS 26+. Standalone pinned tabs render above the tab list as an **8-across pinned tab tile grid** (`48px` height, `10px` radius, centered `20px` site icon, raised active tile, `18px` corner audio/mute badge; `#1915` / V35).
2. **Docked Vertical Tabs Rail:** Solid `--canvas` ground separated by a full-height `1px --hairline` divider, **4-across Beta pinned tab tiles** (`48px` height, `10px` radius, raised active tile, corner audio badge, title in tooltip only; `#1915` / V35) above flat `28–32px` loose tab rows with fill-only `--selected` active state (never a border around active tabs).
3. **Settings (`chrome://settings`) & Utility Sheets (Take A — Warm Canvas & Correspondence Cards):** Flush two-column split on `--canvas` (`224px` sidebar collapsing to the fork’s `64px` icon rail below `800px` + full-height `1px --hairline` + top search field via `blanc_settings_proxy.ts`), Allo Black `26px` pane titles, `15px`-radius `--surface` group cards with `16px`-inset hairline-divided rows, and quiet footer captions on `--canvas`. **Appearance** pairs one `Light | System | Dark` segmented control with a clean `2×4` **Theme** miniature-window card grid (cushioned outer tray, inset miniature Blanc Browser window with traffic lights and colored Space dots, automatic diagonal Light/Dark split under `System`, detached outer accent selection ring, and centered radio buttons + labels underneath).
4. **Start Page (Billboard + Optional Customize Widgets + Pure Open Sea Dynamic Wallpaper):** Single **Billboard** layout featuring the Allo variable-weight (Solid or Glass) clock, customizable shortcut tiles (1–12), optional toggleable widgets (`Favorites`, `On your other devices`, plus automatic `Sent to this device`), wallpaper picker (`Sunrise / Color / Your image / Theme`), compact `Finish setup` and `Play Blanc Mahjong` footer pills, and the Blancmail invitation card/pill. Patron lives in Settings only.
   - **Dynamic Wallpaper — *Pure Open Sea* (Approved December 11, 2026; `wallpaper-studio-2026-12.html`, masters in `wallpapers/pure-open-sea-{dawn,day,dusk,night}.jpg`):** Replaces the 1.x Mountain Mist set with a pixel-locked (`Δ = 0px` across Dawn, Dusk & Night; `≤1px` Day) AI-generated still-water seascape whose uninterrupted horizon sits low at `77.0%` height — mirroring the Sunrise mark's rising/setting disc and tapered vertical golden reflections while leaving the upper `77%` calm sky for the Billboard clock and `#bandBackdrop` Island continuation. The four masters were generated with Google's AI image tools (their C2PA metadata says so) at `1344×756` (`16:9`); they are approved compositions, not production art, and never described as photographs (`wallpapers/README.md`):
     - **Dawn (`05:00–08:00`, static default `start-page-sunrise.jpg`):** Luminous warm Champagne-ivory sky (`#E6DFD6` → `#F5E5CF`), small golden sun on horizon, tapered gold shimmer on glassy sea (`--start-footer-tint-sunrise: #efe4d4` light / `#241d15` dark).
     - **Day (`08:00–17:00`, `start-page-day.jpg`):** Sun above frame, airy pale mineral-blue sky (`#D0D9E2` → `#DDE0E2`), silky pearl-silver sea sheen (`--start-footer-tint-day: #e3e4e0` light / `#1c2126` dark).
     - **Dusk (`17:00–19:00`, `start-page-dusk.jpg`):** Muted dusty mauve-taupe sky warming into burnished amber sunset (`#907F82` → `#C09C85`), setting sun and liquid-gold reflection column (`--start-footer-tint-dusk: #c8b2a4` light / `#271b17` dark).
     - **Night (`19:00–05:00`, `start-page-night.jpg`):** Deep obsidian-midnight sky (`#0E1625` → `#182738`) with sparse pinpoint stars and subtle pale silver-champagne vertical reflection (`--start-footer-tint-night: #9aa5b6` light / `#131922` dark).
   - **2.0 True-Phase Atmospheric Wash (Locked):** When **Change with time of day** is enabled, Dawn & Day keep warm-ink Light Start Page styling with a light theme wash (`10–14%` mid-sky), while **Dusk & Night switch the Start Page and `#bandBackdrop` to luminous Blanc White (`#F8F2E8`) ink + frosted dark glass cards** even in OS Light mode (with a tuned Dusk upper-sky veil `rgba(28,20,22, 0.50 → 0.38 → 0.04)` so `13px` subtext clears `4.6:1` WCAG AA while the glowing horizon stays untouched). Under OS Dark / Private mode, Dawn & Day retain a dark dusk veil (`~0.72` / `0.80`) so Dark mode never glares at noon. All 4 footer tints keep `≥ 5.0:1` contrast (`newtab-footer-blend.test.js`). Phase 2 exports crisp `2560×1600` (`16:10`) Retina assets into `chromium/blanc/island/pages/start-page-{sunrise,day,dusk,night}.png` (shared with Android Start Page and Mahjong's `start-page-sunrise.jpg`).
5. **Dialogs & Prompts (Take B — Stationery Cards):** Pure `--surface` cards adapting to all 8 themes, Allo Black headings, hairline rules, custom `--muted-surface` inputs (no system blue focus ring; `1.5px --ink` outline under `prefers-contrast: more`), theme-accent links, and capsule action docks.

---

## 5. Wordmark & Brand Identity

- **Blanc Wordmark (Replaces Blubird Outlines — Approved `S2` / `H3`):** Uses the **exact custom sculpted `B-l-a-n-c` vector lettering** shared with Blancmail’s approved December 3, 2026 wordmark (signature curved-foot `l`, circular single-story `a` counter, architectural `26/100` stems — **not** typeset Allo), in warm ink `#24211F` (light) and Blanc White `#F8F2E8` (dark), paired with the unaltered gold Sunrise (`65374d76…`) measured to exact visible artwork bounds:
  - **Stacked Lockup (`S2` — Balanced Short-Word Crest, approved):** Visible Sunrise `0.86×` cap height, `0.22×` cap gap, optically centered (`0.494×` word width) above custom "Blanc" (`wordmark/blanc-wordmark-stacked-{light,dark}.svg`). Used for heroes, splash screens, onboarding, and media kit.
  - **Horizontal Lockup (`H3` — Baseline-Horizon Signature, approved):** Visible Sunrise `1.08×` cap height, `0.28×` cap gap, water-reflection tips resting on baseline (`y = 102`) with Sunrise horizon aligned across `a-n-c` midline (`wordmark/blanc-wordmark-horizontal-{light,dark}.svg`). Used for `52px` site masthead, footer, and branded emails.
  - **Lettering-Only Mark (`H4`):** Standalone custom "Blanc" lettering (`wordmark/blanc-wordmark-lettering-{light,dark}.svg`) for tight sub-bars where Sunrise already anchors the stage.
- **Taglines (Owner Decisions, December 11–12, 2026):**
  - **Blanc Browser: no tagline.** The `T2a · Exact-Width Tapered Rules` tagline (`—  A LITTLE LESS BROWSER  —`), approved on December 11, 2026, was retired with the line itself on December 12, 2026, before it shipped. The wordmark stands alone; the homepage hero sets the lettering under its animated Sunrise.
  - **Blancmail:** **No tagline** — stands on its custom wordmark + gold Sunrise alone.
- **Website (`blanc.day`):** Unified Champagne (`#F5EFE1` / `#FDFCF9` / `#FFFFFF` / `#825E16` light; `#120E08` / `#221C11` / `#E5C57B` dark) + Allo 1.2.3 across every page, share card, and email.

---

## 6. Motion & Accessibility Contract

- **State Transitions:** `120ms ease-out` for fills, toggles, and disclosure indicators; `50ms` hover-in / `180ms` hover-out for list rows; `300ms cubic-bezier(0.16, 1, 0.3, 1)` for Island morph & spring cards.
- **Reduce Motion (`prefers-reduced-motion: reduce`):** All springs and morphs collapse to instant cuts or quiet opacity fades.
- **Reduce Transparency:** Native macOS 26 Liquid Glass and translucent pill washes automatically swap to opaque theme `--surface` with `1px --raised-edge`.
- **Increase Contrast (`prefers-contrast: more`):** Inputs, capsule buttons, dialogs, and cards gain a crisp `1.5px` `--ink` border.
- **Contrast Gate:** Every theme × appearance combination (8 × 3 = 24 states) must programmatically pass ≥ 4.5:1 WCAG AA for primary/secondary text and ≥ 3:1 for icons and controls.
