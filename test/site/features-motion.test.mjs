import assert from 'node:assert/strict';
import { test } from 'node:test';
import { baseURL, contextFor, openDemos } from './features-fixture.mjs';

test('the Quiet Tabs and wallpaper tiles animate only while they are on screen', async () => {
  const context = await contextFor({ reducedMotion: 'no-preference', viewport: { width: 1268, height: 900 } });
  const page = await context.newPage();
  try {
    await openDemos(page);
    const states = () => page.evaluate(() => [
      getComputedStyle(document.querySelector('#quiet-tabs .ui-quiet')).animationPlayState,
      getComputedStyle(document.querySelector('#wallpaper')).animationPlayState,
      ...[...document.querySelectorAll('#wallpaper .bento-daypart')].map(img => getComputedStyle(img).animationPlayState),
    ]);
    await page.locator('#quiet-tabs').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => ['.bento-R1', '.bento-R2'].every(s => document.querySelector(s).hasAttribute('data-in-view')));
    assert.deepEqual(await states(), Array(6).fill('running'));
    await page.locator('.bento-patron').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => ['.bento-R1', '.bento-R2'].every(s => !document.querySelector(s).hasAttribute('data-in-view')));
    assert.deepEqual(await states(), Array(6).fill('paused'));
  } finally { await context.close(); }
});

test('the Bangs tile types its bangs only while on screen, and rests without motion', async () => {
  const context = await contextFor({ reducedMotion: 'no-preference', viewport: { width: 1268, height: 900 } });
  const page = await context.newPage();
  try {
    await openDemos(page);
    const states = () => page.evaluate(() => [...document.querySelectorAll('#bangs .ui-bang-step')].map(el => getComputedStyle(el).animationPlayState));
    await page.locator('#bangs').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('.bento-R3').hasAttribute('data-in-view'));
    const running = await states();
    assert.ok(running.length >= 3 && running.every(state => state === 'running'), JSON.stringify(running));
    await page.locator('.bento-patron').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => !document.querySelector('.bento-R3').hasAttribute('data-in-view'));
    assert.ok((await states()).every(state => state === 'paused'));
  } finally { await context.close(); }
  const still = await contextFor();
  const quiet = await still.newPage();
  try {
    await openDemos(quiet);
    const shown = await quiet.evaluate(() => [...document.querySelectorAll('#bangs .ui-bang-step')]
      .filter(el => getComputedStyle(el).opacity !== '0').map(el => el.textContent.replace(/\s+/g, ' ').trim()));
    assert.equal(shown.length, 1, 'reduced motion shows one bang, still');
    assert.match(shown[0], /!yt lofi/);
  } finally { await still.close(); }
});

test('the Bangs tile and its demo draw the app in Instrument Sans, with bang codes in chips', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await openDemos(page);
    for (const selector of ['.ui-bangs .ui-bang-code', '.ui-bangs .ui-bang-in', '.demo-bangs .demo-bang', '.demo-bangs .ui-t']) {
      const style = await page.locator(selector).first().evaluate((el) => {
        const s = getComputedStyle(el);
        return { family: s.fontFamily, radius: s.borderTopLeftRadius, background: s.backgroundColor };
      });
      assert.match(style.family, /^"Instrument Sans"/, `${selector} is ${style.family}`);
      if (/(\.ui-bang-code|\.demo-bang)$/.test(selector)) {
        assert.notEqual(style.radius, '0px', `${selector} is a chip`);
        assert.doesNotMatch(style.background, /rgba\(0, 0, 0, 0\)|transparent/, `${selector} is a chip`);
      }
    }
  } finally { await context.close(); }
});

test('a closing popover hands back to a visible tile instead of an empty card', async () => {
  const context = await contextFor({ reducedMotion: 'no-preference' });
  const page = await context.newPage();
  try {
    await openDemos(page);
    await page.locator('#quiet-tabs').click();
    await page.waitForTimeout(900);
    await page.keyboard.press('Escape');
    const midClose = await page.evaluate(() => ({
      open: document.getElementById('feature-pop').open,
      tile: getComputedStyle(document.getElementById('quiet-tabs')).visibility,
    }));
    assert.deepEqual(midClose, { open: true, tile: 'visible' }, 'the tile shows under the card while it lands');
    await page.waitForFunction(() => !document.getElementById('feature-pop').open);
    await page.locator('#quiet-tabs').click();
    await page.waitForTimeout(900);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.pop-card')).opacity), '1', 'the card is opaque again on the next open');
  } finally { await context.close(); }
});

test('the native shield popover meets its chip after an animated or a reduced-motion open', async () => {
  const placements = [];
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const context = await contextFor({ reducedMotion, viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    try {
      await openDemos(page);
      await page.locator('#ad-blocking').click();
      // Measure the settled card: a busy main thread (the shields' WebGL
      // starting up) can stretch the open spring past any fixed wait.
      // Measure the settled card, once feature-bento.js has placed the demo (a
      // reduced-motion open has no card animation to wait for, and placement
      // lands on the next layout).
      await page.waitForFunction(() => document.getElementById('feature-pop').open
        && document.querySelector('.pop-card').getAnimations().every(animation => animation.playState === 'finished')
        && document.querySelector('.demo-native-step[data-at="1"] .native-shield-demo').style.getPropertyValue('--view-x') !== ''
        && document.fonts.status === 'loaded');
      // The replica's UI-text font can land after the first placement and reflow
      // the pill; give the re-placement it triggers a frame to apply.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      placements.push(await page.evaluate(() => {
        const host = document.querySelector('.demo-native-step[data-at="1"] .native-shield-demo'), root = host.shadowRoot;
        const rect = suffix => root.querySelector(`[id$="${suffix}"]`).getBoundingClientRect();
        const chip = rect('pillShield'), card = rect('shieldPop'), pointer = rect('shieldPopPointer');
        const zoom = parseFloat(getComputedStyle(host).zoom) || 1;
        return {
          gap: Math.round((card.top - chip.bottom) / zoom),
          pointerOffset: Math.round((pointer.left + pointer.width / 2) - (chip.left + chip.width / 2)) || 0,
        };
      }));
    } finally { await context.close(); }
  }
  // The app places the card 10px below the chip's bottom edge, its pointer centred on the chip.
  for (const placement of placements) assert.deepEqual(placement, { gap: 10, pointerOffset: 0 });
});

