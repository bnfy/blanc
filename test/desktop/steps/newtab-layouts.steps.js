'use strict';

const assert = require('node:assert/strict');
const { Given, When, Then } = require('@cucumber/cucumber');
const { waitForValue } = require('../support/poll');

const MAHJONG_TILE_COUNTS = Object.freeze({
  turtle: 144, arch: 96, peaks: 72, pyramid: 108, fortress: 96, butterfly: 94, bridge: 100, cross: 86,
});

async function openNewTab(world) {
  await world.call('newTab');
  await world.waitForState((state) => {
    const active = state.tabs.find((tab) => tab.id === state.activeTabId);
    return active?.loadedUrl?.startsWith('blanc://newtab');
  });
}

// V24: Billboard is the one Start Page layout. An old layout's name stands
// for the widgets it turns into (start-widgets.js migrateFromLayout), so a
// scenario can still draw what that layout showed.
const LAYOUT_WIDGETS = Object.freeze({
  ledger: { favorites: true, devices: true, shortcutCount: 6 },
  billboard: { favorites: false, devices: false, shortcutCount: 6 },
  shelf: { favorites: true, devices: false, shortcutCount: 12 },
  tally: { favorites: true, devices: false, shortcutCount: 6 },
});
const FAVORITES_WIDGET_LIMIT = 8;

async function useStartSetup(world, layout) {
  assert.equal(await world.call('setNewtabWidgetsLike', layout), layout);
  const want = LAYOUT_WIDGETS[layout];
  // An open Start Page follows the status push; a new one reads it on load.
  await waitForValue(
    () => world.call('readStartWidgets'),
    (dom) => !dom || (dom.widgets?.favorites === want.favorites && dom.widgets?.devices === want.devices &&
      dom.widgets?.shortcutCount === want.shortcutCount),
    `the Start Page to show the ${layout} widgets`,
  );
}

Given('a profile whose start page layout is {string}', async function (layout) {
  assert.equal(await this.call('setNewtabLayout', layout), layout);
  await useStartSetup(this, layout);
});

// What the load path does once for a profile that never stored its widgets
// (settings.js); the rule itself is unit-tested in start-widgets.test.js.
Given('a profile that last used the {string} start page layout', async function (layout) {
  assert.equal(await this.call('setNewtabLayout', layout), layout);
  await useStartSetup(this, layout);
});

Given('local history contains repeated visits for the Billboard', async function () {
  const sites = await this.call('seedBillboardHistory');
  assert.deepEqual(sites.slice(0, 2).map((site) => site.key), [
    'youtube.com',
    'cnet.com',
  ]);
  assert.equal(sites.length, 6);
  this.billboardHistoryCount = await this.call('historyCount');
});

Given('eight favorites fill the Start Page', async function () {
  for (let index = 0; index < 8; index += 1) {
    await this.call(
      'seedFavorite',
      `https://favorite-${index}.example/`,
      `Favorite ${index + 1}`,
    );
  }
});

Given('local history contains sixty ranked sites for the Billboard', async function () {
  this.billboardInitiallyHidden = await this.call('seedBillboardOverflowHistory');
  assert.equal(this.billboardInitiallyHidden.length, 48);
});

Given('the first forty-eight Billboard sites are hidden locally', async function () {
  assert.equal(await this.call('setBillboardHidden', this.billboardInitiallyHidden), true);
});

// "I open a new tab" itself is defined in runnable.steps.js; this Given
// additionally waits for the page to finish loading.
Given('a new tab is open', async function () {
  await openNewTab(this);
});

Then('the start page shows Billboard with the {string} widgets', async function (layout) {
  const want = LAYOUT_WIDGETS[layout];
  assert.ok(want, `known layout ${layout}`);
  const dom = await waitForValue(
    () => this.call('readStartWidgets'),
    (value) => value?.root === 'billboard' &&
      value.switches.favorites === want.favorites && value.switches.devices === want.devices,
    `Billboard with the ${layout} widgets`,
  );
  assert.deepEqual(dom.visibleRoots, ['Billboard'], 'Billboard is the one layout drawn');
  assert.equal(dom.shown.favorites, want.favorites, 'the Favorites card shows exactly when it is on');
  assert.equal(dom.tileLimit, want.shortcutCount);
  assert.equal(dom.stepperValue, String(want.shortcutCount));
  assert.equal(await this.call('newtabLayout'), layout, 'the synced layout itself is left as it was');
});

When('I turn on the {string} widget in Customize', async function (name) {
  assert.equal(await this.call('clickStartWidgetSwitch', name), true);
});

Then('the start page shows the {string} widget', async function (name) {
  await waitForValue(
    () => this.call('readStartWidgets'),
    (value) => value?.switches?.[name] === true && value.widgets?.[name] === true &&
      (name !== 'favorites' || value.shown.favorites === true),
    `the ${name} widget on`,
  );
});

Then('the saved widgets have {string} on', async function (name) {
  await waitForValue(() => this.call('newtabWidgets'), (value) => value?.[name] === true, `${name} saved on`);
});

When('I go back to the first Start Page', async function () {
  const state = await this.state();
  const first = state.tabs.find((tab) => tab.loadedUrl?.startsWith('blanc://newtab') && tab.id !== state.activeTabId);
  assert.ok(first, 'a second Start Page tab');
  await this.call('activateTab', first.id);
  await this.waitForState((next) => next.activeTabId === first.id);
});

When('I press More shortcuts {int} times', async function (times) {
  assert.equal(await this.call('clickShortcutStep', 'more', times), true);
});

Then('the shortcut count is {int}, saved, with focus on More shortcuts', async function (count) {
  const dom = await waitForValue(
    () => this.call('readStartWidgets'),
    (value) => value?.stepperValue === String(count) && value.tileLimit === count,
    `the stepper at ${count}`,
  );
  assert.equal(dom.focusedId, 'shortcutMore', 'focus stays on More shortcuts at its end');
  await waitForValue(() => this.call('newtabWidgets'), (value) => value?.shortcutCount === count, `${count} saved`);
});

Then('Customize says {string}', async function (text) {
  await waitForValue(() => this.call('readStartWidgets'), (value) => value?.hint === text, `Customize to say ${text}`);
});

When('I press {string} on the {string} card\'s grip', async function (key, card) {
  assert.equal(await this.call('focusStartCardGrip', card), true, `the ${card} grip takes focus`);
  assert.equal(await this.call('pressStartPageKey', key), true);
});

Then('the {string} card is on the {string} at position {int}, announced and saved', async function (card, side, position) {
  const dom = await waitForValue(
    () => this.call('readStartWidgets'),
    // Positions count the cards that show, as the announcement does (Sent
    // keeps its slot while it has nothing waiting).
    (value) => value?.place?.[side]?.filter((name) => value.shown[name] || name === card)[position - 1] === card &&
      value.moveStatus.length > 0,
    `${card} on the ${side} at ${position}`,
  );
  assert.match(dom.moveStatus, new RegExp(`is now on the ${side}, position ${position}\\.$`));
  await waitForValue(() => this.call('newtabWidgets'), (value) => value?.place?.[side]?.includes(card),
    `${card} saved on the ${side}`);
});

const overlaps = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

Then('no shortcut tile, group chip or card overlaps another or the footer from 1000 to 1440 wide', async function () {
  const original = await this.call('windowContentBounds');
  try {
    // 1300 and 1360: where the columns' inset is widest against the tiles.
    for (const width of [1000, 1200, 1300, 1360, 1440]) {
      await this.call('setWindowContentSize', width, 840);
      const dom = await waitForValue(
        () => this.call('readStartWidgets'),
        (value) => value?.footer && value.tiles.length > 0 && value.shown.favorites,
        `the Start Page at ${width}x840`,
      );
      const cards = Object.entries(dom.cards).filter(([, rect]) => rect);
      for (const tile of [...dom.tiles, ...dom.chips]) {
        for (const [name, rect] of cards) assert.ok(!overlaps(tile, rect), `${width}px: ${JSON.stringify(tile)} is under ${name}`);
        assert.ok(!overlaps(tile, dom.footer), `${width}px: a tile or chip is under the footer`);
      }
      for (const [name, rect] of cards) assert.ok(!overlaps(rect, dom.footer), `${width}px: ${name} is under the footer`);
    }
  } finally {
    await this.call('setWindowContentSize', original.width, original.height);
  }
});

