import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const path = '/features/tab-groups';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => browser?.close());

async function open(t, width, options = {}) {
  const page = await browser.newPage({ viewport: {width, height: 870}, reducedMotion: 'reduce', ...options });
  const errors = [];
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  page.setDefaultTimeout(6500);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === new URL(base).origin ? r.continue() : r.abort());
  assert.equal((await page.goto(base + path)).status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const width of [320, 390, 820, 1440]) {
  test('Rename, color, fold and reset sample groups at ' + width, async t => {
    const page = await open(t, width, {hasTouch: width < 800});
    const choose = locator => width < 800 ? locator.tap() : locator.click();
    const sample = page.getByRole('group', {name:'Sample tab groups'});
    const group = sample.locator('.group-band-demo').first();
    const title = group.locator('.group-toggle');
    const colors = group.getByRole('radio');
    await choose(page.getByRole('link', {name:'Try it', exact:true}));
    assert.equal(page.url(), base + path + '#group-behavior-title');
    assert.equal(await colors.count(), 9);
    assert.equal(await group.getByRole('radio', {name:'Iris'}).isChecked(), true);
    await choose(group.getByRole('radio', {name:'Sky'}));
    assert.equal(await group.evaluate(el => el.style.getPropertyValue('--swatch')), '#376694');
    const name = group.getByRole('textbox', {name:'Group name'});
    await name.fill('Longboarding');
    await choose(group.getByRole('button', {name:'Done'}));
    assert.match(await title.innerText(), /Longboarding/);
    assert.equal(await group.locator('li:visible').count(), 3);
    await choose(title);
    assert.equal(await title.getAttribute('aria-expanded'), 'false');
    assert.equal(await group.locator('li:visible').count(), 0);
    assert.equal(await group.locator('.group-tucked').innerText(), '3 tabs tucked away');
    await choose(title);
    assert.equal(await group.locator('li:visible').count(), 3);
    await choose(group.getByRole('button', {name:'Group options for Longboarding'}));
    await choose(group.getByRole('radio', {name:'No color'}));
    assert.equal(await title.locator('i').isVisible(), false);
    await name.fill('W'.repeat(40));
    await name.press('Enter');
    assert.ok(await sample.evaluate(el => el.scrollWidth <= el.clientWidth));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await choose(sample.getByRole('button', {name:'Reset demo'}));
    assert.equal(await name.inputValue(), 'Skate spots');
    assert.equal(await group.getByRole('radio', {name:'Iris'}).isChecked(), true);
    assert.equal(await sample.locator('.group-toggle[aria-expanded=true]').count(), 1);
  });
}

test('The editor checks duplicates, supports keyboard controls and keeps changes local', async t => {
  const page = await open(t, 1280);
  const group = page.locator('.group-band-demo').nth(1);
  const toggle = group.locator('.group-toggle');
  const options = group.locator('.group-more');
  await options.press('Enter');
  const name = group.getByRole('textbox');
  assert.equal(await name.evaluate(el => document.activeElement === el), true);
  for (const invalid of ['   ', '  sKATE SPOTS ']) {
    await name.fill(invalid);
    assert.equal(await name.evaluate(el => el.checkValidity()), false);
  }
  await name.press('Escape');
  assert.equal(await options.evaluate(el => document.activeElement === el), true);
  await toggle.click({button:'right'});
  assert.equal(await name.inputValue(), 'Film crew');
  await group.getByRole('radio', {name:'Clay'}).press('ArrowRight');
  assert.equal(await group.getByRole('radio', {name:'Sand'}).isChecked(), true);
  await name.fill('  Edit  ');
  await name.press('Enter');
  await toggle.press('Space');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(await toggle.locator('b').textContent(), 'Edit');
  await page.reload();
  assert.equal(await toggle.locator('b').textContent(), 'Film crew');
});

test('Guide preserves old targets, platform labels, related guides and share metadata', async t => {
  const page = await open(t, 1200);
  for (const id of ['groups-title','group-behavior-title','group-work-title','groups-note-title','groups-close-title']) {
    assert.equal(await page.locator('#' + id).count(), 1, id);
  }
  for (const href of ['/features/island','/features/command-palette','/features/reopen-closed-tabs','/download#betas','/support#tab-groups']) {
    assert.equal(await page.locator('main a[href="' + href + '"]').count(), 1, href);
  }
  assert.equal(await page.locator('meta[property="og:image"]').getAttribute('content'), 'https://blanc.day/feature-tab-groups.png?blanc-2');
  assert.deepEqual(await page.locator('.group-step small').allInnerTexts(), await page.locator('.group-toggle small').allInnerTexts());
  const mod = await page.evaluate(() => /Win|Linux/.test(navigator.platform) ? 'Ctrl+' : '⌘');
  assert.equal(await page.locator('.group-step small').first().innerText(), mod + '1');
  assert.equal(await page.locator('.groups-art *').evaluateAll(els => els.flatMap(el => el.getAnimations()).length), 0);
});
