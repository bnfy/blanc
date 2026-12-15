# Extensions dialog modeled on Claude Duet's Connections (design)

Status: owner-approved December 14, 2026 (placement and scope chosen in conversation; the design approved with the plan). Lane: desktop fork, `chromium/next` only.

## Context

The Island's puzzle-piece button in the Chromium fork opens a ⌘L-style picker (`#extensionsPanel` in `chromium/blanc/island/host.html`, `extensions.js`, `extensions.css`, all on `chromium/next`). The picker launches an extension's popup in one click, searches the Chrome Web Store and applies or removes themes. Everything else (turning an extension on or off, site access, extensions Chromium has turned off, removing one) goes through Chromium's `chrome://extensions`, which isn't Blanc-styled.

The owner wants a custom Extensions dialog modeled on the Connections pane of Claude Duet (screenshot from December 14, 2026). Its parts are a title with a **Discover | Your plugins** segmented control and a search field, a left list card with a **Needs attention** section above the connectors (icon, name, status line, amber "!"), and a right detail pane. The detail pane has a hero band with both logos, a name and status line with a button, an amber banner with a dark **Reconnect** button, a setup callout, a description card, a footnote and **Remove…**.

**Owner decisions (December 14, 2026):**
- The dialog **replaces the puzzle panel**: one surface for launching and managing.
- **Full management:** on/off, site access, needs-attention banners with a fix, Remove…, and launching.
- **Codex reviews this plan and implements it.** Claude briefs and monitors Codex, runs the Mac Studio builds and checks, audits the work, and code-reviews the PR at the end.

Fork only. The shipping Electron build has no extension runtime and is untouched. Nothing goes public (release notes, site) until a beta ships it.

## Approach

**Recommended, and the only sensible one: restyle the Island overlay in place and add native bridge methods.**
- The panel already lives on the Island's overlay layer. It already has geometry (`request('height', …)`), focus and blur handling, the context-menu guard, Store search and theme plumbing. Every Island surface (⌘L, Spaces, shield) works this way.
- **Not a separate `chrome://` page in a dialog:** that would need new WebUI plumbing and patches, and the result would float apart from the Island.
- **Not native Views:** they can't carry the Allo, Champagne and Hairline look, and the fork prefers web surfaces for the Island.

