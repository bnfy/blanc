// Build-time extraction only. Native renderer code is never executed on the site
// (space-identity.js's pure colour and symbol tables are evaluated at build time).
// Fail if the native anatomy changes instead of silently shipping a hand-drawn substitute.
// Replicas draw Blanc 2.0's default theme.
export const REPLICA_THEME = 'champagne';

// True when `selector` is `list` or one of its comma-separated members
// (commas inside :is() and other parentheses don't split).
function listed(list, selector) {
  if (list === selector) return true;
  const members = [];
  let depth = 0, start = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '(') depth++;
    else if (list[i] === ')') depth--;
    else if (list[i] === ',' && depth === 0) { members.push(list.slice(start, i).trim()); start = i + 1; }
  }
  members.push(list.slice(start).trim());
  return members.includes(selector);
}

function nativeRules(styles) {
  const clean = styles.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector.trim().replace(/\s+/g, ' '), body,
  }));
  const take = selector => {
    const rule = rules.find(rule => rule.selector === selector);
    if (!rule) throw new Error(`Missing native Island rule: ${selector}`);
    return `${selector} {${rule.body}}`;
  };
  // Blanc 2.0's tokens: every plain :root rule, then the default theme
  // (Champagne, which the palette groups with the unset theme); dark adds the
  // dark rules and Champagne's dark block. The app's :root asks for
  // `light dark`; a figure follows its own appearance, never the visitor's.
  const bodies = selectors => rules.filter(rule => selectors.some(selector => listed(rule.selector, selector))).map(rule => rule.body);
  const light = bodies([':root', `:root[data-visual-theme="${REPLICA_THEME}"]`]);
  const dark = bodies([':root[data-theme="dark"]', ':root:is([data-theme="dark"], [data-theme="private"])',
    `:root[data-visual-theme="${REPLICA_THEME}"][data-theme="dark"]`]);
  if (!light.some(body => body.includes('--canvas:')) || !dark.some(body => body.includes('--canvas:'))) throw new Error('Missing native light/dark tokens');
  const tokens = `:host {${light.join('')}color-scheme: light;}\n:host([data-appearance="dark"]) {${dark.join('')}color-scheme: dark;}`;
  // A rule written against the chrome document (:root[data-theme="private"],
  // body.mac …), aimed at the figure's .native-window, which carries the same
  // attributes. `last` takes the final rule of that name, such as the
  // reduced-motion variant of an animated one.
  const scoped = (selector, { last = false } = {}) => {
    const matches = rules.filter(rule => rule.selector === selector);
    const rule = last ? matches.at(-1) : matches[0];
    if (!rule) throw new Error(`Missing native Island rule: ${selector}`);
    // The private theme's palette comes from the default theme's own block too.
    const themed = selector === ':root[data-theme="private"]'
      ? bodies([`:root[data-visual-theme="${REPLICA_THEME}"][data-theme="private"]`]).join('') : '';
    return `${selector.replace(/:root|body/g, '.native-window')} {${rule.body}${themed}}`;
  };
  return { rules, take, tokens, scoped };
}

// The resting Island's tabs as Direction D draws them (renderer.js
// islandDots and tabDot): the pinned tabs as tiles in a recessed well, then
// the open tabs as bare site icons, the current one underlined. `icons` are
// the tabs' favicon URLs in order ('internal' for one of Blanc's own pages),
// `pinned` how many lead, `active` the current tab's index, `private` whether
// they are private tabs (a dashed outline).
export const DEFAULT_ISLAND_TABS = {
  icons: ['/favicons/github.com.ico', '/favicons/notion.so.ico', '/favicon.svg', '/favicons/nytimes.com.ico', '/favicons/youtube.com.ico'],
  active: 2,
};

const TAB_SELECTORS = [
  '#pillDots, .pin-dock-well, .loose-tabs', '#pillDots', '.pin-dock-well', '.loose-tabs',
  '.island-dot', '.mini-pin-tile', '.mini-pin-tile.active', '.loose-fav-btn', '.loose-fav-btn.active',
  '.loose-fav-btn.active::after', '.dot-icon.favicon', '.dot-icon:not(.loading)', '.dot-icon.internal',
];

function islandTabs({ icons, active, pinned = 0, private: isPrivate = false }) {
  if (!Array.isArray(icons) || !icons[active]) throw new Error('Island tabs: the current tab needs an icon');
  const tab = (url, index) => {
    const kind = index < pinned ? 'mini-pin-tile pinned' : 'loose-fav-btn';
    const face = url === 'internal' ? 'dot-icon dot-peek favicon internal'
      : `dot-icon dot-peek favicon has-icon" style="background-image:url(${escapeHtml(url)})`;
    return `<button class="island-dot ${kind}${index === active ? ' active' : ''}${isPrivate ? ' private' : ''}"><span aria-hidden="true" class="${face}"></span></button>`;
  };
  const well = icons.slice(0, pinned).map(tab).join('');
  const loose = icons.slice(pinned).map((url, i) => tab(url, i + pinned)).join('');
  return `<div id="pillDots">${well ? `<span class="pin-dock-well">${well}</span>` : ''}${loose ? `<span class="loose-tabs">${loose}</span>` : ''}</div>`;
}

