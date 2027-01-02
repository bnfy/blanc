import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const { unzipSync } = createRequire(new URL('../../site/package.json', import.meta.url))('three/addons/libs/fflate.module.js');

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const linkTab = process.env.BLANC_SITE_BROWSER === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });

async function contextFor(options = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  await context.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort());
  await context.addInitScript(() => localStorage.setItem('measurement-consent-v2', 'denied'));
  return context;
}

test('uBlock Origin links back to Ad blocking and the Blanc 1 Profiles capture remains usable', async () => {
  const context = await contextFor({viewport: {width: 1440, height: 900}});
  const page = await context.newPage();
  try {
    await page.goto(baseURL + '/ublock-origin-after-chrome');
    const back = page.locator('.guide-back');
    assert.equal(await back.innerText(), '← Ad blocking');
    assert.equal(await back.getAttribute('href'), '/features/ad-blocking');
    await page.goto(baseURL + '/support#profiles');
    const topic = page.locator('#profiles');
    const capture = topic.locator('.released-capture > a');
    await capture.waitFor({state: 'visible'});
    await topic.locator('summary').focus();
    await page.keyboard.press(linkTab);
    assert.ok(await capture.evaluate(link => document.activeElement === link));
    assert.notEqual(await capture.evaluate(link => getComputedStyle(link).outlineStyle), 'none');
    const image = capture.locator('img');
    await image.scrollIntoViewIfNeeded();
    await image.evaluate(img => img.decode());
    assert.equal(await image.evaluate(img => getComputedStyle(img).backgroundColor), 'rgba(0, 0, 0, 0)');
    assert.equal(await image.evaluate(img => img.naturalWidth), 1440);
    assert.equal(await topic.locator('a[href="/features/profiles"]').count(), 1);
  } finally { await context.close(); }
});

test('expanded pages load their images and fit 360, 768, and 1440 pixel viewports', { timeout: 120000 }, async () => {
  const context = await contextFor();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of ['/', '/features', '/download', '/faq', '/media', '/features/glance', '/features/reopen-closed-tabs', '/features/tab-groups', '/features/vertical-tabs', '/features/quiet-tabs', '/features/start-page', '/features/spaces', '/features/profiles']) {
        assert.equal((await page.goto(`${baseURL}${route}`)).status(), 200, route);
        // Captures inside closed Features popovers stay hidden until opened.
        for (const img of await page.locator('main img[src^="/feature-captures/"]').filter({ visible: true }).all()) {
          await img.scrollIntoViewIfNeeded();
          // A lazy image far down the page only starts loading once it nears
          // the viewport, and Chromium rejects a decode() made just before that
          // load restarts the request. Wait for the load itself, then decode.
          await img.evaluate(image => image.complete || new Promise((resolve, reject) => {
            image.addEventListener('load', resolve, { once: true });
            image.addEventListener('error', () => reject(new Error(`${image.currentSrc} failed to load`)), { once: true });
          }));
          await img.evaluate(image => image.decode());
          // 1440×900 captures, or 2× captures of the same frame (2880×1800).
          assert.ok(await img.evaluate(image => image.complete && [1440, 2880].includes(image.naturalWidth)), `${route}: capture loaded`);
        }
        if (route === '/media') {
          const header = await page.locator('.media-hero').boundingBox();
          for (const phone of await page.locator('.media-handset').all()) {
            const box = await phone.boundingBox();
            assert.ok(box.y + box.height < header.y + header.height, 'phones clear the gallery divider');
          }
          await page.goto(baseURL + '/media#screenshots');
          const gallery = page.locator('#assets-screens');
          await gallery.waitFor({ state: 'visible' });
          const previews = gallery.locator('.media-preview img');
          assert.equal(await previews.count(), 7);
          await previews.last().scrollIntoViewIfNeeded();
          await previews.evaluateAll(images => Promise.all(images.map(img => img.decode())));
          assert.ok(await previews.evaluateAll(images => images.every(img => {
            const box = img.getBoundingClientRect();
            return img.alt && box.width > 0 && box.left >= 0 && box.right <= innerWidth &&
              Math.abs(box.width - box.height * img.naturalWidth / img.naturalHeight) < 1.5;
          })), 'full screenshot previews retain their proportions');
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${width}px ${route}: no horizontal overflow`);
      }
    }
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('Profiles and Spaces have distinct metadata, keyboard access and the original CTA events', async () => {
  const context = await contextFor({viewport: {width: 1440, height: 900}});
  const page = await context.newPage();
  const titles = new Set();
  const descriptions = new Set();
  try {
    for (const [route, feature] of [['profiles', 'profiles'], ['spaces', 'named-workspaces']]) {
      await page.goto(`${baseURL}/features/${route}`);
      titles.add(await page.title());
      descriptions.add(await page.locator('meta[name="description"]').getAttribute('content'));
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), `https://blanc.day/features/${route}`);
      const cta = page.locator('.guide-end [data-track="feature_cta_click"]');
      assert.equal(await cta.getAttribute('data-feature'), feature);
      assert.equal(await cta.getAttribute('href'), '/download#betas');
      await page.locator('.guide-back').focus();
      await page.keyboard.press(linkTab);
      const action = page.locator('.guide-actions a').first();
      assert.ok(await action.evaluate(link => document.activeElement === link));
      assert.notEqual(await action.evaluate(link => getComputedStyle(link).outlineStyle), 'none');
    }
    assert.equal(titles.size, 2);
    assert.equal(descriptions.size, 2);
  } finally { await context.close(); }
});

