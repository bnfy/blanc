// BLANC_SITE_URL=http://127.0.0.1:4322 node --test test/site/mail-bar.test.mjs
//
// The Blancmail product bar on /mail and its Privacy and Terms
// (docs/superpowers/specs/2026-10-12-mail-pages-redesign-design.md §3, §12):
// the Blancmail wordmark (December 4, 2026), which leads back to /mail, links to the page's
// notable sections (November 18, 2026; behind a ≡ menu at 960px and
// narrower), a Blanc Browser menu that leads back to the Browser, and "Join
// the beta" on TestFlight (December 9, 2026). /mail has been one page since
// October 22, 2026, so the bar lists sections, not pages; at 480px and
// narrower Join shortens on screen but keeps its name.
// Since December 9, 2026 it is the Mail pages' one bar, white like the
// approved mock-up, at the top with no site header above it.
import iphoneBeta from '../../site/src/data/mail-iphone-beta.json' with { type: 'json' };
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { createHash } from 'node:crypto';
import { readFileSync as readWord } from 'node:fs';
// The bar's lettering (the wordmark without its Sunrise) carries its own content hash, so a changed SVG reaches every browser.
// The site's Sunrise mark stands before it (owner, December 9, 2026).
const WORD_VERSION = createHash('sha256').update(readWord(new URL('../../site/public/mail/wordmark/blancmail-lettering-light.svg', import.meta.url))).digest('hex').slice(0, 8);

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const isWebKit = process.env.BLANC_SITE_BROWSER === 'webkit';
const pages = ['/mail', '/mail/compare', '/mail/privacy', '/mail/terms'];
let browser;
before(async () => { browser = await (isWebKit ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });

async function openPage(path, width = 1440, options = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  // No analytics or other remote requests leave these tests.
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort());
  await page.addInitScript(() => { try { localStorage.setItem('measurement-consent-v2', 'denied'); } catch {} });
  await page.goto(`${baseURL}${path}`);
  await page.evaluate(() => document.fonts.ready);
  return { page, context };
}

const waitOpen = (page, id, open = true) =>
  page.waitForFunction(([id, open]) => document.getElementById(id).matches(':popover-open') === open, [id, open]);
const scrollDown = async page => {
  await page.mouse.move(page.viewportSize().width / 2, 450);
  for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 200); await page.waitForTimeout(60); }
  await page.waitForFunction(() => scrollY > 1000);
};

test('every Mail page names the product, leads back to /mail and links to its sections', async () => {
  const { page, context } = await openPage('/mail');
  try {
    for (const path of pages) {
      await page.goto(`${baseURL}${path}`);
      const bar = await page.evaluate(() => {
        const nav = document.querySelector('.mail-bar nav');
        return {
          name: nav.getAttribute('aria-label'),
          // The wordmark's alt text is its own name, as its SVG's <title> says.
          title: nav.querySelector('.mail-bar-title .mail-bar-wordmark').alt,
          word: nav.querySelector('.mail-bar-wordmark').getAttribute('src'),
          mark: [...nav.querySelectorAll('.mail-bar-title img')].map(img => [img.className, img.getAttribute('alt')]),
          href: nav.querySelector('.mail-bar-title').getAttribute('href'),
          sections: [...nav.querySelectorAll('.mail-bar-links a')].map(a => a.getAttribute('href')),
          labels: [...nav.querySelectorAll('.mail-bar-links a')].map(a => a.textContent.trim()),
          menu: [...document.querySelectorAll('#mail-bar-menu [aria-label="Sections"] a')].map(a => a.getAttribute('href')),
          popovers: [...document.querySelectorAll('.mail-bar [popover]')].map(pop => pop.id),
        };
      });
      const sections = ['/mail#features', '/mail#address', '/mail#mac', '/mail/compare', '/mail#pricing', '/mail#support'];
      assert.deepEqual(bar, { name: 'Blancmail', title: 'Blancmail', word: `/mail/wordmark/blancmail-lettering-light.svg?v=${WORD_VERSION}`, mark: [['mail-bar-mark', ''], ['mail-bar-wordmark', 'Blancmail']], href: '/mail', sections, labels: ['The app', 'Your address', 'Mac', 'Compare', 'Pricing', 'FAQ'], menu: sections, popovers: ['mail-bar-menu', 'mail-bar-browser-menu'] }, path);
      if (path === '/mail/compare') {
        assert.equal(await page.locator('.mail-bar-links a[href="/mail/compare"]').getAttribute('aria-current'), 'page');
      }
    }
  } finally { await context.close(); }
});