// `extensionsIcon` is the native Extensions button's glyph (app-island.mjs),
// which Chromium draws over the Island's #nativeExtensions slot.
export function nativeIslandArt({ styles, document, renderer, extensionsIcon, extraSelectors = [], tabs = DEFAULT_ISLAND_TABS }) {
  if (!extensionsIcon?.startsWith('<svg')) throw new Error('Missing native Extensions icon');
  const { take, tokens } = nativeRules(styles);
  const selectors = [
    // The spacing the app's buttons inherit.
    '*', 'button, input, select, textarea',
    'button', 'button svg', '#islandPill', '#islandPill::after',
    '.pill-btns', '.pill-btn', '.pill-btn:disabled', '.pill-btn svg', '.pill-sep',
    ...TAB_SELECTORS, '#pillDomain', '.pill-shortcuts',
    '.pill-slash, .pill-shortcut', '.pill-slash::before, .pill-shortcut::before',
    '.pill-shortcut svg', '.shield', '.shield svg', '#pillShieldCount', '#pillShieldCount:empty',
    '.shield.shield-quiet', '.favicon', '.favicon.has-icon', '#pillFavicon',
    // The Hairline glyphs' one line weight and sizes (owner, December 10, 2026).
    'svg[data-hl="16"], svg[data-hl="16"] *', 'svg[data-hl]', '#islandPill svg[data-hl] *',
    '#islandPill svg[data-hl], #islandPill svg[data-hl] *', '#pillNav .pill-btn svg',
    '#pillActions .pill-close svg', '#pillActions .pill-reload svg', '#pillActions', '#nativeExtensions',
    ...extraSelectors,
  ];
  // The native button draws its glyph at 16 screen pixels in the controls' ink.
  const extensions = '#nativeExtensions {display: inline-grid; place-items: center; color: var(--glyph);}\n'
    + '#nativeExtensions svg {width: calc(16px / var(--pill-zoom)); height: calc(16px / var(--pill-zoom)); fill: none; stroke: currentColor;}';
  const css = `${tokens}\n${selectors.map(take).join('\n')}\n${extensions}`;
  const start = document.indexOf('<div id="islandPill"');
  const end = document.indexOf('<header id="glanceHeader"', start);
  if (start < 0 || end < start) throw new Error('Missing native resting Island markup');
  const icon = key => rendererIcon(renderer, key);
  const button = (key, extra = '', className = 'pill-btn') => `<button class="${className}" ${extra}>${icon(key)}</button>`;
  let html = stripInterfaceKeys(document.slice(start, end).trim());
  html = html.replace('<div id="pillNav" class="pill-btns"></div>',
    `<div id="pillNav" class="pill-btns">${button('back')}${button('forward', 'disabled')}</div>`);
  html = html.replace('<div id="pillDots"></div>', islandTabs(tabs));
  // styles.css: with the tabs showing, the current tab's icon is among them,
  // so the Island hides its own favicon (#pillDots:not(:empty) + #pillFavicon).
  html = html.replace('id="pillFavicon" class="favicon"', 'id="pillFavicon" class="favicon has-icon" hidden style="background-image:url(/favicon.svg)"');
  if (!html.includes('<span id="pillDomain">new tab</span>')) throw new Error('Missing native resting Island markup: pillDomain');
  html = html.replace('<span id="pillDomain">new tab</span>', '<span id="pillDomain">blanc.day</span>');
  html = html.replace(/(<button id="pillSlash"[\s\S]*?<\/button>)/, `$1<button id="pillNewTab" class="pill-btn pill-shortcut">${icon('plus')}</button>`);
  // Match the owner's October 3 reference: original ink shield with a one-count badge.
  // This is a fixed illustration state, not a measurement of this website.
  html = html.replace('id="pillShield" class="shield" aria-expanded="false" hidden', 'id="pillShield" class="shield" aria-expanded="false"');
  html = html.replace('<span id="pillShieldCount"></span>', '<span id="pillShieldCount">1</span>');
  // renderer.js appends Reload, the heart and Close after the native
  // Extensions slot.
  const actions = '<div id="pillActions" class="pill-btns"><span id="nativeExtensions" aria-hidden="true"></span></div>';
  if (!html.includes(actions)) throw new Error('Missing native resting Island markup: pillActions');
  html = html.replace(actions, `<div id="pillActions" class="pill-btns"><span id="nativeExtensions" aria-hidden="true">${extensionsIcon}</span>`
    + `${button('reload', '', 'pill-btn pill-reload')}${button('heart')}${button('close', '', 'pill-btn pill-close')}</div>`);
  return { css, html };
}

