import assert from 'node:assert/strict';
import { test } from 'node:test';
import { baseURL, contextFor, openDemos } from './features-fixture.mjs';

const guides = ['island', 'start-page', 'glance', 'ad-blocking', 'private-tabs', 'command-palette', 'mouse-gestures',
  'reopen-closed-tabs', 'tab-groups', 'spaces', 'vertical-tabs', 'quiet-tabs', 'profiles', 'sync', 'security'];
const keptIds = ['features-title', 'island', '1password', 'start-page', 'glance', 'ad-blocking', 'private-tabs', 'commands',
  'mouse-gestures', 'reopen-closed-tabs', 'tab-groups', 'workspaces', 'vertical-tabs', 'quiet-tabs', 'profiles', 'sync',
  'security', 'small-details-title', 'feature-patron-title', 'feature-close-title'];

test('Blanc 2 preview switches by keyboard and keeps all eight pins usable on desktop and phone', async () => {
  for (const [width, javaScriptEnabled] of [[320, false], [390, true], [840, true], [1280, true]]) {
    const context = await contextFor({ viewport: { width, height: 900 }, javaScriptEnabled });
    const page = await context.newPage();
    try {
      await page.goto(baseURL + '/features');
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator('h1').textContent(), 'Blanc 2 features');
      assert.equal(await page.locator('.legacy-demos[open]').count(), 0);
      const bangs = page.locator('#guides a[href="/bangs"]');
      assert.ok(await bangs.isVisible(), 'Bangs is reachable outside the legacy demos');
      assert.match(await bangs.innerText(), /Search sites with Bangs/);
      assert.equal(await page.locator('.tour-actions a').first().getAttribute('href'), '/download#beta');
      assert.equal(await page.locator('.tour-island label:visible').count(), 8);
      const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      assert.ok(await noOverflow(), width);
      await page.locator('.tour-island label[title="Notion"]').click();
      assert.equal(await page.locator('.tour-island mark:visible').textContent(), 'notion.so');
      await page.locator('.tour-switch input:checked').focus();
      for (const name of ['Extensions', 'Blocker', 'Island']) {
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.locator('.tour-copy:visible').getAttribute('id'), 'preview-' + name);
        assert.ok(await page.locator('.tour-' + name.toLowerCase()).isVisible());
        if (name === 'Extensions') {
          const list = page.locator('.tour-extensions ul:visible');
          assert.match(await list.innerText(), /Notion Web Clipper/);
          await page.locator('.tour-extensions label').filter({ hasText: 'Discover' }).click();
          assert.match(await list.innerText(), /Color Picker/);
          await page.locator('.tour-switch input:checked').focus();
        }
        assert.ok(await noOverflow(), width);
      }
      assert.equal(await page.locator('.tour-island mark:visible').textContent(), 'notion.so');
      assert.equal(await page.locator('.dl-header a[href="/mail"]').innerText(), 'Blancmail');
      if (javaScriptEnabled) {
        await page.locator('[data-site-search]').click();
        await page.locator('#site-search').waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        await page.locator('#end-toggle').click();
        await page.locator('#end-menu a[href="/features"]').waitFor({ state: 'visible' });
      }
    } finally { await context.close(); }
  }
});

