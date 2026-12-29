// BLANC_SITE_URL=http://127.0.0.1:4322 node --test test/site/footer.test.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdir } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const endpoint = 'https://blanc-newsletter.bnfy-441.workers.dev/subscribe';
const screenshotDir = process.env.BLANC_FOOTER_SCREENSHOTS;
let browser;
before(async () => {
  browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch();
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
});
after(async () => { await browser?.close(); });

async function openPage(width = 1440, path = '/blanc-1/tour', scale = 1) {
  const page = await browser.newPage({ viewport: { width, height: 900 / scale }, deviceScaleFactor: scale, reducedMotion: 'reduce' });
  // No subscriptions, analytics, or other remote requests leave these tests.
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin
    ? route.continue() : route.abort());
  await page.addInitScript(() => localStorage.setItem('measurement-consent-v2', 'denied'));
  if (path) {
    await page.goto(`${baseURL}${path}`);
    await page.evaluate(() => document.fonts.ready);
  }
  return page;
}

// The footer since the website revamp (#491): the Sunrise mark, tagline and
// newsletter form; Explore, Resources and Blanc link groups; and a bottom row
// with the Bananify credit, legal links, privacy choices (only where the page
// runs measurement) and social links.
const groups = {
  'Explore Blanc': [['Feature guides', '/features'], ['Download', '/download'], ['What’s new', '/changelog'], ['Feature roadmap', '/roadmap'], ['Blanc Patron', '/patron'], ['Switching from Arc', '/arc-alternative'], ['Compare browsers', '/compare'], ['Blancmail', '/mail']],
  'Blanc resources': [['Support', '/support'], ['Security guide', '/features/security'], ['Privacy & Security', '/trust'], ['Source code', 'https://github.com/bnfy/blanc'], ['Contact', 'mailto:support@blanc.day']],
  'About Blanc': [['About', '/about'], ['Media', '/media'], ['Ambassadors', '/ambassadors']],
};
const social = [
  'https://blancbrowser.substack.com/', 'https://x.com/ablancday', 'https://www.instagram.com/ablancday/', 'https://www.threads.com/@appsbyblanc',
  'https://www.facebook.com/blancbrowser/', 'https://www.tiktok.com/@blancbrowser', 'https://www.reddit.com/r/blancbrowser/',
];

test('legacy footer groups, legal links and privacy choices work', async () => {
  const page = await openPage(1440, null);
  try {
    const path = '/blanc-1/tour';
    await page.goto(`${baseURL}${path}`);
    const footer = page.locator('#site-footer');
    assert.deepEqual(await footer.locator('h2').allTextContents(), ['Explore', 'Resources', 'Blanc'], path);
    for (const [label, links] of Object.entries(groups)) {
      const found = await footer.locator(`nav[aria-label="${label}"] a`).evaluateAll(as => as.map(a => [a.textContent.trim(), a.getAttribute('href')]));
      assert.deepEqual(found, links, `${path}: ${label}`);
    }
    assert.deepEqual(await footer.locator('nav[aria-label="Legal"] a').evaluateAll(as => as.map(a => [a.textContent.trim(), a.getAttribute('href')])), [['Privacy Policy', '/privacy'], ['Terms', '/terms']], path);
    assert.deepEqual(await footer.locator('nav[aria-label="Follow Blanc"] a').evaluateAll(as => as.map(a => a.getAttribute('href'))), social, path);
    assert.equal(await footer.locator('a[href="https://bnfy.me"]').textContent(), 'Bananify', path);
    assert.equal(await footer.locator('a[aria-label="Blanc home"]').getAttribute('href'), '/#opening', path);
    // The tagline was retired on December 12, 2026 (owner).
    assert.equal(await footer.locator('.website-footer-identity p').count(), 0, `${path}: no tagline`);
    assert.equal(await footer.getByRole('button', { name: 'Privacy choices' }).count(), 1, path);
    await footer.getByRole('button', { name: 'Privacy choices' }).click();
    await page.getByRole('dialog', { name: 'Privacy choices' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Turn off', exact: true }).click();
    await page.locator('#consent').waitFor({ state: 'hidden' });
  } finally { await page.close(); }
});

for (const path of ['/media', '/privacy', '/terms']) {
  test(`${path} keeps measurement off with the expandable Blanc 2 footer`, async () => {
    const page = await openPage(1440, path);
    try {
      const footer = page.locator('#site-footer');
      await footer.getByRole('button', { name: 'More from Blanc' }).click();
      assert.equal(await footer.locator('.end-about a[href="/media"]').isVisible(), true);
      assert.equal(await footer.evaluate(el => el.getAnimations({ subtree: true }).length), 0, 'reduced motion also covers the expanded footer');
      assert.equal(await footer.locator('a[href="https://bnfy.me"]').textContent(), 'Bananify');
      for (const [label, links] of Object.entries(groups)) {
        const column = footer.locator(`nav[aria-label="${label}"]`);
        for (const [, href] of links) assert.ok(await column.locator(`a[href="${href}"]`).isVisible(), href);
      }
      assert.deepEqual(await footer.locator('.end-legal a').evaluateAll(as => as.map(a => a.getAttribute('href'))), ['/privacy', '/terms']);
      assert.deepEqual(await footer.locator('.end-social a').evaluateAll(as => as.map(a => a.getAttribute('href'))), social);
      assert.equal(await footer.locator('a[aria-label="Blanc 2 home"]').getAttribute('href'), '/');
      assert.equal(await footer.locator('[data-consent-open]').count(), 0);
      assert.equal(await page.locator('#consent').count(), 0);
      assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(r => r.name.endsWith('/measurement-region'))), false);
    } finally { await page.close(); }
  });
}

