import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { sections } from '../../site/src/data/blanc-2-shortcuts.mjs';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const url = base + '/features/command-palette';
const rows = sections.flatMap(section => section.rows);
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => browser?.close());

async function open(t, width, options = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', ...options });
  t.after(() => context.close());
  await context.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(6500);
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const width of [320, 390, 820, 1440]) {
  test('Shortcuts fit and match the selected platform at ' + width, async t => {
    const page = await open(t, width);
    const expand = page.locator('.key-expand');
    await expand.click();
    for (const os of ['Mac', 'Windows', 'Linux']) {
      await page.getByRole('radio', { name: os, exact: true }).check();
      const active = page.locator('.key-platform :checked + span');
      await page.getByRole('radio', { name: os, exact: true }).hover();
      assert.equal(await active.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 189, 86)');
      const field = os === 'Mac' ? 'mac' : 'other';
      const shown = await page.locator('.key-row:visible').evaluateAll(items => items.map(item => [
        item.dataset.action,
        ...[...item.querySelectorAll('kbd')].filter(k => k.offsetWidth).map(k =>
          [...k.querySelectorAll('[aria-hidden]')].map(cap => cap.textContent).join(' ')),
      ]));
      assert.deepEqual(shown, rows.filter(row => row[field] || row.command)
        .map(row => [row.id, ...(row[field]?.split('|') || [])]), os);
      assert.equal(await page.locator('.key-row code:visible').count(), 33);
      const overflow = await page.evaluate(() => [...document.querySelectorAll(
        'html, .key-row, .key-row dd, .key-group, .key-platform, .key-options, .guide-intro h1, .key-search'
      )].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className || el.tagName));
      assert.deepEqual(overflow, [], os);
    }
    await expand.click();
    assert.equal(await page.locator('.key-group[open]').count(), 0);
  });
}

test('Search matches command names, key symbols and names, and preserves platform choice on reset', async t => {
  const page = await open(t, 1280);
  await page.getByRole('radio', { name: 'Mac' }).check();
  const search = page.getByRole('searchbox', { name: 'Find a shortcut or command' });
  for (const query of ['⌘⇧C', 'Cmd Shift C', 'Shift + Command + C', '/copy clean']) {
    await search.fill(query);
    assert.equal(await page.locator('.key-row:visible').count(), 1, query);
    assert.ok(await page.locator(query === '/copy clean' ? '[data-action="copy-clean-link"]' : '[data-action="copy-link"]').isVisible());
  }
  await page.getByRole('radio', { name: 'Windows' }).check();
  assert.equal(await page.locator('.key-row .chords:visible').count(), 0);
  assert.ok(await page.getByText('/copy clean', { exact: true }).first().isVisible());
  await search.fill('alt+d');
  assert.ok(await page.locator('[data-action="address"]').isVisible());
  await search.fill('/1password');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  assert.equal(await search.inputValue(), '');
  assert.equal(await search.evaluate(el => document.activeElement === el), true);
  assert.ok(await page.getByRole('radio', { name: 'Windows' }).isChecked());
  assert.equal(page.url(), url);
});

test('The 1–9 tab range matches individual shortcuts and keeps 0 for resetting zoom', async t => {
  const page = await open(t, 1280);
  const search = page.getByRole('searchbox');
  for (const [os, modifier] of [['Mac', '⌘'], ['Windows', 'Ctrl+'], ['Linux', 'Ctrl ']]) {
    await page.getByRole('radio', { name: os }).check();
    for (const key of [...'1234567890', '1–9']) {
      await search.fill(modifier + key);
      assert.equal(await page.locator('.key-row:visible').getAttribute('data-action'),
        key === '0' ? 'zoom-reset' : 'tab-1', modifier + key);
    }
  }
});

test('Filtering by action type shows only working controls and commands', async t => {
  const page = await open(t, 390);
  await page.locator('[data-mode="commands"]').click();
  assert.equal(await page.locator('.key-row:visible').count(), 33);
  assert.equal(await page.locator('.key-row .chords:visible').count(), 0);
  await page.locator('.key-search input').fill('group');
  assert.ok(await page.locator('[data-action="/group"]').isVisible());
  await page.locator('button[data-mode="shortcuts"]').click();
  assert.equal(await page.locator('.key-row code:visible').count(), 0);
  assert.ok(await page.locator('[data-action="next-group"]').isVisible());
  assert.equal(await page.locator('[data-action="/group"]').isVisible(), false);
  await page.locator('.key-search input').fill('');
  await page.locator('button[data-mode="all"]').click();
  assert.equal(await page.locator('.key-group[open]').count(), 1);
});

test('Platform switch and native disclosures work without JavaScript', async t => {
  const page = await open(t, 375, { javaScriptEnabled: false });
  assert.ok(await page.locator('.key-search').isHidden());
  await page.getByText('Pages & links', { exact: true }).click();
  const clean = page.locator('[data-action="copy-clean-link"]');
  assert.ok(await clean.locator('kbd:visible').isVisible());
  await page.getByRole('radio', { name: 'Linux' }).check();
  assert.equal(await clean.locator('kbd:visible').count(), 0);
  assert.equal(await clean.locator('code').innerText(), '/copy clean');
  assert.equal(await page.locator('.guide-button').getAttribute('href'), '/download#betas');
});

test('Guide links open the right version and retain the original deep links', async t => {
  const page = await open(t, 1024);
  await page.locator('.key-art').click();
  assert.equal(page.url(), url + '#jump-title');
  await page.locator('.guide-end a[href="/support#command-palette"]').click();
  await page.locator('details#command-palette[open]').waitFor({ state: 'visible' });
  await page.locator('#command-palette a[href="/features/command-palette"]').click();
  await page.locator('.keys-guide').waitFor({ state: 'visible' });
  assert.equal(page.url(), url);
});
