# Fork keyboard shortcuts match shipping (§5.3)

Owner request, December 10, 2026: "Yes, fix them" (the desktop fork's
shortcut gaps against shipping Electron Blanc).

**Spec:** `docs/chromium-replacement/2026-10-30-desktop-replacement-spec.md`
§5.3: shipping's `src/main/browser-shortcuts.js` and the menu accelerators
(now `src/main/menu-accelerators.js`) are the contract; the fork's table and
its test are generated from them; the fork follows the November 23, 2026 keys
(⌥⌘B Favorites, ⇧⌘B Auto-hide on the Mac).

## What was missing (audit, December 10, 2026)

Chromium already answers, through Blanc's command hooks: ⌘L/Alt+D, ⌘T, ⇧⌘N,
⌘W, ⇧⌘T, ⌘F, zoom, ⌘1–9, Ctrl+Tab, History, Downloads (⇧⌘J/Ctrl+J),
Favorites, ⌘D, Glance (⇧⌘G through Find Previous), reload, back/forward.
Missing or bound to something else:

| id | Mac | Windows/Linux | Chromium had |
|---|---|---|---|
| copy-link | ⇧⌘C | Ctrl+Shift+C | DevTools element picker |
| copy-clean-link | ⌥⇧⌘C | — | nothing |
| toggle-island-autohide | ⇧⌘B | Ctrl+Alt+B | bookmark bar (Mac) |
| toggle-vertical-tabs | ⌥⌘V (patch 0045) | Ctrl+Alt+V | nothing |
| switch-last-active-tab | ⌥⌘Z | — | nothing |
| next/previous-tab-in-group | ⌥⌘→/← | Ctrl+Alt+→/← | next/previous tab (Mac) |
| next/previous-group | ⌥⌘↓/↑ | Ctrl+Alt+↓/↑ | focus next/previous pane (Mac) |
| show-shortcuts | ⌘/ | Ctrl+/ | nothing; no shortcuts page |
| settings | (⌘, works) | Ctrl+, | nothing |
| downloads alias | — | Ctrl+Shift+J | DevTools console |

1Password fill stays out (owner, 2026-11-02). Reader stays Chromium's
Reading Mode.

## Design

- **Contract.** `chromium/tools/shortcuts.mjs` reads shipping's two modules
  and writes `chromium/blanc/shortcuts.json` (every shortcut, per platform,
  and who answers it in the fork: a Chromium command or Blanc's key layer)
  and `chromium/blanc/browser/ui/blanc_shortcuts_table.h` (the keys Blanc's
  layer owns). `--check` fails on drift; the fork unit suite runs it.
- **Key layer.** One table, two watchers, as Ctrl+Tab's keys are split
  (`tab_switch_keys_mac.mm`, `tab_switch_keys_aura.cc`): an AppKit local
  monitor on the Mac and an aura::Env pre-target handler on Windows and
  Linux. A key in the table, pressed in an Island window, runs Blanc's action
  and is consumed before Chromium's accelerators, the menu and the page, as
  shipping's before-input-event does. AltGr and IME composition never match;
  with ⌥ on the Mac the physical key counts, as shipping's
  `inputMatchesAccelerator`.
- **Actions** run natively in `blanc_prototype_ui.cc`
  (`RunBlancShortcut`): Auto-hide and tab layout through their prefs and
  existing paths; last-active tab by last activation time; tab-in-cluster
  and cluster cycling with ⌘1–9's cluster rules; copy link and clean link
  through the Island's `copyActiveLink`; settings and downloads through
  their sheets; show-shortcuts opens a shortcuts sheet.
- **Shortcuts sheet.** Shipping's `shortcuts.html`/`shortcuts.js` join the
  Island's sheet pages; `bowserPages.shortcuts.list` answers from the
  contract for the running platform.
- **Tests.** Generator and table freshness in the unit suite; the pure
  matcher compiled with the system compiler; `native-shortcuts.mjs` posts
  each key through the platform's real dispatch path and checks the effect,
  on the Mac Studio and hosted Windows and Linux runners.

## Not in this change

The Mac main menu still shows Chromium's titles and keys (Always Show
Bookmarks Bar ⇧⌘B, Developer Tools items); the key layer takes those keys
first. Shift+F3 still toggles Glance through patch 0031's Find Previous
redirect. Patch 0045 keeps its Mac ⌥⌘V binding: the key layer runs first and
takes the key, and two Linux plans pin 0045's footprint (the L1 and L3 patch
budgets), so removing it would rewrite recorded history for no gain.
