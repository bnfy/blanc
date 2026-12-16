# Blanc Canvas — Desktop-First Creative Studio (`blanc://canvas/`)

**Date:** 2026-12-11
**Status:** Design & mockups approved by owner 2026-12-11; Phases 0, 1 (v1), 2 (v2), and 3 (v3) implemented and unit-verified in the Blanc 2.0 Chromium fork (`chromium/`)
**Name (owner decision 2026-12-11):** renamed from Blanc Paint to **Blanc Canvas** after implementation: the name, the `/canvas` command, the `blanc://canvas/` address and saved files (`blanc-canvas-*`, `.blanccanvas.json`, format `blanc-canvas`) say Canvas. File, key and function names keep `paint` (`paint.html`, `paint.*` strings, `openPage('paint')`), as Favorites keeps `bookmarks`. The drawing studio inside it is still called Paint.
**Target Runtime (owner decision 2026-12-11):** **Blanc 2.0 Chromium fork only (`chromium/`).** No new features are added to the retiring Electron build (`src/`).
**Approved Mockups:** `docs/superpowers/specs/assets/2026-12-11-blanc-paint/` (`mockup-1-studio-light.jpg`, `mockup-2-pixel-dark-stamps.jpg`, `mockup-3-undo-dog-and-wipes.jpg`, `mockup-4-v2-music-composer.jpg`)
**Prior art in-tree:** `chromium/blanc/island/pages/mahjong.*`, `chromium/blanc/browser/ui/blanc_prototype_ui.cc`, `chromium/blanc/island/host.js`, `chromium/blanc/island/overlay.js`, `chromium/tools/island-renderer.mjs`, `chromium/tools/interface-strings.mjs`, `chromium/blanc/fork-strings.json`, `chromium/blanc/island-assets.json`, `chromium/blanc/island_resources/served.txt`.

---

## 1. Problem & Opportunity

Blanc already ships **Blanc Mahjong** (`blanc://mahjong/`) as a calm, locally bundled break inside the browser. There is an opportunity to bundle a second, richer offline creative sanctuary inspired by **Mario Paint (SNES, 1992)** — an iconic creative studio and toybox that turned an unfamiliar input peripheral (the Super NES Mouse) into pure tactile joy through zero-text affordances, pattern-rich drawing, stamps, playful sound effects, humorous error correction (Undodog and full-screen clear animations), coloring pages, music composition, flipbook animation, and a reflex minigame.

At the same time, modern **touch-enabled desktop systems** — Windows 2-in-1s and touch laptops (Surface Pro, Surface Laptop Studio, Lenovo Yoga, Dell XPS Touch), desktop touch monitors, Wacom/pen displays, Linux Wayland/X11 touch laptops, and macOS setups with mouse/trackpad + iPad Sidecar — are chronically underserved by web drawing apps, which tend to be either hover-dependent mouse UIs or phone-shrunk apps that waste desktop space.

**Goal:** Bundle **Blanc Canvas** (`blanc://canvas/`, served natively at `chrome://blanc-prototype/pages/paint.html`) inside **Blanc 2.0 (Chromium fork)** as a **desktop-first creative studio engineered from the ground up for touch-enabled desktop systems** (simultaneous pen, direct touch, mouse/trackpad, and keyboard), built as zero-build, strictly offline, MIT-licensed fork-native WebUI assets with **zero upstream Chromium patch hunks** and **zero changes to the retiring Electron build**.

---

## 2. Locked Owner Decisions (2026-12-11)

