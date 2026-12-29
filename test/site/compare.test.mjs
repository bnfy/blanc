import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { chromium, webkit } from 'playwright';
import data from '../../site/src/data/compare.json' with { type: 'json' };

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });

async function open(width, javaScriptEnabled = true, userAgent) {
  const page = await browser.newPage({ viewport: { width, height: 810 }, javaScriptEnabled, userAgent, reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort());
  if (javaScriptEnabled) await page.addInitScript(() => localStorage.setItem('measurement-consent-v2', 'denied'));
  await page.goto(baseURL + '/compare');
  await page.evaluate(() => document.fonts.ready);
  return page;
}

test('desktop and phone show one alternative alongside Blanc, with or without scripting', async () => {
  for (const [width, js] of [[1280, true], [390, true], [320, false]]) {
    const page = await open(width, js);
    try {
      assert.equal(await page.locator('input:checked[name="browser"]').getAttribute('value'), 'crest');
      for (const other of data.columns.slice(1)) {
        await page.locator('.compare-switch label').filter({ hasText: other.name }).click();
        const chart = page.locator('#comparison');
        assert.deepEqual(await chart.locator('thead [data-col]:visible').allInnerTexts(), ['Blanc 2 beta', other.name]);
        assert.equal(await chart.locator('tbody td:visible').count(), data.rows.length * 2);
        const columns = await chart.locator('tbody tr:has(td)').evaluateAll(rows => rows.map(row =>
          [...row.querySelectorAll('td')].filter(td => td.offsetWidth).map(td => td.dataset.col)));
        for (const pair of columns) assert.deepEqual(pair, ['blanc', other.id]);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      await page.locator('.compare-hero a').click();
      await page.locator('.compare-sources[open]').waitFor();
      const links = await page.locator('.compare-sources a').evaluateAll(links => links.map(link => link.href));
      for (const tag of Object.values(data.checkedAgainst)) assert.ok(links.some(url => url.endsWith('/' + tag)));
      for (const { url } of data.sources) assert.ok(links.includes(url));
      const checked = await page.locator('main time').allInnerTexts();
      const date = new Date(data.checked + 'T00:00:00Z').toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
      const sourceDate = new Date(data.sourcesChecked + 'T00:00:00Z').toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
      assert.deepEqual(checked, [date, date, sourceDate]);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } finally { await page.close(); }
  }
});

test('the keyboard changes the comparison and the sticky headings stay clear of the picker', async () => {
  const page = await open(390);
  try {
    await page.getByRole('radio', { name: 'Crest' }).focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('thead th[data-col="helium"]').isVisible(), true);
    await page.evaluate(() => scrollTo(0, 800));
    const picker = await page.locator('.compare-switch').boundingBox();
    const heading = await page.locator('#comparison thead').boundingBox();
    assert.ok(picker.y >= 0 && picker.y + picker.height <= heading.y && heading.y < 120);
    await page.locator('a[href="/support#beta-player"]').click();
    await page.locator('#beta-player[open]').waitFor();
  } finally { await page.close(); }
});

test('the beta CTA honors desktop platform detection', async () => {
  for (const [userAgent, id] of [['Macintosh', 'beta'], ['Windows NT 10.0', 'beta-windows'], ['Linux x86_64', 'beta-linux']]) {
    const page = await open(1280, true, userAgent);
    try {
      await page.getByRole('link', { name: 'Download Blanc 2 beta' }).click();
      await page.locator('#' + id + ' [data-download-link]').first().waitFor();
    } finally { await page.close(); }
  }
});