test('board keeps every anchor, every tile is a tracked link, and all 15 guides are reachable', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await openDemos(page);
    for (const id of keptIds) assert.equal(await page.locator(`[id="${id}"]`).count(), 1, `#${id}`);
    const tiles = await page.locator('[data-pop]').evaluateAll(as => as.map(a => ({
      tag: a.tagName, id: a.id, pop: a.dataset.pop, href: a.getAttribute('href'),
      track: a.dataset.track, feature: a.dataset.feature, position: a.dataset.ctaPosition })));
    // 15 board tiles and 30 small ones: Bangs took Reopen closed tabs' board slot
    // (October 17, 2026), and Reopen became a small tile; nine small tiles for
    // features from v1.39.0 to v1.51.0 joined on November 23, 2026.
    assert.equal(tiles.length, 45);
    for (const t of tiles) {
      assert.equal(t.tag, 'A', t.id);
      assert.equal(t.pop, t.id);
      assert.ok(t.href && t.track === 'feature_cta_click' && t.feature && t.position === 'feature-hub', t.id);
    }
    const reachable = new Set(await page.locator('a[href^="/features/"]').evaluateAll(as => as.map(a => a.getAttribute('href'))));
    for (const guide of guides) assert.ok(reachable.has(`/features/${guide}`), guide);
    assert.equal(await page.locator('.bento-tile').count(), 15);
    assert.equal(await page.locator('.bento-small').count(), 30);
    assert.equal(await page.locator('#bangs.bento-R3').count(), 1);
    assert.equal(await page.locator('#reopen-closed-tabs.bento-small').count(), 1);
    assert.equal(await page.locator('#legacy-features-title').innerText(), 'A quiet browser with a lot built in.');
  } finally { await context.close(); }
});

test('every popover article is in the HTML and hidden until opened', async () => {
  const context = await contextFor({ javaScriptEnabled: false });
  const page = await context.newPage();
  try {
    await openDemos(page);
    const pops = await page.locator('[data-pop]').evaluateAll(as => as.map(a => a.dataset.pop));
    for (const id of pops) {
      const article = page.locator(`#pop-${id}`);
      assert.equal(await article.count(), 1, id);
      assert.equal(await article.getAttribute('hidden'), '', `${id} hidden`);
      assert.ok((await page.locator(`#pop-${id}-title`).textContent()).trim().length > 10, `${id} title`);
    }
    assert.equal(await page.locator('dialog#feature-pop').evaluate(d => d.open), false);
  } finally { await context.close(); }
});

test('board proportions follow the measured Apple system at a 1220px board', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await openDemos(page);
    const m = await page.evaluate(() => {
      const board = document.querySelector('.bento-board'), tile = document.querySelector('.bento-tile'), label = document.querySelector('.bento-tile--white .bento-label h3');
      const bs = getComputedStyle(board), ts = getComputedStyle(tile);
      return { width: board.getBoundingClientRect().width, gap: parseFloat(bs.columnGap), radius: parseFloat(ts.borderTopLeftRadius),
        shadow: ts.boxShadow, label: parseFloat(getComputedStyle(label).fontSize), weight: getComputedStyle(label).fontWeight,
        shadows: [...document.querySelectorAll('.bento-tile, .bento-small')].filter(t => getComputedStyle(t).boxShadow !== 'none').length };
    });
    assert.ok(Math.abs(m.width - 1220) < 1, `board ${m.width}`);
    assert.ok(Math.abs(m.gap - 10.98) < 0.6, `gap ${m.gap}`);
    assert.ok(Math.abs(m.radius - 24.4) < 0.6, `radius ${m.radius}`);
    assert.ok(Math.abs(m.label - 15.62) < 0.6, `label ${m.label}`);
    assert.equal(m.weight, '500');
    assert.equal(m.shadows, 0, 'tiles have no shadows');
  } finally { await context.close(); }
});