Then('the line under the clock gives the week\'s blocked count alone', async function () {
  const dom = await waitForValue(() => this.call('readStartWidgets'), (value) => value?.blockedLine, 'the line under the clock');
  assert.match(dom.blockedLine, /^[\d,.  ]+ ads? blocked this week$/);
});

Then('the Billboard lists {string} before {string}', async function (first, second) {
  const dom = await waitForValue(
    () => this.call('readBillboardSites'),
    (value) => value?.sites?.length >= 2,
    'Billboard frequent sites to render',
  );
  assert.ok(dom.sites.findIndex((site) => site.key === first) >= 0);
  assert.ok(dom.sites.findIndex((site) => site.key === second) >= 0);
  assert.ok(
    dom.sites.findIndex((site) => site.key === first) <
      dom.sites.findIndex((site) => site.key === second),
  );
  assert.equal(dom.sites[0].dismissLabel, `Hide ${dom.sites[0].title} from Billboard`);
});

Then('the Billboard uses short site names, full-title tooltips and cached site icons', async function () {
  const dom = await waitForValue(
    () => this.call('readBillboardSites'),
    (value) => value?.sites?.length === 6 && value.sites.every((site) => site.hasIcon),
    'Billboard cached site icons to render',
  );
  assert.equal(dom.sites[0].label, 'YouTube');
  assert.equal(dom.sites[0].title, 'YouTube – videos worth watching');
  assert.equal(dom.sites[0].ariaLabel, 'Open YouTube – videos worth watching');
  assert.equal(dom.sites[1].label, 'CNET');
  assert.equal(dom.sites[1].title, 'CNET – technology news and reviews');
});

When('I hide {string} from the Billboard', async function (key) {
  assert.equal(await this.call('hideBillboardSite', key), true);
});

Then('{string} is absent from the Billboard', async function (key) {
  await waitForValue(
    () => this.call('readBillboardSites'),
    (value) => value?.sites?.every((site) => site.key !== key),
    `${key} to disappear from Billboard`,
  );
});

Then('the Billboard dismissal stays in local page storage without deleting history', async function () {
  const dom = await this.call('readBillboardSites');
  assert.deepEqual(dom.hidden, ['youtube.com']);
  assert.equal(await this.call('historyCount'), this.billboardHistoryCount);
});

When('I pin {string} to the Billboard', async function (key) {
  const dom = await waitForValue(
    () => this.call('readBillboardSites'),
    (value) => value?.sites?.some((site) => site.key === key && !site.pinned),
    `${key} to show unpinned on the Billboard`,
  );
  // What the tile opens and is called before pinning: the page to keep.
  const tile = dom.sites.find((site) => site.key === key);
  this.billboardPinnedPage = { url: tile.href, title: tile.title };
  assert.equal(await this.call('toggleBillboardPin', key), true);
});

When('I unpin {string} from the Billboard', async function (key) {
  await waitForValue(
    () => this.call('readBillboardSites'),
    (value) => value?.sites?.some((site) => site.key === key && site.pinned),
    `${key} to show pinned on the Billboard`,
  );
  assert.equal(await this.call('toggleBillboardPin', key), true);
});

Then('the Billboard lists {string} first, pinned', async function (key) {
  const dom = await waitForValue(
    () => this.call('readBillboardSites'),
    (value) => value?.sites?.[0]?.key === key && value.sites[0].pinned,
    `${key} to lead the Billboard, pinned`,
  );
  assert.equal(dom.sites.filter((site) => site.pinned).length, 1);
  assert.equal(dom.sites[0].pinLabel, `Unpin ${dom.sites[0].title} from the Start Page`);
  // A pin can't be hidden, only unpinned; ranked tiles keep both.
  assert.equal(dom.sites[0].dismissLabel, null);
  assert.ok(dom.sites.slice(1).every((site) => site.pinLabel === `Pin ${site.title} to the Start Page`));
  assert.ok(dom.sites.slice(1).every((site) => site.dismissLabel === `Hide ${site.title} from Billboard`));
  assert.equal(dom.status, `${dom.sites[0].title} pinned to the Start Page.`);
  // Focus follows the site to the front of the row.
  assert.equal(dom.focusedPinOf, key);
});

Then('the Start Page keeps the page last visited on {string} pinned', async function (key) {
  // The tile's own page and full title, not the site's front page.
  assert.match(this.billboardPinnedPage.url, new RegExp(`^https://${key.replace('.', '\\.')}/article/`));
  assert.equal(this.billboardPinnedPage.title, 'CNET – technology news and reviews');
  assert.deepEqual(await this.call('startPagePins'), [this.billboardPinnedPage]);
  const dom = await this.call('readBillboardSites');
  assert.deepEqual(dom.hidden, []);
  assert.equal(await this.call('historyCount'), this.billboardHistoryCount);
});

Then('the Billboard keeps no pins', async function () {
  const dom = await waitForValue(
    () => this.call('readBillboardSites'),
    (value) => value?.sites?.every((site) => !site.pinned),
    'the Billboard to show no pins',
  );
  assert.ok(dom);
  assert.deepEqual(await this.call('startPagePins'), []);
});

Then('the Billboard shows only {string}, pinned, opening the page last visited', async function (key) {
  const dom = await waitForValue(
    () => this.call('readBillboardSites'),
    (value) => value?.sites?.length === 1,
    `the Billboard to show only its pin after history is cleared`,
  );
  assert.equal(dom.sites[0].key, key);
  assert.equal(dom.sites[0].pinned, true);
  assert.equal(dom.sites[0].href, this.billboardPinnedPage.url);
  assert.equal(dom.sites[0].key, key);
  // The name it was pinned under, though history no longer knows the site.
  assert.equal(dom.sites[0].label, 'CNET');
});

Given('the Start Page has no pins', async function () {
  assert.equal(await this.call('clearStartPagePins'), true);
  this.pinnedFavoriteUrl = null;
});

When('I open {string} in another tab', async function (name) {
  this.startPageTabId = (await this.state()).activeTabId;
  const id = await this.call('openTab', this.fixtureUrl(name));
  await this.waitForState((s) => s.tabs.some((tab) => tab.id === id && tab.title === name && !tab.isLoading));
  this.menuTabId = id;
});

When("I choose {string} from that tab's menu", async function (label) {
  const item = await this.call('tabMenuItem', this.menuTabId, 'toggle-start-pin');
  assert.deepEqual(item, { label, enabled: true });
  await this.call('runTabMenuItem', this.menuTabId, 'toggle-start-pin');
});

Then("that tab's menu offers {string}", async function (label) {
  const item = await waitForValue(
    () => this.call('tabMenuItem', this.menuTabId, 'toggle-start-pin'),
    (value) => value?.label === label,
    `the tab menu to offer ${label}`,
  );
  assert.equal(item.enabled, true);
});

When('I go back to the Start Page tab', async function () {
  await this.call('activateTab', this.startPageTabId);
  await this.waitForState((s) => s.activeTabId === this.startPageTabId);
});

When('I pin {string} from the Favorites page', async function (title) {
  await waitForValue(
    () => this.call('readFavoritesSheetPins'),
    (rows) => rows?.some((row) => row.title === title && !row.pinned),
    `${title} to show unpinned on the Favorites page`,
  );
  assert.equal(await this.call('toggleFavoritesSheetPin', title), true);
});

Then('the Favorites page marks {string} as pinned to the Start Page', async function (title) {
  const rows = await waitForValue(
    () => this.call('readFavoritesSheetPins'),
    (value) => value?.some((row) => row.title === title && row.pinned),
    `the Favorites page to mark ${title} as pinned`,
  );
  const row = rows.find((candidate) => candidate.title === title);
  assert.equal(row.mark, 'Pinned to the Start Page');
  assert.equal(row.focused, true, 'the keyboard stays on the row whose pin changed');
  assert.ok(rows.filter((candidate) => candidate.title !== title)
    .every((candidate) => !candidate.pinned && candidate.mark === null));
});

