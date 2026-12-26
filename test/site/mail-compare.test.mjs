// BLANC_SITE_URL=http://127.0.0.1:4322 node --test test/site/mail-compare.test.mjs
//
// /mail/compare: Blancmail next to Proton Mail, Gmail, Apple Mail & iCloud+,
// Mimestream, Spark, HEY and Superhuman. Warm paper and Allo throughout, with
// category filtering, head-to-head focus (?vs=<id>), candid caveats and
// first-party source links.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const data = JSON.parse(readFileSync(new URL('../../site/src/data/mail-compare.json', import.meta.url), 'utf8'));

let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });

async function openPage(path, width = 1440, options = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort());
  await page.addInitScript(() => { try { localStorage.setItem('measurement-consent-v2', 'denied'); } catch {} });
  await page.goto(`${baseURL}${path}`);
  await page.evaluate(() => document.fonts.ready);
  return { page, context };
}

const menu = '[data-peer-select]';
const full = '#full-comparison';
const selected = page => page.locator('[data-peer-option][aria-selected=true]').getAttribute('data-peer-option');
async function pick(page, id) {
  await page.locator(menu).click();
  await page.locator('[data-peer-option="' + id + '"]').click();
  assert.equal(await page.locator(menu).getAttribute('aria-expanded'), 'false');
}
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('the default compares Blancmail and Proton with three short answers, four stamp topics and optional detail', async () => {
  const { page, context } = await openPage('/mail/compare');
  try {
    assert.equal(await selected(page), 'proton');
    assert.deepEqual(await page.locator('[data-peer-option]').evaluateAll(options => options.map(o => o.dataset.peerOption)), data.columns.slice(1).map(c => c.id));
    assert.equal(await page.locator('h1 [data-peer-name]').innerText(), 'Proton Mail');
    assert.equal(await page.locator('.mc-glance tbody:visible tr').count(), 3);
    assert.equal(await page.locator('.mc-glance tbody:visible td:visible').count(), 6);
    assert.equal(await page.locator('.mc-chart').isVisible(), false);
    assert.equal(await page.locator('.mc-print').evaluateAll(images => images.length === 4 && images.every(i => i.naturalWidth > 0)), true);
    assert.equal(await page.locator('#download .mail-mac-link').innerText(), 'Download Mac beta');
    assert.match(await page.locator('#download .mail-desktop-note').innerText(), /Mac beta/);
    const look = await page.evaluate(() => ({
      bg: getComputedStyle(document.querySelector('.mail-compare')).backgroundColor,
      buttonBg: getComputedStyle(document.querySelector('#download .mail-mac-link')).backgroundColor,
      buttonColor: getComputedStyle(document.querySelector('#download .mail-mac-link')).color,
      h1Font: getComputedStyle(document.querySelector('h1')).fontFamily.split(',')[0],
      h1Weight: getComputedStyle(document.querySelector('h1')).fontWeight,
    }));
    assert.equal(look.bg, 'rgb(248, 244, 233)');
    assert.equal(look.buttonBg, 'rgb(35, 28, 17)');
    assert.equal(look.buttonColor, 'rgb(253, 252, 249)');
    assert.equal(look.h1Font.replaceAll('"', ''), 'Allo Display');
    assert.match(await page.locator('.mc-offers').innerText(), /five accounts in total/);
    assert.equal(await page.locator('.mc-offers a').last().getAttribute('href'), '/mail/address');
    assert.equal(look.h1Weight, '900');
    await page.locator('#sources summary').click();
    assert.equal(await page.locator('.mc-source-group a:visible').count(), data.sources.length);
  } finally { await context.close(); }
});

