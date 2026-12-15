# Extensions Dialog Implementation Plan

> **For agentic workers:** implement task by task, one commit per task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** The Island's puzzle button opens a two-pane Extensions dialog modeled on Claude Duet's Connections pane. It has an Installed/Discover switch, a list with a Needs attention section, and a detail pane. The detail pane can open, turn on or off, pin, set site access, allow in private windows, fix and remove an extension.

**Architecture:** The existing `#extensionsPanel` Island overlay (`chromium/blanc/island/host.html`, `extensions.js`, `extensions.css`, `host.js`) is restyled in place. New native bridge methods go into the request handler in `chromium/blanc/browser/ui/blanc_prototype_ui.cc`, beside the existing `extensions`, `extensionAction`, `extensionContextMenu`, `applyTheme` and `removeTheme`. Chromium keeps every confirmation: `ExtensionUninstallDialog`, `ExtensionEnableFlow`, `ManagementPolicy` and `ExecuteUserAction`.

**Tech stack:** Island HTML, CSS and JS (no framework), Chromium 160 C++ (`//chrome/browser/extensions`, `//extensions/browser`), node 22 `node:test` with `vm` harnesses.

**Spec:** `docs/superpowers/specs/2026-12-14-extensions-dialog-design.md` (owner-approved December 14, 2026). Read it first; it holds the layout, the needs-attention table and the method table.

## Global constraints

- **Branch:** the work is on `fork/extensions-dialog`, cut from `chromium/next`. It never touches the Electron app (`src/`, `test/`, root `package.json`).
- **After any change under `chromium/blanc/`, run:**
  - `node chromium/tools/assets.mjs --check`, and fix stale hashes in `chromium/blanc/island-assets.json` the way that tool says;
  - `python3 chromium/tools/refresh-source-map.py`, then `--check`;
  - `python3 chromium/tools/check-patches.py --lane desktop` and `--lane android`.

  The nightly's apply step refuses a stale source map.
- **Tests:** run only `node --test chromium/tools/*.test.mjs chromium/tests/*.test.mjs chromium/release/*.test.mjs`. Never run a bare `node --test` or anything under `test/`, which launches the Electron app.
- **No builds, SSH or pushes.** Claude builds `BlancPrototype` on the Mac Studio and reports compile errors back.
- **Commits:** one per task, with no WIP or fix-up commits and no model names in messages. Each message ends with the attribution trailer the brief gives.
- **CSS:** classes only, no inline `style=` and no `element.style` for looks. Geometry already set through `style` in `host.js` stays.
- **Tokens:** reuse the existing theme tokens. The only new color tokens are `--extension-attention-fill`, `--extension-attention-ink` and `--extension-attention-edge`, with values for light, dark (`prefers-color-scheme` and `[data-theme="dark"]`), `[data-theme="private"]` and `[data-store-theme]`.
- **Style rules:**
  - no left-edge border accents;
  - no focus ring thicker than 2px;
  - selected or hovered rows never touch each other (keep a gap).
- **Icons:** use only Hairline icons already in `chromium/blanc/island/icons/`, or new ones added through the fork's Hairline vendoring. The Sunrise mark is the unaltered gold mark; reuse the Island's existing copy (`pages/icon-sunrise-gold.png`, or the mark the Start Page uses).
- **Bridge security:** every mutating method must:
  - check `ConsumeTransientUserActivation()`;
  - validate its arguments' types and the extension id (`^[a-p]{32}$`);
  - work on `profile->GetOriginalProfile()`;
  - check `ManagementPolicy`;
  - reply `reply(false, base::Value("<plain message>"))` on refusal.

  Icons go out only as `data:image/png;base64,` URLs, as `extensions` does today.
- **Redraws:** nothing redraws while the data hasn't changed. Keep the serialized-compare in `update()`.

## Tasks

### Task 1: Native bridge methods

**Files:** `chromium/blanc/browser/ui/blanc_prototype_ui.cc`, plus `chromium/blanc/BUILD.gn` if new deps are needed.