When('I pin {string} on the Start Page', async function (title) {
  await waitForValue(
    () => this.call('readStartFavorites'),
    (value) => value?.favorites?.some((favorite) => favorite.title === title && !favorite.pinned),
    `${title} to show unpinned on the Start Page`,
  );
  assert.equal(await this.call('toggleFavoritePin', title), true);
  this.pinnedOnPageTitle = title;
});

When('I unpin {string} on the Start Page', async function (title) {
  await waitForValue(
    () => this.call('readStartFavorites'),
    (value) => value?.favorites?.some((favorite) => favorite.title === title && favorite.pinned),
    `${title} to show pinned on the Start Page`,
  );
  assert.equal(await this.call('toggleFavoritePin', title), true);
});

Then("{string} leads the Start Page's favorites, pinned", async function (title) {
  const dom = await waitForValue(
    () => this.call('readStartFavorites'),
    (value) => value?.favorites?.[0]?.title === title && value.favorites[0].pinned,
    `${title} to lead the Start Page's favorites, pinned`,
  );
  const limit = FAVORITES_WIDGET_LIMIT;
  assert.equal(dom.favorites.length, limit);
  assert.equal(dom.favorites.filter((favorite) => favorite.pinned).length, 1);
  assert.equal(dom.favorites[0].pinLabel, `Unpin ${title} from the Start Page`);
  assert.equal(dom.favorites[0].pinShown, true, 'a pinned favorite keeps its pin on show');
  assert.ok(dom.favorites.slice(1).every((favorite) => favorite.pinLabel === `Pin ${favorite.title} to the Start Page`));
  // The others keep their saved order after it.
  assert.deepEqual(
    dom.favorites.slice(1).map((favorite) => favorite.title),
    ['Favorite 1', 'Favorite 2', 'Favorite 3', 'Favorite 4', 'Favorite 5', 'Favorite 6', 'Favorite 7'].slice(0, limit - 1),
  );
  this.pinnedFavoriteUrl = dom.favorites[0].url;
  // A pin made on the page itself is announced and keeps focus on the pin.
  if (this.pinnedOnPageTitle === title) {
    assert.equal(dom.status, `${title} pinned to the Start Page.`);
    assert.equal(dom.focusedPinOf, dom.favorites[0].url);
  }
});

Then('the Start Page keeps {string} pinned', async function (title) {
  const pins = await waitForValue(
    () => this.call('startPagePins'),
    (value) => value?.length === 1,
    `${title} to be the one Start Page pin`,
  );
  assert.equal(pins[0].title, title);
  if (this.pinnedFavoriteUrl) assert.equal(pins[0].url, this.pinnedFavoriteUrl);
});

Then("the Start Page's favorites are back in their saved order", async function () {
  const dom = await waitForValue(
    () => this.call('readStartFavorites'),
    (value) => value?.favorites?.every((favorite) => !favorite.pinned),
    'the Start Page favorites to unpin',
  );
  assert.deepEqual(await this.call('startPagePins'), []);
  assert.deepEqual(
    dom.favorites.map((favorite) => favorite.title),
    ['Favorite 1', 'Favorite 2', 'Favorite 3', 'Favorite 4', 'Favorite 5', 'Favorite 6', 'Favorite 7', 'Favorite 8'],
  );
  assert.equal(dom.status, 'Favorite 8 unpinned from the Start Page.');
});

Then('the Billboard backfills with {string}', async function (key) {
  const dom = await waitForValue(
    () => this.call('readBillboardSites'),
    (value) => value?.sites?.length === 6 && value.sites[0]?.key === key,
    `Billboard to backfill past the initial candidate page with ${key}`,
  );
  assert.ok(dom.sites.every((site) => !dom.hidden.includes(site.key)));
});

Then('the start page uses Instrument Sans for the Billboard clock and invitation headings', async function () {
  const usage = await waitForValue(
    () => this.call('readStartPageFontUsage'),
    (value) => value?.page?.samples?.length === 11,
    'the new-tab document to expose its computed fonts',
  );
  // Instrument Sans is committed, so it must actually load.
  assert.equal(usage.page.textFaceLoaded, true);
  assert.deepEqual(usage.page.jetbrains, []);
  assert.deepEqual(usage.page.newsreader, []);
  assert.equal(usage.page.headings.length, 9);
  for (const heading of usage.page.headings) {
    const expected = /^"?Instrument Sans"?,/;
    assert.match(heading.family, expected, `${heading.selector} resolved to ${heading.family}`);
  }
  const keepInter = new Set(['.shelf-count']);
  for (const sample of usage.page.samples) {
    const expected = keepInter.has(sample.selector) ? /^"?Inter"?,/ : /^"?Instrument Sans"?,/;
    assert.match(sample.family, expected, `${sample.selector} resolved to ${sample.family}`);
  }
});

Then('the start-page typography fits at desktop size boundaries', async function () {
  const originalBounds = await this.call('windowContentBounds');
  const originalWidgets = await this.call('newtabWidgets');
  const layouts = ['ledger', 'billboard', 'shelf', 'tally'];
  const sizes = [
    { width: 1280, height: 800, label: 'default' },
    { width: 961, height: 700, label: 'above the stacked-layout breakpoint' },
    { width: 960, height: 700, label: 'at the stacked-layout breakpoint' },
    { width: 761, height: 600, label: 'above the footer-wrap breakpoint' },
    { width: 760, height: 600, label: 'at the footer-wrap breakpoint' },
    { width: 900, height: 585, label: 'above the short-window breakpoint' },
    { width: 900, height: 584, label: 'at the short-window breakpoint' },
    { width: 640, height: 480, label: 'minimum' },
  ];
  assert.ok(originalBounds, 'window content bounds should be available');

  try {
    for (const size of sizes) {
      await this.call('setWindowContentSize', size.width, size.height);
      await waitForValue(
        () => this.call('windowContentBounds'),
        (bounds) => bounds?.width === size.width && bounds?.height === size.height,
        `${size.label} desktop content bounds`,
      );
      for (const layout of layouts) {
        await useStartSetup(this, layout);
        const fit = await waitForValue(
          () => this.call('readStartPageLayoutFit'),
          (value) => value?.page?.layout === 'billboard' &&
            value.page.viewportWidth === size.width,
          `${layout} layout at the ${size.label} desktop size`,
        );
        for (const [surface, audit] of [['new-tab', fit.page]]) {
          const context = `${surface} ${layout} at ${size.width}x${size.height}`;
          assert.ok(
            audit.scrollWidth <= audit.clientWidth + 1,
            `${context} scrolls horizontally: ${JSON.stringify(audit)}`,
          );
          assert.deepEqual(audit.horizontalText, [], `${context} has off-screen text`);
          assert.deepEqual(audit.unreachableText, [], `${context} has unreachable text`);
          assert.deepEqual(audit.clippedText, [], `${context} clips text unexpectedly`);
          assert.deepEqual(audit.surfaces, [], `${context} has an off-screen surface`);
          assert.deepEqual(audit.footerOverlaps, [], `${context} is obscured by the footer`);
        }
      }
    }
  } finally {
    await this.call('setNewtabWidgets', originalWidgets);
    await this.call('setWindowContentSize', originalBounds.width, originalBounds.height);
    await waitForValue(
      () => this.call('windowContentBounds'),
      (bounds) => bounds?.width === originalBounds.width && bounds?.height === originalBounds.height,
      'restored desktop content bounds',
    );
  }
});