test('features page never scrolls sideways', { timeout: 60000 }, async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    for (const width of [320, 390, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await openDemos(page);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width}px overflows`);
    }
  } finally { await context.close(); }
});

test('in two columns an odd last small tile spans the row instead of sitting alone', async () => {
  const context = await contextFor({ viewport: { width: 390, height: 900 } });
  const page = await context.newPage();
  try {
    await openDemos(page);
    const rows = await page.evaluate(() => {
      const grid = document.querySelector('.bento-grid');
      const byTop = new Map();
      for (const tile of grid.querySelectorAll('.bento-small')) {
        const box = tile.getBoundingClientRect();
        const top = Math.round(box.top);
        byTop.set(top, [...(byTop.get(top) ?? []), Math.round(box.width)]);
      }
      return { gridWidth: Math.round(grid.getBoundingClientRect().width), rows: [...byTop.values()] };
    });
    for (const widths of rows.rows) {
      if (widths.length === 1) assert.equal(widths[0], rows.gridWidth, 'a lone small tile fills its row');
      else assert.equal(widths.length, 2);
    }
  } finally { await context.close(); }
});

test('clicking a tile opens its popover, Escape closes it and focus returns to the tile', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await openDemos(page);
    await page.locator('#glance').click();
    await page.waitForFunction(() => document.getElementById('feature-pop').open);
    assert.equal(await page.locator('#pop-glance').isVisible(), true);
    assert.equal(await page.locator('#pop-island').isVisible(), false);
    assert.equal(await page.locator('#feature-pop').getAttribute('aria-labelledby'), 'pop-glance-title');
    assert.equal(new URL(page.url()).hash, '#glance');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('feature-pop').open);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'glance');
    assert.equal(new URL(page.url()).hash, '');
  } finally { await context.close(); }
});

test('arrow keys move between features and the source tile follows', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await openDemos(page);
    const order = await page.locator('[data-pop]').evaluateAll(as => as.map(a => a.dataset.pop));
    await page.locator('#glance').click();
    await page.waitForFunction(() => document.getElementById('feature-pop').open);
    const labelOf = id => page.locator(`#pop-${id}`).getAttribute('data-pop-label');
    const [prevLabel, nextLabel] = [await labelOf(order.at(-1)), await labelOf(order[1])];
    assert.ok(prevLabel && nextLabel, 'every popover names itself for the previous/next buttons');
    assert.equal((await page.locator('[data-pop-prev]').textContent()).trim(), prevLabel);
    assert.equal((await page.locator('[data-pop-next]').textContent()).trim(), nextLabel);
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(id => !document.getElementById(`pop-${id}`).hidden, order[1]);
    assert.equal(await page.locator(`#${order[1]}`).evaluate(el => el.classList.contains('is-source')), true);
    assert.equal(await page.locator('#glance').evaluate(el => el.classList.contains('is-source')), false);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(id => !document.getElementById(`pop-${id}`).hidden, order.at(-1));
  } finally { await context.close(); }
});

test('a modified click is left to the browser', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await openDemos(page);
    const opened = await page.evaluate(() => {
      const tile = document.getElementById('glance');
      // Registered after the page's own handler, so it only stops the test navigating away.
      tile.addEventListener('click', e => e.preventDefault(), { once: true });
      tile.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true, button: 0 }));
      return document.getElementById('feature-pop').open;
    });
    assert.equal(opened, false, 'meta-click does not open the popover');
  } finally { await context.close(); }
});

test('a hash link opens that popover', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await page.goto(`${baseURL}/features#sync`);
    await page.waitForFunction(() => document.getElementById('feature-pop').open && !document.getElementById('pop-sync').hidden);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('feature-pop').open);
    await page.evaluate(() => { location.hash = 'glance'; });
    await page.waitForFunction(() => document.getElementById('feature-pop').open && !document.getElementById('pop-glance').hidden);
  } finally { await context.close(); }
});

test('with motion allowed the card grows from the tile; with reduced motion it only fades', async () => {
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const context = await contextFor({ reducedMotion });
    const page = await context.newPage();
    try {
      await openDemos(page);
      // Record the card's animations as they start: a short spring can finish
      // before a slow runner reads getAnimations() back after the click.
      await page.evaluate(() => {
        const card = document.querySelector('.pop-card');
        window.__cardStarts = [];
        const animate = card.animate.bind(card);
        card.animate = (keyframes, options) => { window.__cardStarts.push(keyframes[0]?.transform ?? null); return animate(keyframes, options); };
      });
      await page.locator('#island').click();
      await page.waitForFunction(() => document.getElementById('feature-pop').open);
      const transforms = await page.evaluate(() => window.__cardStarts);
      if (reducedMotion === 'reduce') assert.deepEqual(transforms, []);
      else assert.match(transforms[0], /translate\(.+\) scale\(/);
    } finally { await context.close(); }
  }
});

