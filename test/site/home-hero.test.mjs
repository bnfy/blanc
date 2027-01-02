// BLANC_SITE_URL=http://127.0.0.1:4322 node --test test/site/home-hero.test.mjs
// The homepage's first screen: the floating Island window
// (docs/superpowers/specs/2026-10-21-floating-island-homepage-hero-design.md).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const { measured } = JSON.parse(readFileSync(new URL('../../docs/website-captures-float-island-v1.40.0.json', import.meta.url), 'utf8'));
const beta = JSON.parse(readFileSync(new URL('../../site/src/data/mail-iphone-beta.json', import.meta.url), 'utf8'));
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openHome({ width = 1440, height = 900, reducedMotion = 'reduce', javaScriptEnabled = true, userAgent, hash = '' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion, javaScriptEnabled, userAgent });
  const page = await context.newPage();
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(baseURL).origin) return route.abort();
    return route.continue();
  });
  await page.addInitScript(() => localStorage.setItem('measurement-consent-v2', 'denied'));
  await page.goto(`${baseURL}/blanc-1/tour${hash}`);
  await page.evaluate(() => document.fonts.ready);
  return { page, close: () => context.close() };
}

// Desktop windows can be narrow too. Specify the OS so the expected
// installer route is independent of the machine running Playwright.
for (const [width, height, userAgent, download] of [
  [320, 640, 'Windows', '/dl/win'],
  [390, 844, 'Linux', '/dl/linux'],
  [768, 1024, 'Macintosh', '/download#legacy'],
  [1280, 720, 'Linux', '/dl/linux'],
  [1440, 900, 'Windows', '/dl/win'],
]) {
  test('both apps fit the opening and switch in place at ' + width + ' on ' + userAgent, async () => {
    const { page, close } = await openHome({ width, height, userAgent });
    try {
      const tabs = page.getByRole('tablist', { name: 'Blanc apps' });
      assert.deepEqual(await tabs.getByRole('tab').allInnerTexts(), ['Blanc Browser', 'Blancmail']);
      assert.equal(await page.locator('#opening video, #opening [autoplay]').count(), 0);
      const next = page.locator('.product-tabs');
      const top = (await next.boundingBox()).y;
      for (const [app, action, detail, images] of [
        ['Blanc Browser', download, '/features', 1],
        ['Blancmail', beta.joinUrl, '/mail', 3],
      ]) {
        const tab = tabs.getByRole('tab', { name: app });
        if (app === 'Blancmail') await tab.click();
        assert.equal(await tab.getAttribute('aria-selected'), 'true');
        const panel = page.locator('.product-panel:visible');
        assert.equal(await panel.count(), 1);
        assert.equal(await panel.getAttribute('role'), 'tabpanel');
        const cta = panel.locator('.planned-action:visible');
        assert.equal(await cta.getAttribute('href'), action);
        assert.equal(await panel.locator('.explore').getAttribute('href'), detail);
        const box = await cta.boundingBox();
        assert.ok(box.y > 0 && box.y + box.height <= height, 'primary action above fold');
        assert.equal(await panel.locator('img:visible').count(), images);
        await panel.locator('img:visible').evaluateAll(imgs => Promise.all(imgs.map(img => img.decode())));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.equal((await next.boundingBox()).y, top);
      }
    } finally { await close(); }
  });
}

test('the Mail deep link and arrow keys select the correct panel and keep focus on the tab', async () => {
  const { page, close } = await openHome({ hash: '#blanc-mail' });
  try {
    assert.equal(await page.locator('#mail-tab').getAttribute('aria-selected'), 'true');
    await page.locator('#mail-tab').focus();
    for (const [key, expected] of [['ArrowRight', '#browser'], ['ArrowLeft', '#blanc-mail'], ['Home', '#browser'], ['End', '#blanc-mail']]) {
      await page.keyboard.press(key);
      // page.url() can lag behind replaceState, so ask the page.
      assert.equal(await page.evaluate(() => location.hash), expected);
      assert.equal(await page.locator('.product-tabs [role=tab]:focus').getAttribute('href'), expected);
      assert.equal(await page.locator('.product-panel:visible').getAttribute('id'), expected.slice(1));
    }
  } finally { await close(); }
});