test('the picker supports keyboard navigation, dismissal and a visible selection without a box around the headline', async () => {
  const { page, context } = await openPage('/mail/compare', 390);
  try {
    const trigger = page.locator(menu);
    const list = page.getByRole('listbox');
    await trigger.focus();
    assert.equal(await trigger.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
    await page.keyboard.press('ArrowDown');
    assert.equal(await list.isVisible(), true);
    assert.ok(await list.evaluate(el => el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth));
    await page.keyboard.press('End');
    await page.keyboard.press('Escape');
    assert.equal(await selected(page), 'proton');
    assert.equal(await trigger.evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await selected(page), 'gmail');
    assert.equal(await list.isVisible(), false);
    await trigger.click();
    await page.locator('.mc-versus').click();
    assert.equal(await list.isVisible(), false);
    await page.setViewportSize({ width: 844, height: 390 });
    await pick(page, 'superhuman');
    await trigger.click();
    assert.ok(await list.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    assert.ok(await list.locator('[aria-selected=true]').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
  } finally { await context.close(); }
});

test('the service picker, direct URLs, detail switch and stamps work on phone and desktop', async () => {
  for (const width of [320, 1440]) {
    const { page, context } = await openPage('/mail/compare?vs=gmail#chart-title', width);
    try {
      assert.equal(await selected(page), 'gmail');
      for (const { id, name } of data.columns.slice(1)) {
        await pick(page, id);
        assert.equal(new URL(page.url()).searchParams.get('vs'), id);
        assert.equal(await page.locator('.mc-glance [data-peer-name]').innerText(), name);
        assert.ok(await fits(page), name);
        assert.ok(await page.locator('.mc-choose').evaluate(el => el.getBoundingClientRect().right <= innerWidth), name);
      }
      await pick(page, 'proton');
      for (const { id, rows } of data.groups) {
        const button = page.locator('[data-topic="' + id + '"]');
        await button.click();
        assert.equal(await button.getAttribute('aria-pressed'), 'true');
        const group = page.locator('.mc-glance tbody:visible');
        assert.equal(await group.getAttribute('data-facts'), id);
        assert.equal(await group.locator('tr').count(), rows.filter(row => row !== 'kind').length);
        assert.ok(await fits(page));
      }
      await page.locator('[data-topic=privacy]').click();
      await page.locator('[data-expand]:visible').click();
      assert.match(await page.locator('.mc-glance').innerText(), /Other mail can be read by the server/);
      const firstSource = page.locator('.mc-glance .mc-cites a:visible').first();
      assert.equal(await firstSource.getAttribute('href'), data.sources.find(s => s.id === 'proton-encryption').url);
      await page.locator('[data-expand]:visible').click();
      assert.doesNotMatch(await page.locator('.mc-glance').innerText(), /Other mail can be read by the server/);
    } finally { await context.close(); }
  }
});

test('the full chart filters product rows, switches topics and expands the original answers', async () => {
  for (const width of [320, 390, 768, 1440]) {
    const { page, context } = await openPage('/mail/compare?vs=all#full-comparison', width);
    try {
      const products = () => page.locator('[data-product]:visible').evaluateAll(groups => groups.map(g => g.dataset.product));
      assert.equal(await page.locator(full).evaluate(el => el.open), true);
      assert.equal((await products()).length, 8);
      for (const filter of ['services','apps','all']) {
        await page.locator('[data-category="' + filter + '"]').click();
        assert.deepEqual(await products(), data.columns.filter(c => filter === 'all' || c.categories.includes(filter)).map(c => c.id));
      }
      const toggle = page.locator('[data-product=proton] [data-reveal]');
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
      for (const {id, rows} of data.groups) {
        await page.locator('[data-section=' + id + ']').click();
        const keys = rows.filter(key => key !== 'kind');
        const actual = await page.locator('#answers-proton dd:visible > span').allTextContents();
        assert.deepEqual(actual, keys.map(key => data.rows.find(r => r.id === key).cells.proton.text));
        assert.equal(await page.locator('.mc-product td:visible').count(), 8 * keys.length);
        assert.ok(await fits(page), id + ' ' + width);
        assert.ok(await page.locator('#mc-chart').evaluate(el => el.scrollWidth <= el.clientWidth + 1), id);
      }
      await toggle.click();
      assert.equal(await page.locator('#answers-proton').isVisible(), false);
      await page.locator('[data-product=spark] [data-reveal]').click();
      await page.locator('#answers-spark td > a').click();
      await page.waitForURL(/vs=spark/);
      assert.equal(await selected(page), 'spark');
    } finally { await context.close(); }
  }
});

test('all 12 answers per product and the sources remain available without scripts', async () => {
  const { page, context } = await openPage('/mail/compare', 320, { javaScriptEnabled:false });
  try {
    assert.equal(await page.locator('.mc-toolbar').isVisible(), false);
    await page.locator(full + ' summary').click();
    for (const {id} of data.columns) {
      const group = page.locator('#answers-' + id);
      assert.equal(await group.locator('p > span').innerText(), data.rows[0].cells[id].text);
      assert.deepEqual(await group.locator('dd:visible > span').allTextContents(), data.rows.slice(1).map(row => row.cells[id].text));
      const links = await group.locator('.mc-cites a:visible').evaluateAll(items => items.map(a => [a.textContent, a.getAttribute('href')]));
      const expected = data.rows.flatMap(row => row.cells[id].sources.map(key => {
        const index = data.sources.findIndex(source => source.id === key);
        return [String(index + 1), data.sources[index].url];
      }));
      assert.deepEqual(links, expected, id);
    }
    await page.locator('#sources summary').click();
    assert.equal(await page.locator('.mc-source-group a:visible').count(), data.sources.length);
    assert.ok(await fits(page));
  } finally { await context.close(); }
});