Then('the standalone mahjong game is ready', async function () {
  await waitForValue(
    () => this.call('readMahjongDom'),
    (dom) =>
      dom?.url?.startsWith('blanc://mahjong/') &&
      dom.tileCount === MAHJONG_TILE_COUNTS[dom.layout] &&
      dom.freeTileCount >= 2 &&
      dom.tileHeight >= 46 &&
      dom.boardFrameHeight >= 400,
    'the standalone Mahjong tab to render its active Daily layout at playable size'
  );
  const game = await this.call('readMahjongDom');
  // Every label, count and score is Instrument Sans and never falls back to
  // Inter (owner choice, November 12, 2026; #1489).
  assert.deepEqual(game.interText, [], 'no Mahjong text falls back to Inter');
  for (const sample of game.fontSamples) {
    assert.match(sample.family, /^"?Instrument Sans"?/, `${sample.selector} resolved to ${sample.family}`);
  }
  // Since #931 every tile face is the shipped art, not a font glyph.
  const { tileFaces } = game;
  assert.ok(tileFaces.count >= game.tileCount, `every tile has a face (${tileFaces.count} of ${game.tileCount})`);
  assert.equal(tileFaces.withArt, tileFaces.count, 'every tile face draws its art');
  assert.equal(tileFaces.glyphs, 0, 'no tile face falls back to a text glyph');
  for (const href of tileFaces.hrefs) {
    assert.match(href, /^mahjong-[\w-]+\.png$/, `tile art comes from Mahjong's own files: ${href}`);
  }
  assert.ok(game.boardCenterDeltaX <= 1, `board x center drifted ${game.boardCenterDeltaX}px`);
  assert.ok(game.dockLeft >= game.boardFrameLeft - 1, 'control rail should begin inside the board frame');
  assert.ok(game.dockRight <= game.boardFrameRight + 1, 'control rail should end inside the board frame');
  assert.ok(game.dockTop >= game.boardFrameTop - 1, 'control rail should begin inside the board frame');
  assert.ok(game.dockBottom <= game.boardFrameBottom + 1, 'control rail should end inside the board frame');
  assert.ok(
    Math.abs(game.dockButtonWidth - game.dockButtonHeight) <= 0.5,
    `dock control must be circular (${game.dockButtonWidth}px × ${game.dockButtonHeight}px)`
  );
  assert.ok(game.dockButtonWidth >= 55.5, `dock control is too small (${game.dockButtonWidth}px)`);
  assert.equal(game.dockButtonCount, 6, 'the dock exposes boards, records, undo, hint, shuffle, and sound');
  assert.ok(game.dockButtonGap >= 13.5, `dock controls are too close (${game.dockButtonGap}px)`);
  const completion = await this.call('readMahjongCompletionGeometry');
  assert.ok(completion, 'completion geometry should be measurable');
  assert.ok(
    completion.centerDeltaX <= 1,
    `completion x center drifted ${completion.centerDeltaX}px: ${JSON.stringify(completion)}`
  );
  assert.ok(
    completion.centerDeltaY <= 1,
    `completion y center drifted ${completion.centerDeltaY}px: ${JSON.stringify(completion)}`
  );
  assert.ok(completion.card.left >= completion.viewport.left - 1);
  assert.ok(completion.card.top >= completion.viewport.top - 1);
  assert.ok(completion.card.right <= completion.viewport.right + 1);
  assert.ok(completion.card.bottom <= completion.viewport.bottom + 1);
  assert.ok(
    completion.scrollHeight <= completion.clientHeight + 1,
    `completion card unexpectedly scrolls (${completion.scrollHeight}px > ${completion.clientHeight}px)`
  );
});

// The rail's media queries measure the standalone game's viewport.
function expectedRailTier(frameHeight) {
  if (frameHeight >= 721) return { button: 64, gap: 16, label: 'full 64/16' };
  if (frameHeight >= 660) return { button: 56, gap: 14, label: '56/14' };
  if (frameHeight >= 611) return { button: 52, gap: 10, label: '52/10' };
  return null; // below the rail: the dock is the horizontal bar
}

Then('the six-control Mahjong rail fits its table at every desktop breakpoint', async function () {
  const original = await this.call('windowContentBounds');
  assert.ok(original, 'window content bounds should be available');
  // Blanc's 68px Island strip leaves the game viewport at window height - 68.
  const sizes = [678, 679, 727, 728, 788, 789, 800].map((height) => ({ width: 1280, height }));
  const seenTiers = new Set();
  try {
    for (const size of sizes) {
      await this.call('setWindowContentSize', size.width, size.height);
      await waitForValue(
        () => this.call('windowContentBounds'),
        (bounds) => bounds?.width === size.width && bounds?.height === size.height,
        `${size.width}x${size.height} desktop content bounds`
      );
      const game = await waitForValue(
        () => this.call('readMahjongDom'),
        (value) => value?.viewportWidth === size.width && value.dockButtonCount === 6,
        `six-control Mahjong dock at ${size.width}x${size.height}`
      );
      const tier = expectedRailTier(game.viewportHeight);
      const context = `dock at ${size.width}x${size.height} (viewport ${game.viewportHeight}px, ${tier ? tier.label : 'bar'})`;
      assert.equal(game.dockButtonCount, 6, `${context} must expose six controls`);
      if (!tier) {
        assert.ok(game.dockTop >= game.boardFrameBottom - 1, `${context} should sit below the table as a bar`);
        continue;
      }
      seenTiers.add(tier.label);
      assert.ok(game.dockTop >= game.boardFrameTop - 1, `${context} starts above the table (dockTop ${game.dockTop}, frameTop ${game.boardFrameTop})`);
      assert.ok(game.dockBottom <= game.boardFrameBottom + 1, `${context} ends below the table (dockBottom ${game.dockBottom}, frameBottom ${game.boardFrameBottom})`);
      assert.ok(game.dockLeft >= game.boardFrameLeft - 1, `${context} starts left of the table`);
      assert.ok(Math.abs(game.dockButtonWidth - game.dockButtonHeight) <= 0.5, `${context} controls must stay circular`);
      assert.ok(game.dockButtonWidth >= tier.button - 0.5, `${context} control is too small (${game.dockButtonWidth}px)`);
      assert.ok(game.dockButtonGap >= tier.gap - 0.5, `${context} controls are too close (${game.dockButtonGap}px)`);
    }
    assert.deepEqual([...seenTiers].sort(), ['52/10', '56/14', 'full 64/16'], 'every rail tier must be exercised');
  } finally {
    await this.call('setWindowContentSize', original.width, original.height);
    await waitForValue(
      () => this.call('windowContentBounds'),
      (bounds) => bounds?.width === original.width && bounds?.height === original.height,
      'restored desktop content bounds'
    );
  }
});

Then('the Mahjong records sheet stays contained at the default, minimum, and zoomed desktop sizes', async function () {
  const original = await this.call('windowContentBounds');
  assert.ok(original, 'window content bounds should be available');
  const originalZoom = await this.call('activeTabZoomFactor');
  assert.ok(originalZoom, 'zoom factor should be readable');
  const cases = [
    { width: 1280, height: 800, zoom: 1 },
    { width: 640, height: 480, zoom: 1 },
    { width: 1280, height: 800, zoom: 1.5 },
    { width: 640, height: 480, zoom: 1.25 },
  ];
  try {
    for (const size of cases) {
      await this.call('setWindowContentSize', size.width, size.height);
      await waitForValue(
        () => this.call('windowContentBounds'),
        (bounds) => bounds?.width === size.width && bounds?.height === size.height,
        `${size.width}x${size.height} desktop content bounds`
      );
      assert.equal(await this.call('setActiveTabZoomFactor', size.zoom), size.zoom);
      const expectedViewport = Math.round(size.width / size.zoom);
      const records = await waitForValue(
        () => this.call('readMahjongRecordsGeometry'),
        (value) => value && Math.abs(value.viewportWidth - expectedViewport) <= 1,
        `Mahjong records sheet at ${size.width}x${size.height} zoom ${size.zoom}`
      );
      const context = `records sheet at ${size.width}x${size.height} zoom ${size.zoom}`;
      assert.equal(records.rowCount, 8, `${context} lists every layout`);
      assert.ok(records.scrollWidth <= records.clientWidth + 1, `${context} scrolls horizontally`);
      assert.equal(records.overflowY, 'auto', `${context} must scroll vertically when needed`);
      assert.ok(records.card.left >= records.viewport.left - 1, `${context} overflows left`);
      assert.ok(records.card.top >= records.viewport.top - 1, `${context} overflows top`);
      assert.ok(records.card.right <= records.viewport.right + 1, `${context} overflows right`);
      assert.ok(records.card.bottom <= records.viewport.bottom + 1, `${context} overflows bottom`);
      assert.equal(records.focusReturned, true, `${context} must return focus to the records control`);
    }
  } finally {
    await this.call('setActiveTabZoomFactor', originalZoom);
    await this.call('setWindowContentSize', original.width, original.height);
    await waitForValue(
      () => this.call('windowContentBounds'),
      (bounds) => bounds?.width === original.width && bounds?.height === original.height,
      'restored desktop content bounds'
    );
  }
});