test('the bar is plain Champagne paper, with a hairline only once the page scrolls under it', async () => {
  for (const width of [1440, 390]) {
    const { page, context } = await openPage('/mail/privacy', width);
    try {
      const look = () => page.evaluate(() => {
        const css = selector => getComputedStyle(document.querySelector(selector));
        return {
          bar: css('.mail-bar').backgroundColor,
          blur: css('.mail-bar').backdropFilter,
          edge: css('.mail-bar').boxShadow,
          join: [css('.mail-bar-join').backgroundColor, css('.mail-bar-join').color],
          links: document.querySelector('.mail-bar-links a') && [css('.mail-bar-links a').fontSize, css('.mail-bar-links a').color],
        };
      });
      const top = await look();
      assert.equal(top.bar, 'rgb(253, 252, 249)', `${width}px: Champagne paper`);
      assert.equal(top.blur, 'none', `${width}px: no glass`);
      assert.match(top.edge, /^rgba\(0, 0, 0, 0\)|transparent|none/, `${width}px: no edge at the top`);
      assert.deepEqual(top.join, ['rgb(35, 28, 17)', 'rgb(253, 252, 249)'], `${width}px: Join is ink`);
      assert.deepEqual(top.links, ['15px', 'rgb(35, 28, 17)'], `${width}px: links are 15px ink`);
      await page.evaluate(() => scrollTo(0, 600));
      await page.waitForFunction(() => document.querySelector('.mail-bar').hasAttribute('data-scrolled'));
      assert.match((await look()).edge, /rgb\(234, 227, 211\)/, `${width}px: a hairline once scrolled`);
    } finally { await context.close(); }
  }
});

test('nothing on a Mail page scrolls sideways, from phones to wide screens', async () => {
  for (const width of [320, 390, 800, 1440]) {
    const { page, context } = await openPage('/mail', width);
    try {
      for (const path of pages) {
        await page.goto(`${baseURL}${path}`);
        // Measure the settled page; the next test covers the stand-in font
        // drawn before the web fonts arrive.
        await page.evaluate(() => document.fonts.ready);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 0, `${path} at ${width}px overflows by ${overflow}px`);
      }
    } finally { await context.close(); }
  }
});

test('at 320px the bar fits whichever font draws it', async () => {
  // At 320px the bar's row has no room to spare. Until the web fonts arrive it
  // draws in a stand-in, and where Arial is missing (Linux, so CI) that is a
  // wider sans: Join pushed /mail 12px past the window, which made the header
  // suite fail at random. Verdana is about as wide; CI draws DejaVu Sans.
  for (const font of [null, 'Verdana, "DejaVu Sans", sans-serif']) {
    const { page, context } = await openPage('/mail', 320);
    try {
      for (const path of pages) {
        await page.goto(`${baseURL}${path}`);
        await page.evaluate(() => document.fonts.ready);
        if (font) await page.addStyleTag({ content: `.mail-bar { font-family: ${font} !important; }` });
        const bar = await page.evaluate(() => {
          const inner = document.querySelector('.mail-bar-inner');
          const end = inner.getBoundingClientRect().right - parseFloat(getComputedStyle(inner).paddingRight);
          return {
            overflow: document.documentElement.scrollWidth - innerWidth,
            joinInside: document.querySelector('.mail-bar-join').getBoundingClientRect().right <= end + 0.5,
          };
        });
        const state = `${path} ${font ? 'in a wide stand-in font' : 'settled'}`;
        assert.ok(bar.overflow <= 0, `${state}: overflows by ${bar.overflow}px`);
        assert.equal(bar.joinInside, true, `${state}: Join stays inside the bar's padding`);
      }
    } finally { await context.close(); }
  }
});

test('wide screens show the section links in the bar; at 960px and narrower they are behind ≡', async () => {
  for (const font of [null, 'Verdana, "DejaVu Sans", sans-serif']) {
    for (const width of [1440, 961, 960, 390, 320]) {
      const { page, context } = await openPage('/mail', width);
      try {
        if (font) await page.addStyleTag({ content: `.mail-bar { font-family: ${font} !important; }` });
        const bar = await page.evaluate(() => {
          const inner = document.querySelector('.mail-bar-inner');
          const end = inner.getBoundingClientRect().right - parseFloat(getComputedStyle(inner).paddingRight);
          const links = document.querySelector('.mail-bar-links');
          return {
            inline: getComputedStyle(links).display !== 'none',
            menu: getComputedStyle(document.querySelector('.mail-bar-sections')).display !== 'none',
            linksBeforeJoin: links.getBoundingClientRect().right <= document.querySelector('.mail-bar-join').getBoundingClientRect().left,
            joinInside: document.querySelector('.mail-bar-join').getBoundingClientRect().right <= end + 0.5,
            height: document.querySelector('.mail-bar').offsetHeight,
          };
        });
        const state = `${width}px${font ? ' in a wide stand-in font' : ''}`;
        assert.equal(bar.inline, width > 960, `${state}: links in the bar`);
        assert.equal(bar.menu, width <= 960, `${state}: the ≡ menu`);
        if (bar.inline) assert.ok(bar.linksBeforeJoin, `${state}: the links end before Join`);
        assert.ok(bar.joinInside, `${state}: Join stays inside the bar`);
        assert.equal(bar.height, width <= 480 ? 60 : 76, `${state}: the bar keeps one row`);
      } finally { await context.close(); }
    }
  }
});