for (const [userAgent, store] of [['iPhone', 'apps.apple.com'], ['Android', 'play.google.com']]) {
  test(userAgent + ' offers Browser in the store and Mail through TestFlight', async () => {
    const { page, close } = await openHome({ userAgent, width: 390, height: 844 });
    try {
      const primary = page.locator('#browser .planned-action:visible:not(.is-secondary)');
      assert.equal(new URL(await primary.getAttribute('href')).host, store);
      assert.equal(await page.locator('#browser .is-secondary').getAttribute('data-track'), null);
      await page.locator('#mail-tab').click();
      assert.equal(await page.locator('#blanc-mail .planned-action:visible').getAttribute('href'), beta.joinUrl);
    } finally { await close(); }
  });
}

test('the Arc shortcut reopens its guide and the other guides expand independently', async () => {
  const { page, close } = await openHome({ hash: '#compare' });
  try {
    assert.equal(await page.locator('#first-launch, .mail-promo, #note-memory').count(), 0);
    assert.equal(await page.locator('#island + #spaces').count(), 1);
    assert.ok(await page.locator('#compare table').isVisible());
    for (let i = 0; i < 2; i++) {
      await page.locator('[data-switch-source=arc]').click();
      await page.locator('#switch[open] [data-source-panel=arc]').waitFor({ timeout: 3000 });
      await page.locator('#switch > summary').click();
    }
    await page.locator('#faq > summary').click();
    await page.locator('[data-faq-toggle]').click();
    assert.equal(await page.locator('.faq-list details:not([open])').count(), 0);
    assert.ok(await page.locator('#compare table').isVisible());
  } finally { await close(); }
});

test('both apps, switching steps and tools are readable without JavaScript', async () => {
  const { page, close } = await openHome({ javaScriptEnabled: false });
  try {
    assert.equal(await page.locator('.product-panel:visible').count(), 2);
    await page.locator('#switch > summary').click();
    assert.ok(await page.locator('[data-source-panel]:visible').count() > 1);
    await page.locator('.extra-tools summary').click();
    assert.equal(await page.locator('.extra-tools article:visible').count(), 4);
  } finally { await close(); }
});

test('the window scales as one piece at every width, with no sideways scroll', async () => {
  for (const width of [390, 768, 1024, 1440]) {
    const { page, close } = await openHome({ width });
    try {
      const result = await page.evaluate(() => {
        const figure = document.querySelector('[data-float-window]').getBoundingClientRect();
        const island = document.querySelector('.float-window .hero-native-model').shadowRoot.querySelector('[id$="islandPill"]').getBoundingClientRect();
        return {
          scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ratio: figure.width / figure.height,
          x: (island.left - figure.left) / figure.width, w: island.width / figure.width, y: (island.top - figure.top) / figure.height,
          inside: figure.left >= 0 && figure.right <= innerWidth,
        };
      });
      assert.ok(result.scroll <= 0, `${width}: page scrolls sideways by ${result.scroll}px`);
      assert.ok(result.inside, `${width}: the window is cropped`);
      assert.ok(Math.abs(result.ratio - measured.window.width / measured.window.height) < 0.01, `${width}: window ratio ${result.ratio}`);
      assert.ok(Math.abs(result.x - measured.islandRect.x / measured.window.width) < 0.01, `${width}: Island x ${result.x}`);
      assert.ok(Math.abs(result.w - measured.islandRect.width / measured.window.width) < 0.01, `${width}: Island width ${result.w}`);
      assert.ok(Math.abs(result.y - measured.islandRect.y / measured.window.height) < 0.01, `${width}: Island y ${result.y}`);
    } finally { await close(); }
  }
});

test('reduced motion and no script show the Island at rest over the page', async () => {
  for (const options of [{ reducedMotion: 'reduce' }, { reducedMotion: 'no-preference', javaScriptEnabled: false }]) {
    const { page, close } = await openHome(options);
    try {
      await page.waitForTimeout(600);
      const state = await page.locator('[data-float-window]').getAttribute('data-state');
      assert.equal(state, 'shown', JSON.stringify(options));
      const visible = await page.locator('.float-window .hero-native-model').evaluate(el => getComputedStyle(el).visibility);
      assert.equal(visible, 'visible', JSON.stringify(options));
    } finally { await close(); }
  }
});