Then('rapid Undo cancels pending Mahjong feedback', async function () {
  const result = await this.call('rapidUndoMahjongMatch');
  assert.ok(result?.matched, 'a free matching pair should be available');
  assert.equal(result.score, '0');
  assert.equal(result.live, 'Last move undone.');
  assert.equal(result.transientCount, 0, 'stale motion elements should be removed');
  assert.equal(result.comboFxClass, 'mj-combo-fx');
});

Then('Mahjong correctness flows pass in the renderer', async function () {
  const result = await this.call('auditMahjongCorrectness');
  assert.ok(result && !result.error, result?.error || 'Mahjong correctness audit should run');
  assert.ok(result.classicHintCount > 1, 'Classic should expose multiple hint pairs');
  assert.equal(result.firstHint.length, 2);
  assert.equal(result.secondHint.length, 2);
  assert.notDeepEqual(result.secondHint, result.firstHint, 'repeated Classic hints should cycle');
  assert.deepEqual(result.matchUndo.tray, [result.matchUndo.parked]);
  assert.equal(result.matchUndo.parkedRemoved, true, 'the original tile should remain parked');
  assert.equal(result.matchUndo.mateRemoved, false, 'the matching pick should return to the board');
  assert.deepEqual(result.safeHint.highlighted, [], 'a fourth unmatched pick must not be hinted');
  assert.match(result.safeHint.live, /rack needs a match.*Undo or Shuffle/i);
  assert.deepEqual(result.rescueEscape, { hidden: true, status: 'rescue', focus: 'mjUndo' });
  assert.deepEqual(result.rescueUndo, { shuffled: true, visible: true, status: 'rescue', traySize: 4 });
  assert.deepEqual(result.burstControls, { autoVisible: true, zenVisible: false });
  assert.deepEqual(result.classicControls, { autoVisible: false, zenVisible: true });
  assert.deepEqual(result.zenTiming, {
    elapsedMs: 0,
    timerDisplay: 'none',
    scoreDisplay: 'none',
    badge: 'Zen',
  });
  assert.deepEqual(result.zenCompletion, {
    title: 'A quiet finish.',
    rules: 'Classic · Zen',
    notice: 'This Zen game was not added to Records.',
    resultHidden: true,
    eventDelta: 0,
  });
  assert.equal(result.zenReset, false, 'Zen must reset off every time Boards opens');
  assert.deepEqual(result.manualGame, {
    burstRules: 'manual',
    scoringRevision: 3,
    badge: 'Manual',
  });
  assert.equal(result.manualRemembered, true, 'the device should remember Manual Burst');
  assert.deepEqual(
    [...new Set(result.burstLabels)],
    ['Auto', 'Manual'],
    'each Burst record cell should label both rulesets'
  );
});

Then('a copied Mahjong deal opens identically in another managed tab', async function () {
  const source = await this.call('readMahjongDealState');
  assert.ok(source, 'the source Mahjong deal should be readable');
  const copied = await this.call('copyMahjongDealFromBoards');
  assert.deepEqual(copied, { live: 'Deal link copied.', boardsOpen: true });
  const link = await this.call('readClipboardText');
  assert.match(link, /^blanc:\/\/mahjong\/\?deal=[a-z]+-\d+&mode=(?:classic|burst)&(?:zen|auto)=(?:on|off)$/);
  assert.equal(link.includes('game='), false);
  assert.equal(link.includes('private='), false);

  await this.call('openTab', link);
  const shared = await waitForValue(
    () => this.call('readMahjongDealState'),
    (value) => value?.kinds?.length === source.kinds.length,
    'shared Mahjong deal in a second managed tab'
  );
  assert.deepEqual(shared, source);
  const { tabs } = await this.call('state');
  assert.equal(
    tabs.filter((tab) => tab.url.startsWith('blanc://mahjong/')).length >= 2,
    true,
    'both managed Mahjong tabs should remain open'
  );
});

Then('the Mahjong completion dialog remains usable at the minimum desktop size', async function () {
  const original = await this.call('windowContentBounds');
  assert.ok(original, 'window content bounds should be available');
  try {
    await this.call('setWindowContentSize', 640, 480);
    await waitForValue(
      () => this.call('windowContentBounds'),
      (bounds) => bounds?.width === 640 && bounds?.height === 480,
      'minimum desktop content bounds'
    );
    const completion = await waitForValue(
      () => this.call('readMahjongCompletionGeometry'),
      (value) => value?.viewportWidth === 640 && value.actionVisibleAfterScroll,
      'scrollable compact Mahjong completion dialog'
    );
    assert.equal(completion.overflowY, 'auto');
    if (completion.scrollHeight > completion.clientHeight) {
      assert.ok(completion.scrollTop > 0, 'the final action should be reachable by scrolling');
    } else {
      assert.equal(completion.actionInitiallyVisible, true, 'the final action should fit without scrolling');
    }
    assert.equal(completion.actionVisibleAfterScroll, true);
    assert.ok(completion.card.left >= completion.viewport.left - 1);
    assert.ok(completion.card.top >= completion.viewport.top - 1);
    assert.ok(completion.card.right <= completion.viewport.right + 1);
    assert.ok(completion.card.bottom <= completion.viewport.bottom + 1);
  } finally {
    await this.call('setWindowContentSize', original.width, original.height);
    await waitForValue(
      () => this.call('windowContentBounds'),
      (bounds) => bounds?.width === original.width && bounds?.height === original.height,
      'restored desktop content bounds'
    );
  }
});

When('I launch Mahjong from the start-page footer', async function () {
  const before = await waitForValue(
    () => this.state(),
    (state) => state.tabs.find((tab) => tab.id === state.activeTabId)?.loadedUrl?.startsWith('blanc://newtab/'),
    'loaded start page before launching Mahjong',
  );
  const source = before.tabs.find((tab) => tab.id === before.activeTabId);
  assert.ok(source?.loadedUrl?.startsWith('blanc://newtab/'));
  const footer = await waitForValue(
    () => this.call('readMahjongFooterLink'),
    (value) => value?.switcherCount === 2 && value.frameCount === 0,
    'two widget switches and a separate Mahjong footer link',
  );
  assert.equal(footer.href, source.private ? 'blanc://mahjong/?private=1' : 'blanc://mahjong/');
  assert.equal(footer.target, '_blank');
  this.mahjongSource = { id: source.id, layout: footer.layout, private: source.private, count: before.tabs.length };
  assert.equal(await this.call('clickMahjongFooterLink'), true);
  await this.waitForState((state) => {
    const active = state.tabs.find((tab) => tab.id === state.activeTabId);
    return state.tabs.length === before.tabs.length + 1 && active?.loadedUrl?.startsWith('blanc://mahjong/');
  });
});

Then('the original start page remains on {string} in a separate tab', async function (layout) {
  const state = await this.state();
  const source = state.tabs.find((tab) => tab.id === this.mahjongSource.id);
  assert.ok(source?.loadedUrl?.startsWith('blanc://newtab/'));
  assert.equal(this.mahjongSource.layout, layout);
  assert.equal(await this.call('newtabLayout'), layout);
  const gameId = state.activeTabId;
  await this.call('activateTab', source.id);
  const dom = await waitForValue(() => this.call('readNewtabLayoutDom'), (value) => value?.layout === layout, 'preserved start-page layout');
  assert.deepEqual(dom.visible, ['Billboard']);
  await this.call('activateTab', gameId);
});