- [ ] **`extensionsList`:** every installed extension from `ExtensionRegistry::GenerateInstalledExtensionsSet()` (enabled, disabled, terminated and blocklisted), with themes marked. Each item carries:
  - `id`;
  - `name`;
  - `icon`: a 32px PNG data URL. Use the action icon when there is one, else the manifest icon through Chromium's icon loading, else `""`;
  - `on`;
  - `status`: `on`, `off` or `attention`;
  - `reason`: `permissions`, `corrupted`, `unsupported`, `blocklisted`, `policy` or `null`;
  - `pinned`;
  - `runnable`: its action is enabled on the active tab;
  - `theme` and `active`;
  - `source`: `store`, `unpacked`, `policy` or `other`;
  - `managed`.

  Also reply with `tabId`. Map disable reasons per the spec's table; `DISABLE_USER_ACTION` alone is `off`, not `attention`. Leave `extensions` unchanged.
- [ ] **`extensionDetail(id)`:**
  - `version` and `description`;
  - `icon128`;
  - `warnings[]`: Chromium's permission messages for the extension;
  - `siteAccess`: `{current, options, site}`, or `null` when the extension asks for no host access;
  - `privateAllowed` and `canAllowPrivate`;
  - `storeUrl`, only for Store extensions;
  - `managedReason`.
- [ ] **The action methods**, as in the spec's method table: `setExtensionEnabled(id, bool)`, `fixExtension(id)`, `setExtensionSiteAccess(id, value, tabId)`, `setExtensionPrivate(id, bool)`, `setExtensionPinned(id, bool)` and `removeExtension(id)`.
  - Turning an extension on when it needs permission approval runs `ExtensionEnableFlow`.
  - `removeExtension` uses `ExtensionUninstallDialog`, as `removeTheme` does.
  - Reply only after the native step finishes or is cancelled, and say which happened (`{done: true}` or `{done: false}`).
- [ ] Commit: "Fork: native methods for the Extensions dialog".

### Task 2: Markup and CSS

**Files:** `chromium/blanc/island/host.html` (the `#extensionsPanel` section), `chromium/blanc/island/extensions.css`.

- [ ] Rebuild `#extensionsPanel` as the spec's layout:
  - **Header:**
    - the title;
    - the segmented control (`role="tablist"` with two `role="tab"` buttons);
    - the search combobox;
    - the Esc chip;
    - the conditional Back button.
  - **Body:** the list card (`role="listbox"`) and the detail region (`role="region"`, labeled by the item name).
  - A `role="status"` message line.
- [ ] **Sizing:**
  - Width `min(880px, calc(100% - 32px))`.
  - The list column about 300px, the detail scrolling on its own.
  - One column under 760px: the detail replaces the list and shows a back chevron.
- [ ] **Detail parts:**
  - the hero band;
  - the settings card with switches (`role="switch"`, `aria-checked`) and the site access select;
  - the description card, the footnote and Remove…;
  - the amber banner, drawn with the attention tokens.
- [ ] Commit: "Fork: Extensions dialog layout".

### Task 3: List and detail logic

**Files:** `chromium/blanc/island/extensions.js`, `chromium/blanc/island/host.js`.

- [ ] **Model.** The list comes from `extensionsList`, in sections Needs attention, Extensions and Themes, sorted by name within each.
  - On open, select the first item that needs attention, else the first extension.
  - The detail is fetched on selection (`extensionDetail`) and after every action.
  - A generation counter makes sure a late reply never paints over a newer selection.
- [ ] **Keyboard:**
  - ↑/↓ in the search field moves the selection, and the detail follows.
  - Enter runs `extensionAction` (when runnable), applies a theme, or opens a Store result.
  - Esc closes; in narrow mode it first returns to the list.
  - The menu key, Shift+F10 and right-click open `extensionContextMenu`, as today.
- [ ] **Actions:** the switches, the select, Open, the fix button and Remove… call the Task 1 methods.
- [ ] **Native dialogs:**
  - Set a `nativeDialogOpen` guard around `fixExtension`, `setExtensionEnabled` (the enable flow), `removeExtension` and `extensionContextMenu`.
  - The guard keeps the blur and outside-pointer handlers in `host.js` (near `showExtensions`) from closing the dialog.
  - Afterwards, refresh the list and detail, and return focus to where it was.