test('with motion, the Island hides and floats back', async () => {
  const { page, close } = await openHome({ reducedMotion: 'no-preference' });
  try {
    const seen = await page.evaluate(() => new Promise(resolve => {
      const figure = document.querySelector('[data-float-window]');
      const states = new Set([figure.dataset.state]);
      const started = performance.now();
      const tick = () => {
        states.add(figure.dataset.state);
        if ((states.has('hidden') && states.has('shown') && states.size >= 2 && performance.now() - started > 3000) || performance.now() - started > 8000) resolve([...states]);
        else requestAnimationFrame(tick);
      };
      tick();
    }));
    assert.ok(seen.includes('hidden') && seen.includes('shown'), JSON.stringify(seen));
  } finally { await close(); }
});

test('without script the Island still keeps its captured size at every width', async () => {
  const share = measured.islandRect.width / measured.window.width;
  for (const width of [390, 768, 1024, 1280, 1440]) {
    const { page, close } = await openHome({ width, javaScriptEnabled: false });
    try {
      const w = await page.evaluate(() => {
        const figure = document.querySelector('[data-float-window]').getBoundingClientRect();
        const pill = document.querySelector('.float-window .hero-native-model').shadowRoot.querySelector('[id$="islandPill"]').getBoundingClientRect();
        return pill.width / figure.width;
      });
      // Breakpoint steps may draw it a little small, never larger than the capture.
      assert.ok(w <= share * 1.01 && w >= share * 0.92, `${width}: Island width share ${w} (captured ${share})`);
    } finally { await close(); }
  }
});

// The device tour: the floating Island window is its first slide, then Blanc
// on iPhone, iPad and iPhone Duo (docs/superpowers/specs/2026-11-23-homepage-device-tour-design.md).
const shownPanels = page => page.evaluate(() => [...document.querySelectorAll('.tour-panel')]
  .filter(panel => getComputedStyle(panel).visibility === 'visible').map(panel => panel.id));

test('the tour’s tabs show one device at a time, inside the page at every width', async () => {
  for (const width of [390, 768, 1440]) {
    const { page, close } = await openHome({ width });
    try {
      assert.deepEqual(await shownPanels(page), ['device-desktop'], `${width}: opens on the desktop`);
      const controlsY = () => page.locator('.tour-controls').evaluate(el => el.getBoundingClientRect().top + scrollY);
      const baseline = await controlsY();
      for (const device of ['iphone', 'ipad', 'duo', 'desktop']) {
        await page.click(`[data-device-tab="${device}"]`);
        assert.deepEqual(await shownPanels(page), [`device-${device}`], `${width}: ${device}`);
        assert.equal(await page.getAttribute(`[data-device-tab="${device}"]`, 'aria-selected'), 'true');
        const fits = await page.evaluate(id => {
          const stage = document.querySelector(`#${id} .tour-stage`).getBoundingClientRect();
          const frames = [...document.querySelectorAll(`#${id} .tour-frame, #${id} .float-window`)].map(el => el.getBoundingClientRect());
          const panel = document.getElementById(id);
          const caption = panel.querySelector('.tour-caption').getBoundingClientRect();
          const controls = document.querySelector('.tour-controls').getBoundingClientRect();
          return {
            captionGap: caption.top - stage.bottom,
            controlsGap: controls.top - panel.lastElementChild.getBoundingClientRect().bottom,
            scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            inside: frames.every(box => box.left >= stage.left - 1 && box.right <= stage.right + 1 && box.top >= stage.top - 1 && box.bottom <= stage.bottom + 1),
            onPage: frames.every(box => box.left >= 0 && box.right <= innerWidth),
          };
        }, `device-${device}`);
        assert.ok(fits.scroll <= 0, `${width} ${device}: page scrolls sideways by ${fits.scroll}px`);
        assert.ok(fits.inside, `${width} ${device}: a device spills out of the stage`);
        assert.ok(fits.captionGap >= (width <= 640 ? 16 : 24), 'caption clears the window shadow');
        assert.ok(fits.controlsGap >= 16, 'controls clear the copy and store link');
        assert.ok(Math.abs((await controlsY()) - baseline) <= 1, 'controls stay in place on every slide');
        assert.ok(fits.onPage, `${width} ${device}: a device is cropped`);
      }
      const tabsFit = await page.evaluate(() => {
        const tabs = document.querySelector('.tour-tabs');
        return tabs.scrollWidth <= tabs.clientWidth;
      });
      assert.ok(tabsFit, `${width}: every tab fits without scrolling`);
    } finally { await close(); }
  }
});