// renderer.js PILL_ICONS entry `key` (the Island's own glyphs; ICONS holds
// the window controls), or the script's only table, an inline SVG string.
function rendererIcon(renderer, key) {
  const table = renderer.match(/const PILL_ICONS = \{([\s\S]*?)\n {2}\};/)?.[1] ?? renderer;
  const value = table.match(new RegExp(`\\b${key}: '(<svg[^']+)'`))?.[1];
  if (!value) throw new Error(`Missing native Island icon: ${key}`);
  return value;
}

// The app's documents carry data-i18n* attributes naming interface-string keys
// (F44). The replica keeps the English inline text and drops the keys, so the
// exact-markup rewrites below match and the site ships no app-only attributes.
function stripInterfaceKeys(html) {
  return html.replace(/\s+data-i18n(?:-[a-z-]+)?(?:="[^"]*")?(?=[\s>/])/g, '');
}

// Rules the resting Island adds while its shield popover is open.
// The floating Glance card (v1.40.0): the app's own card frame and header,
// with Back disabled, Reload and the site filled in as the renderer fills
// them. The Glance page itself is the caller's, slotted below the header.
export function nativeGlanceCardArt({ styles, document, renderer, host, icon }) {
  const { rules, take, tokens } = nativeRules(styles);
  const surface = (selector) => {
    const full = `html[data-surface="glance"] ${selector}`;
    const rule = rules.find((candidate) => candidate.selector === full);
    if (!rule) throw new Error(`Missing native Glance rule: ${full}`);
    return `${selector} {${rule.body}}`;
  };
  const selectors = [
    '*', 'button, input, select, textarea', 'button', 'button svg',
    '.favicon', '.favicon.has-icon',
    '.glance-header', '.glance-copy', '.glance-eyebrow', '.glance-tab-identity',
    '.glance-tab-identity .favicon', '#glanceTitle', '.glance-actions', '.glance-header button',
    '.glance-action', '.glance-action svg, .glance-move svg', '.glance-close', '.glance-move',
    '.glance-nav', '.glance-header .glance-nav-btn', '.glance-nav-btn svg', '.glance-header .glance-nav-btn:disabled',
  ];
  // The card's own measures (radius, ring, page inset) sit on the Glance
  // document's root in the app; here they ride on the card itself.
  const measures = rules.find((candidate) => candidate.selector === 'html[data-surface="glance"]');
  if (!measures) throw new Error('Missing native Glance rule: html[data-surface="glance"]');
  const css = [tokens, ...selectors.map(take), `.glance-card {${measures.body}}`, surface('.glance-card'), surface('.glance-header')].join('\n');
  const start = document.indexOf('<header id="glanceHeader"');
  const end = document.indexOf('</header>', start) + '</header>'.length;
  if (start < 0 || end < start) throw new Error('Missing native Glance header markup');
  let html = stripInterfaceKeys(document.slice(start, end));
  const fill = (from, to, label) => {
    if (!html.includes(from)) throw new Error(`Missing native Glance header markup: ${label}`);
    html = html.replace(from, to);
  };
  fill('class="glance-header no-drag" role="group" aria-labelledby="glanceEyebrow" hidden', 'class="glance-header"', 'header');
  fill('aria-label="Back" disabled></button>', `aria-label="Back" disabled>${rendererIcon(renderer, 'back')}</button>`, 'back');
  fill('aria-label="Reload"></button>', `aria-label="Reload">${rendererIcon(renderer, 'reload')}</button>`, 'reload');
  fill('<span id="glanceFavicon" class="favicon" aria-hidden="true"></span>', `<span id="glanceFavicon" class="favicon has-icon" aria-hidden="true" style="background-image:url(${icon})"></span>`, 'favicon');
  fill('<span id="glanceTitle"></span>', `<span id="glanceTitle">${host}</span>`, 'title');
  return { html: `<div class="glance-card">${html}<div class="glance-card-page"><slot></slot></div></div>`, css };
}

export const SHIELD_OPEN_SELECTORS = [
  '.shield:hover, .shield[aria-expanded="true"]', '#islandPill.shield-open',
  '#islandPill.shield-open .shield[aria-expanded="true"]::after',
];

// The Site protection popover (overlay.html #shieldPop with its pointer) in
// one fixed state, for a regular tab whose Blanc Blocker is ready and active
// with default settings, as overlay.js renders it. `step` is 'summary' or
// 'chooser'; in the chooser `draft` is the selected blocker. The state text
// mirrors overlay.js and shield-model.js; test/unit/site-native-island.test.js
// checks it against them.
export function nativeShieldPopoverArt({ styles, overlay, mark, step, host, count, draft = 'blanc' }) {
  const { rules, take } = nativeRules(styles);
  const selectors = rules.map(rule => rule.selector)
    .filter(selector => /#shieldPop|\.shield-pop|\.shield-provider/.test(selector) && !selector.startsWith(':root'));
  if (!selectors.includes('#shieldPop')) throw new Error('Missing native Island rule: #shieldPop');
  const css = ['.sr-only', ...new Set(selectors)].map(take).join('\n');
  const start = overlay.indexOf('<div id="shieldPopPointer"');
  const end = overlay.indexOf('</section>', start);
  if (start < 0 || end < start) throw new Error('Missing native shield popover markup');
  let html = stripInterfaceKeys(overlay.slice(start, end + '</section>'.length));
  const set = (from, to) => {
    if (!html.includes(from)) throw new Error(`Missing native shield popover markup: ${from}`);
    html = html.replace(from, to);
  };
  const unhide = opening => set(`${opening} hidden>`, `${opening}>`);
  unhide('<div id="shieldPopPointer" aria-hidden="true"');
  set('aria-describedby="shieldPopHost" hidden>', `aria-describedby="shieldPopHost" data-step="${step}" data-restart-pending="false">`);
  set('src="sunrise-hero-mark.png"', `src="${mark}"`);
  if (step === 'chooser') {
    set('<h2 id="shieldPopTitle">Site protection</h2>', '<h2 id="shieldPopTitle">Choose a blocker</h2>');
    set('<p id="shieldPopHost"></p>', '<p id="shieldPopHost">For regular tabs on this device.</p>');
    unhide('<button id="shieldPopBack" class="shield-pop-nav shield-pop-back" aria-label="Back to site protection"');
    set('<div id="shieldPopSummary">', '<div id="shieldPopSummary" hidden>');
    unhide('<div id="shieldPopChooser"');
    unhide('<span class="shield-provider-active" data-provider="blanc"');
    set(`value="${draft}" />`, `value="${draft}" checked />`);
    if (draft !== 'blanc') {
      set('<p id="shieldPopRestartNote">Changes take effect after restarting Blanc.</p>', '<p id="shieldPopRestartNote">Restart Blanc to use your selected blocker.</p>');
      set('class="shield-pop-primary">Done</button>', 'class="shield-pop-primary">Restart Blanc</button>');
    }
  } else {
    set('<p id="shieldPopHost"></p>', `<p id="shieldPopHost">${host}</p>`);
    set('<p id="shieldPopProviderStatus" role="status"></p>', '<p id="shieldPopProviderStatus" role="status">Active</p>');
    set('<button id="shieldPopToggle" role="switch"', '<button id="shieldPopToggle" class="on" role="switch"');
    set('<div id="shieldPopCount"></div>', `<div id="shieldPopCount">${count} ${count === 1 ? 'ad or tracker' : 'ads &amp; trackers'} blocked on this page</div>`);
    // Dark websites is off by default; its note shows while Blanc is light.
    unhide('<div id="shieldPopDark" class="shield-pop-dark"');
    unhide('<p id="shieldPopDarkNote" class="shield-pop-note"');
    unhide('<div id="shieldPopConnection"');
    set('<span id="shieldPopConnectionValue"></span>', '<span id="shieldPopConnectionValue">Uses HTTPS</span>');
    set('<p id="shieldPopProviderScope" class="shield-pop-note"></p>', '<p id="shieldPopProviderScope" class="shield-pop-note">Private tabs use Blanc Blocker; uBO isn’t supported in temporary private sessions.\nEach blocker keeps its own site settings.</p>');
  }
  return { css, html };
}

// Prefix every extracted id, and the CSS id selectors and aria references that
// point at them, so several native instances stay distinct in one page.
export function namespaceNativeArt({ html, css }, prefix) {
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
  const prefixed = id => ids.has(id) ? prefix + id : id;
  return {
    html: html.replace(/\bid="([^"]+)"/g, (_, id) => `id="${prefix}${id}"`)
      .replace(/\b(aria-labelledby|aria-describedby)="([^"]+)"/g, (_, name, list) => `${name}="${list.split(' ').map(prefixed).join(' ')}"`),
    css: css.replace(/#([A-Za-z][\w-]*)/g, (selector, id) => ids.has(id) ? `#${prefix}${id}` : selector),
  };
}

// The Spaces menu's list and its New space… command (workspace-ui.js). The
// rows' ••• editor button is left out: it only appears on hover, and the demo
// has no editor to open.
const SPACES_MENU_SELECTORS = [
  '#workspaceSwitcher.ws-switcher', '#workspaceSwitcherList', '.ws-commands',
  '.ws-tile', '.ws-tile[data-edge="true"], .ws-editor[data-edge="true"] .ws-symbol-button[aria-checked="true"]',
  '.ws-symbol, .ws-glyph', '.ws-row', '.ws-row-main',
  '.ws-row-main.on', '.ws-row:hover .ws-row-main:not(.on), .ws-row-main:focus-visible', '.ws-row-main:active',
  '.ws-row-name', '.ws-row-count', '.ws-row-main.on::after', '.ws-cmd', '.ws-cmd .ws-glyph',
];

/** The app's pure Spaces identity module (presets, symbols, paint), from its source. */
export function loadSpaceIdentity(source) {
  const module = { exports: {} };
  new Function('module', source)(module);
  const identity = module.exports;
  if (!identity?.SYMBOLS || typeof identity.paint !== 'function') throw new Error('Missing native Spaces identity');
  return identity;
}

const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// An inline SVG from a [tag, attributes] list on Hairline's 16×16 grid, as
// workspace-ui.js svgFrom (with a class) and renderer.js symbolSvg (without).
const svgMarkup = (elements, className) => `<svg viewBox="0 0 16 16" data-hl="16" aria-hidden="true"${className ? ` class="${className}"` : ''}>${
  elements.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([key, value]) => `${key}="${value}"`).join(' ')}/>`).join('')}</svg>`;

// The open Island's rules the Spaces demo draws: the panel card, its address
// row, the tab rows at rest and the footer with its Spaces button (in a
// space, it carries the bound fill and the space's tile).
const SPACES_PANEL_SELECTORS = [
  '#islandPanel', '.panel-row', '#addressInput', '.panel-actions', '.act-btn', '.act-btn:disabled',
  '.island-row', '.island-row.active', '.island-row.active .row-title, .island-row.active .row-cmd',
  '.island-row .row-primary', '.island-row .row-title', '.row-favicon-wrap',
  '#islandFooter', '.footer-launchers, .footer-tools', '.footer-launchers', '.footer-tools',
  '.footer-new', '.footer-new svg', '.footer-new.private', '.footer-kbd', '.footer-act', '.footer-act svg',
  '#footerWorkspace svg', '.footer-act.ws.bound',
  '#footerWorkspace .ws-trigger-tile', '#footerWorkspace .ws-trigger-tile svg',
];

// The tab rows overlay.js draws for a space's tabs at rest (tabRow): favicon
// and title, the current tab's title in bold.
function spaceTabRows(pages) {
  return pages.map((page, index) => `<div class="island-row tab-row${index === 0 ? ' active' : ''}" role="group">`
    + `<button type="button" class="row-primary"><span class="row-favicon-wrap"><span class="favicon has-icon" style="background-image:url(${escapeHtml(page.favicon)})"></span></span>`
    + `<span class="row-title">${escapeHtml(page.title)}</span></button></div>`).join('');
}

// The open Island in a space, with the Spaces menu open below its footer's
// Spaces button. The resting Island carries no Space mark: Spaces open from
// the panel's footer (overlay.html #footerWorkspace), whose button shows the
// current space's tile in place of the planet, named by `triggerLabel`
// (copy/messages/en.json ws.trigger.current, with {name}), as workspace-ui.js
// draws it. `spaces` are sample records {name, color, symbol, tabs, pages:
// [{title, url, favicon}]}; the first is current. Each menu row is a real
// button carrying what the demo script needs to show that space's tabs (its
// pages as JSON) when chosen.
export function nativeSpacesArt({ styles, overlay, overlayScript, workspaceUi, identity, spaces, newSpaceLabel, triggerLabel }) {
  if (!triggerLabel?.includes('{name}')) throw new Error('Spaces demo: the Spaces button label needs {name}');
  const { take, tokens } = nativeRules(styles);
  const base = ['*', 'button, input, select, textarea', 'button', 'button svg', '.favicon', '.favicon.has-icon'];
  const css = [tokens, ...[...base, ...SPACES_PANEL_SELECTORS, ...SPACES_MENU_SELECTORS].map(take)].join('\n');
  const painted = spaces.map(space => {
    const light = identity.paint(space.color, 'light'), dark = identity.paint(space.color, 'dark');
    if (!light || !dark) throw new Error(`Spaces demo: invalid colour ${space.color}`);
    if (!identity.isSymbol(space.symbol)) throw new Error(`Spaces demo: unknown symbol ${space.symbol}`);
    if (!space.pages?.length) throw new Error(`Spaces demo: ${space.name} has no pages`);
    return { ...space, fill: light.fill, on: light.on, edge: { light: light.edge, dark: dark.edge } };
  });
  const current = painted[0];

  // overlay.html's panel: the address row, the tab list and the footer.
  const start = overlay.indexOf('<div id="islandPanel">');
  const end = overlay.indexOf('<div id="workspaceFeedback"', start);
  if (start < 0 || end < start) throw new Error('Missing native Island panel markup');
  // The markup's own comments (the Spaces planet's note) don't ship. Strip
  // until nothing is left, so a removal can never join a new `<!--`.
  let panel = stripInterfaceKeys(overlay.slice(start, end));
  for (let before = ''; before !== panel;) { before = panel; panel = panel.replace(/<!--[\s\S]*?-->/g, ''); }
  if (panel.includes('<!--')) throw new Error('Missing native Island panel markup: unclosed comment');
  const set = (from, to) => {
    if (!panel.includes(from)) throw new Error(`Missing native Island panel markup: ${from}`);
    panel = panel.replace(from, to);
  };
  set('<input id="addressInput" spellcheck="false" autocomplete="off" placeholder="Search, enter address, or / for commands" />',
    `<input id="addressInput" spellcheck="false" autocomplete="off" tabindex="-1" readonly value="${escapeHtml(current.pages[0].url)}" />`);
  set('<div id="islandList"></div>', `<div id="islandList">${spaceTabRows(current.pages)}</div>`);
  set('<span id="footerNewTabKbd" class="footer-kbd"></span>', '<span id="footerNewTabKbd" class="footer-kbd">⌘T</span>');
  set('class="footer-act ws"', 'class="footer-act ws bound"');
  // In a space, workspace-ui.js syncIdentity names the button after it and
  // replaces the planet with the space's tile ('ws-tile ws-trigger-tile').
  const named = escapeHtml(triggerLabel.replace('{name}', current.name));
  set('data-tooltip="Spaces"', `data-tooltip="${named}"`);
  set('aria-label="Spaces"', `aria-label="${named}"`);
  const planet = panel.match(/(id="footerWorkspace"[^>]*>)\s*(<svg\b[\s\S]*?<\/svg>)\s*(<\/button>)/);
  if (!planet) throw new Error('Missing native Island panel markup: the Spaces planet');
  set(planet[2], `<span class="ws-tile ws-trigger-tile" style="--space-fill:${current.fill};--space-on:${current.on}" data-edge="${current.edge.light}">${svgMarkup(identity.SYMBOLS[current.symbol], 'ws-symbol')}</span>`);
  set('aria-expanded="false"\n          aria-haspopup="true"', 'aria-expanded="true"\n          aria-haspopup="true"');
  panel = panel.trim();
  // Reload is drawn by overlay.js (ICONS.reload); the others are inline in the markup.
  const reload = rendererIcon(overlayScript, 'reload');
  set('data-tooltip="Reload"></button>', `data-tooltip="Reload">${reload}</button>`);
  return { css, panel, menu: spacesMenu({ overlay, workspaceUi, identity, painted, newSpaceLabel }) };
}

// The Spaces menu as workspace-ui.js draws it: a row per space (its tile,
// name and tab count; the current one checked), then New space….
function spacesMenu({ overlay, workspaceUi, identity, painted, newSpaceLabel }) {
  // overlay.html's menu: a list, then the commands pinned below it.
  if (!/<div id="workspaceSwitcher" class="ws-switcher"[^>]*>\s*<div id="workspaceSwitcherList"><\/div>\s*<div id="workspaceSwitcherCommands" class="ws-commands" hidden><\/div>\s*<\/div>/.test(overlay)) {
    throw new Error('Missing native Spaces menu markup');
  }
  const plus = workspaceUi.match(/\bplus: \[\['path', \{ d: '([^']+)' \}\]\]/)?.[1];
  if (!plus) throw new Error('Missing native Spaces glyph: plus');
  const rows = painted.map((space, index) => {
    const on = index === 0;
    return `<div class="workspace-row ws-row"><button type="button" class="ws-row-main${on ? ' on' : ''}" aria-pressed="${on}" aria-label="${escapeHtml(`${space.name}, ${space.tabs} tabs`)}"`
      + ` data-edge-light="${space.edge.light}" data-edge-dark="${space.edge.dark}" data-pages="${escapeHtml(JSON.stringify(space.pages))}">`
      + `<span class="ws-tile" style="--space-fill:${space.fill};--space-on:${space.on}" data-edge="${space.edge.light}">${svgMarkup(identity.SYMBOLS[space.symbol], 'ws-symbol')}</span>`
      + `<span class="ws-row-name">${escapeHtml(space.name)}</span><span class="ws-row-count">${space.tabs}</span></button></div>`;
  }).join('');
  // New space… is shown, not offered: the demo has no editor behind it.
  const command = `<div class="ws-cmd" aria-hidden="true">${svgMarkup([['path', { d: plus }]], 'ws-glyph')}${escapeHtml(newSpaceLabel)}</div>`;
  return `<div id="workspaceSwitcher" class="ws-switcher" role="group" aria-label="Sample spaces"><div id="workspaceSwitcherList">${rows}</div>`
    + `<div id="workspaceSwitcherCommands" class="ws-commands">${command}</div></div>`;
}

// A whole Blanc window for the feature pages' resting-Island figures: the
// strip with the resting Island in one tab state, the page below it, and
// optionally the shield popover open (overlay.html) or the vertical tab rail
// (index.html #verticalTabsRail). Each piece is the app's own markup and CSS;
// renderer.js and vertical-tabs.js decide which pieces show for the state:
//
//   tab.url      'https://host/…' for a site, 'blanc://newtab/' for a new tab
//                (placeholder label, the / keycap, no favicon or shield)
//   tab.favicon  the site's icon URL
//   tab.private  a private tab: the private theme, chip and dashed tabs
//   tab.shield   'quiet' (nothing blocked) or a blocked count, for a site
//   tabs         {icons, active, pinned} for the active group's tabs, as
//                islandTabs draws them
//   popover      {host, count, mark}: the Site protection summary, open
//   rail         {tabs: [{title, favicon}], active}: vertical tabs on, with
//                vertical-tabs.js as `verticalTabs` and panel-left.svg's URL
//
// The strip and the page are laid out at desktop size; the figure scales the
// whole window to fit (NativeWindowFigure.astro). Strings come from the
// interface catalog (`messages`, copy/messages/en.json).
export function nativeWindowArt({ styles, document, renderer, extensionsIcon, overlay, verticalTabs, messages, tab, tabs, popover, rail, panelLeft }) {
  const t = key => {
    const message = messages[key]?.message;
    if (!message) throw new Error(`Missing interface string: ${key}`);
    return message;
  };
  const internal = tab.url.startsWith('blanc://');
  const host = internal ? '' : new URL(tab.url).host;
  if (tab.shield != null && !host) throw new Error('Native window: only a site shows the shield');
  if (popover && (tab.shield == null || tab.private)) throw new Error('Native window: the popover opens from a regular tab’s shield');

  const extraSelectors = [
    '#strip', '.island-dot.private', '.island-dot.private.active', '#islandPill #pillFavicon.internal',
    '#pillDomain.placeholder',
    '#pillPrivateChip, #pillSourceChip', '#pillPrivateChip', '#pillPrivateChip svg',
    ...(popover ? SHIELD_OPEN_SELECTORS : []),
  ];
  const pill = nativeIslandArt({ styles, document, renderer, extensionsIcon, extraSelectors, tabs: { ...tabs, private: tab.private } });
  const { rules, take, scoped } = nativeRules(styles);
  const css = [pill.css,
    // The placeholder's shimmer is motion; a still figure draws its
    // reduced-motion state.
    scoped('#pillDomain.placeholder', { last: true }),
    scoped(':root[data-theme="private"]'),
    ...(rail ? [scoped(':root[data-tab-layout="vertical"] #strip'), scoped(':root[data-tab-layout="vertical"] #pillDots'),
      scoped(':root[data-tab-layout="vertical"] #pillNewTab'),
      scoped('body.mac .vertical-tabs-toolbar'),
      scoped('body.mac .vertical-tabs-toolbar .vertical-tabs-layout-button'),
      ...[...new Set(rules.map(rule => rule.selector).filter(selector => /^\.vertical-tab/.test(selector)))].map(take)] : []),
  ];

  let html = pill.html;
  const set = (from, to) => {
    if (!html.includes(from)) throw new Error(`Missing native window markup: ${from}`);
    html = html.replace(from, to);
  };
  const icon = key => rendererIcon(renderer, key);
  // renderer.js: a fresh tab has nowhere to go back to.
  html = html.replace(/<div id="pillNav" class="pill-btns">[\s\S]*?<\/div>/,
    `<div id="pillNav" class="pill-btns"><button class="pill-btn"${internal ? ' disabled' : ''}>${icon('back')}</button><button class="pill-btn" disabled>${icon('forward')}</button></div>`);
  // With the rail on, the Island hides its tabs and keeps its own favicon.
  if (rail) html = html.replace(' hidden style="background-image:url(/favicon.svg)"', ' style="background-image:url(/favicon.svg)"');
  if (internal) {
    // setFavicon: an internal page's mark, which the resting Island hides;
    // renderPillLabel: the placeholder and the / keycap.
    html = html.replace(/ class="favicon has-icon"( hidden)? style="background-image:url\(\/favicon\.svg\)"/, ' class="favicon internal"$1');
    if (!html.includes('id="pillFavicon" class="favicon internal"')) throw new Error('Missing native window markup: pillFavicon');
    set('<span id="pillDomain">blanc.day</span>', `<span id="pillDomain" class="placeholder">${escapeHtml(t('pill.placeholder'))}</span>`);
    html = html.replace(/(<button id="pillSlash"[^>]*?) hidden>/, '$1>');
  } else {
    set('style="background-image:url(/favicon.svg)"', `style="background-image:url(${tab.favicon})"`);
    set('<span id="pillDomain">blanc.day</span>', `<span id="pillDomain">${escapeHtml(host)}</span>`);
  }
  if (tab.private) html = html.replace(/(<button id="pillPrivateChip"[^>]*?) hidden>/, '$1>');
  // shield-model.js: no blockable host hides the chip; nothing blocked is quiet.
  if (tab.shield == null) set('id="pillShield" class="shield" aria-expanded="false"', 'id="pillShield" class="shield" aria-expanded="false" hidden');
  else if (tab.shield === 'quiet') set('id="pillShield" class="shield"', 'id="pillShield" class="shield shield-quiet"');
  set('<span id="pillShieldCount">1</span>', `<span id="pillShieldCount">${typeof tab.shield === 'number' ? tab.shield : ''}</span>`);
  if (popover) {
    set('id="islandPill" class="no-drag"', 'id="islandPill" class="no-drag shield-open"');
    set('id="pillShield" class="shield" aria-expanded="false"', 'id="pillShield" class="shield" aria-expanded="true"');
  }

  let railHtml = '';
  if (rail) {
    const start = document.indexOf('<aside id="verticalTabsRail"');
    const end = document.indexOf('</aside>', start);
    if (start < 0 || end < start) throw new Error('Missing native vertical tabs markup');
    railHtml = stripInterfaceKeys(document.slice(start, end + '</aside>'.length));
    const setRail = (from, to) => {
      if (!railHtml.includes(from)) throw new Error(`Missing native vertical tabs markup: ${from}`);
      railHtml = railHtml.replace(from, to);
    };
    setRail('class="vertical-tabs-rail no-drag" aria-label="Vertical tabs" hidden>', 'class="vertical-tabs-rail no-drag" aria-label="Vertical tabs">');
    const close = verticalTabs.match(/\bclose: '(<svg[^']+)'/)?.[1];
    if (!close) throw new Error('Missing native vertical tabs icon: close');
    // vertical-tabs.js renderNow: no pins, so one Tabs section (staticBucket)
    // of rows (tabRow), each a favicon and title with its close button.
    const rows = rail.tabs.map((row, i) => `<div class="vertical-tab-row${i === rail.active ? ' active' : ''}" role="listitem">`
      + `<button type="button" class="vertical-tab-primary"><span class="favicon vertical-tab-favicon has-icon" aria-hidden="true" style="background-image:url(${row.favicon})"></span>`
      + `<span class="vertical-tab-title" aria-hidden="true"><span class="vertical-tab-title-text">${escapeHtml(row.title)}</span></span></button>`
      + `<button type="button" class="vertical-tab-close">${close}</button></div>`).join('');
    setRail('role="list" aria-label="Open tabs"></div>', `role="list" aria-label="Open tabs"><section class="vertical-tabs-section" role="group" aria-label="${escapeHtml(t('rail.section.tabs'))}">`
      + `<h2 class="vertical-tabs-section-heading">${escapeHtml(t('rail.section.tabs'))}<span>${rail.tabs.length}</span></h2>${rows}</section></div>`);
    setRail('<kbd id="verticalTabsNewShortcut"></kbd>', '<kbd id="verticalTabsNewShortcut">⌘T</kbd>');
    const layoutIcon = css.findIndex(rule => rule.startsWith('.vertical-tabs-layout-icon {'));
    if (layoutIcon < 0 || !css[layoutIcon].includes('url("panel-left.svg")')) throw new Error('Missing native vertical tabs icon');
    css[layoutIcon] = css[layoutIcon].replaceAll('url("panel-left.svg")', `url("${panelLeft}")`);
  }

  let popoverHtml = '', popoverCss = '';
  if (popover) {
    const art = nativeShieldPopoverArt({ styles, overlay, mark: popover.mark, step: 'summary', host: popover.host, count: popover.count });
    popoverHtml = `<div class="native-shield-view">${art.html}</div>`;
    popoverCss = art.css;
  }
  return { css: `${css.join('\n')}\n${popoverCss}`, strip: `<div id="strip">${html}</div>`, rail: railHtml, popover: popoverHtml };
}