test('the ≡ menu lists the sections, and choosing one closes it and lands the heading under the bars', async () => {
  const { page, context } = await openPage('/mail', 390);
  try {
    await page.locator('.mail-bar-sections').click();
    await waitOpen(page, 'mail-bar-menu');
    // Focus moves in the popover's toggle event, a task after it opens.
    await page.waitForFunction(() => document.activeElement?.textContent.trim() === 'The app');
    assert.equal(await page.locator('.mail-bar-sections').getAttribute('aria-label'), 'Sections');
    await page.locator('#mail-bar-menu a[href="/mail#pricing"]').click();
    await waitOpen(page, 'mail-bar-menu', false);
    await page.waitForFunction(() => {
      const gap = document.getElementById('pricing').getBoundingClientRect().top - document.querySelector('.mail-bar').getBoundingClientRect().bottom;
      return gap >= 0 && gap <= 60;
    });
  } finally { await context.close(); }
});

test('the link for the section in view is marked as the current location', async () => {
  const { page, context } = await openPage('/mail');
  try {
    const current = () => page.evaluate(() => [...document.querySelectorAll('.mail-bar-links a[aria-current="location"]')].map(a => a.getAttribute('href')));
    assert.deepEqual(await current(), [], 'none at the top of the page');
    for (const id of ['features', 'address', 'mac', 'pricing', 'support']) {
      await page.evaluate(id => document.getElementById(id).scrollIntoView(), id);
      await page.waitForFunction(id => document.querySelector(`.mail-bar-links a[href="/mail#${id}"]`).getAttribute('aria-current') === 'location', id);
      assert.deepEqual(await current(), [`/mail#${id}`], id);
    }
    await page.evaluate(() => document.getElementById('download').scrollIntoView());
    await page.waitForFunction(() => !document.querySelector('.mail-bar-links a[aria-current]'));
  } finally { await context.close(); }
});

test('the bar is the one bar: no site header, and it stays at the top while the page scrolls', async () => {
  const { page, context } = await openPage('/mail/privacy', 1440, { reducedMotion: 'no-preference' });
  try {
    assert.equal(await page.locator('.site-header').count(), 0, 'no site header above it');
    assert.equal(await page.locator('.skip-link').getAttribute('href'), '#main-content', 'the skip link stays');
    const top = () => page.evaluate(() => Math.round(document.querySelector('.mail-bar').getBoundingClientRect().top));
    assert.equal(await top(), 0, 'at the top at first');
    await scrollDown(page);
    assert.equal(await top(), 0, 'still at the top after scrolling down');
    for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -200); await page.waitForTimeout(60); }
    assert.equal(await top(), 0, 'and after scrolling back up');
  } finally { await context.close(); }
});

test('Join the beta keeps its name and opens TestFlight in a new tab', async () => {
  for (const width of [1440, 390, 320]) {
    const { page, context } = await openPage('/mail', width);
    try {
      const join = page.getByRole('navigation', { name: 'Blancmail' }).getByRole('link', { name: 'Join the beta', exact: true });
      assert.equal(await join.count(), 1, `${width}px: Join keeps its full accessible name`);
      assert.equal(await join.getAttribute('href'), iphoneBeta.joinUrl);
      assert.equal(await join.getAttribute('target'), '_blank');
      assert.equal(await join.getAttribute('rel'), 'noopener');
      // At 480px and narrower "the beta" is clipped on screen, not removed.
      const tail = await page.locator('.mail-bar-join-tail').evaluate(el => el.getBoundingClientRect().width);
      assert.equal(tail <= 1, width <= 480, `${width}px: the label shortens only on phones`);
    } finally { await context.close(); }
  }
});