test('each demo shows exactly its own step and rests on step 3 without motion', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await openDemos(page);
    for (const id of ['commands', 'ad-blocking', 'quiet-tabs', 'reopen-closed-tabs', 'private-tabs', 'bangs']) {
      const stage = page.locator(`#pop-${id} .pop-stage`);
      assert.ok(await stage.locator('.demo [data-at], .demo [data-dim], .demo [data-on]').count() >= 3, `${id}: per-step states`);
      await page.locator(`#${id}`).click();
      await page.waitForFunction(i => !document.getElementById(`pop-${i}`).hidden, id);
      assert.equal(await stage.getAttribute('data-step'), '3', `${id}: reduced motion rests on 3`);
      for (const step of ['1', '2', '3']) {
        await stage.evaluate((el, n) => { el.dataset.step = n; }, step);
        // A step is shown when displayed and visible (the shield demo stacks
        // its steps in one cell and hides the others with visibility).
        const wrong = await stage.locator('[data-at]').evaluateAll((els, n) => els.filter(el => {
          const style = getComputedStyle(el);
          return (style.display !== 'none' && style.visibility !== 'hidden') !== el.dataset.at.split(' ').includes(n);
        }).length, step);
        assert.equal(wrong, 0, `${id} step ${step}`);
      }
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.getElementById('feature-pop').open);
    }
  } finally { await context.close(); }
});

test('a close during arrow navigation leaves no tile hidden and no demo running', async () => {
  const context = await contextFor({ reducedMotion: 'no-preference' });
  const page = await context.newPage();
  try {
    await openDemos(page);
    await page.locator('#glance').click();
    await page.waitForFunction(() => document.getElementById('feature-pop').open);
    await page.waitForTimeout(700);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('feature-pop').open);
    await page.waitForTimeout(400);
    assert.equal(await page.locator('.is-source').count(), 0, 'no tile left hidden');
    assert.equal(new URL(page.url()).hash, '');
  } finally { await context.close(); }
});

test('a native dialog close still restores the tile, the hash and later deep links', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await page.goto(`${baseURL}/features#sync`);
    await page.waitForFunction(() => document.getElementById('feature-pop').open);
    await page.evaluate(() => document.getElementById('feature-pop').close());
    await page.waitForFunction(() => !document.querySelector('.is-source'));
    assert.equal(new URL(page.url()).hash, '');
    await page.evaluate(() => { location.hash = 'glance'; });
    await page.waitForFunction(() => document.getElementById('feature-pop').open && !document.getElementById('pop-glance').hidden);
  } finally { await context.close(); }
});

test('a malformed hash is ignored without a page error', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(`${baseURL}/features#%E0%A4`);
    await page.waitForTimeout(500);
    assert.deepEqual(errors, []);
    assert.equal(await page.locator('#feature-pop').evaluate(d => d.open), false);
  } finally { await context.close(); }
});

test('tiles announce a popup only with script, and a popover open is tracked under its own name', async () => {
  const noScript = await contextFor({ javaScriptEnabled: false });
  try {
    const page = await noScript.newPage();
    await openDemos(page);
    assert.equal(await page.locator('[data-pop][aria-haspopup]').count(), 0);
  } finally { await noScript.close(); }
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await openDemos(page);
    assert.equal(await page.locator('[data-pop][aria-haspopup="dialog"]').count(), 45);
    const seen = await page.evaluate(() => new Promise(resolve => {
      document.addEventListener('click', event => resolve(event.target.closest('[data-track]')?.dataset.track), { once: true });
      document.getElementById('glance').click();
    }));
    assert.equal(seen, 'feature_popover_open');
    await page.waitForTimeout(50);
    assert.equal(await page.locator('#glance').getAttribute('data-track'), 'feature_cta_click');
  } finally { await context.close(); }
});
