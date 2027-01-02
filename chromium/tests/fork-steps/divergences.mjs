// Shipping steps the fork replaces under an owner-approved divergence (spec
// §9), keyed by shipping's exact step text. Each keeps what the divergence
// leaves true and names what it changes; every other step stays shipping's.
import assert from 'node:assert/strict';
import {LAYOUT_WIDGETS, FAVORITES_WIDGET_LIMIT} from '../lib/start-widgets.mjs';

const tabDom = (world, id, expression) => world.call('executeTab', id, expression);
// The active tab's shipping address (V30).
const activeUrl = (state) => state.tabs.find((tab) => tab.id === state.activeTabId)?.url ?? '';
// History in the utility sheet, as #1614's sheet scenarios open it (V30).
async function historySheetShown(world) {
  const surface = await world.call('utilitySurface');
  if (surface?.kind === 'sheet' && surface.visible) return;
  await world.call('openHistorySheet');
  await world.waitFor(() => world.call('utilitySurface'), (s) => s?.kind === 'sheet' && s.visible && s.ready, 'history sheet to open', 5000);
}

// V36 (owner, 2026-12-11, rebrand decision 2). F3-33 still exercises both
// states, now by switching from an open tab to a pin in the same Island.
async function directionD(world, pinned) {
  const pin = world.shippingContext.standalonePinnedTabId;
  const active = (await world.state()).activeTabId;
  const row = await world.waitFor(() => world.call('islandDotsState'), r => r.activeId === active, 'the active site icon');
  assert.deepEqual(row.pinIds, [pin]);
  // 20 px tiles and 2 px padding, inside a 1 px border. The dots row's zoom
  // lands a hair under 1 (below), and Chromium rounds a border down to whole
  // device pixels, so a 2x display draws it 0.5 px and a 1x display 1 px.
  assert.equal(row.wellInner, 24);
  const devicePixel = 1 / row.dpr;
  assert.ok(row.wellBorder <= 1.01 && row.wellBorder >= Math.max(devicePixel, 1 - devicePixel) - 0.01,
    `the pinned well's border is 1 px, less at most one device pixel: ${row.wellBorder} at ${row.dpr}x`);
  assert.equal(row.openCount, 2);
  assert.equal(row.iconCount, 3);
  assert.deepEqual(row.sizes, [[20, 20], [20, 20], [20, 20]]);
  assert.equal(active === pin, pinned);
  assert.equal(row.raised, pinned);
  // The dots row undoes the pill's zoom (1.15 × 1/1.15), which lands a hair
  // under 1, so layout measures the 10 × 2 px underline as 9.98 × 1.98.
  assert.deepEqual(row.underline?.map(v => Math.round(parseFloat(v))) ?? null, pinned ? null : [10, 2]);
}

// V41 (owner, 2026-12-24): a pin in a group is no tile on the closed Island. It
// leads its group's icons and, while another section is active, is behind +N
// like the rest of the group. F3-34 counts one icon fewer and one more in +N then.
async function groupedPinsAway(world) {
  const pins = Object.values(world.shippingContext.groupPinnedTabId ?? {});
  if (!pins.length) return 0;
  const {tabs, activeTabId} = await world.state();
  const groupOf = (id) => tabs.find((tab) => tab.id === id)?.groupId ?? null;
  return pins.filter((id) => groupOf(id) && groupOf(id) !== groupOf(activeTabId)).length;
}

// V38 (owner, 2026-12-23, Blanc 2's launch design): the default Start Page is
// Kickturn. Customize is a round button at the footer's right end beside the
// day and night switch, Extras holds Canvas and Mahjong, shortcuts are icons
// without names, and Ink is the default app icon. A Start Page on another
// wallpaper keeps Customize in the middle.
const isKickturn = (world) => world.call('readStartIsKickturn');
function customizePlaced(customize, viewportWidth, kickturn, context) {
  if (kickturn) {
    const edge = viewportWidth - customize.right;
    assert.ok(edge >= 15 && edge <= 41, `Customize ends ${edge}px from the window's right edge at ${context}`);
  } else {
    assert.ok(Math.abs((customize.left + customize.right) / 2 - viewportWidth / 2) <= 1.5, `Customize is centred at ${context}`);
  }
}
const insideRect = (inner, outer) => inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1 &&
  inner.left >= outer.left - 1 && inner.right <= outer.right + 1;
// Two equal reads in a row, so a resize still in flight can't decide a check.
async function settled(world, read, ready, what) {
  let previous = null;
  return world.waitFor(async () => {
    const next = await read();
    const stable = previous !== null && JSON.stringify(previous) === JSON.stringify(next);
    previous = next;
    return stable ? next : null;
  }, value => !!value && ready(value), what, 8000);
}
// The default icon stands in for a retired one, and the fork's default is Ink.
const effectiveIcon = {divergence: 'V38', async run(id) {
  assert.equal(await this.call('appIcon'), id === 'sunrise' ? 'ink' : id);
}};