// The way back to Blanc Browser (owner, December 9, 2026): a button beside
// Join on wide screens, and the foot of the ≡ menu at 960px and narrower.
const BROWSER_LINKS = [['Blanc Browser home', '/'], ['Features', '/features'], ['Download', '/download'], ['Privacy & Security', '/trust'], ['Support', '/support']];
test('Blanc Browser opens its links under the button, and Escape hands focus back', async () => {
  for (const width of [1440, 961]) {
    const { page, context } = await openPage('/mail', width);
    try {
      const button = page.getByRole('navigation', { name: 'Blancmail' }).getByRole('button', { name: 'Blanc Browser', exact: true });
      assert.equal(await button.isVisible(), true, `${width}px: shown`);
      await button.focus();
      await page.keyboard.press('Enter');
      await waitOpen(page, 'mail-bar-browser-menu');
      await page.waitForFunction(() => document.activeElement?.textContent.trim() === 'Blanc Browser home', null, { timeout: 2000 }).catch(() => {});
      const state = await page.evaluate(() => {
        const pop = document.getElementById('mail-bar-browser-menu').getBoundingClientRect();
        const button = document.querySelector('.mail-bar-browser').getBoundingClientRect();
        return {
          links: [...document.querySelectorAll('#mail-bar-browser-menu a')].map(a => [a.textContent.trim(), a.getAttribute('href')]),
          focused: document.activeElement?.textContent.trim(), right: pop.right, top: pop.top, buttonBottom: button.bottom,
        };
      });
      assert.deepEqual(state.links, BROWSER_LINKS);
      assert.equal(state.focused, 'Blanc Browser home', `${width}px: focus moves to the first link`);
      assert.ok(state.right <= width, `${width}px: inside the viewport`);
      assert.ok(state.top >= state.buttonBottom && state.top <= state.buttonBottom + 16, `${width}px: just under the button`);
      await page.keyboard.press('Escape');
      await waitOpen(page, 'mail-bar-browser-menu', false);
      assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('mail-bar-browser')), true, `${width}px: focus back on the button`);
    } finally { await context.close(); }
  }
});

test('at 960px and narrower the Blanc Browser links close the ≡ menu', async () => {
  for (const width of [960, 390]) {
    const { page, context } = await openPage('/mail', width);
    try {
      assert.equal(await page.locator('.mail-bar-browser').isVisible(), false, `${width}px: no separate button`);
      await page.locator('.mail-bar-sections').click();
      await waitOpen(page, 'mail-bar-menu');
      assert.equal(await page.locator('#mail-bar-menu .mail-bar-menu-label').innerText(), 'BLANC BROWSER');
      const links = await page.locator('#mail-bar-menu [aria-labelledby="mail-bar-menu-browser"] a').evaluateAll(all => all.map(a => [a.textContent.trim(), a.getAttribute('href')]));
      assert.deepEqual(links, BROWSER_LINKS);
    } finally { await context.close(); }
  }
});

test('focusing a bar control from the keyboard leaves the page where it is', async () => {
  for (const [width, control] of [[1440, '.mail-bar-join'], [1440, '.mail-bar-links a >> nth=0'], [1440, '.mail-bar-browser'], [390, '.mail-bar-join'], [390, '.mail-bar-sections']]) {
    const { page, context } = await openPage('/mail/privacy', width, { reducedMotion: 'no-preference' });
    try {
      await scrollDown(page);
      const before = await page.evaluate(() => scrollY);
      await page.locator(control).focus();
      await page.waitForTimeout(400);
      const moved = await page.evaluate(start => scrollY - start, before);
      assert.ok(Math.abs(moved) <= 1, `${width}px ${control}: the page moved ${moved}px`);
    } finally { await context.close(); }
  }
});

test('without script the Blanc Browser menu still opens', async () => {
  const { page, context } = await openPage('/mail/privacy', 1440, { javaScriptEnabled: false });
  try {
    await page.locator('.mail-bar-browser').click();
    assert.equal(await page.locator('#mail-bar-browser-menu a', { hasText: 'Blanc Browser home' }).isVisible(), true);
  } finally { await context.close(); }
});

test('reduced transparency makes the bar solid',
  { skip: isWebKit && 'needs Chromium media-feature emulation' }, async () => {
    const { page, context } = await openPage('/mail', 1440);
    try {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }, { name: 'prefers-contrast', value: 'more' }],
      });
      const style = await page.evaluate(() => {
        const bar = getComputedStyle(document.querySelector('.mail-bar'));
        return { background: bar.backgroundColor, blur: bar.backdropFilter };
      });
      assert.equal(style.background, 'rgb(253, 252, 249)');
      assert.equal(style.blur, 'none');
    } finally { await context.close(); }
  });
