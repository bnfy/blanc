import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import TabSections from '../blanc/island/tab-sections.js';

const root = new URL('../blanc/island/', import.meta.url);
const origin = 'https://mahjong.test';
let browser;
after(() => browser?.close());

async function openGame(t, {privateTab = false, locale = 'en'} = {}) {
  browser ??= await chromium.launch({chromiumSandbox: true, ...(fs.existsSync(chromium.executablePath())
    ? {executablePath: chromium.executablePath()} : {channel: 'chrome'})});
  const page = await browser.newPage({locale, reducedMotion: 'reduce', viewport: {width: 1230, height: 754}});
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/ui-language.js') return route.fulfill({body: '', contentType: 'application/javascript'});
    const file = new URL(url.pathname.slice(1), root);
    return file.href.startsWith(root.href) && fs.existsSync(file)
      ? route.fulfill({path: fileURLToPath(file)}) : route.abort();
  });
  await page.goto(origin + '/pages/mahjong.html' + (privateTab ? '?private=1' : ''));
  await page.waitForSelector('.mj-tile:visible');
  await page.evaluate(() => document.fonts.ready);
  return page;
}

test('Mahjong shows its public name in the Island without exposing the deal or private query', () => {
  const url = 'chrome://blanc-prototype/pages/mahjong.html';
  assert.equal(TabSections.locationLabel(url), 'blanc://mahjong');
  assert.equal(TabSections.locationLabel(url + '?private=1&game=123#deal=456', {stripWww: true}), 'blanc://mahjong');
  assert.equal(TabSections.locationLabel(url + '.other'), 'blanc-prototype');
  assert.equal(TabSections.locationLabel('https://blanc-prototype/pages/mahjong.html'), 'blanc-prototype');
});

test('Classic progress follows a keyboard match, restore and undo, and Zen hides the clock', async t => {
  const page = await openGame(t);
  const progress = () => page.locator('#mjPairs').evaluate(el => Number(el.style.getPropertyValue('--mj-complete')));
  for (const id of ['mjSetup', 'mjSourceRandom', 'mjModeClassic', 'mjLayoutTurtle', 'mjStart']) {
    await page.click('#' + id);
  }
  assert.equal(await progress(), 0);
  await page.click('#mjHint');
  const ids = await page.locator('.mj-tile.hinted').evaluateAll(tiles => tiles.map(t => t.dataset.i));
  assert.equal(ids.length, 2);
  for (const id of ids) await page.locator('.mj-tile[data-i="' + id + '"]').press('Enter');
  await page.waitForFunction(() => Number(document.querySelector('#mjPairs').style.getPropertyValue('--mj-complete')) > 0);
  assert.ok(Math.abs(await progress() - 1 / 72) < 1e-6);
  await page.reload();
  await page.waitForSelector('.mj-tile:visible');
  assert.ok(Math.abs(await progress() - 1 / 72) < 1e-6);
  await page.click('#mjUndo');
  assert.equal(await progress(), 0);
  await page.click('#mjSetup');
  await page.check('#mjZen');
  await page.click('#mjStart');
  assert.ok(await page.isHidden('#mjTimeMeter'));
  assert.ok(await page.isVisible('#mjPairs'));
});

test('private Burst keeps a clear rail and four slots, with a contained translated Records sheet', async t => {
  const page = await openGame(t, {privateTab: true, locale: 'es'});
  assert.ok(await page.isVisible('#mjPrivateChip'));
  assert.equal(await page.locator('.mj-title').getAttribute('href'), 'blanc://newtab/?private=1');
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('.mj-win-mark, .mj-celebrate-mark')]
    .every(img => img.src.endsWith('/icons/blanc-2.svg') && img.naturalWidth)));
  for (const id of ['mjSetup', 'mjModeTray', 'mjStart']) await page.click('#' + id);
  assert.equal(await page.locator('.mj-tray-slot:visible').count(), 4);
  for (const [width, height] of [[1230, 754], [1000, 660], [1000, 611], [640, 412], [512, 340], [390, 728]]) {
    await page.setViewportSize({width, height});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const geometry = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const frame = rect('.mj-board-frame');
      const dock = rect('.mj-dock');
      return {
        overflow: document.body.scrollWidth - innerWidth,
        fits: dock.top >= frame.top && dock.bottom <= frame.bottom &&
          [...document.querySelectorAll('.mj-tile')].every(el => el.getBoundingClientRect().left > dock.right),
      };
    });
    assert.ok(geometry.overflow <= 1, 'tooltips fit at ' + width);
    if (width >= 1000) assert.ok(geometry.fits, 'desktop dock fits at ' + height);
    await page.click('#mjRecords');
    assert.ok(await page.locator('.mj-records-card').evaluate(el =>
      el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().bottom <= innerHeight + 1));
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'mjRecords');
  }
});

test('the last match fills the progress bar and leaves the win sheet unobstructed', async t => {
  const page = await openGame(t);
  for (const id of ['mjSound', 'mjSetup', 'mjSourceRandom', 'mjModeClassic', 'mjLayoutPeaks', 'mjStart']) {
    await page.click('#' + id);
  }
  // Play the engine's solvable deal using the normal click path, with no state mutation.
  await page.evaluate(async () => {
    const {solution} = window.MahjongEngine.generateDeal({layoutId: game.layoutId, seed: game.seed});
    for (const [first, second] of solution) {
      for (const index of [first, second]) document.querySelector('.mj-tile[data-i="' + index + '"]').click();
      if (document.querySelector('#mjBoard[aria-busy]')) {
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    }
  });
  await page.waitForSelector('#mjWin');
  const result = await page.evaluate(() => {
    const card = document.querySelector('#mjWin');
    return {
      progress: document.querySelector('#mjPairs').style.getPropertyValue('--mj-complete'),
      glow: [...document.querySelectorAll('.mj-match-mark')].some(el => el.checkVisibility({visibilityProperty: true})),
      fits: card.scrollHeight <= card.clientHeight + 1,
    };
  });
  assert.deepEqual(result, {progress: '1', glow: false, fits: true});
  await page.click('#mjWinNew');
  assert.ok(await page.isVisible('.mj-tile:first-child'));
});