Then('the footer launches Mahjong in a new tab with each widget setup', async function () {
  for (const layout of ['ledger', 'billboard', 'shelf', 'tally']) {
    await useStartSetup(this, layout);
    await openNewTab(this);
    const before = await this.state();
    const sourceId = before.activeTabId;
    const footer = await waitForValue(() => this.call('readMahjongFooterLink'), (value) => value?.layout === 'billboard', `${layout} footer`);
    assert.equal(footer.switcherCount, 2, 'Customize offers the two widget switches');
    assert.equal(footer.frameCount, 0);
    assert.equal(await this.call('clickMahjongFooterLink'), true);
    const after = await this.waitForState((state) => state.tabs.length === before.tabs.length + 1 &&
      state.tabs.find((tab) => tab.id === state.activeTabId)?.loadedUrl?.startsWith('blanc://mahjong/'));
    assert.ok(after.tabs.find((tab) => tab.id === sourceId)?.loadedUrl?.startsWith('blanc://newtab/'));
  }
});

Given('a private start page is open', async function () {
  const id = await this.call('openTab', 'blanc://newtab/?private=1', { private: true });
  await this.waitForState((state) => state.activeTabId === id &&
    state.tabs.find((tab) => tab.id === id)?.loadedUrl?.startsWith('blanc://newtab/'));
});

Then('Mahjong is a private managed tab', async function () {
  const state = await this.state();
  const game = state.tabs.find((tab) => tab.id === state.activeTabId);
  assert.equal(game?.private, true);
  assert.equal(game?.sessionKind, 'private');
  assert.ok(game?.loadedUrl?.startsWith('blanc://mahjong/?private=1'));
  assert.equal(state.tabs.find((tab) => tab.id === this.mahjongSource.id)?.private, true);
});

const intersects = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

Then('no widget setup is covered by its checklist or footer at 1440x840 or 820x840', async function () {
  const original = await this.call('windowContentBounds');
  const originalWidgets = await this.call('newtabWidgets');
  try {
    for (const size of [{ width: 1440, height: 840 }, { width: 820, height: 840 }]) {
      await this.call('setWindowContentSize', size.width, size.height);
      await waitForValue(
        () => this.call('windowContentBounds'),
        (bounds) => bounds?.width === size.width && bounds?.height === size.height,
        `${size.width}x${size.height} content bounds`,
      );
      for (const layout of ['ledger', 'billboard', 'shelf', 'tally']) {
        await useStartSetup(this, layout);
        const frame = await waitForValue(
          () => this.call('readStartFrameGeometry'),
          (value) => value?.layout === 'billboard' && value.viewportWidth === size.width && value.shell && value.content.length > 0,
          `${layout} frame at ${size.width}x${size.height}`,
        );
        const context = `${layout} at ${size.width}x${size.height}`;
        // The checklist is a pill inside the fixed footer, so the footer check
        // below covers it; it must never spill outside that band.
        assert.ok(frame.shell.top >= frame.footer.top - 1 && frame.shell.bottom <= frame.footer.bottom + 1,
          `${context}: checklist ${JSON.stringify(frame.shell)} leaves the footer ${JSON.stringify(frame.footer)}`);
        for (const entry of frame.content) {
          const atBottom = { ...entry.rect, top: entry.rect.top - frame.maxScrollY, bottom: entry.rect.bottom - frame.maxScrollY };
          assert.ok(!intersects(frame.footer, atBottom),
            `${context}: footer covers ${entry.selector} when scrolled to the end`);
        }
      }
    }
  } finally {
    await this.call('setNewtabWidgets', originalWidgets);
    await this.call('setWindowContentSize', original.width, original.height);
  }
});

const PATRON_SNOOZE_MS = 90 * 24 * 60 * 60 * 1000;

Given('the Patron upgrade has never been closed', async function () {
  assert.equal(await this.call('setPatronCalloutDismissedAt', 0), 0);
});

Then('every widget setup shows the Patron upgrade on the footer\'s left', async function () {
  for (const layout of ['ledger', 'billboard', 'shelf', 'tally']) {
    await useStartSetup(this, layout);
    const frame = await waitForValue(
      () => this.call('readStartFrameGeometry'),
      (value) => value?.layout === 'billboard' && value.patronVisible === true,
      `${layout} frame with the Patron upgrade`,
    );
    assert.equal(frame.patronInLayout, false, `${layout} carries no Patron chip of its own`);
    assert.equal(frame.patronInFooterLeft, true, `${layout} shows the Patron upgrade on the footer's left`);
    assert.ok(frame.patron.top >= frame.footer.top - 1 && frame.patron.bottom <= frame.footer.bottom + 1,
      `${layout}: Patron pill ${JSON.stringify(frame.patron)} leaves the footer ${JSON.stringify(frame.footer)}`);
  }
});

When('I close the Patron upgrade', async function () {
  const before = Date.now();
  assert.equal(await this.call('clickPatronCalloutClose'), true, 'the pill hides as soon as it is closed');
  const closedAt = await waitForValue(
    () => this.call('patronCalloutDismissedAt'),
    (value) => value >= before,
    'the close time to be saved',
  );
  assert.ok(closedAt <= Date.now());
});

Then('the Patron upgrade stays hidden on a new tab', async function () {
  await this.call('newTab');
  const frame = await waitForValue(
    () => this.call('readStartFrameGeometry'),
    (value) => value?.layout && value.content.length > 0,
    'a new start page',
  );
  assert.equal(frame.patronVisible, false);
});

When('{int} days pass since the Patron upgrade was closed', async function (days) {
  assert.equal(days * 24 * 60 * 60 * 1000, PATRON_SNOOZE_MS, 'the scenario names the shipped snooze');
  const longAgo = Date.now() - PATRON_SNOOZE_MS - 60_000;
  assert.equal(await this.call('setPatronCalloutDismissedAt', longAgo), longAgo);
});

Then('no widget setup shows the Patron upgrade or a blocked count', async function () {
  for (const layout of ['ledger', 'billboard', 'shelf', 'tally']) {
    await useStartSetup(this, layout);
    const frame = await waitForValue(
      () => this.call('readStartFrameGeometry'),
      (value) => value?.layout === 'billboard' && value.private === true,
      `private ${layout} frame`,
    );
    assert.equal(frame.patronVisible, false, `private ${layout} hides Patron`);
    const selectors = frame.content.map((entry) => String(entry.selector));
    assert.ok(!selectors.some((s) => /tally-chart|tally-caption/.test(s)), `private ${layout} hides the Tally data column`);
    // One page (V24): the line under the clock is the only blocked count,
    // and a private page's says it counts nothing.
    const dom = await this.call('readStartWidgets');
    assert.doesNotMatch(dom.blockedLine ?? '', /\d[\d,.\u00a0\u202f]* ads? blocked/, `private ${layout} shows no blocked count`);
  }
});

Given('a profile with no favorites', async function () {
  assert.deepEqual(await this.call('bookmarkUrls'), []);
});

Then('the Favorites card shows one empty Favorites hint and the plain Start Page shows none', async function () {
  for (const [layout, expected] of [['ledger', 1], ['shelf', 1], ['tally', 1], ['billboard', 0]]) {
    await useStartSetup(this, layout);
    const frame = await waitForValue(
      () => this.call('readStartFrameGeometry'),
      (value) => value?.layout === 'billboard',
      `${layout} frame`,
    );
    assert.equal(frame.emptyHints, expected, `${layout} empty hints`);
  }
});

When('I open Customize on the start page', async function () {
  assert.equal(await this.call('openStartCustomize'), true);
});