- [ ] **Height:** `showExtensions` in `host.js` asks for enough height for the dialog (`request('height', [680])`, or what the layout needs) and reports geometry for the wider panel.
- [ ] Commit: "Fork: Extensions dialog list and detail".

### Task 4: Discover tab

**Files:** `chromium/blanc/island/extensions.js`.

- [ ] Reuse the existing `storeSearch`/`storeIcon` path: the debounce, the two-character minimum, `storeIconUrl` filtering and the icon cache.
- [ ] **States:**
  - Empty: offer **Browse the Chrome Web Store**.
  - Error: "Store search unavailable", with the full-search link.
  - Store results for extensions already installed are left out.
- [ ] **Detail:** the hero, name, description and **Open in Chrome Web Store** (`https://chromewebstore.google.com/detail/<id>`).
- [ ] Commit: "Fork: Extensions dialog Discover tab".

### Task 5: Strings

**Files:** `chromium/blanc/fork-strings.json`, plus whatever generates or loads the Island's strings. Follow how `mini.*` reaches `overlay.js`; see `chromium/tools/mini-window-switch.test.mjs`.

- [ ] Give every user-visible string in the dialog an `extensions.*` key in all six languages (`en`, `de`, `es`, `fr`, `it`, `pt-BR`). That includes the panel's current inline English.
- [ ] Use the plain, short register of the existing `settings.*` strings.
- [ ] If `host.html` and `extensions.js` can't reach those strings without a new loader, stop and report rather than inventing one.
- [ ] Commit: "Fork: Extensions dialog strings".

### Task 6: Attention dot on the puzzle button

- [ ] Find how the Island's puzzle button is drawn (patch 0124; `index.html`'s `#nativeExtensions` slot and the strip).
- [ ] **If it is Island HTML:**
  - Add a small amber dot when any extension's `status` is `attention`.
  - Update the dot only when that boolean changes.
  - Add an accessible description: "An extension needs attention".
- [ ] **If it is a native Chromium view:** make no change, and write the finding into the report as a follow-up.
- [ ] Commit, only if something changed: "Fork: show when an extension needs attention".

### Task 7: Tests

**Files:**
- `chromium/tools/extensions-dialog.test.mjs` (new);
- existing tests that assert today's panel: `chromium/tests/island-close-retract.test.mjs`, `chromium/tests/native-extensions-over-float.mjs`, `chromium/tools/assets.test.mjs`, `chromium/tools/island-glass-mac.test.mjs` and `chromium/tools/overlay-lifecycle.test.mjs`.

- [ ] **Unit harness:** a `vm` harness over `extensions.js`, as `overlay-lifecycle.test.mjs` does over `host.js`. It covers:
  - section order, sorting and the attention mapping;
  - the initial selection;
  - ↑/↓, Enter and Esc, in wide and narrow modes;
  - a late `extensionDetail` reply being ignored after the selection changes;
  - the `nativeDialogOpen` guard;
  - Store results that are already installed being hidden;
  - empty and error messages.
- [ ] **Existing tests:** update them where they assert the old markup, keeping what they protect.
- [ ] **Native check:** add `chromium/tests/native-extensions-dialog.mjs`, modeled on `native-extensions-over-float.mjs`. It runs on the Mac Studio, and Claude runs it. The check:
  - loads a fixture extension from `chromium/tests/fixtures/extensions-dialog/` (MV3, an action popup, `host_permissions` for `https://example.com/*`, a description);
  - opens the dialog and selects the fixture;
  - toggles it off, checks that its action leaves the Island, and toggles it back on;
  - pins it, sets site access, allows it in private windows, and opens it with Enter;
  - saves a screenshot of each state to its results folder.
- [ ] Commit: "Fork: tests for the Extensions dialog".

## Report format (end of run)

For each task:
- the commit SHA;
- what changed, in two or three lines;
- the test command and its pass/fail count;
- anything skipped or uncertain, with the reason.

Then list every Chromium API you weren't sure exists in Chromium 160, with the signature you used, so Claude can check it in the build.