test('footer fits every page and width with its controls inside the viewport', { timeout: 60000 }, async () => {
  const page = await openPage(1440, null);
  try {
    for (const width of [320, 390, 768, 900, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/blanc-1/tour', '/features', '/download', '/ublock-origin-after-chrome', '/404', '/bangs', '/media', '/privacy', '/terms']) {
        await page.goto(`${baseURL}${path}`);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        const layout = await page.locator('#site-footer').evaluate(footer => ({
          overflow: document.documentElement.scrollWidth > innerWidth,
          footerOverflow: footer.scrollWidth > footer.clientWidth,
          // The newsletter honeypot sits off-screen on purpose; it is not a visitor control.
          inBounds: [...footer.querySelectorAll('a, button, input:not(.foot-news-hp)')].filter(el => el.getClientRects().length)
            .every(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }),
          groupsShown: [...footer.querySelectorAll('h2')].every(h => h.getClientRects().length),
        }));
        const message = `${width}px ${path}`;
        assert.equal(layout.overflow, false, message);
        assert.equal(layout.footerOverflow, false, message);
        assert.equal(layout.inBounds, true, message);
        assert.equal(layout.groupsShown, true, message);
        if (screenshotDir) await page.locator('#site-footer').screenshot({ path: `${screenshotDir}/${width}-${path.replaceAll('/', '-') || 'home'}.png` });
      }
    }
  } finally { await page.close(); }
});

// docs/brand-usage.md → Horizon rule: a 1px gold hairline at the seam and a
// soft glow rising into the page above, in place of a neutral top border.
test('Mail uses a neutral hairline and the Browser keeps the gold horizon without overflow', async () => {
  const page = await openPage(1440, null);
  try {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/blanc-1/tour', '/mail/privacy', '/mail']) {
        await page.goto(`${baseURL}${path}`);
        const seam = await page.locator('#site-footer').evaluate(footer => {
          const glow = getComputedStyle(footer, '::before');
          const line = getComputedStyle(footer, '::after');
          return {
            position: getComputedStyle(footer).position,
            border: getComputedStyle(footer).borderTopWidth,
            glow: glow.backgroundImage,
            glowContent: glow.content,
            ruleColor: line.backgroundColor,
            // bottom: 100% resolves to the footer's height: the glow ends at the seam.
            glowEndsAtSeam: Math.abs(parseFloat(glow.bottom) - footer.clientHeight) < 1,
            glowHeight: parseFloat(glow.height),
            line: line.backgroundImage,
            lineHeight: line.height,
            overflow: document.documentElement.scrollWidth > innerWidth,
          };
        });
        const message = `${width}px ${path}`;
        assert.equal(seam.position, 'relative', `${message}: the footer anchors its seam`);
        assert.equal(seam.border, '0px', `${message}: the rule replaces the neutral top border`);
        if (path.startsWith('/mail')) {
          assert.equal(seam.glowContent, 'none', `${message}: no glow`);
          assert.equal(seam.line, 'none', `${message}: no gradient`);
          assert.match(seam.ruleColor, /rgba\(96, 86, 72, 0\.14\)/, `${message}: neutral hairline`);
        } else {
          assert.match(seam.glow, /radial-gradient/, `${message}: glow`);
          assert.equal(seam.glowEndsAtSeam, true, `${message}: the glow rises above the seam`);
          assert.ok(seam.glowHeight >= 96, `${message}: glow height ${seam.glowHeight}`);
          assert.match(seam.line, /linear-gradient\(90deg, .*rgb\(229, 197, 123\) 30%/, `${message}: gold line`);
        }
        assert.equal(seam.lineHeight, '1px', `${message}: the line is a hairline`);
        assert.equal(seam.overflow, false, `${message}: no sideways scroll`);
      }
    }
  } finally { await page.close(); }
});