Then('Customize stays open with the {string} widget on', async function (name) {
  const state = await waitForValue(
    () => this.call('readStartCustomize'),
    (value) => value?.open === true && value.switchedOn.includes(name),
    `Customize open with ${name} on`,
  );
  assert.equal(state.expanded, 'true');
});

When('I press Escape on the start page', async function () {
  assert.equal(await this.call('pressStartPageKey', 'Escape'), true);
});

Then('Customize is closed and its button has focus', async function () {
  const state = await waitForValue(
    () => this.call('readStartCustomize'),
    // The toggle event that mirrors aria-expanded is queued after the close.
    (value) => value?.open === false && value.expanded === 'false',
    'Customize to close and its button to report collapsed',
  );
  assert.equal(state.focusedId, 'customizeButton');
});

Then('the Billboard shows one row of single-line site names at 1440x840 and 820x840', async function () {
  const original = await this.call('windowContentBounds');
  try {
    for (const size of [{ width: 1440, height: 840 }, { width: 820, height: 840 }]) {
      await this.call('setWindowContentSize', size.width, size.height);
      await waitForValue(
        () => this.call('windowContentBounds'),
        (bounds) => bounds?.width === size.width && bounds?.height === size.height,
        `${size.width}x${size.height} content bounds`,
      );
      const dom = await waitForValue(
        () => this.call('readBillboardSites'),
        (value) => value?.sites?.length === 6,
        `Billboard sites at ${size.width}x${size.height}`,
      );
      const shown = dom.sites.filter((site) => site.visible);
      assert.equal(shown.length, 6, `${size.width}: six sites show`);
      assert.equal(new Set(shown.map((site) => site.top)).size, 1, `${size.width}: one row ${JSON.stringify(shown.map((s) => s.top))}`);
      assert.ok(shown.every((site) => site.lines === 1), `${size.width}: single-line labels ${JSON.stringify(shown.map((s) => s.lines))}`);
    }
  } finally {
    await this.call('setWindowContentSize', original.width, original.height);
  }
});

When(/^I seed (\d+) (?:more )?favorites and open a new tab$/, async function (count) {
  const existing = (await this.call('bookmarkUrls')).length;
  for (let index = existing; index < existing + Number(count); index += 1) {
    await this.call('seedFavorite', `https://shelf-${index}.example/`, `Shelf ${index + 1}`);
  }
  await this.call('newTab');
  await this.waitForState((state) => state.tabs.find((tab) => tab.id === state.activeTabId)?.loadedUrl?.startsWith('blanc://newtab'));
});

Then('Shelf shows {int} columns with full rows of tiles and cards', async function (columns) {
  const shelf = await waitForValue(
    () => this.call('readShelfGeometry'),
    (value) => value?.columns === String(columns) && value.tiles.length > 0 && value.groups && value.blocked,
    `Shelf with ${columns} columns`,
  );
  const lefts = [...new Set(shelf.tiles.map((tile) => tile.left))].sort((a, b) => a - b);
  const rights = [...new Set(shelf.tiles.map((tile) => tile.right))].sort((a, b) => a - b);
  assert.equal(lefts.length, columns, `tiles use ${columns} columns: ${JSON.stringify(lefts)}`);
  const rows = new Map();
  for (const tile of shelf.tiles) rows.set(tile.top, (rows.get(tile.top) ?? 0) + 1);
  assert.ok([...rows.values()].every((n) => n === columns), `every tile row is full: ${JSON.stringify([...rows])}`);
  assert.equal(shelf.groups.left, lefts[0], 'the groups card starts at the first column');
  assert.equal(shelf.blocked.right, rights[rights.length - 1], 'the blocked card ends at the last column');
  assert.equal(shelf.groups.top, shelf.blocked.top, 'both cards share one row');
});

async function tallyAt(world, width, height) {
  await world.call('setWindowContentSize', width, height);
  await waitForValue(
    () => world.call('windowContentBounds'),
    (bounds) => bounds?.width === width && bounds?.height === height,
    `${width}x${height} content bounds`,
  );
  return waitForValue(
    () => world.call('readTallyGeometry'),
    (value) => value?.viewportWidth === width && value.left && value.right,
    `Tally at ${width}x${height}`,
  );
}

Then('Tally shows two equal, top-aligned columns centered at 1440x840', async function () {
  this.tallyOriginalBounds = await this.call('windowContentBounds');
  const tally = await tallyAt(this, 1440, 840);
  assert.ok(Math.abs(tally.left.width - tally.right.width) <= 1, `equal columns: ${tally.left.width} vs ${tally.right.width}`);
  assert.equal(tally.left.top, tally.right.top, 'tops aligned');
  const leftGap = tally.left.left - tally.content.left;
  const rightGap = tally.content.right - tally.right.right;
  assert.ok(Math.abs(leftGap - rightGap) <= 2, `centered: ${leftGap} vs ${rightGap}`);
});

Then('Tally stacks the data above the list at 820x840', async function () {
  try {
    const tally = await tallyAt(this, 820, 840);
    assert.ok(tally.right.bottom <= tally.left.top, `data first: right ${JSON.stringify(tally.right)} left ${JSON.stringify(tally.left)}`);
  } finally {
    const original = this.tallyOriginalBounds;
    if (original) await this.call('setWindowContentSize', original.width, original.height);
  }
});

Then('the Billboard content is centered between the window top and the footer at 1280x800, 900x900, 700x1000 and 1440x600', async function () {
  const original = await this.call('windowContentBounds');
  try {
    for (const [width, height] of [[1280, 800], [900, 900], [700, 1000], [1440, 600]]) {
      await this.call('setWindowContentSize', width, height);
      // Settle on the renderer's own viewport and on two equal reads, so a
      // resize or font swap still in flight cannot pass or fail the check.
      let previous = null;
      const box = await waitForValue(
        async () => {
          const next = await this.call('readBillboardVerticalBox');
          const stable = previous && JSON.stringify(previous) === JSON.stringify(next);
          previous = next;
          return stable ? next : null;
        },
        (value) => value?.layout === 'billboard' && value.viewportWidth === width,
        `Billboard at ${width}x${height}`,
      );
      const context = `${width}x${height}: ${JSON.stringify(box)}`;
      assert.ok(box.contentTop >= box.headerBottom, `content slid under the brand row at ${context}`);
      if (box.contentTop > box.headerBottom + 1) {
        assert.ok(Math.abs(box.above - box.below) <= 1,
          `above ${box.above}px vs below ${box.below}px at ${context}`);
      }
    }
  } finally {
    await this.call('setWindowContentSize', original.width, original.height);
  }
});

Then('every widget setup keeps the footer\'s left group on one line with Customize centred from 1000 to 1320 wide', async function () {
  const original = await this.call('windowContentBounds');
  const originalWidgets = await this.call('newtabWidgets');
  try {
    for (const layout of ['ledger', 'billboard', 'shelf', 'tally']) {
      await useStartSetup(this, layout);
      for (let width = 1000; width <= 1320; width += 20) {
        await this.call('setWindowContentSize', width, 840);
        let previous = null;
        const foot = await waitForValue(
          async () => {
            // A six-figure weekly count is the widest Ledger text that ships.
            const next = await this.call('readStartFooterLayout', '123,456 ads blocked this week');
            const stable = previous && JSON.stringify(previous) === JSON.stringify(next);
            previous = next;
            return stable ? next : null;
          },
          (value) => value?.layout === 'billboard' && value.viewportWidth === width,
          `${layout} footer at ${width}px`,
        );
        const context = `${layout} at ${width}px: ${JSON.stringify(foot)}`;
        assert.equal(foot.leftOnOneLine, true, `left group wraps inside itself at ${context}`);
        const centre = (foot.customize.left + foot.customize.right) / 2;
        assert.ok(Math.abs(centre - width / 2) <= 1.5, `Customize is off centre at ${context}`);
        const sameRow = Math.abs((foot.left.top + foot.left.bottom) / 2 - (foot.customize.top + foot.customize.bottom) / 2) <= 4;
        if (sameRow) assert.ok(foot.left.right <= foot.customize.left - 8, `left group crowds Customize at ${context}`);
      }
    }
  } finally {
    await this.call('setNewtabWidgets', originalWidgets);
    await this.call('setWindowContentSize', original.width, original.height);
  }
});

