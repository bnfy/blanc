// Use the real desktop documents. Only the profile and native window are test doubles.
import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const assets = new URL('../blanc/island/', import.meta.url);
const origin = 'https://island.test';
let browser;
after(() => browser?.close());

async function open(t, path) {
  browser ??= await chromium.launch({chromiumSandbox: true, ...(fs.existsSync(chromium.executablePath())
    ? {executablePath: chromium.executablePath()} : {channel: 'chrome'})});
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, colorScheme: 'light', reducedMotion: 'reduce'});
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = new URL(url.pathname.slice(1), assets);
    return url.origin === origin && file.href.startsWith(assets.href) && fs.existsSync(file)
      ? route.fulfill({path: fileURLToPath(file)}) : route.abort();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', {value: 'MacIntel'});
    window.chrome ??= {};
    const tab = {id: '1', url: 'https://example.test/', title: 'Example', bookmarked: false};
    const icon = document.createElement('canvas');
    icon.width = icon.height = 16;
    icon.getContext('2d').fillRect(2, 2, 12, 12);
    const sites = Array.from({length: 12}, (_, i) => ({
      key: i + '.test', title: 'Site ' + i, url: 'https://' + i + '.test/', favicon: i ? null : icon.toDataURL(),
    }));
    window.chrome.send = (kind, [id, method]) => {
      if (kind === 'blancNewTab') {
        const values = {pinsList: {pins: sites.slice(0, 3), max: 12}, bookmarks: [], groupsRead: [],
          topSites: sites, layoutRead: 'billboard', widgetsRead: {shortcutCount: 12}, clockRead: {},
          sentItems: [], remoteDevices: []};
        queueMicrotask(() => window.blancNewTabReply(id, true, values[method] ?? null));
        return;
      }
      if (method === 'toggleBookmark') tab.bookmarked = !tab.bookmarked;
      const values = {snapshot: {activeTabId: tab.id, groups: [], splits: [], closed: [], extensionsWidth: 0, tabs: [{...tab}]},
        syncSurface: [], toggleBookmark: true, spaceMeta: {meta: {}, elsewhere: [], held: []}};
      queueMicrotask(() => window.blancPrototypeReply(id, true, values[method] ?? null));
    };
    if (['/index.html', '/overlay.html', '/permission.html'].includes(location.pathname))
      window.browserAPI = parent.BlancPrototypeHost.apiForDocument(document);
    window.BlancBrowserApi = {invoke: async () => null};
  });
  await page.goto(origin + path);
  return page;
}

test('Billboard keeps two rows of six, accessible titles and pin controls on compact tiles', async t => {
  const page = await open(t, '/pages/newtab.html');
  await page.waitForSelector('#bbFavorites .bb-site:nth-child(12)');
  const link = page.locator('#bbFavorites .bb-fav').first();
  await link.locator('.tile.monochrome').waitFor();
  assert.equal(await link.getAttribute('title'), 'Site 0');
  assert.match(await link.getAttribute('aria-label'), /Site 0/);
  assert.equal(await link.locator('.label').isVisible(), false);
  const boxes = await page.locator('#bbFavorites .bb-fav').evaluateAll(links =>
    links.map(el => el.getBoundingClientRect().toJSON()));
  assert.ok(Math.abs(boxes[0].width - 61.2) < .1 && boxes[0].height === boxes[0].width);
  assert.equal(boxes[5].top, boxes[0].top);
  assert.ok(boxes[6].top > boxes[0].bottom);
  const pin = page.locator('#bbFavorites .bb-site-pin').first();
  assert.equal(await pin.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
  await link.focus();
  assert.equal(await pin.evaluate(el => getComputedStyle(el).pointerEvents), 'auto');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  assert.equal(await link.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(47, 39, 32)');
  assert.equal(await link.locator('.tile').evaluate(el => getComputedStyle(el).filter), 'invert(1)');
});

test('the same marker follows the saved state in both Islands without covering the Mac glass', async t => {
  const page = await open(t, '/host.html');
  const strip = page.frameLocator('#strip'), panel = page.frameLocator('#overlay');
  const heart = strip.locator('#pillHeart');
  await heart.waitFor();
  await page.evaluate(() => window.blancPrototypeEvent('nativeGlass', true));
  const glass = strip.locator('#islandPill[data-native-glass="on"]');
  assert.equal(await glass.evaluate(el => getComputedStyle(el, '::after').backgroundColor), 'rgba(0, 0, 0, 0)');
  const glyph = button => button.locator('svg').evaluate(el => {
    const s = getComputedStyle(el);
    return [s.maskImage.includes('favorite-marker.svg'), s.maskPosition, s.backgroundColor];
  });
  assert.equal((await glyph(heart))[1], '50% 0%');
  await heart.click();
  await strip.locator('#pillHeart.on').waitFor();
  const saved = [true, '50% 100%', 'rgb(240, 74, 10)'];
  assert.deepEqual(await glyph(heart), saved);
  await page.evaluate(() => window.BlancPrototypeHost.api.openIsland());
  const openHeart = panel.locator('#heartBtn');
  await panel.locator('#heartBtn.favorited').waitFor();
  assert.deepEqual(await glyph(openHeart), saved);
  await openHeart.click();
  await panel.locator('#heartBtn:not(.favorited)').waitFor();
  assert.equal((await glyph(openHeart))[1], '50% 0%');
});