1. **Name & URL:** **Blanc Canvas**, served at `blanc://canvas/` (and `chrome://blanc-prototype/pages/paint.html` in the Chromium fork).
2. **Discovery & Placement:** Always-visible quiet link beside **Play Blanc Mahjong** in the Start Page footer (`src/renderer/pages/newtab.html`), plus an Island slash command **`/canvas`** (and direct `blanc://canvas/` navigation). No new Settings opt-in key required in v1.
3. **Default Canvas Mode:** Opens in **Studio Smooth** (HiDPI archival paper, pressure- and tilt-responsive) with a prominent **1-tap toggle to Pixel Crisp** (retro integer-scaled grid for authentic 16-bit pixel art & dithering).
4. **Aesthetic Dial ("Crafted Tactile Studio"):** Built on Blanc's **Sunrise** surfaces (plus **Neutral** and **Private** modes), tactile ceramic/woodcraft/stationery tool illustrations, rich studio pigments, subtle Web Audio tool cues, and a charming **origami/porcelain Undo Dog** companion — warm, joyful, and grown-up, never flat kids' clip-art or candy colors.
5. **Phased Shipping Scope:**
   - **v1 (Phase 1 — this spec's primary build target):** Full Paint Studio (Studio Smooth + Pixel Crisp), 24 pigments + 48 procedural patterns, Coloring Book (8 line-art templates), 80+ built-in stamps + 16×16 Custom Stamp Maker, origami/porcelain Undo Dog + 50-step Undo/Redo, 9 full-screen Clear Wipes, tactile Web Audio SFX, IndexedDB local Gallery (RAM-only in Private), and PNG / `.blanccanvas.json` export.
   - **v2 (Phase 2):** 15-voice synthesized Music Composer (4/4 & 3/4, diatonic default + chromatic toggle, WAV export) + 4/6/9/12-frame Flipbook Animation Studio with onion-skinning, backdrop motion-path recording, Clean-Screen Theater Mode, and synced GIF/WebM export.
   - **v3 (Phase 3):** Interactive Welcome Title toybox + **Studio Swat** (multi-touch desktop arcade minigame, 3 waves + boss) + full Chromium fork parity if not already landed in v1/v2.

---

## 3. Non-Goals & Anti-Goals

### Non-Goals (v1)
- Professional Photoshop/Procreate layer stacks, CMYK print prep, PSD import, or vector Bezier editing.
- Cloud sync, sharing servers, remote stamp packs, or any network requests (strict `connect-src 'none'`).
- Any Nintendo IP, sprites, melodies, trademarks, or third-party licensed media (`LICENSE` / `ASSET-LICENSE.md` compliance).
- Inclusion in **Blanc Player** (`src/main/player-surface.js` stays deny-by-default for `paint`).
- Mobile iOS/Android layout work in v1 (desktop-first; responsive down to desktop Split View `640px`).
- Supporter/Patron gating — Blanc Canvas is free and bundled for every user.

### Anti-Goals (would count as failure even if functional)
- **Childish clip-art aesthetic:** Flat cartoon stickers, chunky comic fonts, neon candy chrome, or cluttered toolbars that clash with Blanc's Sunrise language.
- **Hover-only controls:** Any tool, brush size, pattern, clear wipe, or gallery action that cannot be accessed cleanly by finger or pen tap.
- **Accidental palm smudges or Back-swipes:** Resting a hand on a Surface screen leaving ink marks, or swiping across the canvas triggering Blanc's `#1638` trackpad/touch Back navigation.
- **Data loss on theme switch or accidental reload:** Switching Sunrise ↔ Neutral must restyle in place without reloading; normal-tab work must autosave to IndexedDB; Private-tab work must leave zero trace on disk.
- **Upstream Chromium patch bloat:** Zero upstream Chromium files touched for the fork port.

---

## 4. Visual System & Tactile Craft

- **Surfaces & Tokens:** Inherits Blanc's shared `pages.css` tokens (`--sunrise-bg: #f8f2e8`, `--sunrise-surface: #f2eade`, `--sunrise-surface-raised: #ffffff`, `--sunrise-accent: #805d28` light / `#d4ad66` dark), automatically restyling in place via `RESTYLE_SCRIPT` (`src/main/pages.js:19`) for **Neutral** mode and applying `data-theme="private"` + an explicit `private` chip (warm dark, no purple) when opened with `?private=1`.
- **Typography:** **Instrument Sans** (width 98, +0.01em tracking) for all studio UI controls, tooltips, and dialogs; **Inter** for crisp numeric readouts (zoom %, canvas dimensions, brush size); **Text Tool** on the canvas offers Blanc's already-bundled `Instrument Sans`, `Inter`, `Caveat` (handwritten), and `JetBrains Mono` — zero new font files.
- **Crafted Tools & Palette:**
  - Floating raised-surface edge rails with hairline borders and soft champagne/gold active rings (honoring `test/unit/page-focus-ring.test.js`).
  - **24 curated studio pigments** inspired by risograph inks and gouache (warm vermilion, terracotta, ochre, botanical sage, teal, ultramarine, indigo, plum, charcoal, archival cream, etc.) plus a clean custom HSB/hex popover.
  - **48 procedural seamless patterns** (risograph halftones, graph paper, brick, terrazzo, wood grain, waves, checkers, woven linen, diagonal stripes, dithers, stars) synthesized deterministically on offscreen canvases so they work with both **Brush/Shapes** and **Paint Bucket** flood-fill.
- **Origami/Porcelain Undo Dog Companion:**
  - Perched directly on the Undo control in the primary rail.
  - Undoing makes the dog perk up, hop slightly, and play a soft synthesized woodblock/bark chirp (when Sound is on); Redo tilts its ears forward; prolonged idle lets it quietly curl up or glance toward the canvas.
  - Under `prefers-reduced-motion: reduce`, all idle/hop animations freeze to crisp static state changes.

---

## 5. Desktop-First Input & Touch Ergonomics Architecture

Blanc Canvas targets **touch-enabled desktop displays** (Windows 2-in-1s, desktop touch monitors, pen displays, Linux touch laptops) while remaining first-class with mouse, trackpad, and keyboard.

### 5.1 Tri-Modal Zero-Toggle `PointerEvent` Router

Every event inspects `event.pointerType` dynamically — users never manually toggle between "Touch Mode" and "Mouse Mode":

1. **Stylus / Pen (`pointerType === 'pen'`)**:
   - **Pressure & Tilt:** Maps `e.pressure` (with gentle gamma curve) to stroke width and opacity, and `e.tiltX`/`e.tiltY` to calligraphic nib angle and spray cone spread.
   - **Hardware Eraser & Barrel Button:** Automatically invokes Eraser while the pen tail is active (`e.button === 5` or `(e.buttons & 32) !== 0`) and Eyedropper on barrel press (`(e.buttons & 2) !== 0`), returning to the active tool on lift.
   - **Live Hover Reticle:** Displays exact brush/stamp footprint during `pointermove` with `buttons === 0`.
   - **Smart Palm Rejection:**
     - Detecting any `pen` hover or stroke arms a `penActive` latch (1500 ms rolling decay). While latched, single-finger `touch` events route to **pan/zoom only** instead of drawing, and large contact ellipses (`e.width > 24 || e.height > 24`) are dropped.
     - On `pointercancel` (fired by Windows Ink / OS digitizers when a palm is classified late), any uncommitted live-overlay stroke segment is discarded immediately so zero stray marks commit to the document canvas.
     - A prominent 1-tap **"Finger draws" / "Pen only"** lock toggle sits in the rail for users who prefer strict pen-only drawing or full finger painting.

2. **Direct Finger Touch (`pointerType === 'touch'`)**:
   - **Touch Target Floor:** All rail buttons, swatches, and sheet actions are **44×44 px to 48×48 px** with ≥8 px spacing.
   - **Wrist-Safe Side Rails + 1-Tap Handedness Flip:** Tools dock on a floating **left rail** and pigments/properties on a floating **right rail** — keeping the lower edge clear so resting a forearm on a tilted touchscreen never triggers accidental taps. One tap mirrors Left ↔ Right rails for left-handed artists.
   - **Multi-Touch Canvas Gestures:**
     - 2-finger pinch to zoom (50%–1600%, integer-snapped in Pixel Crisp mode) + 2-finger drag to pan.
     - **2-finger tap → Undo** (triggers Undo Dog); **3-finger tap → Redo**.
   - **Precision Finger Loupe:** In **Pixel Crisp** mode and the **16×16 Custom Stamp Maker**, dragging with a finger displays a magnified circular callout offset 64 px above the fingertip so the finger never obscures target pixels.

3. **Mouse, Trackpad & Keyboard**:
   - **2-Button SNES Mouse Homage:** Right-click on the canvas triggers instant Eyedropper (or cancels active marquee/stamp placement); right-click in v2 Music Composer erases notes.
   - **Trackpad Gestures:** Pinch (`wheel` + `ctrlKey`) zooms smoothly toward the cursor; two-finger scroll pans zoomed canvases (or scrolls the v2 staff).
   - **Keyboard Shortcuts:** `Cmd/Ctrl+Z` (Undo), `Cmd/Ctrl+Shift+Z` / `Ctrl+Y` (Redo), `[` / `]` (brush size), `Space + drag` (pan), `B` (Brush), `P` (Pen), `G` (Paint Bucket), `E` (Eraser), `S` (Stamps), `I` (Eyedropper), `X` (Toggle Studio/Pixel mode), `F` (Clean-Screen Zen mode), `0` (Fit canvas).

### 5.2 Ultra-Low-Latency Rendering Stack

- **Dual-Canvas Stage:**
  - *Layer 1 — Document Canvas:* Committed raster artwork (`1280×800` in Studio Smooth; `320×200` integer-scaled with `image-rendering: pixelated` in Pixel Crisp).
  - *Layer 2 — Protected Coloring Line-Art Overlay:* Optional multiply-blended vector/raster ink outline layer when a Coloring Book page is active, allowing users to brush and flood-fill cleanly underneath crisp lines without erasing them.
  - *Layer 3 — Live Stroke Overlay Canvas:* Initialized with `getContext('2d', { desynchronized: true, alpha: true })` (with automatic graceful fallback) to bypass compositor queue delay on supported displays.
- **High-Frequency Input Sampling:** Uses `setPointerCapture(e.pointerId)` on `pointerdown` and iterates `e.getCoalescedEvents?.() ?? [e]` inside `pointermove` so 120 Hz–240 Hz digitizers render smooth quadratic midpoint splines rather than jagged 60 Hz segments.
- **Dirty-Rect Undo Ring Buffer:** Stores up to **50 undo/redo snapshots** as cropped dirty-bounding-box `ImageData` patches (capped at ~35 MB total), delivering < 8 ms Undo/Redo without frame hitches.

### 5.3 Blanc Chrome, Swipe-Navigation & Split View Safeguards

- **Swipe-Navigation Shield (`#1638`):** Electron's [swipe-navigation-preload.js](file:///Users/anthonyjloria/Projects/Blanc%20Browser/src/main/swipe-navigation-preload.js) listens for horizontal `wheel` events on `blanc:` pages and cancels Back/Forward navigation when `event.defaultPrevented` is true. Blanc Canvas MUST attach a `{ passive: false }` `wheel` handler over the studio stage that calls `event.preventDefault()` (routing wheel/trackpad gestures to pan/zoom), paired with CSS `touch-action: none; overscroll-behavior: none; user-select: none;` on the stage so neither trackpad swipes nor touch edge-swipes ever navigate away from an active drawing.
- **Island Chrome & Split View:** Keeps the top studio bar compact and clear of Blanc's 68 px floating Island strip (`strip-h: 68px`), registers `'paint'` in `SUNRISE_PAGES` (`page-tint-policy.js`) so the Island tints to the studio paper, adapts rail widths cleanly down to **640 px Split View**, and provides **Clean-Screen Zen Mode (`F`)** collapsing all chrome to a translucent corner pull-tab.

---

## 6. v1 Feature Specification (Phase 1)

### 6.1 Tools & Canvas Modes
- **Canvas Mode Switch (1-tap):** **Studio Smooth** (default, 1280×800 archival paper, anti-aliased pressure/tilt ink) ↔ **Pixel Crisp** (320×200 SNES-homage grid with optional faint pixel grid when zoomed ≥ 4×).
- **Drawing Tools:**
  1. **Pen** (4 sizes, crisp consistent ink)
  2. **Brush** (4 sizes, pressure- & tilt-reactive organic tapered nib)
  3. **Airbrush / Spray** (3 densities, scattered stipple particles)
  4. **Paint Bucket** (fast iterative scanline flood-fill supporting both **solid pigments** and **48 tiled patterns**, tolerance-aware in Studio Smooth and exact-match in Pixel Crisp)
  5. **Shapes** (Line, Rectangle, Ellipse — toggleable Outline, Filled Pigment, or Filled Pattern; Shift/2nd-finger constrains to 45° / square / circle)
  6. **Selection (Marquee & Lasso)** (move, stamp-copy while dragging, Flip H, Flip V, Rotate 90°, **Capture as Custom Stamp**, Delete)
  7. **Text Tool** (click/tap to type directly on canvas in `Instrument Sans`, `Inter`, `Caveat`, or `JetBrains Mono`)
  8. **Eyedropper** (magnified color ring preview; also triggered by right-click or pen barrel button)
  9. **Eraser** (4 sizes + automatic pen tail-eraser)

### 6.2 Stamps, Custom Stamp Maker & Coloring Book
- **Built-in Stamp Drawer (80+ original MIT stamps):** Procedural vector/pixel recipes organized into clean visual tabs (Nature & Botanicals, Weather & Sky, Animals & Creatures, Studio & Stationery, Retro Tech, Music & Sparkles, Borders & Frames, Blanc Sunrise Motifs). Tap to place; drag to stamp-trail; pinch/wheel to scale or rotate.
- **16×16 Custom Stamp Maker:** Zoomed pixel-grid modal with pigment strip, horizontal/vertical symmetry toggles, finger-offset loupe, live tiled preview, and local persistence (unlimited saved stamps in IndexedDB; 16 quick-pin slots in the drawer).
- **Coloring Book Drawer (8 original line-art templates):** Botanical Greenhouse, Coastal Lighthouse, Cozy Studio Desk, Paper Dragon, Retro Desktop, Starry Observatory, Geometric Tile Mandala, Sunrise Valley. Loads crisp line-art onto the protected overlay layer so filling with pigments & patterns feels effortless.

### 6.3 The 9 Full-Screen Clear Wipes
Opening the **Clear Canvas** popover presents 9 tactile icon tiles (faithful to Mario Paint's iconic clear-screen toys):
1. **Rocket** — paper rocket zips diagonally across the canvas trailing pixels into exhaust
2. **Confetti Pop** — radial burst shatters artwork into falling paper bits
3. **Origami Fold** — canvas folds cleanly into quarters and slides off-table
4. **Paint Drain** — columns drip downward like wet gouache
5. **Checker Punch** — alternating squares punch out to a rhythmic percussion tick
6. **Line Rain** — thin vertical ribbons rain off the bottom edge
7. **Wind Gust** — swirling breeze lifts pixels off to the right
8. **Shutter Slats** — venetian blinds flip over to fresh paper
9. **Clean Sweep** — instant quiet wipe (also the automatic fallback under `prefers-reduced-motion: reduce`)

Every full-screen wipe pushes the pre-clear canvas onto the **Undo stack**, so tapping the **Undo Dog** immediately rescues an accidental clear!

### 6.4 Sound Engine (Pure Web Audio API)
- Zero audio asset files; follows [mahjong-sound.js](file:///Users/anthonyjloria/Projects/Blanc%20Browser/src/renderer/pages/mahjong-sound.js) (lazy `AudioContext` created on first user gesture, clean teardown on mute, stored in `localStorage` under `paint.sound` — ignored in Private mode).
- Synthesizes crisp, subtle, low-volume tactile cues: wooden tool pick, ceramic swatch tap, stamp thump, spray hiss (filtered noise burst), paint-bucket glug, Undo Dog chirp/bark, Redo chime, and distinct acoustic signatures for each of the 9 Clear Wipes.
- Designed to expand directly into the **15-Voice Music Composer** synthesizer + `OfflineAudioContext` WAV exporter in v2.

### 6.5 Local Persistence, Private Mode & Export
- **IndexedDB Studio Gallery (`blanc-paint-v1`):** Stores local paintings (canvas PNG blob + thumbnail + mode metadata + timestamp), custom stamps, and (in v2) songs & flipbooks. Autosaves active canvas debounced ~1.5 s after stroke completion, with `BroadcastChannel('blanc-paint-v1-live')` tab coordination matching Mahjong's multi-tab pattern.
- **Private Tab Safety (`?private=1`):** Strictly RAM-only; skips all IndexedDB and `localStorage` reads/writes; displays the `private` chip and a subtle note in the Gallery drawer that creations exist only until the tab closes.
- **Exports:** 1-click **Save PNG** and **Save Project (`.blanccanvas.json`)** via ephemeral `blob:` URL + `<a download>` (revoked after handoff), flowing directly through Blanc's `will-download` handler ([downloads.js](file:///Users/anthonyjloria/Projects/Blanc%20Browser/src/main/downloads.js#L208)) into the user's configured Downloads folder.

---

## 7. v2 & v3 Roadmap Architecture (Designed Upfront, Built Incrementally)

Designing the shell and storage schema now ensures v2 and v3 slot into the same `blanc://canvas/` tab without breaking saved projects:

- **v2 — Music Composer (`paint-music.js`) & Flipbook Animation (`paint-anim.js`):**
  - *Music Composer:* 4/4 & 3/4 scrolling staff (96 measures), C-major diatonic default + chromatic `#`/`♭` toggle, 8-voice polyphony, touch drag-to-pitch preview, 2-finger horizontal measure scroll, hopping Undo Dog playhead, 15 original synthesized voices (Marimba, Rhodes, Chiptune Square, Brass, Pluck Guitar, Bass, Music Box, Organ, Drum Kit, Timpani/Woodblock, Bark, Meow, Bird Chirp, Boing, Bubble Pop), offline WAV export.
  - *Flipbook Animation:* 4/6/9/12-frame loop editor with onion-skinning, **Stage Motion-Path Recorder** (glide your animated flipbook by finger/pen across any saved Painting backdrop while synced to a Music Composer track), Clean-Screen Theater Mode, and pure-JS Animated GIF + `MediaRecorder` WebM (with audio) export.
- **v3 — Interactive Welcome Title Toybox & "Studio Swat" (`paint-swat.js`):**
  - Optional playful welcome header / title letters that react to taps/clicks with hidden visual & audio micro-toys (teaching touch/click curiosity with zero text).
  - **Studio Swat:** Multi-touch desktop swatting minigame (3 escalating waves of paper/ink bugs + Queen Ink-Beetle boss + local high-score records), allowing simultaneous two-handed touchscreen swatting or mouse/pen play.

---

## 8. Blanc 2.0 Chromium Fork Integration Map

> **Owner direction (2026-12-11):** Electron is retiring when Blanc 2.0 launches and receives no new features. Blanc Canvas lives exclusively in the Chromium fork (`chromium/blanc/`).

### 8.1 Fork-Native Asset Layout (`chromium/blanc/island/pages/`)

All page assets live in `chromium/blanc/island/pages/` as zero-build vanilla HTML/CSS/JS, registered in `chromium/blanc/island_resources/served.txt`, `chromium/blanc/island-assets.json` (manifest-only, never `shippingFiles`), and `chromium/source-map.json` (`canonicalSha256`):

- **Phase 0 / v1 core files:** `paint.html` (with inline SVG `<symbol>` sprite, since Chromium blocks external `<use>` SVG loads on `chrome://` pages), `paint.css`, `paint.js`, `paint-canvas.js`, `paint-tools.js`, `paint-sound.js`
- **Phase 1 additions:** `paint-stamps.js`, `paint-fx.js`, `paint-state.js`
- **v2 additions:** `paint-music.js`, `paint-anim.js`
- **v3 additions:** `paint-swat.js`

### 8.2 Strict CSP Contract (`paint.html`)

```html
<meta http-equiv="Content-Security-Policy"
      content="default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob:; media-src 'none'; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'" />
```

### 8.3 Chromium Fork Integration Touchpoints (Zero Upstream Patch Hunks)
1. **`chromium/blanc/browser/ui/blanc_prototype_ui.cc`**:
   - `ValidPinnedHome`, `setActiveTabZoomFactor`, `createTab`, and `navigate`: allow `chrome://blanc-prototype/pages/paint.html` alongside `mahjong.html`.
   - `PagesStylesheet`: keep `:root:has(body.paint-body){zoom:1;--blanc-page-zoom:1}` so browser default zoom never distorts pixel-crisp canvas scale.
   - `NewTabHandler`: allow `openPaint` in private browsing and handle `method == "openPaint"` (carrying `?private=1` in OTR tabs, opening in the same browser/profile).
   - WebUI request filter: alias `pages/paint.html?*` → `pages/paint.html`.
2. **Start Page Discovery (`chromium/blanc/island/pages/newtab.html`, `newtab.js`, `newtab-adapter.js`, `newtab-prototype.css`)**:
   - Add `#paintPill` / `#paintLink` (`Open Blanc Canvas`) beside `#mahjongPill` using the shared gold-outline pill craft, wired to `window.bowserPages.start.openPaint(background)` (preserving `?private=1`).
3. **Island `/canvas` Slash Command & `blanc://canvas/` Navigation (`chromium/tools/island-renderer.mjs`, `chromium/blanc/island/overlay.js`, `chromium/blanc/island/host.js`)**:
   - Add `/canvas` to `EDITS['overlay.js']` in `island-renderer.mjs` (`window.browserAPI.openPage('paint')`).
   - In `host.js`, map typed `blanc://canvas/` → `chrome://blanc-prototype/pages/paint.html` and handle `openPage('paint')` (focusing an existing Blanc Canvas tab in the active privacy mode without reloading it, or creating a fresh tab).
4. **6-Language Fork Localization (`chromium/blanc/fork-strings.json`, `chromium/tools/interface-strings.mjs`)**:
   - Add all `paint.*`, `start.paint.open`, and `slash.paint.hint` keys in `en`, `de`, `es`, `fr`, `it`, `pt-BR` to `fork-strings.json`, merged into both `blanc/island/strings.js` and `blanc/island/pages/strings.js`.
5. **Manifests & Test Shims**:
   - Update `chromium/blanc/island_resources/served.txt`, `chromium/blanc/island-assets.json`, `chromium/source-map.json`, `chromium/tests/lib/page-shim.mjs`, and `chromium/tests/adapters/core.mjs`.
   - **Upstream Chromium patch delta: 0 files, 0 hunks.**

---

## 9. Invariants

1. **Zero network & zero remote assets:** `paint.html` enforces `connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'` and works identically offline.
2. **Private tab amnesia:** When `?private=1` is present, Blanc Canvas never reads or writes `indexedDB` or `localStorage`, and never invokes `pages:paint:opened`.
3. **Never lose work to chrome transitions:** Changing Blanc's Surface style (Sunrise ↔ Neutral) restyles `blanc://canvas/` in place without reloading, and horizontal trackpad/touch gestures over the canvas never trigger `#1638` Back/Forward swipe navigation.
4. **Destructive wipes are reversible:** Every one of the 9 full-screen clear wipes pushes the pre-clear buffer onto the Undo stack before animating.
5. **Zero-hover accessibility:** Every v1 tool, brush size, pigment, pattern, stamp, coloring template, clear wipe, and export action is reachable via touch tap, pen tap, mouse click, and keyboard focus without requiring pointer hover.
6. **MIT & IP cleanliness:** 100% original code, vector/procedural stamps, coloring line-art, and Web Audio synthesis — no Nintendo IP and no new third-party runtime dependencies.

---

## 10. Testing & Verification Plan

### Automated Unit & Contract Tests (`test/unit/`)
- **New pure-logic suites:**
  - `test/unit/paint-tools.test.js` — Bresenham lines, quadratic spline interpolation, pattern-aware scanline flood-fill (including boundary/edge cases), 48 pattern generators, dirty-rect Undo/Redo ring buffer & memory cap.
  - `test/unit/paint-state.test.js` — IndexedDB gallery serialization, `.blanccanvas.json` validation, Private-tab storage lockout invariant, multi-tab `BroadcastChannel` coordination.
  - `test/unit/paint-sound.test.js` — Lazy `AudioContext`, mute teardown, all tool & wipe cue synthesis with mocked `AudioContext`.
  - `test/unit/paint-stamps.test.js` — Built-in stamp catalog integrity, 16×16 stamp grid flips/symmetry/serialization.
  - `test/unit/paint-page.test.js` — CSP assertion, script load order, i18n coverage, reduced-motion CSS guard, SVG icon sprite completeness, wheel swipe-shield listener check.
- **Updated repo guardrail suites:**
  - `test/unit/utility-pages.test.js` (`'paint'` in `KNOWN_PAGES`, not in `UTILITY_PAGES`)
  - `test/unit/page-tint-policy.test.js` (`'paint'` in `SUNRISE_PAGES`)
  - `test/unit/player-surface.test.js` (`blanc://canvas/` denied in Blanc Player)
  - `test/unit/brand-assets.test.js` & `test/unit/ios-pages-bridge.test.js` (register `'paint'` host)
  - `test/unit/page-focus-ring.test.js` & `npm run copy:check` (slash command & i18n parity)
- **Chromium fork checks:** `node chromium/tools/assets.mjs --check`, `python3 chromium/tools/check-patches.py`.

### Manual Hardware Hand-Checks (Required Before Public Release)
- **Windows 2-in-1 / Touch Laptop (e.g., Surface / touch laptop):** Low-latency `desynchronized` ink with finger and MPP/Windows Ink stylus; pressure/tilt response; pen tail-eraser; palm rejection + `pointercancel` cleanliness; 2-finger pinch-zoom/pan; 2-finger tap Undo / 3-finger tap Redo; left/right rail flip; zero accidental Back-swipes.
- **macOS (Trackpad + Mouse + optional iPad Sidecar):** Trackpad pinch-zoom and two-finger pan without triggering `#1638` swipe Back; right-click eyedropper; PNG & `.blanccanvas.json` download into configured Downloads folder; live Sunrise ↔ Neutral restyle without losing canvas strokes; Split View at 640 px width.
- **Linux (Wayland / X11):** Touch/pointer drawing, downloads, and private-tab isolation.