// Play the Sunrise when Blanc opens (#1179). The hook saves the setting and
// starts a fresh launch window, as a relaunch would.
Given('the launch Sunrise is turned {word}', async function (state) {
  assert.equal(await this.call('setLaunchSunrise', state === 'on'), state === 'on');
});

Then('the start page plays the Sunrise over its layout, without taking clicks', async function () {
  const scene = await waitForValue(
    () => this.call('readLaunchSunrise'),
    (value) => value?.present && value.shown,
    'the launch Sunrise to show',
  );
  assert.equal(scene.layoutReady, true, 'it starts once the layout has drawn');
  assert.equal(scene.pointerEvents, 'none');
  for (const name of ['launch-sunrise-disc', 'launch-sunrise-horizon', 'launch-sunrise-out', 'launch-sunrise-sky']) {
    assert.ok(scene.animations.includes(name), `${name} runs: ${scene.animations}`);
  }
});

Then('the Sunrise removes itself when it ends', async function () {
  await waitForValue(
    () => this.call('readLaunchSunrise'),
    (value) => value && !value.present,
    'the launch Sunrise to end and remove itself',
    8000,
  );
});

Then('the start page does not play the Sunrise', async function () {
  const scene = await waitForValue(
    () => this.call('readLaunchSunrise'),
    (value) => value?.layoutReady,
    'the start page to draw its layout',
  );
  assert.equal(scene.present, false);
});

// F35-20/21: the Blancmail card (owner, 2026-12-04): it minimizes to a pill
// and opens again, and can't be closed.
Given('the Blancmail card is open', async function () {
  assert.deepEqual(await this.call('setBlancmailPromoState', { minimized: false, enabled: true }),
    { minimized: false, enabled: true });
});

Then('the Blancmail card rises above the footer\'s left with a link to reserve an address', async function () {
  const promo = await waitForValue(
    () => this.call('readBlancmailPromo'),
    (value) => value?.visible === true && value.card && value.pill === null,
    'the Blancmail card to settle on the start page',
  );
  assert.equal(promo.reserveHref, 'https://blanc.day/mail/reserve');
  assert.equal(promo.title, 'Private email from Blanc is coming.');
  assert.equal(promo.reserveText.trim(), 'Reserve your address');
  assert.equal(promo.pillExpanded, 'true');
  assert.ok(promo.card.bottom <= promo.footer.top + 1,
    `the card ${JSON.stringify(promo.card)} sits above the footer ${JSON.stringify(promo.footer)}`);
  assert.ok(Math.abs(promo.card.left - promo.footerLeft.left) <= 1,
    `the card lines up with the footer's left group (${promo.card.left} vs ${promo.footerLeft.left})`);
  assert.ok(promo.card.right <= promo.viewportWidth, 'the card stays inside the window');
});

Then('the Blancmail card offers no way to close it', async function () {
  const promo = await this.call('readBlancmailPromo');
  assert.equal(promo.closeButtons, 0, 'only Minimize, never Hide or Close');
});

Then('the Patron upgrade waits while the Blancmail card shows', async function () {
  const promo = await this.call('readBlancmailPromo');
  assert.ok(promo.visible || promo.pillVisible, 'the card or its pill shows');
  assert.equal(promo.patronVisible, false, 'one invitation at a time');
});

Given('the Start Page is crowded with twelve shortcuts, the tallest clock and a narrower window', async function () {
  assert.equal(await this.call('setCrowdedStartPage'), true);
});

// The card is an overlay: on a crowded page it covers part of the shortcut
// grid rather than giving way to it (owner, December 4, 2026).
Then('the Blancmail card sits over the page\'s shortcuts', async function () {
  const promo = await waitForValue(
    () => this.call('readBlancmailPromo'),
    (value) => value?.card && value.shortcuts.length === 12,
    'twelve shortcuts beside the Blancmail card',
  );
  const covered = promo.shortcuts.filter((r) => r.left < promo.card.right && r.right > promo.card.left
    && r.top < promo.card.bottom && r.bottom > promo.card.top);
  assert.ok(covered.length > 0, `the page is crowded enough to test: the card ${JSON.stringify(promo.card)} meets a shortcut`);
});

When('I minimize the Blancmail card', async function () {
  assert.equal(await this.call('clickBlancmailPromoButton', 'blancmailPromoMinimize'), true);
  await waitForValue(
    () => this.call('blancmailPromoState'),
    (value) => value?.minimized === true,
    'the minimized card to be remembered',
  );
});

When('I open the Blancmail pill', async function () {
  assert.equal(await this.call('clickBlancmailPromoButton', 'blancmailPromoPill'), true);
  await waitForValue(
    () => this.call('blancmailPromoState'),
    (value) => value?.minimized === false,
    'the open card to be remembered',
  );
});

When('I follow the Blancmail card\'s reserve link', async function () {
  assert.equal(await this.call('clickBlancmailPromoReserve'), true);
  await waitForValue(
    () => this.call('blancmailPromoState'),
    (value) => value?.minimized === true,
    'the card to be minimized for next time',
  );
});

// Minimized, the card is a capsule in the footer's left group, the Sunrise
// before the Blancmail lettering (owner, 2026-12-04).
Then('the Blancmail card is a pill in the footer\'s left group', async function () {
  const promo = await waitForValue(
    () => this.call('readBlancmailPromo'),
    (value) => value?.pillVisible === true && value.card === null,
    'the Blancmail pill to settle on the start page',
  );
  assert.equal(promo.pillExpanded, 'false');
  assert.equal(promo.pillInFooterLeft, true, 'the pill is one of the footer\'s left items');
  assert.deepEqual(promo.pillMarks, ['blancmail-wordmark-light.svg#ping', 'blancmail-lettering-light.svg']);
  assert.ok(promo.pill.top >= promo.footer.top - 1 && promo.pill.bottom <= promo.footer.bottom + 1,
    `the pill ${JSON.stringify(promo.pill)} sits within the footer ${JSON.stringify(promo.footer)}`);
  const middle = (r) => (r.top + r.bottom) / 2;
  // Level with the visible item before it: the version here, the fork's Mahjong pill.
  assert.ok(promo.pillBefore && Math.abs(middle(promo.pill) - middle(promo.pillBefore)) <= 1.5,
    `the pill is level with the item before it (${JSON.stringify(promo.pill)} vs ${JSON.stringify(promo.pillBefore)})`);
});

Then('the private start page shows no Blancmail card', async function () {
  await waitForValue(
    () => this.call('readBlancmailPromo'),
    (value) => value?.private === true,
    'the private start page',
  );
  // Longer than the card's delay and entrance, so a card that would show has.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const promo = await this.call('readBlancmailPromo');
  assert.equal(promo.card, null);
  assert.equal(promo.pill, null);
});

Given('the What\'s new pill shows for this version', async function () {
  assert.ok(await this.call('showWhatsNewPill'));
});

Then('the What\'s new pill shows beside the Blancmail card', async function () {
  const promo = await waitForValue(
    () => this.call('readBlancmailPromo'),
    (value) => value?.whatsNew && (value.visible || value.pillVisible),
    'the What\'s new pill and the Blancmail card to show together',
  );
  // The card floats above the footer and never covers the pill; the capsule
  // sits in the same footer row, before it.
  if (promo.visible) {
    assert.ok(promo.card.bottom <= promo.whatsNew.top + 0.5, 'the card stays above the What\'s new pill');
  } else {
    assert.ok(Math.abs((promo.pill.top + promo.pill.bottom) - (promo.whatsNew.top + promo.whatsNew.bottom)) <= 3,
      'the capsule and the What\'s new pill share a row');
    assert.ok(promo.pill.right <= promo.whatsNew.left + 0.5, 'the capsule comes before the What\'s new pill');
  }
  assert.equal(promo.patronVisible, false, 'Patron still waits');
});