test('the blocking popover keeps its two columns down to 721px and stacks below', async () => {
  for (const [width, columns] of [[1268, 2], [798, 2], [721, 2], [720, 1], [390, 1]]) {
    const context = await contextFor({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    try {
      await openDemos(page);
      await page.locator('#ad-blocking').click();
      await page.waitForFunction(() => document.getElementById('feature-pop').open);
      const tracks = await page.locator('#pop-ad-blocking').evaluate(body => getComputedStyle(body).gridTemplateColumns.split(' ').length);
      assert.equal(tracks, columns, `${width}px`);
    } finally { await context.close(); }
  }
});

test('popover demos run only while their popover shows them', async () => {
  const context = await contextFor({ reducedMotion: 'no-preference' });
  const page = await context.newPage();
  try {
    await openDemos(page);
    const paused = () => page.evaluate(() => document.querySelector('.pop-drag .drag-demo').hasAttribute('data-paused'));
    assert.equal(await paused(), true, 'closed: the drag figure is paused');
    await page.locator('#drag-to-reorder').click();
    await page.waitForFunction(() => !document.querySelector('.pop-drag .drag-demo').hasAttribute('data-paused'));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('.pop-drag .drag-demo').hasAttribute('data-paused'));
    assert.equal(await page.evaluate(() => document.querySelector('#pop-drag-to-reorder .demo-shot').loading), 'eager', 'reaching for the tile started its image');
  } finally { await context.close(); }
});

test('an open popover warms its neighbours, so arrow navigation lands on loaded images', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    // Deep-link to the feature just before drag-to-reorder; its tile is never hovered.
    await page.goto(`${baseURL}/features#passkeys`);
    await page.waitForFunction(() => document.getElementById('feature-pop').open);
    const loading = selector => page.evaluate(s => document.querySelector(s).loading, selector);
    assert.equal(await loading('#pop-drag-to-reorder .demo-shot'), 'eager', 'the next popover is warmed');
    assert.equal(await loading('#pop-mahjong .pop-img'), 'lazy', 'a distant popover is left alone');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => !document.getElementById('pop-drag-to-reorder').hidden);
    await page.waitForFunction(() => document.querySelector('#pop-drag-to-reorder .demo-shot').complete);
  } finally { await context.close(); }
});

// The browser jumps to the link's target when the page finishes parsing. With
// a slow script that came after the popover opened, and cleared its focus.
test('a slowly loading deep link keeps focus in its popover, so arrow keys still work', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await context.route(/\.js(\?|$)/, async route => {
      await new Promise(resolve => setTimeout(resolve, 500));
      await route.fallback();
    });
    await page.goto(`${baseURL}/features#passkeys`);
    await page.waitForFunction(() => document.getElementById('feature-pop').open);
    await page.waitForTimeout(300);
    assert.ok(await page.evaluate(() => document.getElementById('feature-pop').contains(document.activeElement)), 'focus stays in the popover');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => !document.getElementById('pop-drag-to-reorder').hidden, null, { timeout: 5000 });
  } finally { await context.close(); }
});

test('narrow tiles fold their visual and centre the label; the Island stays framed', async () => {
  for (const [width, folded] of [[1280, false], [1000, true]]) {
    const context = await contextFor({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    try {
      await openDemos(page);
      const state = await page.evaluate(() => {
        const tile = document.getElementById('ad-blocking'), box = tile.getBoundingClientRect(), range = document.createRange();
        range.selectNodeContents(tile.querySelector('.bento-label'));
        const text = range.getBoundingClientRect();
        return {
          shown: getComputedStyle(tile.querySelector('.bento-visual')).display !== 'none',
          offCentre: Math.abs((text.top - box.top) - (box.bottom - text.bottom)),
          island: getComputedStyle(document.querySelector('#island img')).objectPosition,
        };
      });
      assert.equal(state.shown, !folded, `${width}px: shield ${folded ? 'folded' : 'shown'}`);
      if (folded) assert.ok(state.offCentre <= 2, `${width}px: label centred (off by ${state.offCentre}px)`);
      assert.equal(state.island, '50% 0px', `${width}px: the Island photo keeps the captured Island in frame`);
    } finally { await context.close(); }
  }
});

test('reduced motion holds the wallpaper on dawn and tiles never lift', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await openDemos(page);
    await page.locator('#glance').hover();
    const state = await page.evaluate(() => ({
      dayparts: [...document.querySelectorAll('#wallpaper .bento-daypart')].map(img => getComputedStyle(img).opacity),
      animations: document.getAnimations().filter(a => /bento-daypart/.test(a.animationName)).length,
      lift: getComputedStyle(document.getElementById('glance')).scale,
    }));
    assert.deepEqual(state, { dayparts: ['1', '0', '0', '0'], animations: 0, lift: 'none' });
  } finally { await context.close(); }
});
