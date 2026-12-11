#!/usr/bin/env node
// The Island's shipping renderer files, generated from a shipping release
// (S1.2): each file is shipping's own, with Trusted Types for its HTML sinks
// (chrome:// pages require it; trusted-markup.mjs) and the fork's few
// declared edits, each anchored to text that must occur exactly once.
//   node chromium/tools/island-renderer.mjs --write [--ref vX.Y.Z]
//   node chromium/tools/island-renderer.mjs --check
// The release is recorded in blanc/island-renderer.json; --check regenerates
// from it and fails if a committed file differs. The Start Page files belong
// to S1.8 and are not generated here.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {hardenMarkup} from './trusted-markup.mjs';
import {swapIcons, weightCss, drawing, loadMap, loadIcons, shapes as hairlineShapes, shapesLiteral} from './hairline.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const island = path.join(root, 'blanc/island');
const record = path.join(root, 'blanc/island-renderer.json');
// The Spaces menu across profiles (#1642) has a pin of its own, ahead of the
// release: the files it lists come from its commit (blanc/spaces-menu.json).
// Delete the record, and the styles.css edits for #1642 below, once the
// release carries #1642 (spaces-menu-pin.test.mjs says when).
const spacesMenuRecord = path.join(root, 'blanc/spaces-menu.json');
export const spacesMenuPin = () => {
  try { return JSON.parse(fs.readFileSync(spacesMenuRecord, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
};

// The utility sheet's pages (S1.5): History and Downloads, shown in a frame
// of the Island host over Chromium's own models. Favorites is a page in a tab
// of its own with a pin of its own (tools/favorites-page.mjs).
export const SHEET_FILES = ['sheet.js', 'row-icon.js', 'history-groups.js', 'downloads-row-model.js',
  'history.html', 'history.js', 'downloads.html', 'downloads.js', 'tab-import.html', 'tab-import-open-tabs.js', 'tab-import-arc.js', 'tab-handoff.html', 'tab-handoff.js', 'tab-handoff.css', 'shortcuts.html', 'shortcuts.js'].map(file => `pages/${file}`);
export const FILES = ['index.html', 'overlay.html', 'overlay.js', 'renderer.js', 'styles.css', 'tab-drag.js',
  'tab-sections.js', 'vertical-tabs.js', 'workspace-ui.js', 'glance-card-drag.js', 'hover-panel-leave.js',
  'permission.html', 'permission.js', 'pages/onboarding.js', ...SHEET_FILES];
// The sheet pages' bridge, the fork's own file, loads before their strings,
// and so does the launch's interface language (F44), as in index.html.
const SHEET_BRIDGE = ['  <script src="strings.js"></script>\n', '  <script src="sheet-adapter.js"></script>\n  <script src="../ui-language.js"></script>\n  <script src="strings.js"></script>\n'];
// Shipping's pure main-process modules the Island host runs as they are,
// wrapped so a document can load them: the host holds the state shipping's
// main process holds (hover-open's dwell, the approach swell's closeness and
// auto-hide's floating pill, S1.2),
// runs the pure rules behind /copy clean and /invite, and derives each tab's
// siteInfo as shipping's tab projection does (S1.6). Each exposes its
// exports on window under the given name.
export const MAIN_FILES = {'island-hover-open.js': 'BlancIslandHoverOpen', 'island-proximity.js': 'BlancIslandProximity', 'island-autohide.js': 'BlancIslandAutoHide',
  'whats-new.js': 'BlancWhatsNew', 'glance-card.js': 'BlancGlanceCard', 'clean-link.js': 'BlancCleanLink', 'invite-friend.js': 'BlancInviteFriend', 'site-security.js': 'BlancSiteSecurity', 'tab-switcher.js': 'BlancTabSwitcher'};
// Trusted Types policy names, per hardened script.
const HARDEN = {'overlay.js': 'overlay', 'renderer.js': 'renderer', 'vertical-tabs.js': 'vertical-tabs'};
// #1763's button, as shipping's index.html draws it.
const MINI_SPACES_BUTTON = `        <button id="pillMiniSpaces" class="mini-spaces" type="button" aria-haspopup="dialog" aria-expanded="false" data-tooltip="Move this mini window's tabs to a Space" aria-label="Move to Space — move this mini window's tabs to a Space" data-i18n-tooltip="mini.moveToSpace.title" data-i18n-aria-label="mini.moveToSpace.label" hidden>
          <!-- The Spaces planet (SpaceIdentity.SPACES_GLYPH), as on the ⌘L footer's Spaces button. -->
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M20.29 13.84A11.3 3.1 27 1 1 5.64 6.37"/></svg>
        </button>
`;
const PREVIEW_META = fs.readFileSync(path.join(root, 'tools/preview-build-meta.html'), 'utf8').trimEnd();

// The closed Island's quiet edge (shipping #1822, owner 2026-11-30) and the
// Island's continuous corners (owner 2026-12-04), ahead of the release that
// carries them: the outline becomes a translucent ink, dark mode's bright top
// catch-light dims as private's already does, on the closed Island and on the
// open panel and popovers (--shadow-popover, #1849), and the corners become
// squircles. Delete these once the release in blanc/island-renderer.json
// includes both.
const DARK_ISLAND_SHADOWS = ['    --shadow-island-resting: inset 0 1px 0 rgba(255,255,255,.72), inset 0 -1px 0 rgba(14,14,14,.035), 0 5px 18px -12px rgba(14,14,14,.24);\n    --shadow-island-float: inset 0 1px 0 rgba(255,255,255,.72), inset 0 -1px 0 rgba(14,14,14,.035), 0 6px 20px -6px rgba(14,14,14,.28);\n',
  '    --shadow-island-resting: inset 0 1px 0 rgba(255,255,255,.10), inset 0 -1px 0 rgba(0,0,0,.2), 0 5px 18px -12px rgba(0,0,0,.5);\n    --shadow-island-float: inset 0 1px 0 rgba(255,255,255,.10), inset 0 -1px 0 rgba(0,0,0,.2), 0 6px 20px -6px rgba(0,0,0,.5);\n'];
const ISLAND_REFINEMENT = [
  ['  --island-resting-surface: rgba(255,255,255,.94);\n', '  --island-resting-surface: rgba(255,255,255,.94);\n  --island-resting-edge: rgba(14,14,14,.10);\n'],
  ['    --island-resting-surface: rgba(31,31,31,.94);\n', '    --island-resting-surface: rgba(31,31,31,.94);\n    --island-resting-edge: rgba(245,245,245,.10);\n    --shadow-popover: inset 0 1px 0 rgba(255,255,255,.10), inset 0 -6px 10px -8px rgba(14,14,14,0.12), inset 0 -1px 0 rgba(14,14,14,0.035), 0 10px 44px -4px rgba(14,14,14,0.12);\n'],
  ['  --island-resting-surface: rgba(25,25,25,.94);\n', '  --island-resting-surface: rgba(25,25,25,.94);\n  --island-resting-edge: rgba(245,245,245,.10);\n  --shadow-popover: inset 0 1px 0 rgba(255,255,255,.07), inset 0 -6px 10px -8px rgba(14,14,14,0.12), inset 0 -1px 0 rgba(14,14,14,0.035), 0 10px 44px -4px rgba(14,14,14,0.12);\n'],
  DARK_ISLAND_SHADOWS,
  // Continuous (squircle) corners (owner, 2026-12-04): a squircle reads
  // tighter than a round corner of the same radius, so the radii move up to
  // keep about the same corner size: 20px closed (Large 23, Extra Large 26)
  // and 26px open, on the Island and the popovers sharing its panel radius.
  ['  --island-resting-radius: 17px;', '  --island-resting-radius: 20px;'],
  ['  --island-resting-radius: 19px;', '  --island-resting-radius: 23px;'],
  ['  --island-resting-radius: 21px;', '  --island-resting-radius: 26px;'],
  ['  --island-panel-radius: 18px;', '  --island-panel-radius: 26px;'],
  ['  border-radius: calc(var(--island-resting-radius) / var(--pill-zoom));\n', '  border-radius: calc(var(--island-resting-radius) / var(--pill-zoom));\n  corner-shape: squircle;\n'],
  ['  border: 1px solid var(--border);\n  border-radius: inherit;\n  -webkit-backdrop-filter: blur(16px);', '  border: 1px solid var(--island-resting-edge);\n  border-radius: inherit;\n  corner-shape: inherit;\n  -webkit-backdrop-filter: blur(16px);'],
  ['#islandPanel.morph-start,\n#islandPanel.morph-run {', '#islandPanel,\n.display-share-picker,\n.glance-picker,\n#shieldPop,\n#workspaceSwitcher.ws-switcher,\n.group-menu { corner-shape: squircle; }\n#islandPanel.morph-start,\n#islandPanel.morph-run {'],
];

// The fork's edits to shipping's files. Each `find` must occur exactly once.
export const EDITS = {
  // The sheet's window.bowserPages answers from the Island host
  // (pages/sheet-adapter.js), not from Electron's tab preload.
  'pages/history.html': [SHEET_BRIDGE],
  'pages/downloads.html': [SHEET_BRIDGE],
  'pages/tab-import.html': [SHEET_BRIDGE],
  'pages/tab-handoff.html': [SHEET_BRIDGE],
  'pages/shortcuts.html': [SHEET_BRIDGE],
  'pages/tab-import-open-tabs.js': [["'incomplete-session', 'missing-session-marker'", "'incomplete-session', 'missing-session-marker', 'invalid-session', 'invalid-session-header', 'invalid-session-command', 'unsupported-session-version', 'unreadable', 'permission'"]],
  'pages/onboarding.js': [["    window.location.href = 'blanc://tab-import/';", "    return window.bowserPages.start.openTabImport();"]],
  'index.html': [
    // The Island facade and the fork's own styles load around shipping's.
    // The launch's interface language (F44) is pinned before strings.js reads it.
    ['  <script src="strings.js"></script>\n', '  <script src="adapter.js"></script>\n  <script src="ui-language.js"></script>\n  <script src="strings.js"></script>\n'],
    ['  <link rel="stylesheet" href="styles.css" />\n', '  <link rel="stylesheet" href="styles.css" />\n  <link rel="stylesheet" href="prototype.css" />\n'],
    // Chromium's extension controls sit in the pill's action cluster.
    ['<div id="pillActions" class="pill-btns"></div>', '<div id="pillActions" class="pill-btns"><span id="nativeExtensions" aria-hidden="true"></span></div>'],
    // Move to Space (#1734, from #1763): a mini window's Spaces button beside
    // Open in Blanc; its menu files come from blanc/spaces-menu.json's commit.
    ['          <span data-i18n="mini.openInBlanc">Open in Blanc</span>\n        </button>\n',
     '          <span data-i18n="mini.openInBlanc">Open in Blanc</span>\n        </button>\n' + MINI_SPACES_BUTTON],
  ],
  // The permission prompt (F13) is a frame of the Island host, like the overlay.
  'permission.html': [
    ['  <script src="strings.js"></script>\n', '  <script src="adapter.js"></script>\n  <script src="ui-language.js"></script>\n  <script src="strings.js"></script>\n'],
  ],
  'overlay.html': [
    ['  <script src="strings.js"></script>\n', '  <script src="adapter.js"></script>\n  <script src="ui-language.js"></script>\n  <script src="strings.js"></script>\n'],
    ['  <link rel="stylesheet" href="styles.css" />\n', '  <link rel="stylesheet" href="styles.css" />\n  <link rel="stylesheet" href="prototype.css" />\n' + PREVIEW_META + '\n'],
    // The preview build's security and update notice (not a release).
    ['      <div id="islandHint"></div>\n', '      <button id="previewStatusLink" class="preview-notice-button" type="button" hidden>Security &amp; updates</button>\n<div id="islandHint"></div>\n'],
  ],
  'renderer.js': [
    // Reload gets a class so the Island's optical balance can size its glyph.
    ["  closeBtn.classList.add('pill-close');\n", "  closeBtn.classList.add('pill-close');\n  reloadBtn.classList.add('pill-reload');\n"],
    // A recommended package update stays actionable across normal pill notices.
    ['  function showPillNotice(kind) {', `  function showPillNotice(kind) {
    if (platform === 'linux' && kind?.kind === 'update-ready') {
      if (frameElement?.id !== 'strip' && frameElement?.id !== 'floatPill') return;
      let button = document.getElementById('pillRestartToUpdate');
      if (!kind.version) {
        if (!button) return;
        button.remove();
      } else if (button) {
        button.dataset.version = kind.version;
        return;
      } else {
        button = document.createElement('button');
        button.id = 'pillRestartToUpdate';
        button.type = 'button';
        button.textContent = blancI18n.t('pill.restartToUpdate');
        button.dataset.version = kind.version;
        button.addEventListener('click', event => {
          event.stopPropagation();
          if (event.isTrusted) location.assign('/restartToUpdate?' + encodeURIComponent(button.dataset.version));
        });
        pillDomain.after(button);
      }
      fitIslandDots();
      requestAnimationFrame(reportIslandRect);
      return;
    }`],
    // GTK button bounds arrive from the opaque frame through the strip host.
    ['  new ResizeObserver(reportIslandRect).observe(islandPill);',
`  if (platform === 'linux') {
    window.addEventListener('blanc-window-buttons', ({ detail: { leading, trailing, buttons, zoom } }) => {
      const style = document.documentElement.style;
      style.setProperty('--window-controls-leading-w', leading / zoom + 'px');
      style.setProperty('--window-controls-w', trailing / zoom + 'px');
      dragBand.style.height = 'calc(var(--drag-band-h) / ' + zoom + ')';
      // A narrow vertical rail puts its menu row below a left-hand cluster.
      const bottom = Math.max(0, ...buttons.filter(b => b.x < leading).map(b => b.y + b.height));
      style.setProperty('--window-controls-leading-h', bottom / zoom + 'px');
      dotFitKey = '';
      fitIslandDots();
      requestAnimationFrame(reportIslandRect);
    });
  }
  new ResizeObserver(reportIslandRect).observe(islandPill);`],
    // Real double-clicks on Linux go to WindowEventFilterLinux.
    ["if (e.target === stripEl && !floatSurface)", "if (platform !== 'linux' && e.target === stripEl && !floatSurface)"],
    ["  dragBand.addEventListener('dblclick'", "  if (platform !== 'linux') dragBand.addEventListener('dblclick'"],
    ["    pillSpace.hidden = spaceMarkOnIsland();", "    pillSpace.hidden = document.documentElement.hasAttribute('data-mini-window') || spaceMarkOnIsland();"],
    // Move to Space (#1734, #1763's renderer hunks): the mini window's Spaces
    // button opens the Spaces menu in its move mode.
    ["  const pillMiniOpen = document.getElementById('pillMiniOpen');\n",
     "  const pillMiniOpen = document.getElementById('pillMiniOpen');\n  const pillMiniSpaces = document.getElementById('pillMiniSpaces');\n"],
    ["    const anchor = pillSpace.hidden ? islandPill : pillSpace;",
     "    const anchor = !pillMiniSpaces.hidden ? pillMiniSpaces : pillSpace.hidden ? islandPill : pillSpace;"],
    ["    pillMiniOpen.hidden = !miniWindow;\n",
     "    pillMiniOpen.hidden = !miniWindow;\n    pillMiniSpaces.hidden = !miniWindow;\n    pillMiniSpaces.disabled = !state.miniWindowCanMove;\n"],
    ["    pillSpace.setAttribute('aria-expanded', String(mode === 'spaces'));\n",
     "    pillSpace.setAttribute('aria-expanded', String(mode === 'spaces'));\n    pillMiniSpaces.setAttribute('aria-expanded', String(mode === 'spaces'));\n"],
    ["    window.browserAPI.keepMiniWindow();\n  });\n",
     `    window.browserAPI.keepMiniWindow();
  });
  // Move to Space (#1734): the Spaces menu, in its move mode. A press while
  // the menu is open closes it, as the Space mark's does.
  let miniSpacesPressedWhileOpen = false;
  pillMiniSpaces.addEventListener('pointerdown', () => { miniSpacesPressedWhileOpen = pillMiniSpaces.getAttribute('aria-expanded') === 'true'; });
  pillMiniSpaces.addEventListener('mousedown', (e) => e.preventDefault());
  pillMiniSpaces.addEventListener('click', (e) => {
    e.stopPropagation();
    const closing = miniSpacesPressedWhileOpen; miniSpacesPressedWhileOpen = false;
    window.browserAPI.openSpacesMenu({ ...spacesAnchor(), closing });
  });
`],
    // An extension's page goes by the extension's name, not its 32-letter id.
    // An extension's page shows the extension's name, not its 32-letter id
    // (a blank new tab still shows nothing, as shipping's locationLabel).
    ["    return TabSections.locationLabel(tab?.url);\n",
     "    if (tab?.extensionName && tab.url && !tab.url.startsWith('blanc://newtab')) return tab.extensionName;\n    return TabSections.locationLabel(tab?.url);\n"],
    // The native extension menu anchors to the Favorite button.
    ["  const favoriteBtn = pillButton('heart', blancI18n.t('pill.favorite'), () => window.browserAPI.toggleBookmark());\n",
      "  const favoriteBtn = pillButton('heart', blancI18n.t('pill.favorite'), () => window.browserAPI.toggleBookmark());\n  favoriteBtn.id = 'pillHeart';\n"],
    // Auto-hide's floating pill is a frame of the Island host, not a view at
    // blanc-chrome://float/, so the host names the surface in its address.
    ["  const floatSurface = window.location.hostname === 'float';\n",
      "  const floatSurface = window.location.hostname === 'float' || window.location.search === '?surface=float';\n"],
    // The floating Glance card's chrome is a frame of the host too.
    ["  const glanceSurface = window.location.hostname === 'glance';\n",
      "  const glanceSurface = window.location.hostname === 'glance' || window.location.search === '?surface=glance';\n"],
  ],
  // Rail hover previews (fork): rows leave their tooltip to the host's hover
  // card while it is on (host.js sets data-rail-previews on the strip's root).
  'vertical-tabs.js': [
    ["    primary.title = tab.pageTitle || title;", "    if (document.documentElement.dataset.railPreviews !== 'on') primary.title = tab.pageTitle || title;\n" +
      "    // A renamed pin drawn as a tile shows neither name, so its tooltip carries both (F46).\n" +
      "    if (primary.title && tab.pinned && !tab.groupId && tab.pageTitle && tab.pageTitle !== title) primary.title = `${title} — ${tab.pageTitle}`;"],
    ["    if (primary && !primary.hasAttribute('title')) {", "    if (primary && !primary.hasAttribute('title') && document.documentElement.dataset.railPreviews !== 'on') {"],
    // Pinned tiles (fork, #1915): the Pinned section draws its tabs as a
    // grid of site icons (prototype.css), which tab-drag.js reads in two
    // dimensions. A section holding a pinned split stays a list, so the
    // split is still drawn, and dropped around, as one item (F53).
    ["    section.dataset.dragSection = kind;\n", "    section.dataset.dragSection = kind;\n    if (kind === 'pinned' && !tabs.some((tab) => tab.splitId)) section.dataset.tiles = '';\n"],
  ],
  // Pinned tiles (fork, #1915): a pin dragged among the tiles lands before the
  // tile under the pointer, read across each row, and its preview follows the
  // pointer sideways; elsewhere every drop resolves by height, as shipping's.
  'tab-drag.js': [
    ['  function resolveTabDrop(model, source, y) {\n    if (!model || !source || !(y >= model.top && y <= model.bottom)) return null;\n',
     '  /** A pin dropped among the pinned tiles: before the tile whose left half\n' +
     '   * is under the pointer, in the row nearest the pointer, or after that\n' +
     '   * row\'s last tile. Null outside the tiles, for other tabs, or with no x. */\n' +
     '  function resolveTileDrop(model, source, y, x) {\n' +
     '    if (!source.pinned || !Number.isFinite(x)) return null;\n' +
     '    const section = model.sections.find((s) => s.kind === \'pinned\' && s.tiles);\n' +
     '    const tiles = (section?.rows || []).filter((r) => Number.isFinite(r.left) && Number.isFinite(r.right));\n' +
     '    if (!tiles.length) return null;\n' +
     '    if (y < Math.min(...tiles.map((t) => t.top)) || y > Math.max(...tiles.map((t) => t.bottom))) return null;\n' +
     '    const middle = (t) => (t.top + t.bottom) / 2;\n' +
     '    const nearest = tiles.reduce((a, t) => (Math.abs(middle(t) - y) < Math.abs(middle(a) - y) ? t : a));\n' +
     '    const row = tiles.filter((t) => t.top === nearest.top);\n' +
     '    const target = row.find((t) => x < (t.left + t.right) / 2) || null;\n' +
     '    const from = target ? tiles.indexOf(target) : tiles.indexOf(row[row.length - 1]) + 1;\n' +
     '    const beforeId = tiles.slice(from).find((t) => t.id !== source.id)?.id ?? null;\n' +
     '    const last = row[row.length - 1];\n' +
     '    return {\n' +
     '      intent: { kind: \'tab\', id: source.id, groupId: section.groupId, beforeId },\n' +
     '      // Clamped to the list, so a row scrolled partly out of view draws its line\n' +
     '      // only over the part that shows.\n' +
     '      indicator: { type: \'vline\', x: target ? target.left - 3 : last.right + 2,\n' +
     '        top: Math.max(nearest.top, model.top), bottom: Math.min(nearest.bottom, model.bottom) },\n' +
     '    };\n' +
     '  }\n\n' +
     '  function resolveTabDrop(model, source, y, x) {\n    if (!model || !source || !(y >= model.top && y <= model.bottom)) return null;\n' +
     '    const tile = resolveTileDrop(model, source, y, x);\n    if (tile) return tile;\n'],
    ['        : resolveTabDrop(model, source, lastY);', '        : resolveTabDrop(model, source, lastY, lastX);'],
    ['      fx.showGhost(source, lastY);', '      fx.showGhost(source, lastY, lastX);'],
    ['        fx.moveGhost(lastY);', '        fx.moveGhost(lastY, lastX);'],
    ['    let grabOffset = 0;', '    let grabOffset = 0;\n    let grabOffsetX = null;'],
    ["          collapsed: el.dataset.collapsed === 'true',", "          collapsed: el.dataset.collapsed === 'true',\n          tiles: el.dataset.tiles !== undefined,"],
    ["              id: row.dataset.tabId, pinned: row.dataset.pinned === 'true', top: rr.top, bottom: rr.bottom,",
     "              id: row.dataset.tabId, pinned: row.dataset.pinned === 'true', top: rr.top, bottom: rr.bottom,\n              left: rr.left, right: rr.right,"],
    ['      showGhost: (_source, y) => {', '      showGhost: (_source, y, x) => {'],
    ['        grabOffset = y - r.top;',
     "        grabOffset = y - r.top;\n        // A tile's preview keeps the tile's look and follows the pointer sideways.\n        const tile = !!grab.closest('[data-tiles]') && grab.matches('[data-drag-tab]');\n        grabOffsetX = tile && Number.isFinite(x) ? x - r.left : null;"],
    ["        ghost.classList.add('tab-drag-ghost');", "        ghost.classList.add('tab-drag-ghost');\n        if (grabOffsetX !== null) ghost.classList.add('tab-drag-tile');"],
    ["      moveGhost: (y) => ghost?.style.setProperty('--drag-y', `${y - grabOffset}px`),",
     "      moveGhost: (y, x) => {\n        ghost?.style.setProperty('--drag-y', `${y - grabOffset}px`);\n        if (grabOffsetX !== null && Number.isFinite(x)) ghost?.style.setProperty('--drag-left', `${x - grabOffsetX}px`);\n      },"],
    ["        line.hidden = !(indicator && indicator.type === 'line');",
     "        line.hidden = !(indicator && (indicator.type === 'line' || indicator.type === 'vline'));\n        line.classList.toggle('tab-drag-vline', indicator?.type === 'vline');"],
    ["        } else if (indicator?.type === 'header') {",
     "        } else if (indicator?.type === 'vline') {\n          line.style.setProperty('--drag-left', `${indicator.x - 1}px`);\n          line.style.setProperty('--drag-width', '2px');\n          line.style.setProperty('--drag-y', `${indicator.top}px`);\n          line.style.setProperty('--drag-height', `${indicator.bottom - indicator.top}px`);\n        } else if (indicator?.type === 'header') {"],
  ],
  // #1642's three hunks, which its menu files (from blanc/spaces-menu.json's
  // commit) draw with; the rest of styles.css stays at the release, since
  // later shipping changes to it (#1622, #1624) aren't in the fork yet.
  'styles.css': [
    ...ISLAND_REFINEMENT,
    // The panel's contents follow its height (overlay.js morphContentOpacity)
    // instead of a timer of their own.
    ['#islandPanel.morph-run > * { transition: opacity 160ms ease 60ms; }',
     '#islandPanel.morph-run > * { opacity: var(--morph-content, 1); }'],
    // Blanc Blocker's shield takes the pill buttons' gray, like the Hairline
    // icons beside it, and full ink only while it's hovered or open (owner,
    // 2026-12-10: in black it stood out from its neighbors).
    ['  border-radius: 50%;\n  background: none;\n  color: var(--text);\n',
     '  border-radius: 50%;\n  background: none;\n  color: var(--text-dim);\n'],
    ['.shield:hover, .shield[aria-expanded="true"] { background: var(--border); }\n',
     '.shield:hover, .shield[aria-expanded="true"] { background: var(--border); color: var(--text); }\n'],
    // The closed Island's optical balance (owner, 2026-12-10): one line weight
    // whatever a glyph's box (non-scaling strokes, 1.4 on screen at the default
    // size), and each glyph sized so it reads alike beside Reload and the heart.
    // Measured on screen at the default size: chevrons 9 to 10.5 tall, the
    // close x 10 to 11, the New Tab plus 8 to 9.5, the shield 16 to 14 tall.
    ['.pill-sep { width: 1px; height: 15px; background: var(--border); flex: 0 0 auto; margin: 0 2px; }\n',
     '.pill-sep { width: 1px; height: 15px; background: var(--border); flex: 0 0 auto; margin: 0 2px; }\n' +
     '/* Optical balance: one line weight in every glyph box, each glyph sized to\n' +
     '   read alike beside Reload and the heart (owner, December 10, 2026). */\n' +
     '#islandPill svg[data-hl] * { vector-effect: non-scaling-stroke; }\n' +
     '#islandPill svg[data-hl], #islandPill svg[data-hl] * { stroke-width: 1.22px !important; }\n' +
     '#pillNav .pill-btn svg { width: 16.5px; height: 16.5px; }\n' +
     '#pillActions .pill-close svg { width: 15.5px; height: 15.5px; }\n' +
     '#pillActions .pill-reload svg { width: 13px; height: 13px; }\n' +
     '#pillActions { gap: 5px; }\n'],
    // The panel footer's tools get the same balance (owner, 2026-12-10): one 1.4
    // line on screen, each glyph sized to read like the Island's heart (12.5 to
    // 13.5 of ink, measured: they ran from an 11 bookmark to a 15 Spaces planet),
    // and 8px between buttons instead of 4.
    ['#footerWorkspace svg { width: 17px; height: 17px; stroke-width: 2; }\n',
     '#footerWorkspace svg { width: 17px; height: 17px; stroke-width: 2; }\n' +
     '/* Optical balance, as in the closed Island (owner, December 10, 2026). */\n' +
     '#islandFooter .footer-act svg[data-hl] * { vector-effect: non-scaling-stroke; }\n' +
     '#islandFooter .footer-act svg[data-hl], #islandFooter .footer-act svg[data-hl] * { stroke-width: 1.4px !important; }\n' +
     '#footerWorkspace svg { width: 15.4px; height: 15.4px; }\n' +
     // Hairline's bookmark sits above its box's centre (it spans 2 to 15.4 on
     // the 20 grid), so it is drawn larger and moved down to centre its ink
     // on its neighbours' (measured: 0.9px high and 0.75px short).
     '#footerFavorites svg { width: 17.4px; height: 17.4px; transform: translateY(0.95px); }\n' +
     '#footerHistory svg { width: 15.2px; height: 15.2px; }\n' +
     '#footerDownloads svg { width: 14.5px; height: 14.5px; }\n' +
     '#footerTabLayout svg { width: 14.9px; height: 14.9px; }\n' +
     '#footerSettings svg { width: 14.3px; height: 14.3px; }\n'],
    ['.footer-tools { flex: 1 1 197px; min-width: 197px; justify-content: flex-end; }\n',
     '.footer-tools { flex: 1 1 208px; min-width: 208px; justify-content: flex-end; gap: 8px; }\n'],
    ['.pill-shortcut svg {\n  width: calc(11px / var(--pill-zoom));\n  height: calc(11px / var(--pill-zoom));\n',
     '.pill-shortcut svg {\n  width: calc(13px / var(--pill-zoom));\n  height: calc(13px / var(--pill-zoom));\n'],
    ['.shield svg {\n  display: block;\n  width: 16px;\n  height: 16px;\n',
     '.shield svg {\n  display: block;\n  width: 14px;\n  height: 14px;\n'],
    // Both text actions use the shipping pill's button dimensions.
    // (and the mini window's Spaces button, #1734, #1763's styles.css hunk)
    ['#pillMiniOpen {', '#pillMiniOpen,\n#pillMiniSpaces,\n:root[data-platform="linux"] #pillRestartToUpdate {'],
    ['#pillMiniOpen svg {', '#pillMiniOpen svg,\n#pillMiniSpaces svg {'],
    ['#pillMiniOpen:hover,\n#pillMiniOpen:focus-visible { background: var(--accent-dim); border-color: transparent; }\n#pillMiniOpen:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }\n#pillMiniOpen[hidden] { display: none; }\n',
     '#pillMiniOpen:hover,\n#pillMiniOpen:focus-visible,\n#pillMiniSpaces:enabled:hover,\n#pillMiniSpaces:focus-visible,\n#pillMiniSpaces[aria-expanded="true"] { background: var(--accent-dim); border-color: transparent; }\n' +
     '#pillMiniOpen:focus-visible,\n#pillMiniSpaces:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }\n#pillMiniOpen[hidden],\n#pillMiniSpaces[hidden] { display: none; }\n' +
     '#pillMiniSpaces { padding: 0; width: 22px; justify-content: center; }\n#pillMiniSpaces svg { width: 13px; height: 13px; stroke-width: 1.8; }\n#pillMiniSpaces:disabled { opacity: 0.45; cursor: default; }\n'],
    // Linux reserves the actual GTK cluster on each side. Other platforms
    // keep the measured shipping clearances for the horizontal and rail layouts.
    [' - 184px) / var(--pill-zoom)', ' - var(--pill-window-clearance, 184px)) / var(--pill-zoom)'],
    [' - 150px) / var(--pill-zoom)', ' - var(--pill-window-clearance, 150px)) / var(--pill-zoom)'],
    ['#mainMenuButton[hidden]', ':root[data-platform="linux"] #strip > #mainMenuButton { left: calc(8px + var(--window-controls-leading-w, 0px)); }\n#mainMenuButton[hidden]'],
    // Another profile's row has no ••• to make room for, so it keeps its count.
    ['.ws-row:hover .ws-row-count, .ws-row:focus-within .ws-row-count,\n',
     '/* Another profile\'s row has no ••• to make room for, so it keeps its count. */\n.ws-row:not(.ws-row-elsewhere):hover .ws-row-count, .ws-row:not(.ws-row-elsewhere):focus-within .ws-row-count,\n'],
    // The profile names over each group of rows.
    ['.ws-empty { margin: 8px 10px 4px; color: var(--text-dim); font: 12.5px/1.45 var(--font-text); }\n',
     '.ws-empty { margin: 8px 10px 4px; color: var(--text-dim); font: 12.5px/1.45 var(--font-text); }\n' +
     '/* Spaces across profiles: the profile names over each group of rows, in the\n   menu\'s quiet label style; never a button, so the arrow keys pass over it. */\n' +
     '.ws-profile-heading { margin: 12px 10px 6px; color: var(--text-dim); font: 550 11.5px/1 var(--font-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n' +
     '.ws-profile-heading:first-child { margin-top: 4px; }\n'],
    // The New Space editor's Profile choice.
    ['.ws-name:focus { outline: none; background: var(--surface-raised); border-color: var(--border); }\n',
     '.ws-name:focus { outline: none; background: var(--surface-raised); border-color: var(--border); }\n' +
     '/* The New Space editor\'s Profile choice (two or more profiles), drawn like the name field. */\n' +
     '.ws-select { width: 100%; height: 34px; padding: 0 10px; border: 1px solid transparent; border-radius: var(--radius-md); background: var(--surface); color: var(--text); font: 13px/1 var(--font-text); }\n' +
     '.ws-select:focus { outline: none; background: var(--surface-raised); border-color: var(--border); }\n'],
  ],
  'overlay.js': [
    // The panel grows out of the pill at once (owner, 2026-12-10: the opening
    // felt janky). cubic-bezier(0.4, 0, 0.2, 1) moved 15% in the first 67 ms,
    // so an empty bar sat over the pill before anything grew; the decelerating
    // cubic-bezier(0.2, 0.8, 0.2, 1) moves 11% on its first frame and settles.
    ['  const MORPH_MS = 320;', '  const MORPH_MS = 300;'],
    ['      if (at(0.4, 0.2, mid) < x) lo = mid;', '      if (at(0.2, 0.2, mid) < x) lo = mid;'],
    ['    return at(0, 1, (lo + hi) / 2);', '    return at(0.8, 1, (lo + hi) / 2);'],
    // The height leads and the width follows, with the address row appearing
    // as the width starts to grow, so the row and the island widen together
    // (owner, same day: "the URL bar expands to full-width before the island
    // does"; "the island needs to grow in height first while the URL bar and
    // island grow in width together"). The pill and the panel differ by about
    // 100px in width and 220px in height, so at one shared progress the width
    // looked done in a few frames.
    ['  function morphEase(x) {',
     '  /** How far the width has grown when the height is at p, 0..1. The\n' +
     '   * height leads: the width holds at the pill\'s until the panel is 30%\n' +
     '   * open, then eases out to full, landing with the height. */\n' +
     '  function morphWidthProgress(p) {\n' +
     '    const x = Math.min(1, Math.max(0, (p - 0.3) / 0.7));\n' +
     '    return x * x * (3 - 2 * x);\n  }\n\n' +
     '  /** The contents\' opacity when the height is at p: they appear as the\n' +
     '   * width starts to grow, so the address row widens with the island. */\n' +
     '  function morphContentOpacity(p) {\n    return Math.min(1, Math.max(0, (p - 0.3) / 0.4));\n  }\n\n' +
     '  function morphEase(x) {'],
    ["      islandPanel.style.width = `${(from.width + (to.width - from.width) * p).toFixed(1)}px`;\n",
     "      islandPanel.style.width = `${(from.width + (to.width - from.width) * morphWidthProgress(p)).toFixed(1)}px`;\n" +
     "      islandPanel.style.setProperty('--morph-content', morphContentOpacity(p).toFixed(3));\n"],
    ["    islandPanel.style.removeProperty('--morph-y');\n  }\n",
     "    islandPanel.style.removeProperty('--morph-y');\n    islandPanel.style.removeProperty('--morph-content');\n  }\n"],
    // On Linux and Windows a wake publishes an awake, still-loading tab
    // before it finishes, so the chosen quiet tab is remembered by id.
    ['  let glancePickerBusy = false;', '  let glancePickerBusy = false;\n  let openingTabId = null;'],
    ['    glancePickerBusy = true;', "    if (platform !== 'darwin') openingTabId = tab.asleep ? tab.id : null;\n    glancePickerBusy = true;"],
    ['glancePickerBusy && tab.id === glancePickerSelectedId && !!tab.asleep',
     "glancePickerBusy && (platform !== 'darwin' ? tab.id === openingTabId : tab.id === glancePickerSelectedId && !!tab.asleep)"],
    // F3-3: a collapsed group's membership stays explicit in the panel.
    // Use shipping's translated plural string and existing empty-row style.
    ["          // Collapsed: header alone. Open: indent membership under the group.\n          if (!group.collapsed) bandNodes.push(...tabRowsFor(gtabs, { inGroup: true }));",
     "          if (group.collapsed) bandNodes.push(emptyRow(blancI18n.t('tabGroups.tucked', { count: gtabs.length })));\n          else bandNodes.push(...tabRowsFor(gtabs, { inGroup: true }));"],
    // The inbox heading has no SVG. Build its static spans as DOM nodes;
    // it is not an SVG skeleton accepted by the narrow Trusted Types policy.
    ['    row.innerHTML = \'<span class="ghead-name"></span><span class="ghead-n"></span>\';',
     '    for (const name of ["ghead-name", "ghead-n"]) {\n      const span = document.createElement("span");\n      span.className = name;\n      row.append(span);\n    }'],
    // An extension's page goes by the extension's name, not its 32-letter id.
    ["    return TabSections.locationLabel(tab?.url, { stripWww: true });\n",
     "    if (tab?.extensionName && tab.url && !tab.url.startsWith('blanc://newtab')) return tab.extensionName;\n    return TabSections.locationLabel(tab?.url, { stripWww: true });\n"],
    ["    if (tab.url.startsWith('blanc://newtab') || tab.url.startsWith('file://')) return '';\n",
     "    if (tab.url.startsWith('blanc://newtab') || tab.url.startsWith('file://')) return '';\n    // An extension's page shows the extension's name, not its 32-letter id.\n    if (tab.extensionName) return tab.extensionName;\n"],
    // An untouched extension name is a label, not something to search for.
    ["      const value = addressInput.value.trim();\n      if (value) window.browserAPI.navigate(state.activeTabId, value);",
     "      // An untouched extension name is a label, not something to search for.\n      const value = !inputTouched && activeTab()?.extensionName ? '' : addressInput.value.trim();\n      if (value) window.browserAPI.navigate(state.activeTabId, value);"],
    // Dark websites come from the Dark Reader extension in the Chromium
    // builds (owner, 2026-11-02), so /dark-site is offered only where the
    // host has the member, as /1password is.
    ["    { cmd: '/dark-site', hint: blancI18n.t('slash.darkSite.hint'), run: () => window.browserAPI.toggleDarkSiteOnActiveSite() },\n",
      "    { cmd: '/dark-site', hint: blancI18n.t('slash.darkSite.hint'),\n      available: typeof window.browserAPI.toggleDarkSiteOnActiveSite === 'function',\n      run: () => window.browserAPI.toggleDarkSiteOnActiveSite() },\n"],
    // F41-27: shipping's main drops the overlay view at RETRACT_MS, but the
    // fork's host can hold it longer, and the closing Spaces menu stays drawn
    // for its 340 ms display transition (styles.css). Its placement
    // (data-closing) lasts as long, or the faded menu jumps to the left edge
    // (Windows and Linux at 158, the Mac at 159).
    ['      overlayExitTimer = setTimeout(endOverlayExit, RETRACT_MS);',
     "      overlayExitTimer = setTimeout(endOverlayExit, leaving === 'spaces' ? SPACES_EXIT_MS : RETRACT_MS);"],
    ['  const RETRACT_MS = 200; // keep in step with OVERLAY_RETRACT_MS in main.js\n',
     "  const RETRACT_MS = 200; // keep in step with OVERLAY_RETRACT_MS in main.js\n  const SPACES_EXIT_MS = 340; // the Spaces menu's display transition in styles.css\n"],
    // The fork's host announces lists that haven't changed: the Spaces list
    // after each Shared Spaces pass, other devices' tabs and pages sent here
    // every 5 seconds. Each announcement rebuilt every row of the open panel,
    // so the row under a resting pointer was replaced and its highlight
    // flickered. The same list again changes nothing. The Spaces list last
    // applied (announced or pulled) is remembered; the other two compare with
    // what the panel holds.
    ['  function applyWorkspacesPayload(payload) {\n',
     '  let workspacesPayloadKey = null;\n' +
     '  const sameWorkspacesPayload = (payload) => JSON.stringify(payload ?? null) === workspacesPayloadKey;\n' +
     '  function applyWorkspacesPayload(payload) {\n' +
     '    workspacesPayloadKey = JSON.stringify(payload ?? null);\n'],
    ['  window.browserAPI.onWorkspacesUpdated((payload) => {\n    applyWorkspacesPayload(payload);\n',
     '  window.browserAPI.onWorkspacesUpdated((payload) => {\n    if (sameWorkspacesPayload(payload)) return;\n    applyWorkspacesPayload(payload);\n'],
    ['  window.browserAPI.onRemoteTabsUpdated((devices) => {\n',
     '  window.browserAPI.onRemoteTabsUpdated((devices) => {\n    if (JSON.stringify(devices) === JSON.stringify(remoteDevices)) return;\n'],
    ['  window.browserAPI.onSentToThisDeviceUpdated((items) => {\n',
     '  window.browserAPI.onSentToThisDeviceUpdated((items) => {\n    if (JSON.stringify(Array.isArray(items) ? items : []) === JSON.stringify(sentItems)) return;\n'],
    // Pinned tiles (fork, #1915): the panel's Pinned section draws its tabs
    // as site icons (prototype.css), each naming its tab in a tooltip.
    ['    section.dataset.dragSection = kind;\n',
     "    section.dataset.dragSection = kind;\n    if (kind === 'pinned' && !nodes.some((node) => node.classList?.contains('split-row'))) {\n      section.dataset.tiles = '';\n" +
     "      for (const node of nodes) {\n        const primary = node.classList?.contains('tab-row') ? node.querySelector('.row-primary') : null;\n" +
     "        if (!primary) continue;\n        // A renamed pin's tooltip carries the page's own title too (F46).\n" +
     "        const name = node.getAttribute('aria-label') || '';\n        const page = node.querySelector('.row-title')?.title || '';\n" +
     "        primary.dataset.tooltip = page && page !== name ? `${name} — ${page}` : name;\n      }\n    }\n"],
    // A control the tile hides (its pin, Glance or close) can't take focus,
    // so focus after a rebuild falls back to the tile itself.
    ["    (row?.querySelector(`.${anchor.control}`) ?? row?.querySelector('.row-primary'))?.focus();",
     "    const control = row?.querySelector(`.${anchor.control}`);\n    (control?.getClientRects().length ? control : row?.querySelector('.row-primary'))?.focus();"],
  ],
};

// Edits to the files blanc/spaces-menu.json pins, applied only when they come
// from its commit (the release doesn't have their anchors). When the release
// carries them, move these into EDITS with the pin record's deletion.
export const MENU_EDITS = {
  'workspace-ui.js': [
    // The morph between views ends at the menu's full box, border included
    // (shipping #1881): pinned to scrollHeight it stood 2px short, so its
    // list overflowed and Windows showed a scrollbar that moved every row's
    // Edit button when the morph ended. Remove when the pin moves past #1881.
    ["      const after = popup.scrollHeight;\n",
     "      // The whole box, border included, as `before` is: a pinned height even\n      // 2px short makes the list overflow, which on Windows shows a scrollbar\n      // until the morph ends and moves every row's Edit button when it goes.\n      // A morph still running holds the old height, so measure without it.\n      popup.classList.remove('morphing');\n      const after = popup.offsetHeight;\n"],
  ],
  'overlay.js': [
    // Switch to tabs and Spaces (#1734 part 2, shipping #1791): a mini
    // window's switcher lists the profile's tabs elsewhere and offers Spaces
    // again; the host answers listMiniSwitchTabs / goToMiniSwitchTab. Remove
    // these when the pin moves past #1791.
    ["  let archivedEntries = [];\n",
     "  let archivedEntries = [];\n  // A mini window's switcher also lists the profile's tabs elsewhere (#1734\n  // part 2): other windows and Spaces set aside; a pick that finds its tab\n  // gone leaves a notice until the input changes.\n  let elsewhereTabs = [];\n  let elsewhereNotice = '';\n"],
    ["    tab: blancI18n.t('result.tag.tab'),\n", "    tab: blancI18n.t('result.tag.tab'),\n    elsewhere: blancI18n.t('result.tag.tab'),\n"],
    ["    // A mini window holds no Space and switches to none (#1734): its Spaces\n    // button moves it instead, so typing a Space's name offers no Space here.\n    const spaceResults = state.miniWindow !== true;\n", ""],
    ["    for (const w of spaceResults ? wsWorkspaces : []) {", "    for (const w of wsWorkspaces) {"],
    ["    for (const profile of spaceResults ? wsOtherProfiles : []) {", "    for (const profile of wsOtherProfiles) {"],
    ["      if (s) results.push({ kind: 'tab', title: t.title || blancI18n.t('tab.untitled'), sub, tab: t, score: s + 0.2 });\n    }\n",
     "      if (s) results.push({ kind: 'tab', title: t.title || blancI18n.t('tab.untitled'), sub, tab: t, score: s + 0.2 });\n    }\n    // A mini window's tabs elsewhere (#1734 part 2) rank just below its own\n    // tabs and above Favorites, saying which Space or window holds them.\n    if (state.miniWindow === true) {\n      for (const e of elsewhereTabs) {\n        const s = matchScore(query, matchableText(e.title, e.url));\n        if (s) results.push({\n          kind: 'elsewhere',\n          title: e.title,\n          sub: `${hostOfUrl(e.url)} · ${e.place ?? blancI18n.t('mini.switch.anotherWindow')}`,\n          url: e.url,\n          tab: { url: e.url, favicon: e.favicon },\n          key: e.key,\n          score: s + 0.15,\n        });\n      }\n    }\n"],
    [": r.kind === 'space' ? `space:${r.workspace.profileId ?? ''}:${r.workspace.id}` : r.url;",
     ": r.kind === 'space' ? `space:${r.workspace.profileId ?? ''}:${r.workspace.id}` : r.kind === 'elsewhere' ? `elsewhere:${r.key}` : r.url;"],
    ["    if (result.kind === 'tab') return `tab:${result.tab.id}`;\n",
     "    if (result.kind === 'tab') return `tab:${result.tab.id}`;\n    if (result.kind === 'elsewhere') return `elsewhere:${result.key}`;\n"],
    ["    if (result.kind === 'group') window.browserAPI.focusGroup(result.group.id);\n",
     "    // A tab elsewhere (#1734 part 2): the host brings its window forward or\n    // opens its Space; the panel waits, and stays with a notice if it has gone.\n    if (result.kind === 'elsewhere') {\n      Promise.resolve(window.browserAPI.goToMiniSwitchTab(result.key)).then((reply) => {\n        if (reply?.ok) { window.browserAPI.closeOverlay(); return; }\n        // A tab that has gone leaves the list; a Space that couldn't open just\n        // now keeps its row for another try.\n        if (reply?.error === 'busy') elsewhereNotice = blancI18n.t('mini.switch.busy');\n        else {\n          elsewhereTabs = elsewhereTabs.filter((e) => e.key !== result.key);\n          elsewhereNotice = blancI18n.t('mini.switch.gone');\n        }\n        renderList();\n      }, () => {});\n      return;\n    }\n    if (result.kind === 'group') window.browserAPI.focusGroup(result.group.id);\n"],
    ["          : [emptyRow(blancI18n.t('list.noMatches'))])\n      );\n    } else {",
     "          : [emptyRow(blancI18n.t('list.noMatches'))])\n      );\n      if (elsewhereNotice) {\n        const notice = emptyRow(elsewhereNotice);\n        notice.classList.add('command-notice');\n        islandList.prepend(notice);\n      }\n    } else {"],
    ["  addressInput.addEventListener('input', (e) => {\n", "  addressInput.addEventListener('input', (e) => {\n    elsewhereNotice = '';\n"],
    ["const [favoritesList, historyList, remoteList, workspacesPayload, bangsPayload, archivedList, notice, sentList] = await Promise.all([",
     "const [favoritesList, historyList, remoteList, workspacesPayload, bangsPayload, archivedList, notice, sentList, elsewhereList] = await Promise.all(["],
    ["      window.browserAPI.listSentToThisDevice(),\n    ]);\n",
     "      window.browserAPI.listSentToThisDevice(),\n      // The host answers [] outside a mini window.\n      window.browserAPI.listMiniSwitchTabs(),\n    ]);\n    elsewhereTabs = Array.isArray(elsewhereList) ? elsewhereList : [];\n"],
    // Move to Space (#1734): the New space… editor counts the tabs the host
    // moves; this payload has no tabOrder, and every start page but a private
    // one stays behind here.
    ["    return (payload.tabs ?? []).filter((tab) => (payload.tabOrder ?? []).includes(tab.id) && tab.url !== 'blanc://newtab/').length;",
     "    return (payload.tabs ?? []).filter((tab) => tab.private || tab.url !== 'blanc://newtab/').length;"],
  ],
};

// Hairline Icons (owner, December 10, 2026; tools/hairline.mjs): every icon
// these files draw becomes its Hairline equivalent, swapped before their
// scripts are hardened so the Trusted Types allowlist holds the new markup.
// A file listed here may keep no <svg> of its own; styles.css carries the
// weight rule for them all.
export const ICON_FILES = ['index.html', 'overlay.html', 'permission.html', 'renderer.js', 'overlay.js', 'vertical-tabs.js'];

// A Hairline drawing as the [tag, attributes] list a script builds with
// createElementNS.
export function shapes(name) {
  return [...drawing(name).matchAll(/<(\w+)((?:\s+[\w-]+="[^"]*")*)\s*\/>/g)]
    .map(([, tag, attrs]) => [tag, Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]))]);
}
const shapesSource = (constant, name) =>
  `  const ${constant} = [\n${shapes(name).map(([tag, attrs]) => `    ['${tag}', ${JSON.stringify(attrs).replace(/"([\w]+)":/g, '$1: ').replaceAll('"', "'").replaceAll(',', ', ').replace(/^\{/, '{ ').replace(/\}$/, ' }')}],\n`).join('')}  ];\n`;

// A drawing of paths alone, as one path's data.
export function pathData(name) {
  const parts = shapes(name);
  if (parts.some(([tag]) => tag !== 'path')) throw Error(`Hairline ${name} isn't paths alone`);
  return parts.map(([, attrs]) => attrs.d).join(' ');
}

// The Spaces menu's own glyphs (workspace-ui.js GLYPHS) and their Hairline icons.
export const WORKSPACE_GLYPHS = {back: 'chevron-left', more: 'more', plus: 'plus', recover: 'refresh-ccw', import: 'download', trash: 'trash'};

// Glyphs built with createElementNS, from path data or shape lists rather
// than markup: the downloads cistern's glyph and its check (renderer.js) and
// the capture popover's (overlay.js).
function iconEdits() {
  return {
    'renderer.js': [
      ["  const DOWNLOAD_D = 'M8 2.5v6.5M5.3 6.3 8 9l2.7-2.7M3.5 12.5h9';\n", `  const DOWNLOAD_D = '${pathData('download')}';\n`],
      ['    download: `<svg viewBox="0 0 16 16"><path d="${DOWNLOAD_D}"/></svg>`,\n', '    download: `<svg data-hl="16" viewBox="0 0 16 16"><path d="${DOWNLOAD_D}"/></svg>`,\n'],
      ["  const underGlyph = svgEl('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' });\n", "  const underGlyph = svgEl('svg', { viewBox: '0 0 16 16', 'data-hl': '16', 'aria-hidden': 'true' });\n"],
      ["    svg.setAttribute('viewBox', '0 0 24 24');\n", "    svg.setAttribute('viewBox', '0 0 16 16');\n    svg.setAttribute('data-hl', '16');\n"],
      ["  const checkGlyph = svgEl('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' });\n  checkGlyph.append(svgEl('path', { d: 'M3.5 8.5l3 3 6-6.5' }));\n",
       `  const checkGlyph = svgEl('svg', { viewBox: '0 0 16 16', 'data-hl': '16', 'aria-hidden': 'true' });\n  checkGlyph.append(svgEl('path', { d: '${pathData('check')}' }));\n`],
    ],
    'workspace-ui.js': [
      [`  // Interface glyphs on Lucide's 24×24 grid, drawn like the symbols.
  const GLYPHS = {
    back: [['path', { d: 'm15 18-6-6 6-6' }]],
    more: [['circle', { cx: 5, cy: 12, r: 1 }], ['circle', { cx: 12, cy: 12, r: 1 }], ['circle', { cx: 19, cy: 12, r: 1 }]],
    plus: [['path', { d: 'M12 5v14M5 12h14' }]],
    recover: [['path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }], ['path', { d: 'M3 3v5h5' }]],
    import: [['path', { d: 'M12 3v12m-4-4 4 4 4-4' }], ['path', { d: 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2' }]],
    trash: [['path', { d: 'M4 7h16' }], ['path', { d: 'M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2' }], ['path', { d: 'M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12' }], ['path', { d: 'M10 11v6M14 11v6' }]],
  };
`, `  // Interface glyphs: Hairline's, on its 16 grid, drawn like the symbols (fork, tools/hairline.mjs).
  const GLYPHS = {
${Object.entries(WORKSPACE_GLYPHS).map(([key, name]) => `    ${key}: ${shapesLiteral(hairlineShapes(name))},\n`).join('')}  };
`],
      ["    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', className);\n",
       "    svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('data-hl', '16'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', className);\n"],
    ],
    'overlay.js': [
      ["  const MIC_SHAPES = [\n    ['rect', { x: '6', y: '2.2', width: '4', height: '7', rx: '2' }],\n    ['path', { d: 'M3.8 8.2a4.2 4.2 0 0 0 8.4 0M8 12.4v1.8' }],\n  ];\n", shapesSource('MIC_SHAPES', 'mic')],
      ["  const CAM_SHAPES = [\n    ['rect', { x: '2.2', y: '4.6', width: '8.2', height: '6.8', rx: '1.6' }],\n    ['path', { d: 'M10.4 7.2l3.4-1.8v5.2l-3.4-1.8z' }],\n  ];\n", shapesSource('CAM_SHAPES', 'video')],
      ["    svg.setAttribute('viewBox', '0 0 16 16');\n    svg.setAttribute('aria-hidden', 'true');\n", "    svg.setAttribute('viewBox', '0 0 16 16');\n    svg.setAttribute('data-hl', '16');\n    svg.setAttribute('aria-hidden', 'true');\n"],
    ],
  };
}

const show = (ref, file) => execFileSync('git', ['show', `${ref}:src/renderer/${file}`], {cwd: root, maxBuffer: 64 * 1024 * 1024});

const wrapMain = (source, name) => `// Generated by tools/island-renderer.mjs from shipping's src/main; do not edit.
(() => {
const module = { exports: {} };
${source}
window.${name} = Object.freeze(module.exports);
})();
`;

export function generate(ref, files = FILES, menu = spacesMenuPin()) {
  const out = {};
  const hairline = {map: loadMap(), icons: loadIcons()};
  const ICON_EDITS = iconEdits();
  for (const [file, name] of Object.entries(MAIN_FILES))
    out[file] = wrapMain(execFileSync('git', ['show', `${ref}:src/main/${file}`], {cwd: root, encoding: 'utf8'}), name);
  for (const file of files) {
    const pinned = !!menu?.files.includes(file);
    let text = show(pinned ? menu.commit : ref, file).toString('utf8');
    for (const [find, replace] of [...(EDITS[file] ?? []), ...(pinned ? MENU_EDITS[file] ?? [] : []), ...(ICON_EDITS[file] ?? [])]) {
      const count = text.split(find).length - 1;
      if (count !== 1) throw Error(`${file}: expected the anchor once, found ${count}: ${JSON.stringify(find.slice(0, 80))}`);
      text = text.replace(find, () => replace);
    }
    if (ICON_FILES.includes(file)) {
      const swapped = swapIcons(text, hairline);
      if (swapped.left.length) throw Error(`${file}: an icon hairline-map.json doesn't name: ${swapped.left[0].slice(0, 160)}`);
      text = swapped.text;
    }
    if (file === 'styles.css') text += weightCss(hairline.map);
    if (HARDEN[file]) text = hardenMarkup(text, HARDEN[file]);
    out[file] = text;
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const refArg = args.indexOf('--ref');
  const ref = refArg >= 0 ? args[refArg + 1] : JSON.parse(fs.readFileSync(record, 'utf8')).ref;
  const files = generate(ref);
  if (args.includes('--write')) {
    for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(island, file), text);
    fs.writeFileSync(record, JSON.stringify({ref, commit: execFileSync('git', ['rev-parse', `${ref}^{commit}`], {cwd: root, encoding: 'utf8'}).trim(), files: FILES, mainFiles: Object.keys(MAIN_FILES)}, null, 2) + '\n');
    console.log(`Wrote ${Object.keys(files).length} Island files from ${ref}`);
  } else if (args.includes('--check')) {
    const stale = Object.entries(files).filter(([file, text]) => {
      const current = path.join(island, file);
      return !fs.existsSync(current) || fs.readFileSync(current, 'utf8') !== text;
    }).map(([file]) => file);
    if (stale.length) throw Error(`Island renderer files differ from ${ref}: ${stale.join(', ')}; run --write`);
    console.log(`Island renderer files match ${ref}`);
  } else {
    throw Error('Usage: island-renderer.mjs --write [--ref vX.Y.Z] | --check');
  }
}