// The homepage now ends with the studio credit and the shared light footer.
test('footer text meets AA contrast on its band, including the light homepage', async () => {
  const page = await openPage(1440, null);
  try {
    for (const [path, band, word] of [
      // Blanc's footers draw the H3 lockup inline (BlancLockup.astro); its
      // lettering takes the wordmark ink, including the homepage.
      ['/blanc-1/tour', 'rgb(255, 255, 255)', 'blanc-lockup rgb(36, 33, 31)'],
      ['/download', 'rgb(21, 20, 17)', '/blanc-2/Blanc-2-light.svg'],
      ['/privacy', 'rgb(21, 20, 17)', '/blanc-2/Blanc-2-light.svg'],
      ['/terms', 'rgb(21, 20, 17)', '/blanc-2/Blanc-2-light.svg'],
      // The Blancmail footer sits on the white Blanc surface.
      ['/mail', 'rgb(255, 255, 255)', '/mail/wordmark/blancmail-lettering-light.svg'],
    ]) {
      await page.goto(`${baseURL}${path}`);
      const toggle = page.locator('#end-toggle');
      if (await toggle.isVisible()) await toggle.click();
      const result = await page.locator('#site-footer').evaluate(footer => {
        const rgb = value => value.match(/[\d.]+/g).slice(0, 3).map(Number);
        const luminance = ([r, g, b]) => [r, g, b].map(c => {
          c /= 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        }).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
        // Each piece of text against the nearest painted background behind it
        // (the Subscribe pill paints its own).
        const behind = el => {
          for (let node = el; node; node = node.parentElement) {
            const color = getComputedStyle(node).backgroundColor;
            if (!/rgba\(.*, 0\)$|transparent/.test(color)) return color;
          }
          return 'rgb(255, 255, 255)';
        };
        const background = getComputedStyle(footer).backgroundColor;
        const low = [...footer.querySelectorAll('a, h2, p, li, button, .foot-news-status')]
          .filter(el => !el.closest('.foot-news-hp'))
          .map(el => {
            const base = luminance(rgb(behind(el)));
            const text = luminance(rgb(getComputedStyle(el).color));
            const ratio = (Math.max(base, text) + 0.05) / (Math.min(base, text) + 0.05);
            return { text: (el.textContent || el.className).trim().slice(0, 40), ratio };
          })
          .filter(item => item.ratio < 4.5);
        const imageWord = footer.querySelector('.mail-footer-wordmark, .end-bar .word img');
        const lockup = footer.querySelector('svg.blanc-lockup');
        const lockupWord = imageWord
          ? imageWord.getAttribute('src').replace(/\?.*$/, '')
          : lockup && `blanc-lockup ${getComputedStyle(lockup).color}`;
        return { background, low, lockupWord };
      });
      assert.equal(result.background, band, `${path}: footer band`);
      assert.equal(result.lockupWord, word, `${path}: lockup word`);
      assert.deepEqual(result.low, [], `${path}: text below 4.5:1`);
    }
  } finally { await page.close(); }
});

// Column links sit closer with a mouse or trackpad; touch screens keep the
// rows they had before the white band (9px padding, about 36px).
test('footer column links sit closer with a mouse and keep their rows on touch screens', async () => {
  const rowHeights = async page => {
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin
      ? route.continue() : route.abort());
    await page.goto(`${baseURL}/blanc-1/tour`);
    await page.evaluate(() => document.fonts.ready);
    return page.locator('.website-footer-grid nav a').evaluateAll(links => links.map(a => a.getBoundingClientRect().height));
  };
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const touch = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  try {
    const fine = await rowHeights(desktop);
    const coarse = await rowHeights(await touch.newPage());
    assert.ok(fine.length > 0 && coarse.length === fine.length);
    for (const height of fine) assert.ok(height <= 31, `mouse row height ${height}`);
    for (const height of coarse) assert.ok(height >= 36, `touch row height ${height}`);
  } finally { await desktop.close(); await touch.close(); }
});