test('feature hub reaches all sixteen guides and media kit downloads serve their PNGs and SVGs', async () => {
  const context = await contextFor();
  const page = await context.newPage();
  try {
    await page.goto(`${baseURL}/features`);
    const hrefs = new Set(await page.locator('.guide-groups a:visible').evaluateAll(links => links.map(link => link.getAttribute('href'))));
    for (const route of ['island', 'start-page', 'glance', 'ad-blocking', 'private-tabs', 'command-palette', 'mouse-gestures', 'reopen-closed-tabs', 'tab-groups', 'spaces', 'vertical-tabs', 'quiet-tabs', 'profiles', 'sync', 'security']) assert.ok(hrefs.has(`/features/${route}`), route);
    assert.ok(hrefs.has('/bangs'), 'Bangs is linked from the current feature guides');
    assert.equal(hrefs.size, 16);
    assert.equal(await page.locator('a[href="/features/1password"]').count(), 0);
    await page.locator('#blanc-1 > summary').click();
    assert.equal(await page.locator('#small-details-title').innerText(), 'Smaller details that matter.');
    await page.goto(`${baseURL}/media`);
    // The browser ZIP includes the same originals as the individual links.
    // Mail and the Blanc 1 archive must stay out of the Blanc 2 kit.
    const zip = page.locator('main a[href$=".zip"][download]');
    const bytes = await (await context.request.get(new URL(await zip.getAttribute('href'), baseURL).href)).body();
    assert.ok(bytes.length <= 25 * 1024 * 1024, 'the ZIP fits the Cloudflare Pages asset limit');
    const archive = unzipSync(bytes);
    assert.equal(Object.keys(archive).length, 29);
    const { captures, mobileCaptures } = JSON.parse(readFileSync(new URL('../../docs/website-blanc-2-media-claims.json', import.meta.url)));
    for (const [name, hash] of Object.entries(captures)) {
      assert.equal(createHash('sha256').update(archive[name]).digest('hex'), hash, name);
    }
    for (const [name, capture] of Object.entries(mobileCaptures.files)) {
      assert.equal(createHash('sha256').update(archive[name]).digest('hex'), capture.sha256, name);
    }
    assert.ok(archive['sunrise-2-light.png'] && archive['sunrise-2-dark.png']);
    assert.ok(!archive['ink-dock.png'] && !archive['blanc-2-cream-dock.png']);
    const sunrise = await (await context.request.get(baseURL + '/blanc-2/sunrise-2.svg')).text();
    const artwork = sunrise.slice(sunrise.indexOf('<g '), sunrise.indexOf('</svg>'));
    for (const mode of ['light', 'dark']) {
      const panel = Buffer.from(archive[`blanc-2-island-open-${mode}.svg`]).toString();
      for (const label of ['Recently closed', 'Projects', 'Inspiration', 'New tab', 'Private', 'Other devices']) {
        assert.ok(panel.includes(`aria-label="${label}"`), label);
      }
      assert.ok(panel.includes(artwork), 'the open Island embeds the approved artwork');
      assert.equal(panel.match(/xlink:href="#icon-sunrise-2"/g)?.length, 2, 'pinned site and project tab');
      assert.doesNotMatch(panel, /<script|(?:href|src)="https?:/);
    }
    assert.ok(await page.locator('#assets-island').isVisible(), 'Island art leads the downloads');
    assert.ok(await page.locator('input[name="asset"][value="island"]').isChecked());
    const copy = Buffer.from(archive['Blanc 2.txt']).toString();
    assert.match(copy, /Sunrise 2 is the default browser icon/);
    for (const button of await page.locator('.media-describe-card [data-copy]').all()) {
      assert.ok(copy.includes(await button.getAttribute('data-copy')));
    }
    await page.locator('.media-screens a').first().click();
    assert.ok(await page.locator('#assets-screens').isVisible());
    assert.equal(new URL(page.url()).hash, '#screenshots');
    const groups = [
      ['island', 8, ['3656x336', '3656x336', '3720x3696', '3720x3696']],
      ['posters', 5, ['1080x1350', '1080x1350', '1080x1350', '2160x2700', '1200x630']],
      ['logos', 4, '3000x1200'], ['icons', 4, '1024x1024'],
      ['screens', 7, ['1320x2868', '1320x2868', '1080x1920', '1080x1920', '2752x2064', '2740x1716', '2740x1716']],
      ['mail', 4, '3000x759'],
    ];
    for (const [group, count, dimensions] of groups) {
      await page.locator('.media-heading label:has(input[value="' + group + '"])').click();
      const files = page.locator('#assets-' + group + ' figcaption a[download]:visible');
      assert.equal(await files.count(), count, group);
      let png = 0;
      for (const link of await files.all()) {
        const href = await link.getAttribute('href');
        const response = await context.request.get(new URL(href, baseURL).href);
        assert.equal(response.status(), 200, href);
        const bytes = await response.body();
        const entry = archive[href.split('/').pop()];
        if (group !== 'mail') assert.ok(entry && bytes.equals(entry), href);
        else assert.equal(entry, undefined);
        if (href.endsWith('.svg')) {
          assert.match(bytes.toString('utf8', 0, 200), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, href);
          if (group === 'mail') assert.match(bytes.toString('utf8', 0, 380), /Ping beside the Blancmail lettering/);
        } else {
          assert.equal(bytes.subarray(1, 4).toString(), 'PNG', href);
          const size = Array.isArray(dimensions) ? dimensions[png++] : dimensions;
          assert.equal([bytes.readUInt32BE(16), bytes.readUInt32BE(20)].join('x'), size, href);
          if (group === 'island') assert.equal(bytes[25], 6, 'transparent RGBA export');
        }
      }
    }
    await page.locator('.media-archive summary').click();
    const downloads = page.locator('.media-archive a[download]');
    assert.equal(await downloads.count(), 9);
    assert.equal(await page.getByRole('link', { name: 'Transparent SVG' }).getAttribute('href'), '/press/blanc-sunrise-mark.svg');
    for (const link of await downloads.all()) {
      const href = await link.getAttribute('href');
      const response = await context.request.get(new URL(href, baseURL).href);
      assert.equal(response.status(), 200, href);
      const bytes = await response.body();
      if (href.endsWith('.svg')) {
        assert.match(bytes.toString('utf8', 0, 200), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, href);
        continue;
      }
      assert.equal(bytes.subarray(1, 4).toString(), 'PNG', href);
      const size = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)].join('x');
      assert.ok(['2560x1600', '3000x889', '4096x4096'].includes(size), href);
    }
    // After the checksums, the archive links the Blanc 1 fact sheet ahead of the
    // dated 1.0 announcement.
    const kitLinks = await page.locator('.media-kit-links a').evaluateAll(links => links.map(link => [link.textContent, link.getAttribute('href')]));
    assert.deepEqual(kitLinks.slice(1), [
      ['Read the press fact sheet', 'https://github.com/bnfy/blanc/blob/main/docs/press/fact-sheet.md'],
      ['Read the 1.0 announcement', 'https://github.com/bnfy/blanc/blob/main/docs/press/press-release.md'],
    ]);
    const downloaded = page.waitForEvent('download');
    const firstHref = await downloads.first().getAttribute('href');
    await downloads.first().click();
    assert.equal((await downloaded).suggestedFilename(), firstHref.split('/').pop(), 'the download keeps the capture\'s own (versioned) file name');
  } finally { await context.close(); }
});

test('an unknown URL shows the mobile 404 with working recovery links even without scripts', async () => {
  const context = await contextFor({ viewport: {width: 320, height: 680}, javaScriptEnabled: false });
  const page = await context.newPage();
  try {
    const response = await page.goto(baseURL + '/features/__blanc_missing__');
    assert.equal(response.status(), 404);
    await page.locator('.lost-zero img').evaluate(img => img.decode());
    assert.equal(await page.getByRole('img', {name:'404'}).count(), 1);
    assert.equal(await page.locator('main h1').innerText(), 'This page isn’t here.');
    assert.equal(await page.locator('.lost-art').evaluate(el => el.getAnimations({subtree:true}).length), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    assert.equal(await page.locator('main a.guide-button').getAttribute('href'), '/');
    await page.locator('main a[href="/features"]').click();
    await page.waitForURL(baseURL + '/features');
    assert.equal(await page.locator('#guides').count(), 1);
  } finally { await context.close(); }
});