export const DIVERGENCES = new Map([
  ['the effective app icon is {string}', effectiveIcon],
  ['the app icon {string} is applied', effectiveIcon],
  // V39 (owner, 2026-12-23): Finish setup and What's New are rows at the top
  // of the Extras menu instead of pills beside it. A dot on the closed button
  // says something waits there. The setup list opens where the menu was, and
  // closing it returns focus to the button, because the row is out of sight.
  ["the moving-in checklist pill sits on the footer's left with Customize centred", {divergence: 'V39', async run() {
    const read = (ready, what) => this.waitFor(() => this.call('readMigrationChecklistDom'), ready, what, 8000);
    const closed = await read(v => v?.visible === true && v.extrasDot === true && v.customizeBounds?.height > 0, 'Extras to mark the waiting setup');
    assert.equal(closed.pillInFooterLeft, true, "Extras lives in the footer's left group");
    assert.equal(closed.extrasExpanded, false);
    assert.equal(closed.rowBounds, null, 'no separate Finish setup pill shows');
    assert.match(closed.extrasDescription, /Finish setup/, 'screen readers hear what waits');
    customizePlaced(closed.customizeBounds, closed.viewportWidth, await isKickturn(this), `${closed.viewportWidth}px`);
    assert.ok(insideRect(closed.shellBounds, closed.footerBounds), `Extras ${JSON.stringify(closed.shellBounds)} outside footer ${JSON.stringify(closed.footerBounds)}`);
    assert.ok(closed.shellBounds.right <= closed.customizeBounds.left, 'Extras sits left of Customize');
    assert.equal(await this.call('clickMigrationChecklist', 'menu'), true);
    const dom = await read(v => v?.extrasExpanded === true && v.rowBounds?.height > 0, 'the open Extras menu');
    assert.equal(dom.label, 'Finish setup');
    assert.ok(dom.hideBounds && insideRect(dom.hideBounds, dom.rowBounds), 'the row holds its close button');
    assert.ok(dom.hideBounds.left >= dom.rowBounds.right - dom.hideBounds.width - 8, "the close button sits at the row's right end");
    assert.equal(dom.open, false);
  }}],
  ['the moving-in checklist popover closes and its pill has focus', {divergence: 'V39', async run() {
    const dom = await this.waitFor(() => this.call('readMigrationChecklistDom'),
      v => v?.open === false && v.expanded === false && v.focusedId === 'extrasToggle', 'the setup list to close onto Extras', 8000);
    assert.equal(dom.extrasExpanded, false);
  }}],
  ['every start-page footer keeps its left group on one line with Customize centred from 1000 to 1320 wide', {divergence: 'V38', async run() {
    const original = await this.call('windowContentBounds');
    const originalLayout = await this.call('newtabLayout');
    try {
      const kickturn = await isKickturn(this);
      for (const layout of ['ledger', 'billboard', 'shelf', 'tally']) {
        assert.equal(await this.call('setNewtabLayout', layout), layout);
        for (let width = 1000; width <= 1320; width += 20) {
          await this.call('setWindowContentSize', width, 840);
          const foot = await settled(this, () => this.call('readStartFooterLayout', '123,456 ads blocked this week'),
            v => v.layout === layout && v.viewportWidth === width, `${layout} footer at ${width}px`);
          const context = `${layout} at ${width}px: ${JSON.stringify(foot)}`;
          assert.equal(foot.leftOnOneLine, true, `left group wraps inside itself at ${context}`);
          customizePlaced(foot.customize, width, kickturn, context);
          const sameRow = Math.abs((foot.left.top + foot.left.bottom) / 2 - (foot.customize.top + foot.customize.bottom) / 2) <= 4;
          if (sameRow) assert.ok(foot.left.right <= foot.customize.left - 8, `left group crowds Customize at ${context}`);
        }
      }
    } finally {
      await this.call('setNewtabLayout', originalLayout);
      await this.call('setWindowContentSize', original.width, original.height);
    }
  }}],
  // Shortcuts are icons in one row; the site's name stays in the tooltip and
  // for screen readers.
  ['the Billboard shows one row of single-line site names at 1440x840 and 820x840', {divergence: 'V38', async run() {
    const original = await this.call('windowContentBounds');
    try {
      for (const width of [1440, 820]) {
        await this.call('setWindowContentSize', width, 840);
        await this.waitFor(() => this.call('windowContentBounds'), b => b?.width === width && b?.height === 840, `${width}x840 content bounds`, 8000);
        const dom = await settled(this, () => this.call('readBillboardSites'), v => v.sites?.length === 6, `Billboard sites at ${width}x840`);
        const shown = dom.sites.filter(site => site.visible);
        assert.equal(shown.length, 6, `${width}: six sites show`);
        assert.equal(new Set(shown.map(site => site.top)).size, 1, `${width}: one row ${JSON.stringify(shown.map(s => s.top))}`);
        for (const site of shown) {
          assert.equal(site.lines, 0, `${width}: no name is drawn under ${site.key}`);
          assert.ok(site.linkTitle, `${width}: ${site.key} has a tooltip`);
          assert.ok(site.ariaLabel?.includes(site.linkTitle), `${width}: ${site.key} is named for screen readers: ${site.ariaLabel}`);
        }
      }
    } finally {
      await this.call('setWindowContentSize', original.width, original.height);
    }
  }}],
  // In a window at least as tall as it is wide, Kickturn's art runs along the
  // bottom, so the clock and shortcuts sit above it, higher than the middle.
  ['the Billboard content is centered between the window top and the footer at 1280x800, 900x900, 700x1000 and 1440x600', {divergence: 'V38', async run() {
    const original = await this.call('windowContentBounds');
    try {
      const kickturn = await isKickturn(this);
      for (const [width, height] of [[1280, 800], [900, 900], [700, 1000], [1440, 600]]) {
        await this.call('setWindowContentSize', width, height);
        const box = await settled(this, () => this.call('readBillboardVerticalBox'),
          v => v.layout === 'billboard' && v.viewportWidth === width, `Billboard at ${width}x${height}`);
        const context = `${width}x${height}: ${JSON.stringify(box)}`;
        assert.ok(box.contentTop >= box.headerBottom, `content slid under the brand row at ${context}`);
        assert.ok(box.below > 0, `content reaches the footer at ${context}`);
        if (box.contentTop <= box.headerBottom + 1) continue;
        if (kickturn && box.viewportHeight >= width) assert.ok(box.below > box.above + 1, `content sits above the art at ${context}`);
        else assert.ok(Math.abs(box.above - box.below) <= 1, `above ${box.above}px vs below ${box.below}px at ${context}`);
      }
    } finally {
      await this.call('setWindowContentSize', original.width, original.height);
    }
  }}],
  // V37 (owner, 2026-12-14: Liquid Glass on by default on macOS 26). The
  // Island lives in its own window over the browser window, so no page view
  // can cover it and there is nothing for layout to repair: the raised pane
  // stays under the Island. Without glass, shipping's check stands.
  ["a pane's view is raised above everything", {divergence: 'V37', async run() {
    const raised = await this.call('raiseTabView', this.splitB);
    if (raised.islandWindow) {
      assert.ok(raised.paneIndex >= 0 && raised.pillIndex > raised.paneIndex,
        `in its own window the Island stays above the raised pane: ${JSON.stringify(raised)}`);
      return;
    }
    assert.ok(raised.pillIndex >= 0 && raised.paneIndex > raised.pillIndex,
      `the raised pane covers the floating pill before layout repairs it: ${JSON.stringify(raised)}`);
  }}],
  ['I turn on site icons on the Island', {divergence: 'V36', async run() {
    assert.equal(await this.call('hasIslandTabIconsSwitch'), false, 'Appearance no longer offers a style switch');
  }}],
  ['every direct tab shows its site icon', {divergence: 'V36', async run() {
    await directionD(this, false);
  }}],
  ['I turn off site icons on the Island', {divergence: 'V36', async run() {
    const pin = this.shippingContext.standalonePinnedTabId;
    assert.equal(await this.call('clickIslandDot', pin), true);
    await this.waitForState(state => state.activeTabId === pin);
  }}],
  ['the direct tabs are dots again', {divergence: 'V36', async run() {
    await directionD(this, true);
  }}],
  // V29 (owner, 2026-11-05 S2.5; 2026-11-17): the fork has no Patron
  // activation yet, so an active supporter unlock can't be made. F17-2's point,
  // that a retired icon is never applied, is tested without it: the next steps
  // write the retired id and read back what the browser applied.
  ['an active supporter unlock', {divergence: 'V29', async run() {
    const settings = await this.snapshot();
    assert.notEqual(settings.patronActive, true, 'the fork has no Patron activation (V29)');
  }}],
  // V21 (owner, 2026-11-05; confirmed 2026-11-16): Mute Site is Chromium's own
  // sound setting, so the site is still muted after the relaunch, where
  // shipping's mute ends when Blanc quits. The step is used only after the
  // relaunch (tabs-and-groups.feature "Mute Site lasts until Blanc quits").
  ['the tab on {string} is not muted', {divergence: 'V21', async run(name) {
    const url = this.fixtureUrl(name);
    await this.waitForState((s) => s.tabs.find((t) => t.url === url)?.muted === true);
  }}],
  // V22 (owner, 2026-11-05), over a split too (F53-29, 2026-11-12): the card's
  // frame and the split's corner tabs are the Island's, above the pages, and
  // the Glance page is a view between the split's pages and the Island, so
  // shipping's view stacking has nothing to read. Same picture: the split is
  // unchanged and laid out, the Glance page shows inside the card above both
  // panes, and the Island cuts its split drawing away under the card.
  ['the ordinary tab floats in Glance over both split panes', {divergence: 'V22', async run() {
    const state = await this.state();
    assert.equal(state.activeTabId, this.splitA);
    assert.deepEqual(state.splits.map((s) => s.tabIds), [[this.splitA, this.splitB]], 'the split is unchanged');
    const layout = await this.waitFor(() => this.call('splitLayout'), (l) => l?.panes?.length === 2, 'the split to stay laid out', 5000);
    assert.deepEqual(layout.panes.map((p) => p.tabId), [this.splitA, this.splitB]);
    await this.waitFor(() => this.call('glancePageViewVisible'), Boolean, 'the Glance page to be visible', 5000);
    const card = await this.waitFor(() => this.call('getGlanceCard'), (c) => c?.cardViewVisible === true, 'the Glance card to show', 5000);
    const attached = await this.call('attachedTabViewIds');
    for (const id of [this.splitA, this.splitB, this.ordinaryId]) assert.ok(attached.includes(id), `${id} attached: ${attached}`);
    const stack = (await this.snapshot()).glanceStack;
    assert.ok(stack && stack.panes >= 0 && stack.panes < stack.glance && stack.glance < stack.island,
      `split pages < Glance page < Island: ${JSON.stringify(stack)}`);
    const cut = await this.hostEval(`(() => { const c = window.BlancPrototypeHost.glanceState().layout?.card.chrome;
      const clip = document.getElementById('splitHeaders').style.clipPath;
      // The browser writes the path back in its own form; compare its numbers.
      const n = (clip.match(/-?\\d+(\\.\\d+)?/g) ?? []).map(Number);
      return !!c && /path\\(/.test(clip) && [c.x, c.y, c.width, c.height].every((v) => n.includes(v)); })()`);
    assert.equal(cut, true, 'the split drawing is cut away under the card');
    assert.deepEqual(card.viewBounds, card.page, 'the Glance page fills the card');
  }}],
  // V22 (owner, 2026-11-05): the Island is above the page views here, so the card's
  // chrome sits above the Glance page with a hole for it, not below it. Same
  // picture; shipping's view stacking has nothing to read.
  ['the Glance is a large centered card over the whole main page', {divergence: 'V22', async run() {
    const card = await this.waitFor(() => this.call('getGlanceCard'), value => value?.cardViewVisible === true, 'the Glance card to show', 5000);
    const {pageArea} = card;
    const width = Math.min(1100, Math.round(pageArea.width * 0.8));
    assert.deepEqual(card.frame, {x: pageArea.x + Math.round((pageArea.width - width) / 2), y: pageArea.y + 16, width, height: pageArea.height - 48});
    assert.deepEqual(card.mainViewBounds, card.pageBounds, 'the main page keeps the whole page area');
    assert.deepEqual(card.viewBounds, card.page, 'the Glance page sits inside the card, below its header');
    assert.deepEqual(card.cardViewBounds, card.chrome);
  }}],
  // V8 (owner, 2026-10-31): certificate errors show Chromium's warning page
  // and use its proceed decisions instead of blanc://error and shipping's
  // session-only continue. Same warning, in Chromium's words.
  ['Blanc shows a certificate safety interstitial', {divergence: 'V8', async run() {
    const dom = await tabDom(this, this.untrustedCertificateTabId, `(() => ({
      heading: document.querySelector('#main-message h1')?.textContent.trim() ?? '',
      code: document.getElementById('error-code')?.textContent ?? '',
      safety: document.getElementById('primary-button')?.textContent.trim() ?? '',
    }))()`);
    assert.equal(dom.heading, 'Your connection is not private');
    assert.match(dom.code, /CERT/);
    assert.equal(dom.safety, 'Back to safety');
  }}],
  // Chromium's decisions let any site be continued past, so shipping's "no
  // way through" for a public site becomes: nothing past the warning shows
  // until Advanced, which offers Chromium's own Proceed.
  ['no certificate bypass is offered', {divergence: 'V8', async run() {
    const dom = await tabDom(this, this.untrustedCertificateTabId, `(() => ({
      hidden: document.getElementById('details')?.classList.contains('hidden') ?? null,
      proceed: document.getElementById('proceed-link')?.textContent.trim() ?? null,
    }))()`);
    assert.equal(dom.hidden, true, 'nothing past the warning shows before Advanced');
    assert.match(dom.proceed ?? '', /^Proceed to .+ \(unsafe\)$/);
  }}],
  ['I open Advanced and continue to the local address', {divergence: 'V8', async run() {
    const clicked = await tabDom(this, this.localTabId, `(() => {
      const advanced = document.getElementById('details-button');
      if (!advanced) return 'no-advanced';
      advanced.click();
      const proceed = document.getElementById('proceed-link');
      if (!proceed || document.getElementById('details').classList.contains('hidden')) return 'no-panel';
      if (!/^Proceed to nas\\.home\\.arpa(:\\d+)? \\(unsafe\\)$/.test(proceed.textContent.trim())) return proceed.textContent;
      proceed.click();
      return 'clicked';
    })()`);
    assert.equal(clicked, 'clicked');
  }}],
  // V13 (owner, 2026-11-04): Settings is chrome://settings, which shows every
  // explanation in full rather than folding long ones behind More. What
  // shipping's scenario protects stays true: the text is whole and unchanged.
  ['long setting explanations are folded to two lines with a More control', {divergence: 'V13', async run() {
    const explanations = await this.call('settingsExplanations');
    const long = explanations.find(e => e.text.length > 80);
    assert.ok(long, 'a long setting explanation');
    assert.ok(explanations.every(e => e.whole), 'every explanation shows in full');
    this.foldedHint = long;
  }}],
  ['I open the first folded explanation', {divergence: 'V13', async run() {
    // Nothing is folded, so there is nothing to open.
    assert.ok(this.foldedHint, 'the long explanation was found');
  }}],
  ['it shows its full text, unchanged', {divergence: 'V13', async run() {
    const same = (await this.call('settingsExplanations')).find(e => e.text === this.foldedHint.text);
    assert.ok(same?.whole, 'the explanation shows its full text, unchanged');
  }}],
  // V14 (owner, 2026-11-04): chrome://settings's menu marks the page you are
  // on, not the section scrolled to. Scrolling to the end still works, and
  // choosing Help in the menu marks Help and shows it.
  ['I scroll the settings sheet to its end', {divergence: 'V14', async run() {
    assert.equal(await this.call('settingsScrollToEnd'), true);
  }}],
  ['the settings section marker is on Help', {divergence: 'V14', async run() {
    assert.equal(await this.call('settingsChooseMenuItem', 'about-menu'), true, 'Settings has a Help item');
    const marked = await this.call('settingsMenuMarked');
    assert.equal(marked?.item, 'about-menu', 'the menu marks Help');
    assert.equal(marked?.path, '/help', 'Settings shows Help');
  }}],
  // Queue 3 restores shipping v1.46.0 grouped pins. The former V16
  // replacements are retired; both original shipping steps execute unchanged.
  // V17 (owner, 2026-11-04): Close Tabs Below records each closed tab, as
  // Chromium does, so undo brings them back one at a time. One reopen brings
  // one of them back; a second brings back the other.
  ['the tabs on {string} and {string} are open again', {divergence: 'V17', async run(a, b) {
    const open = state => [a, b].filter(name => state.tabs.some(t => new RegExp(`/${name}\\b`).test(t.url ?? '')));
    const first = await this.waitForState(state => open(state).length === 1);
    assert.equal(open(first).length, 1, 'one reopen brings back one closed tab');
    await this.call('reopenClosed');
    await this.waitForState(state => open(state).length === 2);
  }}],
  // V24 (owner, 2026-11-13): Billboard is the one Start Page layout and the
  // others' content comes back as optional widgets. A layout a scenario names
  // is its widget set (lib/start-widgets.mjs). Same promise: the page shows
  // what that layout showed, one root, the choice saved and its switches set.
  ['the start page renders the {string} layout', {divergence: 'V24', async run(layout) {
    const want = LAYOUT_WIDGETS[layout];
    assert.ok(want, `known layout ${layout}`);
    const dom = await this.waitFor(() => this.call('readStartWidgets'),
      d => d?.root === 'billboard' && Object.entries(want).every(([k, v]) => d.widgets?.[k] === v && d.switches?.[k] === v),
      `Billboard with the ${layout} widgets`, 8000);
    assert.deepEqual(dom.visibleRoots, ['Billboard'], 'Billboard is the one layout drawn');
    assert.equal(dom.shown.favorites, want.favorites, 'the Favorites widget shows exactly when it is on');
    assert.equal(dom.tileLimit, want.shortcuts ? 12 : 6, 'More shortcuts gives Billboard twelve tiles');
  }}],
  // V24: Shelf's grid of favorites is the Favorites widget, which lists every
  // seeded favorite (two rows of Shelf's columns) inside its card.
  ['Shelf shows {int} columns with full rows of tiles and cards', {divergence: 'V24', async run(columns) {
    const count = Math.min(columns * 2, FAVORITES_WIDGET_LIMIT);
    const dom = await this.waitFor(() => this.call('readStartWidgets'),
      d => d?.shown.favorites && d.favoriteRows.length === count, `the Favorites widget with ${count} favorites`, 8000);
    const card = dom.cards.favorites;
    for (const row of dom.favoriteRows)
      assert.ok(row.left >= card.left && row.right <= card.right && row.top >= card.top && row.bottom <= card.bottom,
        `favorite ${JSON.stringify(row)} inside its card ${JSON.stringify(card)}`);
    assert.equal(dom.tileLimit, 12, 'Shelf\'s larger grid is More shortcuts');
  }}],
  // V26 (owner, 2026-11-13): no Blocked this week widget. Tally's two
  // columns were Favorites and the week's chart; the week's count is now
  // Billboard's line under the clock. At 1440x840 the Favorites card shows
  // whole in its column beside the clock and the line shows, apart. (Tally's
  // narrow "data above the list" runs as shipping wrote it, the line being
  // the data: adapters/pages.mjs readTallyGeometry.)
  ['Tally shows two equal, top-aligned columns centered at 1440x840', {divergence: 'V26', async run() {
    this.tallyOriginalBounds = await this.call('windowContentBounds');
    await this.call('setWindowContentSize', 1440, 840);
    const tally = await this.waitFor(() => this.call('readTallyGeometry'),
      v => v?.viewportWidth === 1440 && v.left && v.right, 'Favorites and the week\'s line at 1440x840', 8000);
    const {left: favorites, right: line} = tally;
    assert.ok(favorites.left >= 0 && favorites.right <= 1440, `the Favorites card inside the window: ${JSON.stringify(favorites)}`);
    const apart = favorites.right <= line.left || line.right <= favorites.left || favorites.bottom <= line.top || line.bottom <= favorites.top;
    assert.ok(apart, `the card and the line do not overlap: ${JSON.stringify(tally)}`);
  }}],
  // V26 (owner, 2026-11-13): Customize's choices that stand for shipping's
  // four layouts are three: the Favorites and other-devices tiles and the
  // Shortcuts choice (V24 made the layouts widgets; V26 took Blocked this
  // week away). Everything else these two steps check is
  // shipping's, unchanged: the Mahjong link is the footer's own (no frame),
  // opens Mahjong in a new managed tab, private from a private page, and the
  // Start Page keeps its layout.
  ['I launch Mahjong from the start-page footer', {divergence: 'V26', async run() {
    const before = await this.waitFor(() => this.state(),
      state => state.tabs.find(tab => tab.id === state.activeTabId)?.loadedUrl?.startsWith('blanc://newtab/'),
      'loaded start page before launching Mahjong', 8000);
    const source = before.tabs.find(tab => tab.id === before.activeTabId);
    const footer = await this.waitFor(() => this.call('readMahjongFooterLink'),
      value => value?.switcherCount === 3 && value.frameCount === 0, 'three Customize choices and a separate Mahjong footer link', 8000);
    assert.equal(footer.href, source.private ? 'blanc://mahjong/?private=1' : 'blanc://mahjong/');
    assert.equal(footer.target, '_blank');
    this.mahjongSource = {id: source.id, layout: footer.layout, private: source.private, count: before.tabs.length};
    assert.equal(await this.call('clickMahjongFooterLink'), true);
    await this.waitForState(state => {
      const active = state.tabs.find(tab => tab.id === state.activeTabId);
      return state.tabs.length === before.tabs.length + 1 && active?.loadedUrl?.startsWith('blanc://mahjong/');
    });
  }}],
  ['each of the four layout footers launches Mahjong in a new tab', {divergence: 'V26', async run() {
    for (const layout of ['ledger', 'billboard', 'shelf', 'tally']) {
      assert.equal(await this.call('setNewtabLayout', layout), layout);
      await this.call('newTab');
      await this.waitForState(state => state.tabs.find(tab => tab.id === state.activeTabId)?.loadedUrl?.startsWith('blanc://newtab'));
      const before = await this.state();
      const sourceId = before.activeTabId;
      const footer = await this.waitFor(() => this.call('readMahjongFooterLink'), value => value?.layout === layout, `${layout} footer`, 8000);
      assert.equal(footer.switcherCount, 3);
      assert.equal(footer.frameCount, 0);
      assert.equal(await this.call('clickMahjongFooterLink'), true);
      const after = await this.waitForState(state => state.tabs.length === before.tabs.length + 1 &&
        state.tabs.find(tab => tab.id === state.activeTabId)?.loadedUrl?.startsWith('blanc://mahjong/'));
      assert.ok(after.tabs.find(tab => tab.id === sourceId)?.loadedUrl?.startsWith('blanc://newtab/'));
      assert.equal(await this.call('newtabLayout'), layout);
    }
  }}],
  // V26: the Start Page has no Blocked this week card, so the typography
  // audit has ten samples, not shipping's twelve (no .tally-count or
  // .tally-caption, the chart's count and caption). Keep the historical
  // scenario name. Allo now covers the headings and every count as well.
  ['the start page uses Instrument Sans for the Billboard clock and invitation headings', {divergence: 'V26', async run() {
    const usage = await this.waitFor(() => this.call('readStartPageFontUsage'),
      value => value?.page?.samples?.length === 10, 'the new-tab document to expose its computed fonts', 10000);
    assert.equal(usage.page.textFaceLoaded, true);
    assert.deepEqual(usage.page.jetbrains, []);
    assert.deepEqual(usage.page.newsreader, []);
    assert.equal(usage.page.headings.length, 9);
    for (const sample of [...usage.page.headings, ...usage.page.samples]) {
      assert.match(sample.family, /^"?Allo"?,/, `${sample.selector} resolved to ${sample.family}`);
    }
  }}],
  // V24: the Favorites widget lists up to eight favorites (Shelf's eight, the
  // most any layout showed), the pinned one first. Pinning on the page itself
  // announces it and keeps focus on the pin, as Shelf did.
  ["{string} leads the Start Page's favorites, pinned", {divergence: 'V24', async run(title) {
    const dom = await this.waitFor(() => this.call('readStartFavorites'),
      v => v?.favorites?.[0]?.title === title && v.favorites[0].pinned, `${title} to lead the Start Page's favorites, pinned`, 8000);
    assert.equal(dom.favorites.length, FAVORITES_WIDGET_LIMIT);
    assert.equal(dom.favorites.filter(f => f.pinned).length, 1);
    assert.equal(dom.favorites[0].pinLabel, `Unpin ${title} from the Start Page`);
    assert.equal(dom.favorites[0].pinShown, true, 'a pinned favorite keeps its pin on show');
    assert.ok(dom.favorites.slice(1).every(f => f.pinLabel === `Pin ${f.title} to the Start Page`));
    const saved = ['Favorite 1', 'Favorite 2', 'Favorite 3', 'Favorite 4', 'Favorite 5', 'Favorite 6', 'Favorite 7', 'Favorite 8'];
    assert.deepEqual(dom.favorites.slice(1).map(f => f.title), saved.filter(t => t !== title).slice(0, FAVORITES_WIDGET_LIMIT - 1));
    this.pinnedFavoriteUrl = dom.favorites[0].url;
    // Right after a pin on the page itself (as Shelf checked): announced, and
    // focus stays on the pin. Later checks (after Customize) keep the words.
    if (dom.status && this.v24PinAnnounced !== title) {
      assert.equal(dom.status, `${title} pinned to the Start Page.`);
      assert.equal(dom.focusedPinOf, dom.favorites[0].url);
      this.v24PinAnnounced = title;
    }
  }}],
  // V24: after the unpin, the Favorites widget's eight are in saved order
  // (Tally, where the scenario ends in shipping, showed five).
  ["the Start Page's favorites are back in their saved order", {divergence: 'V24', async run() {
    const dom = await this.waitFor(() => this.call('readStartFavorites'),
      v => v?.favorites?.length && v.favorites.every(f => !f.pinned), 'the Start Page favorites to unpin', 8000);
    assert.deepEqual(await this.call('startPagePins'), []);
    assert.deepEqual(dom.favorites.map(f => f.title),
      ['Favorite 1', 'Favorite 2', 'Favorite 3', 'Favorite 4', 'Favorite 5', 'Favorite 6', 'Favorite 7', 'Favorite 8'].slice(0, FAVORITES_WIDGET_LIMIT));
    assert.equal(dom.status, 'Favorite 8 unpinned from the Start Page.');
  }}],
  // V25 (owner, 2026-11-13): Patron leaves the Start Page for now (Settings
  // offers it) and Play Blanc Mahjong takes its pill on the footer's left.
  ["every start-page layout shows the Patron upgrade on the footer's left", {divergence: 'V25', async run() {
    for (const layout of ['ledger', 'billboard', 'shelf', 'tally']) {
      assert.equal(await this.call('setNewtabLayout', layout), layout);
      const frame = await this.waitFor(() => this.call('readStartFrameGeometry'), v => v?.layout === layout, `${layout} frame`, 8000);
      assert.equal(frame.patronVisible, false, `${layout}: no Patron on the Start Page`);
      const dom = await this.call('readStartWidgets');
      // V38: Extras holds Canvas and Mahjong, closed until it is opened.
      assert.ok(dom.extras, `${layout}: Extras shows`);
      assert.equal(dom.extrasInFooterLeft, true, `${layout}: on the footer's left, where Patron was`);
      assert.equal(dom.extrasExpanded, false);
      assert.ok(dom.mahjongLink, `${layout}: Extras offers Mahjong`);
      assert.match(dom.mahjongText, /^Play Blanc Mahjong/);
      assert.ok(dom.extras.top >= dom.footer.top - 1 && dom.extras.bottom <= dom.footer.bottom + 1, `${layout}: inside the footer`);
    }
  }}],
  // V27 (owner, 2026-11-14, the rail hover previews design): with previews
  // on, a rail row carries no native title tooltip, so it and the hover card
  // never show together; the card names the tab instead. Same promise as
  // shipping's F28-17 step: under reduced motion the title stays still, the
  // row's accessible name is the whole title, and hovering shows the whole
  // title (in the card, not a tooltip).
  ['the truncated title remains still with its full accessible name', {divergence: 'V27', async run() {
    const strip = this.frame('strip');
    try {
      const row = await strip.locator(`.vertical-tab-row[data-tab-id="${this.verticalTitleIds.longId}"]`).evaluate((row) => {
        const viewport = row.querySelector('.vertical-tab-title');
        const text = viewport?.querySelector('.vertical-tab-title-text');
        const primary = row.querySelector('.vertical-tab-primary');
        const transform = text ? getComputedStyle(text).transform : 'none';
        return {
          reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
          scrolling: viewport?.classList.contains('scrolling') ?? false,
          x: transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41,
          title: primary?.getAttribute('title'),
          ariaLabel: primary?.getAttribute('aria-label') ?? '',
          visibleText: text?.textContent ?? '',
        };
      });
      assert.equal(row.reducedMotion, true);
      assert.equal(row.scrolling, false);
      assert.equal(row.x, 0);
      assert.ok(row.visibleText.length > 0);
      assert.ok(row.ariaLabel.includes(row.visibleText), 'the row is named by its whole title');
      assert.equal(row.title, null, 'no native tooltip while hover previews are on');
      const shown = await this.waitFor(() => this.hostEval(
        `[...document.querySelectorAll('.rail-card-title')].filter(n => n.offsetParent).map(n => n.textContent)`),
      (titles) => titles?.includes(row.visibleText), 'the hover card to show the whole title', 3000);
      assert.ok(shown.includes(row.visibleText));
    } finally {
      await strip.emulateMedia({ reducedMotion: 'no-preference' });
    }
  }}],
  ['I close the Patron upgrade', {divergence: 'V25', async run() {
    const frame = await this.call('readStartFrameGeometry');
    assert.equal(frame.patronVisible, false, 'there is no Patron pill to close on the Start Page');
  }}],
  // V30 (owner, 2026-11-18): Favorites is #1614's page in a tab of its own,
  // with the F63 manager, ahead of the fork's v1.49.1 scenario pin. These
  // steps say what #1614's rewrite of the same scenarios says (the Favorites
  // page opens in a tab, a favorite opens in that tab, the sheet scenarios
  // use History); every other step stays shipping's v1.49.1.
  ['the favorites page is open in the utility sheet', {divergence: 'V30', async run() {
    await this.call('openFavoritesSheet');
    await this.waitFor(() => this.call('favoritesPageReady'), Boolean, 'the Favorites tab to load', 10000);
    this.tabStateBefore = await this.call('state');
  }}],
  ['I follow its {string} navigation link', {divergence: 'V30', async run(label) {
    assert.strictEqual(label, 'Favorites', 'the ledger has exactly one nav link');
    this.tabStateBefore = await this.call('state');
    await this.call('followNewtabFavoritesLink');
    await this.waitForState((s) => activeUrl(s).startsWith('blanc://bookmarks/'), {timeout: 10000});
  }}],
  ['the {word} page opens in the utility sheet under the blanc scheme', {divergence: 'V30', async run(name) {
    if (name === 'favorites') {
      const now = await this.call('state');
      assert.ok(activeUrl(now).startsWith('blanc://bookmarks/'), `active tab is on ${activeUrl(now)}`);
      const surface = await this.call('utilitySurface');
      assert.strictEqual(surface?.kind === 'sheet' && surface.visible, false, 'Favorites never opens the utility sheet');
      return;
    }
    const surface = await this.waitFor(() => this.call('utilitySurface'), (s) => s?.visible && s.ready, `${name} sheet`, 5000);
    assert.ok(surface.url.startsWith(`blanc://${name}/`), `the sheet should show blanc://${name}/: ${surface.url}`);
  }}],
  ['I activate that favorite', {divergence: 'V30', async run() {
    await this.call('clickFirstSheetLink');
    await this.waitForState((s) => !activeUrl(s).startsWith('blanc://bookmarks/'), {timeout: 10000});
    this.favoriteOpenedInPlace = true;
  }}],
  ['exactly one new tab opens on {string}', {divergence: 'V30', async run(host) {
    // Every other use (Become a Patron) keeps shipping's v1.49.1 step.
    if (!this.favoriteOpenedInPlace) {
      const now = await this.call('state');
      assert.strictEqual(now.tabs.length, this.tabStateBefore.tabs.length + 1);
      assert.ok(now.tabs.some((t) => t.url.includes(host)),
        `a tab should be on ${host}: ${JSON.stringify(now.tabs.map((t) => t.url))}`);
      return;
    }
    // #1614: "the Favorites tab now shows" the favorite; no new tab.
    const now = await this.waitForState((s) => activeUrl(s).includes(host), {timeout: 10000});
    assert.strictEqual(now.tabs.length, this.tabStateBefore.tabs.length, 'no new tab');
    assert.strictEqual(now.activeTabId, this.tabStateBefore.activeTabId, 'the same tab');
  }}],
  ['the utility sheet contents are destroyed', {divergence: 'V30', async run() {
    // #1614 runs this scenario over History, the sheet Favorites left.
    await historySheetShown(this);
    this.destroyedUtilitySheetContentsId = await this.call('utilitySheetContentsId');
    assert.ok(this.destroyedUtilitySheetContentsId, 'the open utility sheet should have webContents');
    assert.strictEqual(await this.call('destroyUtilitySheetContents'), true);
    // The Favorites tab stays under it; only the sheet goes.
    await this.waitFor(() => this.call('utilitySurface'), (s) => !(s?.kind === 'sheet' && s.visible), 'destroyed sheet to be dismissed', 5000);
  }}],
  ['the utility sheet uses the Sunrise palette', {divergence: 'V30', async run() {
    await historySheetShown(this);
    const palette = await this.waitFor(() => this.call('utilitySheetPalette'), Boolean, 'sheet palette', 5000);
    // Blanc 2 History uses reversed ink on the active tab. Check both colors.
    // They are the default theme's light ink, canvas, accent and surface
    // (tokens/tokens.json, shared with Blancmail since 2026-12-26).
    assert.deepStrictEqual(palette, {
      text: 'rgb(35, 28, 17)', canvas: 'rgb(252, 252, 251)',
      currentNav: 'rgb(255, 255, 255)', currentNavBackground: 'rgb(35, 28, 17)',
      card: 'rgb(255, 255, 255)', radius: '24px', titleSize: '28px', titleWeight: '800',
    });
  }}],
  ['I pin {string} from the Favorites page', {divergence: 'V30', async run(title) {
    await this.waitFor(() => this.call('readFavoritesSheetPins'),
      (rows) => rows?.some((row) => row.title === title && !row.pinned), `${title} to show unpinned on the Favorites page`, 5000);
    assert.equal(await this.call('toggleFavoritesSheetPin', title), true);
  }}],
  ['the Favorites page marks {string} as pinned to the Start Page', {divergence: 'V30', async run(title) {
    const rows = await this.waitFor(() => this.call('readFavoritesSheetPins'),
      (value) => value?.some((row) => row.title === title && row.pinned), `the Favorites page to mark ${title} as pinned`, 5000);
    const row = rows.find((candidate) => candidate.title === title);
    assert.equal(row.mark, 'Pinned to the Start Page');
    assert.equal(row.focused, true, 'the keyboard stays on the row whose pin changed');
    assert.ok(rows.filter((candidate) => candidate.title !== title).every((candidate) => !candidate.pinned && candidate.mark === null));
  }}],
  ['/^I import Favorites from that browser profile(?: again)?$/', {divergence: 'V30', async run() {
    // #1614's one import dialog closes after each import; importing again
    // opens it again, as shipping's step does since #1590.
    const before = (await this.call('bookmarkRecords')).length;
    if (!(await this.call('readBrowserImportDom'))?.dialogOpen) {
      assert.equal(await this.call('clickBrowserFind'), true);
      await this.waitFor(() => this.call('readBrowserImportDom'), (dom) => dom?.buttonHidden === false, 'the import dialog to offer the profile', 10000);
    }
    assert.equal(await this.call('clickBrowserImport'), true);
    const pattern = before ? /already saved/ : /Imported 3 favorites/;
    await this.waitFor(async () => ({dom: await this.call('readBrowserImportDom'), records: await this.call('bookmarkRecords')}),
      (value) => value.records.length === (before || 3) && pattern.test(value.dom?.status ?? ''), 'browser Favorites import to settle', 15000);
  }}],
  ['browser chrome remains on its trusted local document', {divergence: 'V32', async run() {
    // Chromium refuses a chrome frame's website load itself and leaves its
    // blank refusal page; shipping keeps the document. Either way no web
    // content loads, which is F16-3's point.
    const frame = await this.call('chromeFrameContent');
    assert.ok(frame.kind === 'own' || frame.kind === 'refused', `the strip holds neither Blanc's page nor Chromium's refusal page: ${JSON.stringify(frame)}`);
    if (frame.kind === 'refused') assert.equal(frame.text, '', 'the refusal page shows no content');
  }}],
  // The inactive rail row gives its trailing space to badges until hover.
  // Enter the row first, then use the real close button and hit testing.
  ['I use the row close action on another tab', {divergence: 'V35', async run() {
    this.pointerClosed = this.pointerTabs.find(id => id !== this.pointerActivated);
    const row = `.vertical-tab-row[data-tab-id="${this.pointerClosed}"]`;
    await this.railPage.locator(row + ' .vertical-tab-primary').hover();
    await this.railPage.waitForFunction(selector => {
      const close = document.querySelector(selector + ' .vertical-tab-close');
      return close && getComputedStyle(close).opacity === '1';
    }, row);
    await this.railPage.locator(row + ' .vertical-tab-close').click();
  }}],
  // V35 (owner, 2026-12-10, #1915 direction A; fork only): the rail's
  // standalone Pinned section is a grid of site tiles, and a tile shows no
  // title (it names its tab in a tooltip and to screen readers). Shipping's
  // F28-18 step measures the rail's first title, which is now a tile's hidden
  // one. Same promise: every title takes the chosen size, the first title
  // drawn in a row isn't clipped, and Blanc 2 group headers are 1px smaller.
  ['vertical tab titles use {float} pixel text without clipping', {divergence: 'V35', async run(size) {
    // The default Allo row is 13.5px. Large and Extra large keep their sizes.
    if (size === 12.5) size = 13.5;
    const strip = this.frame('strip');
    assert.equal(await strip.evaluate(() => document.getElementById('pillDots').getClientRects().length), 0,
      'the rail replaces the closed tab indicators');
    const rowTitles = `#verticalTabsRail .vertical-tab-title:not([data-tiles] > .vertical-tab-row .vertical-tab-title)`;
    try {
      await strip.waitForFunction(([expected, selector]) => {
        const titles = [...document.querySelectorAll('.vertical-tab-title')];
        return document.querySelector(selector) && titles.length > 0
          && titles.every((title) => parseFloat(getComputedStyle(title).fontSize) === expected);
      }, [size, rowTitles]);
    } catch (error) {
      error.message += JSON.stringify(await strip.evaluate(() => ({
        size: document.getElementById('verticalTabsRail')?.dataset.textSize,
        titles: [...document.querySelectorAll('.vertical-tab-title')].map((el) => getComputedStyle(el).fontSize),
      })));
      throw error;
    }
    const metrics = await strip.locator(rowTitles).first().evaluate((title) => {
      const row = title.closest('.vertical-tab-primary').getBoundingClientRect();
      const rect = title.getBoundingClientRect();
      const style = getComputedStyle(title);
      return {top: rect.top - row.top, bottom: row.bottom - rect.bottom, height: rect.height,
        lineHeight: parseFloat(style.lineHeight), font: style.fontFamily,
        border: getComputedStyle(title.closest('.vertical-tab-row')).borderTopWidth};
    });
    assert.match(metrics.font, /^"?Allo"?/);
    assert.equal(metrics.border, '0px');
    const tile = await strip.locator('#verticalTabsRail [data-tiles] > .vertical-tab-row').first().evaluate((pin) => {
      const style = getComputedStyle(pin);
      const icon = getComputedStyle(pin.querySelector('.vertical-tab-favicon'));
      return [style.height, style.borderRadius, icon.width, icon.height];
    });
    assert.deepEqual(tile, ['48px', '14px', '23px', '23px']);
    assert.ok(metrics.top >= 0 && metrics.bottom >= 0 && metrics.height >= metrics.lineHeight - 1, JSON.stringify(metrics));
    // One pass, as shipping reads them: the rail re-renders on each tab update.
    const headerSizes = await strip.evaluate(() => [...document.querySelectorAll('.vertical-tabs-group-header')]
      .map((el) => parseFloat(getComputedStyle(el).fontSize)));
    assert.ok(headerSizes.length > 0, 'the rail shows group headers');
    for (const fontSize of headerSizes) assert.equal(fontSize, size - 1);
  }}],
  ['the island shows {int} direct tab dots', {divergence: 'V41', async run(count) {
    const away = await groupedPinsAway(this);
    const dots = await this.call('islandDotsState');
    assert.strictEqual(dots.directCount, count - away, JSON.stringify(dots));
  }}],
  ['the island shows {int} more tabs', {divergence: 'V41', async run(count) {
    const more = count + await groupedPinsAway(this);
    const dots = await this.call('islandDotsState');
    assert.strictEqual(dots.overflowText, `+${more}`, JSON.stringify(dots));
    assert.match(dots.overflowLabel, new RegExp(`^${more} more tabs? — open the list$`));
  }}],
  ['the island shows the pinned tab in group {string} first, once', {divergence: 'V41', async run(name) {
    const id = this.shippingContext.groupPinnedTabId?.[name];
    assert.ok(id, `group ${name} should have a pinned tab`);
    const away = await groupedPinsAway(this);
    const dots = await this.call('islandDotsState');
    assert.ok(!dots.pinIds.includes(id), `a grouped pin is no tile: ${JSON.stringify(dots)}`);
    if (away) return assert.ok(!dots.directIds.includes(id), `it stays with its group, behind +N: ${JSON.stringify(dots)}`);
    assert.strictEqual(dots.directIds[0], id, JSON.stringify(dots));
    assert.strictEqual(dots.directIds.filter((tabId) => tabId === id).length, 1, JSON.stringify(dots));
  }}],
  // V42 (Blanc 2, 2026-12-26): Glance's Change picker opens at the card's
  // Change button, above or below it, instead of at the window's right edge.
  ['I choose Change and select the replacement tab', {divergence: 'V42', async run() {
    await this.frame('glanceCardFrame').locator('#glanceChange').click();
    await this.waitFor(() => this.call('overlayMode'), (mode) => mode === 'glance', 'change picker');
    const page = this.frame('overlay');
    await page.locator('#glancePicker:not([hidden])').waitFor();
    assert.equal(await page.locator('body').getAttribute('data-glance-purpose'), 'change');
    const {height} = await this.call('windowContentBounds');
    await this.waitFor(() => this.hostEval(`(() => {
      const box = (frame, id) => { const f = document.getElementById(frame), at = f.getBoundingClientRect();
        const r = f.contentDocument.getElementById(id).getBoundingClientRect();
        return {left: at.left + r.left, right: at.left + r.right, top: at.top + r.top, bottom: at.top + r.bottom}; };
      return {button: box('glanceCardFrame', 'glanceChange'), picker: box('overlay', 'glancePicker'), width: innerWidth, height: innerHeight};
    })()`), ({button, picker, width, height: view}) => {
      const gap = picker.top >= button.bottom ? picker.top - button.bottom : button.top - picker.bottom;
      const center = (button.left + button.right) / 2;
      return Math.abs(gap - 10) <= 1 && picker.left <= center && center <= picker.right &&
        picker.left >= 11 && picker.right <= width - 11 && picker.right - picker.left <= 433 &&
        picker.top >= 0 && picker.bottom <= Math.min(view, height);
    }, 'the change picker by its button, inside the window', 3000);
    await page.fill('#glancePickerInput', 'replacement');
    await page.locator('.glance-picker-option').first().waitFor();
    assert.equal(await page.locator('.glance-picker-option').count(), 1);
    await page.press('#glancePickerInput', 'Enter');
    await this.waitForState((state) => state.glanceTabId === this.glanceReplacementId);
  }}],
  // V42: the group menu holds Move Group to Space from the start and shows it
  // once a Space exists. Ask for the Spaces list as the menu does, so its
  // answer is in before looking.
  ['the group menu has no {string}', {divergence: 'V42', async run(label) {
    await this.groupMenuPage.evaluate(() => window.browserAPI.listWorkspaces().then(() => true));
    const shown = await this.groupMenuPage.locator('#groupMenu .group-menu-action', {hasText: label})
      .all((actions) => actions.filter((action) => action.checkVisibility()).length);
    assert.equal(shown, 0);
  }}],
  // V43 (2026-12-31, patch 0176): the automatic first profile shows as Default
  // profile, not Personal. The saved rule still points at the same profile.
  ['the rule is saved for the routed site pointing at Personal', {divergence: 'V43', async run() {
    const routes = await this.waitFor(() => this.native('linkRoutes'),
      (stored) => stored.length === 1 && stored[0].destination.profileId === 'default', 'saved rule');
    assert.deepEqual(routes[0].match, {kind: 'domain', value: 'insecure.test'});
    assert.deepEqual({...routes[0].destination}, {profileId: 'default', spaceId: null, private: false});
    const [row] = (await this.call('settingsLinkRoutes', 'state')).rows;
    assert.equal(row.label, 'Links to insecure.test open in Default profile');
  }}],
  // V44 (2027-01-01): the tab menu groups a tab from Move to Group, as Electron
  // Blanc's does, instead of New Group… and Ungroup Tab in the menu itself.
  ['pin, mute, duplicate, and group-membership actions remain available through the Island or native menus', {divergence: 'V44', async run() {
    const labels = await this.call('nativeMenuLabels');
    for (const either of [['Duplicate Tab'], ['Pin Tab', 'Unpin Tab'], ['Mute Tab', 'Unmute Tab'], ['Move to Group']])
      assert.ok(either.some((label) => labels.includes(label)), `${either.join(' or ')} in ${JSON.stringify(labels)}`);
    const menu = this.frame('overlay').locator('body > .prototype-tab-menu');
    await menu.locator('button[data-action="group"]:enabled').click();
    await menu.locator('button[data-action="group-new"]:enabled').waitFor();
    assert.equal(await menu.locator('button[data-action="group-new"]').textContent(), 'New Group…');
  }}],
]);