Chromium stays in charge of anything risky, following "Chromium-native first" ((owner, November 16, 2026: lean on Chromium's built-in feature first)):
- installing, which stays on the Store page;
- the uninstall confirmation, through `ExtensionUninstallDialog`, as `removeTheme` already uses;
- the re-enable prompt after a permissions increase, through `ExtensionEnableFlow`;
- management policy (`ManagementPolicy`);
- running an extension's action (`ExecuteUserAction`).

## Design

### Layout (the Island overlay, about 880 × 640)

```
Extensions        [ Discover | Installed ]  [🔍 Search your extensions ]  Esc
┌──────────────────────┐ ┌───────────────────────────────────────────────┐
│ Needs attention      │ │  ☀ (gold Sunrise)          [ext icon, 6° tilt]│  hero band
│ [■] Dark Reader   (!)│ ├───────────────────────────────────────────────┤
│     Needs approval   │ │ Dark Reader                            [Open] │
│ Extensions           │ │ Needs your approval (amber)                   │
│ [■] 1Password ⌜Open⌟ │ │ ⚠ It asks for new permissions.     [Review]   │  banner
│ [■] Grammarly   Off  │ │ ┌ Turned on                         (switch)┐ │
│ [■] Honey  Can't run │ │ │ Site access   When you click it ▾         │ │  settings card
│ Themes               │ │ │ (site access shows only if it asks for it)│ │
│ [■] Midnight Active  │ │ └ Allow in private windows          (switch)┘ │
└──────────────────────┘ │ ┌ description from the manifest, then the ──┐ │
                         │ └ permission warnings Chromium shows       ─┘ │
                         │ Changes apply to every window in this profile.│
                         │ Version 2.1 · Chrome Web Store · See in Chrome│
                         │                                     Remove…   │
                         └───────────────────────────────────────────────┘
```

**Header**
- Title "Extensions" in Allo display.
- Segmented control **Discover | Installed**, opening on Installed.
- Search field. Its placeholder follows the tab: "Search your extensions" or "Search the Chrome Web Store".
- Esc chip.
- The existing Back button (to the ⌘L panel) stays as it is today.

**Left list card**
- Sections: **Needs attention**, **Extensions**, **Themes**.
- Each row shows a 28px icon tile, the name, and a status line: On, Off, Can't run on this page, Active, or an amber pill such as "Needs approval".
- **Running stays one click (owner, December 14, 2026):** the Island shows no pinned extension buttons (patch 0001 hides them in Island windows, and patch 0038 records the owner's reason), so this dialog is the only way to run an extension. A runnable extension's row shows a small **Open** button at its end on hover and when selected; one click on it runs the extension. Clicking the rest of the row only selects it and shows its details. Enter runs the selected one.
- Rows that need attention carry the amber "!" dot on the right.
- The selected row gets a rounded `--selected` fill. Rows have gaps between them, and there are no left-edge accents.

**Detail pane, installed extension**
- **Hero:** the gold Sunrise next to the extension's 128px icon on a surface-colored tile. A fallback letter uses the matching ink color.
- **Title:** name and status line. A primary **Open** button shows when the action can run on this page. Otherwise it is disabled, with a "Can't run on this page" tooltip.
- **Amber banner:** shows only when the extension needs attention. Each reason has its own text and fix (table below).
- **Settings card:**
  - Turned on.
  - Site access, shown only if the extension asks for host access: *When you click it / On {site} / On all sites*, as Chromium's own menu offers it.
  - Allow in private windows.
- **Description card:** the manifest description plus Chromium's permission warnings.
- **Footnote:** the version, the source (Chrome Web Store, Unpacked, or Installed by your organization), and **See in Chrome** (`chrome://extensions/?id=<id>`).
- **Remove…** at the bottom right. Policy-installed extensions disable the switches they can't change and say why.

**Detail pane, theme:** the hero, Apply (disabled while active) and Remove…, using the existing `applyTheme`/`removeTheme`.

**Discover tab**
- The list shows Web Store results from the existing `storeSearch`/`storeIcon`.
- With an empty query, the list asks you to search and offers **Browse the Chrome Web Store**.
- The detail shows the hero, name, description and a primary **Open in Chrome Web Store**. A footnote says Chromium asks before adding an extension.

**Narrow windows (under 760px):** one column. Choosing a row shows its detail with a back chevron.

**Island button follow-up completed December 15, 2026.** In Island windows the native puzzle button shows one amber dot at the glyph’s upper right whenever at least one installed row qualifies for **Needs attention**. Patch 0124 keeps the dot visible on hover and on restricted pages. It is solid amber with no ring, because the Island draws the pill under it and Views can't match that color. The button keeps Chromium’s accessible name. Until the last issue clears, its accessible description and a separate tooltip line say “Some extensions need attention.” in the native interface language.

The button and dialog share `IslandExtensionVisible` and `IslandExtensionReason` on the original profile. They include themes and entries shown in Chromium’s extension settings, excluding component installs. Blocklisting, policy, Developer mode, incompatibility, corruption, new permissions and a crash all count. A normal Off row does not. The button updates when the registry or disable reasons change, even with the dialog closed.

**Keyboard and accessibility**
- The search field stays the combobox for the list (`role=listbox`, `aria-activedescendant`).
- ↑/↓ moves the selection, and the detail follows it.
- Enter opens the selected item:
  - an installed extension runs, like today's click;
  - a theme is applied;
  - a Store result opens its Store page.
- Tab moves into the detail's controls. Esc closes (in narrow windows, it first returns to the list).
- Right-click or the menu key on a row keeps today's `IslandExtensionMenu`.
- Every switch has a label, and status changes are announced (`role=status`).

**Look**
- Allo type, the 2.0 theme tokens (Champagne grounding) and Hairline icons from the Island's `icons/` folder.
- Existing tokens only (`--surface`, `--ink`, `--secondary`, `--selected`, `--row-hover`, `--accent`, `--shadow-popover`, `--hairline`).
- The new amber attention colors become tokens in `extensions.css` (`--extension-attention-fill/ink/edge`), with dark, private and `[data-store-theme]` values.
- CSS classes only, no inline styles. No thick focus rings: keep the 2px `:focus-visible` the panel already uses.

### Needs attention, by Chromium disable reason

| Reason (`ExtensionPrefs` disable reasons / blocklist) | Banner text | Fix button |
|---|---|---|
| `DISABLE_PERMISSIONS_INCREASE` | It asks for new permissions. Review them to turn it back on. | **Review…** → `ExtensionEnableFlow` (Chromium's prompt) |
| `DISABLE_CORRUPTED` | Its files changed on disk. | **Repair** → Chromium's repair path (`CorruptedExtensionReinstaller`); if that isn't reachable from the handler, **See in Chrome** |
| `DISABLE_UNSUPPORTED_MANIFEST_VERSION` or unsupported requirement | It no longer works in this version of Chromium. | none; Remove… stays |
| `DISABLE_UNSUPPORTED_DEVELOPER_EXTENSION` | Chromium turned off this unpacked extension because Developer mode is off. | See in Chrome |
| Blocklisted or greylisted | Chromium turned it off because it may be harmful. | none |
| `DISABLE_BLOCKED_BY_POLICY` / policy | Your organization manages this extension. | none |
| Terminated extension (`crashed`) | It stopped working. | **Reload** if policy permits |

An extension the user turned off (`DISABLE_USER_ACTION` only) is **Off**, not needing attention.

### New native bridge methods (`chromium/blanc/browser/ui/blanc_prototype_ui.cc`, beside `extensions`)

Each mutating method must:
- require `ConsumeTransientUserActivation()`;
- work on `profile->GetOriginalProfile()`, so a private window manages the regular profile's extensions as `chrome://extensions` does;
- check `ManagementPolicy`;
- reply with a plain error string the panel shows.

| Method | Returns / does |
|---|---|
| `extensionsList` | Every installed extension, including disabled and blocklisted ones, with: `{id, name, icon (32px data URL), on, status: on\|off\|attention, reason, runnable (action enabled on the active tab), theme, active, source, managed}`, plus `tabId`. `extensions` stays as is for `nameExtensionTabs` in `host.js`. |
| `extensionDetail(id, tabId)` | `{version, description, icon128, warnings[], siteAccess: {current, options, site, origin}\|null, privateAllowed, capabilities, storeUrl}` |
| `setExtensionEnabled(id, bool)` | Off uses `DISABLE_USER_ACTION`. Turning one back on that needs approval goes through `ExtensionEnableFlow`. |
| `fixExtension(id)` | The fix for its reason (table above). |
| `setExtensionSiteAccess(id, 'click'\|'site'\|'all', tabId, origin)` | `SitePermissionsHelper::UpdateSiteAccess` on the active tab. |
| `setExtensionPrivate(id, bool)` | `util::SetIsIncognitoEnabled`. |
| `removeExtension(id)` | `ExtensionUninstallDialog`, as `removeTheme` does. |

**Native dialogs and focus:** the uninstall dialog, the enable flow and the context menu take focus. A `nativeDialogOpen` guard, like the existing `contextMenuOpen`, keeps the panel open through them. The panel then refreshes the list and detail.

**Refresh:** keep the 1-second `update()` poll, re-rendering only when the serialized list changes, as today, so nothing redraws under a resting pointer (beta.15's flicker lesson). The detail is fetched on selection and after every action.

**Strings:** new text goes in `chromium/blanc/fork-strings.json` under `extensions.*`, in all six languages, the way `mini.*` reaches the overlay. Codex confirms that path for `host.html`/`extensions.js`. The panel's current inline English moves there too.

## Decisions after the plan review (December 14, 2026)

A read-only review of this design against the code raised these; each is settled here.

- **Pinning dropped** (owner): no "Show in the Island" switch, because pins never show in the Island. Running stays one click through the row's Open button (above).
- **Which extensions are listed:** the same ones `chrome://extensions` lists (Chromium's `ShouldDisplayInExtensionSettings`), so component and hidden extensions are left out of the list and refused by every method.
- **Site access is bound to a tab and origin:** `extensionDetail(id, tabId)` returns the tab's committed origin with the site-access options. `setExtensionSiteAccess` takes the same `tabId` and origin, and refuses if the tab navigated, the page is restricted, or Chromium's permissions manager doesn't allow that choice there. Managing works on the original profile; running an extension still uses the active tab, private or not.
- **Per-action capabilities:** instead of one `managed` flag, the list and detail carry what each control may do (`canToggle`, `canRemove`, `canAllowPrivate`, `canChangeSiteAccess`), each with a reason when refused. Every method rechecks natively, re-resolves the id just before acting, and accepts calls only from the Island's own top frame (as the frame-checked methods in `blanc_prototype_ui.cc` already do), with user activation.
- **Native dialogs settle once:** the uninstall dialog and the enable flow are owned by the handler. Each answers its request exactly once, after the person confirms or cancels, through weak callbacks and a copied request id, never by keeping the `reply` lambda. Pending dialogs are serialized and cancelled when the Island's page goes away. These methods are exempt from the bridge's 10-second timeout in `host.js`, as `extensionContextMenu` is. `removeTheme` moves to the same path.
- **Overlay lifecycle:** keep `close(false)` and the two-frame wait before an extension's popup, guard the deferred blur and focus restore across reopenings, and reuse the existing geometry helpers (`viewGrown`, caption-button clearance, measured geometry) for the wider panel.
- **See in Chrome:** the page-opening allowlist gains a narrowly validated `chrome://extensions/?id=<32 a–p letters>` route.
- **Private windows for unpacked extensions (December 15):** When Developer mode is off, show an inline warning beside the available private-windows switch for an enabled unpacked or command-line extension. Changing it reloads the extension and Chromium may turn it off. Keep the switch usable. If Chromium disables the extension for this reason, show the developer banner and **See in Chrome**.
- **Refresh:** the detail refreshes on navigation of the active tab and after any action, even when the list's serialized form is unchanged. The Installed tab's search filters locally.
- **Tests:** the native check's fixture extension asks for host access to the harness's own local origin, not example.com, because the harness isolates the network.

## Left to the builder

- Exact spacing, type sizes and hero height, within the tokens above and the screenshot's proportions.
- Whether the 1-second poll is replaced by an `ExtensionRegistryObserver` push, if that is cheap and keeps the no-redraw-when-unchanged rule.
- Which Chromium 160 call repairs a corrupted extension from the handler; fall back to **See in Chrome** if none is reachable without a new upstream patch.

## Non-goals

- Installing from inside the dialog (Chromium's Store page and prompt stay the only install path).
- Any change to the shipping Electron app (`src/`), which has no extension runtime.
- Public claims: no release notes or site copy until a beta ships it.
- Developer-mode controls (Load unpacked, Pack, Update); those stay on `chrome://extensions`, reached through **See in Chrome**.
