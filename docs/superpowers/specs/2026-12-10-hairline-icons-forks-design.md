# Hairline icons in the browser forks

Date: December 10, 2026. Owner decisions in this record are from that day.

## Intent

Blancmail draws Hairline Icons (hairlineui.com, `github.com/Hairline-UI/hairline-icons`,
MIT, Outline and Solid drawings for a 16 and a 20 grid, stroked in `currentColor`).
The browser forks drew a mix: the Island's own 16-grid drawings, Lucide (Space symbols,
the Spaces glyphs, the Extensions view, `panel-left.svg`, every Android drawable) and
Chromium's own icons. The owner wants Blanc Beta and Blancmail to read as one family.

## Decisions

1. **Forks only.** Blanc Beta on Mac, Windows and Linux, and Blanc for Android. Electron
   Blanc keeps its icons until Blanc 2.0 replaces it: nothing under `src/renderer/` and no
   Electron release changes.
2. **The Blanc Blocker shield's weight:** a 1.4 line on the 16 grid and 1.75 on the 20 grid.
   The first build used Blancmail's Mac and iPhone weight (1.0 and 1.25, Blancmail #534); the
   owner found it too thin beside the Island's shield and asked to match it the same day.
3. **Every surface that draws an icon uses Hairline where a suitable icon exists**,
   Chromium's own surfaces included. Where none fits, the icon stays and the map says why.
4. **The Island's Settings button is a gear** (`settings`), not sliders.
5. **Settings' menu shows its icons at full width again**, styled like Blancmail's Settings
   sidebar (`SettingsSidebarRow` on the Mac): an 18px icon 10px from a 13px label, every
   label in full ink and semibold when selected, icons muted but the selected one, 31px rows
   and a 9px rounded selection. This reverses patch 0037's text-only menu (November 9,
   2026); the narrow rail from patch 0119 is unchanged.

6. **Icons drawn for Blanc where Hairline's don't suit.** Extensions drew `blanc-puzzle`, a
   puzzle piece in Hairline's style (the map's `custom` section): Hairline's `puzzle` reads as
   a cloud at 16 px and the owner turned down its `plug`. On December 11, 2026 the owner
   replaced it with Hairline's `blocks`; the `custom` section stays for later drawings. Hairline's 16-grid `circle-stop` is
   corrected in our copy (the map's `fixes`). The Blanc Blocker shield is Hairline's
   `shield-ban` in the pill buttons' gray.

Out of scope: app icons, the Sunrise mark, wordmarks, favicons, Mahjong tile art, QR codes.

## Approaches considered

- **Hand edits per icon** in the generated Island and in Chromium's files: about 80 Island
  icons and hundreds of Chromium ones, each an anchored edit that breaks silently on the next
  renderer or Chromium move. Rejected.
- **Moving the Island's renderer pin to a newer Electron renderer**: Electron isn't changing
  (decision 1), and the pin can't move past `b28b91b3` yet. Rejected.
- **One map, one tool, generated outputs (chosen).** `chromium/blanc/hairline-map.json`
  says what replaces what; `chromium/tools/hairline.mjs` vendors the drawings
  (`chromium/blanc/hairline/icons.json`, MIT `LICENSE` beside it) and writes every output;
  `--check` fails on a stale output or a drawing that is neither mapped nor kept.

## Layers

- **Island and Blanc's own pages.** `island-renderer.mjs` swaps each mapped inline SVG and
  icon string after its edits (`swapIcons`), failing when a source string doesn't occur
  exactly once. Files served byte for byte from the pin moved from `shippingFiles` to
  `hairlineFiles`, derived from the shipping source by `deriveFile`. Space symbols keep every
  id, so Spaces still sync with Electron Blanc and the iPhone; only their drawings change.
- **Chromium's WebUI (patch 0133).** `cr_iconset.ts` gets a table of Hairline drawings,
  generated from the map's `webui` sets (`cr`, `cr20`, `settings`, `settings20`, `privacy`,
  `privacy20`, `all-sites`, `extensions-icons`, `print-preview`, `pdf`), and `cloneIcon_`
  draws the table entry, built with `createElementNS` (Trusted Types), in place of
  Chromium's. Masks keep their ids: each `cr-icon` draws in its own shadow root.
- **Chromium's vector icons (patch 0134).** Each mapped `.icon` file becomes the Hairline
  icon at a 20 canvas and a 16 canvas at that weight, as Chromium path commands
  with `STROKE`, keeping `FLIPS_IN_RTL`. A Hairline mask becomes `PATH_MODE_CLEAR` paths drawn
  after the masked strokes. `ui/gfx/paint_vector_icon.cc` gives stroked icons round joins.
  Chromium 160 turns on `kRoundedIcons` by default, so the current icons are mapped and the
  `*_old` ones left alone.
- **Android.** Its 41 Lucide drawables and its Space symbols move to Hairline from the same
  map; Android vector drawables keep stroke width, caps and joins, so no outlining is
  needed. Lands through its own PR to `main`, after the next beta's tag-to-`main` merge
  brings the tooling there.

## Evidence (December 10, 2026)

- Fork unit suite and patch reconstruction pass at each step.
- Guarded Prototype builds on the Mac Studio: the Island, Start Page, Favorites, Spaces,
  Mahjong and the Extensions view draw Hairline; every Settings section the sheet opens and
  `chrome://extensions` draw Hairline through patch 0133; Settings' menu was captured in
  light and dark.
- Patch 0134 compiles (607 steps). Its icons were checked as drawn from the generated files
  by a renderer that follows `paint_vector_icon.cc`, beside Chromium's originals; they had
  not yet been seen in a native window when this was written.

## Left to the builder

- Which Chromium icons beyond the inventoried surfaces need mapping as they come up (the
  map's `native` table; run `hairline.mjs --native` and refresh the source map).
- Public copy says nothing about the icons until a release carries them.
