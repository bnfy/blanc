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

test('/mail/compare renders warm paper, Allo typography, seven direct comparisons, 12 rows and all first-party sources', async () => {
  const { page, context } = await openPage('/mail/compare', 1440);
  try {
    assert.equal(await page.locator('h1').innerText(), 'How Blancmail compares.');
    assert.equal(await page.locator('.mc-closing .mail-mac-link').innerText(), 'Download Mac beta');
    assert.match(await page.locator('.mc-closing .mail-desktop-note').innerText(), /Mac beta/);
    assert.match(await page.locator('.mc-table').innerText(), /Mac beta/);
    assert.deepEqual(await page.locator('.mc-quick a').evaluateAll(links => links.map(a => a.search)), data.columns.slice(1).map(c => '?vs='+c.id));
    assert.equal(await page.locator('.mc-table thead th[data-col]').count(), 8);
    assert.equal(await page.locator('.mc-table tbody tr[data-row]').count(), 12);
    assert.equal(await page.locator('.mc-source-group a').count(), data.sources.length);

    const look = await page.evaluate(() => ({
      bg: getComputedStyle(document.querySelector('.mail-compare')).backgroundColor,
      buttonBg: getComputedStyle(document.querySelector('.mc-closing .mail-mac-link')).backgroundColor,
      buttonColor: getComputedStyle(document.querySelector('.mc-closing .mail-mac-link')).color,
      h1Font: getComputedStyle(document.querySelector('h1')).fontFamily.split(',')[0],
      h1Weight: getComputedStyle(document.querySelector('h1')).fontWeight,
      overflow: document.documentElement.scrollWidth - innerWidth,
    }));
    // Champagne's muted surface and ink (owner, December 9, 2026).
    assert.equal(look.bg, 'rgb(248, 244, 233)');
    assert.equal(look.buttonBg, 'rgb(35, 28, 17)');
    assert.equal(look.buttonColor, 'rgb(253, 252, 249)');
    assert.equal(look.h1Font, 'Allo');
    assert.equal(look.h1Weight, '900');
    assert.ok(look.overflow <= 0, `desktop overflow ${look.overflow}`);
  } finally { await context.close(); }
});

test('category filters narrow to Email services or Email apps while keeping Blancmail first', async () => {
  const { page, context } = await openPage('/mail/compare', 1440);
  try {
    const visibleCols = () => page.evaluate(() =>
      [...document.querySelectorAll('.mc-table thead th[data-col]')].filter(th => !th.hidden).map(th => th.dataset.col)
    );
    assert.equal((await visibleCols()).length, 8);

    await page.locator('[data-mc-filter="services"]').click();
    assert.deepEqual(await visibleCols(), ['blancmail', 'proton', 'gmail', 'apple', 'hey']);

    await page.locator('[data-mc-filter="apps"]').click();
    assert.deepEqual(await visibleCols(), ['blancmail', 'apple', 'mimestream', 'spark', 'superhuman']);

    await page.locator('[data-mc-filter="all"]').click();
    assert.equal((await visibleCols()).length, 8);
  } finally { await context.close(); }
});

test('head-to-head focus works via column headers and ?vs= query parameter across desktop and phone', async () => {
  for (const width of [390, 1440]) {
    const { page, context } = await openPage('/mail/compare?vs=proton', width);
    try {
      const visibleCols = () => page.evaluate(() =>
        [...document.querySelectorAll('.mc-table thead th[data-col]')].filter(th => !th.hidden).map(th => th.dataset.col)
      );
      assert.deepEqual(await visibleCols(), ['blancmail', 'proton']);
      assert.equal(await page.locator('[data-mc-col-btn="proton"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('[data-mc-reset]').isVisible(), true);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px vs overflow`);

      await page.locator('[data-mc-reset]').click();
      assert.equal((await visibleCols()).length, 8);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px full overflow`);

      await page.locator('[data-mc-col-btn="superhuman"]').click();
      assert.deepEqual(await visibleCols(), ['blancmail', 'superhuman']);
      assert.equal(await page.locator('[data-mc-col-btn="superhuman"]').getAttribute('aria-pressed'), 'true');
    } finally { await context.close(); }
  }
});

test('without JavaScript the full 8-column table remains readable on narrow phones without page overflow', async () => {
  const { page, context } = await openPage('/mail/compare', 320, { javaScriptEnabled: false });
  try {
    assert.equal(await page.locator('.mc-table thead th[data-col]').count(), 8);
    assert.equal(await page.locator('[data-mc-controls]').isVisible(), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } finally { await context.close(); }
});