// The social row is icons (Simple Icons, CC0): each link is named for screen
// readers, shows a glyph and no visible text, and keeps a 36 × 44px target.
test('social links are named icons with room to tap', async () => {
  const page = await openPage(1440, null);
  try {
    const path = '/blanc-1/tour';
    await page.goto(`${baseURL}${path}`);
    const links = await page.locator('#site-footer nav[aria-label="Follow Blanc"] a').evaluateAll(as => as.map(a => {
      const box = a.getBoundingClientRect();
      return { label: a.getAttribute('aria-label'), text: a.textContent.trim(), glyph: !!a.querySelector('svg[aria-hidden="true"] path'), width: box.width, height: box.height };
    }));
    assert.deepEqual(links.map(link => link.label), ['Substack', 'X', 'Instagram', 'Threads', 'Facebook', 'TikTok', 'Reddit'].map(name => `Blanc on ${name}`), path);
    for (const link of links) {
      assert.equal(link.text, '', `${path}: ${link.label} shows no text`);
      assert.equal(link.glyph, true, `${path}: ${link.label} glyph`);
      assert.ok(link.width >= 36 && link.height >= 44, `${path}: ${link.label} target ${link.width}×${link.height}`);
    }
  } finally { await page.close(); }
});

test('the newsletter field keeps its label for screen readers only', async () => {
  const page = await openPage();
  try {
    const label = page.locator('label[for="newsletterEmail"]');
    assert.equal(await label.evaluate(el => el.getBoundingClientRect().width <= 1 && getComputedStyle(el).clip !== 'auto'), true);
    assert.equal(await page.getByRole('textbox', { name: 'Updates from Blanc. Email address' }).count(), 1);
  } finally { await page.close(); }
});

test('footer links take keyboard focus with a visible ring and the footer survives 200% zoom', async () => {
  const page = await openPage();
  try {
    const links = page.locator('#site-footer a');
    for (let index = 0; index < await links.count(); index++) {
      const link = links.nth(index);
      await link.focus();
      assert.equal(await link.evaluate(el => el === document.activeElement), true, `link ${index} takes focus`);
      assert.notEqual(await link.evaluate(el => getComputedStyle(el).outlineStyle), 'none', `link ${index} shows a focus ring`);
    }
    // Recreate 200% browser zoom: 1440 physical pixels become a 720px CSS viewport.
    const zoomed = await openPage(720, '/blanc-1/tour', 2);
    try {
      await zoomed.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      assert.equal(await zoomed.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await zoomed.locator('#site-footer').evaluate(el => el.scrollWidth <= el.clientWidth), true);
      if (screenshotDir) await zoomed.locator('#site-footer').screenshot({ path: `${screenshotDir}/zoom-200.png` });
    } finally { await zoomed.close(); }
  } finally { await page.close(); }
});

for (const width of [390, 1440]) {
  test(`newsletter validation, pending, success, and retries at ${width}px use only intercepted responses`, async () => {
    const page = await openPage(width);
    let pending;
    let requests = 0;
    await page.route(endpoint, route => { pending = route; requests++; });
    try {
      const form = page.locator('form[data-newsletter]');
      const email = form.getByRole('textbox', { name: /Email address/ });
      const submit = form.locator('button[type="submit"]');
      await email.fill('invalid');
      await submit.click();
      assert.equal(await email.evaluate(el => el.validity.typeMismatch), true);
      assert.equal(requests, 0);
      const honeypot = form.locator('input[name="website"]');
      assert.equal(await honeypot.getAttribute('tabindex'), '-1');
      assert.equal(await honeypot.getAttribute('aria-hidden'), 'true');
      await email.fill('footer-test@example.com');
      for (const [response, message] of [
        [400, 'that address didn’t look right — try again?'],
        [500, 'couldn’t subscribe just now — try again later'],
        ['network', 'couldn’t subscribe just now — try again later'],
        [200, 'check your inbox to confirm — the link expires in 24 hours'],
      ]) {
        pending = null;
        const request = page.waitForRequest(endpoint);
        await submit.click();
        await request;
        await page.waitForFunction(() => document.querySelector('.foot-news button').disabled);
        assert.equal(await submit.isDisabled(), true);
        assert.deepEqual(pending.request().postDataJSON(), { email: 'footer-test@example.com', website: '' });
        if (response === 'network') await pending.abort();
        else await pending.fulfill({ status: response, contentType: 'application/json', body: '{}' });
        await page.waitForFunction(text => document.querySelector('.foot-news-status').textContent === text, message);
        assert.equal(await form.getByRole('status').textContent(), message);
        assert.equal(await email.isVisible(), response !== 200);
        assert.equal(await submit.isDisabled(), false);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      }
      assert.equal(requests, 4);
    } finally { await page.close(); }
  });
}