test('with motion the tour moves on to the iPhone, and the pause button holds it', async () => {
  const { page, close } = await openHome({ reducedMotion: 'no-preference' });
  try {
    await page.mouse.move(2, 300);
    assert.equal(await page.isVisible('[data-device-toggle]'), true);
    await page.waitForFunction(() => document.querySelector('[data-device-tour]').dataset.device === 'iphone', null, { timeout: 9000 });
    await page.click('[data-device-toggle]');
    assert.equal(await page.getAttribute('[data-device-toggle]', 'aria-label'), 'Play the device tour');
    await page.mouse.move(2, 300);
    await page.evaluate(() => document.activeElement.blur());
    await page.waitForTimeout(5600);
    assert.equal(await page.evaluate(() => document.querySelector('[data-device-tour]').dataset.device), 'iphone');
  } finally { await close(); }
});

test('with the pause button showing, every tab still fits on a phone', async () => {
  for (const width of [320, 360, 390]) {
    const { page, close } = await openHome({ width, reducedMotion: 'no-preference' });
    try {
      assert.equal(await page.isVisible('[data-device-toggle]'), true);
      const fit = await page.evaluate(() => {
        const tabs = document.querySelector('.tour-tabs');
        const row = document.querySelector('.tour-controls').getBoundingClientRect();
        return { tabs: tabs.scrollWidth <= tabs.clientWidth, row: row.left >= 0 && row.right <= innerWidth };
      });
      assert.deepEqual(fit, { tabs: true, row: true }, `${width}`);
    } finally { await close(); }
  }
});

test('without script only the desktop slide shows and the tabs stay hidden', async () => {
  const { page, close } = await openHome({ javaScriptEnabled: false });
  try {
    assert.deepEqual(await shownPanels(page), ['device-desktop']);
    assert.equal(await page.isVisible('.tour-controls'), false);
    assert.equal(await page.isVisible('.float-window-lights'), false, 'no traffic lights');
  } finally { await close(); }
});

test('switching to Blancmail pauses both Browser animations', async () => {
  const { page, close } = await openHome({ reducedMotion: 'no-preference' });
  try {
    await page.waitForSelector('[data-device-tour][data-running] [data-float-window][data-loop]');
    await page.locator('#mail-tab').click();
    await page.waitForFunction(() => !document.querySelector('[data-running], [data-float-window][data-loop]'));
    await page.locator('#browser-tab').click();
    await page.waitForSelector('[data-device-tour][data-running] [data-float-window][data-loop]');
  } finally { await close(); }
});

test('the Island link and captions fit the pinned stage, with stacked captures on short screens', async () => {
  for (const [width, height] of [[844, 390], [390, 844], [768, 900], [1280, 720], [1440, 900]]) {
    const { page, close } = await openHome({ width, height, reducedMotion: 'no-preference', hash: '#island' });
    try {
      const layout = await page.locator('#island .pin-stage').evaluate(stage => {
        const bounds = stage.getBoundingClientRect();
        const visible = [...stage.querySelectorAll('h2, figcaption, .pin-more')].every(element => {
          const box = element.getBoundingClientRect();
          return box.top >= bounds.top && box.bottom <= bounds.bottom + 1;
        });
        return { pinned: getComputedStyle(stage).position === 'sticky', visible,
          distinct: new Set([...stage.querySelectorAll('figure')].map(figure => figure.offsetTop)).size };
      });
      if (layout.pinned) assert.ok(layout.visible, width + 'px: clipped Island content');
      else assert.equal(layout.distinct, 3, 'each state gets its own row');
      if (height === 390) assert.ok(!layout.pinned);
    } finally { await close(); }
  }
});
