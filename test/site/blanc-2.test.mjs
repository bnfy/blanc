import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const worker = 'https://blanc-newsletter.bnfy-441.workers.dev/subscribe';
let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

async function home(
  t,
  width,
  { motion = 'reduce', fragment = '', subscribe, consent = 'denied', tags, userAgent, touch } = {},
) {
  const page = await browser.newPage({ viewport: { width, height: 840 }, reducedMotion: motion, userAgent });
  if (touch) await page.addInitScript(points => Object.defineProperty(navigator, 'maxTouchPoints', { value: points }), touch);
  t.after(() => page.close());
  page.setDefaultTimeout(6000);
  await page.addInitScript((value) => localStorage.setItem('measurement-consent-v2', value), consent);
  await page.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (tags && url.hostname === 'www.googletagmanager.com' && url.pathname === '/gtag/js') {
      tags.push(url.searchParams.get('id'));
      return route.fulfill({ contentType: 'application/javascript', body: '' });
    }
    if (request.url() === worker && subscribe) {
      const headers = {
        'Access-Control-Allow-Origin': new URL(base).origin,
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type',
      };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      return route.fulfill({ status: subscribe(request.postDataJSON()), headers, json: {} });
    }
    return url.origin === new URL(base).origin ? route.continue() : route.abort();
  });
  await page.goto(base + '/' + fragment);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const [device, userAgent, touch] of [
  ['iphone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X)', 1],
  ['ipad', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15', 5],
  ['android', 'Mozilla/5.0 (Linux; Android 15; Pixel 9)', 1],
]) {
  test('Blanc on mobile selects ' + device + ' and links each device to its store', async (t) => {
    const page = await home(t, device === 'ipad' ? 820 : 360, { userAgent, touch, fragment: '#mobile' });
    const preview = page.locator('#mobile');
    assert.ok(await page.locator('#mobile-' + device).isChecked());
    assert.equal(await page.locator('.bar .button').getAttribute('href'), '#mobile');
    await preview.scrollIntoViewIfNeeded();
    await preview.locator('.mobile-frame > img').evaluateAll(images => Promise.all(images.map(i => i.decode())));
    const shots = { iphone: 'iphone-start', ipad: 'ipad-split', android: 'android-night' };
    assert.equal(await preview.locator('.android-island').count(), 0, 'Android controls are in the capture');
    const height = (await preview.boundingBox()).height;
    for (const id of ['iphone', 'ipad', 'android']) {
      const name = { iphone: 'iPhone', ipad: 'iPad', android: 'Android' }[id];
      await preview.getByRole('radio', { name, exact: true }).check();
      const link = preview.getByRole('link');
      assert.equal(await link.count(), 1);
      assert.equal(await link.getAttribute('href'), id === 'android'
        ? 'https://play.google.com/store/apps/details?id=me.bnfy.blanc'
        : 'https://apps.apple.com/app/id6828027794');
      assert.equal((await preview.boundingBox()).height, height);
      const screen = preview.locator('.mobile-frame.' + id + ' img');
      assert.equal(await screen.getAttribute('src'), '/press/blanc-2/blanc-2-' + shots[id] + '.webp');
      const { landscape, distortion } = await screen.evaluate(img => ({
        landscape: img.naturalWidth > img.naturalHeight,
        distortion: Math.abs(img.clientWidth - img.clientHeight * img.naturalWidth / img.naturalHeight),
      }));
      assert.equal(landscape, id === 'ipad');
      assert.ok(distortion < 1.5, id + ' retains the original proportions');
      const frame = await preview.locator('.mobile-frame.' + id).boundingBox();
      assert.ok(frame.x >= 0 && frame.x + frame.width <= page.viewportSize().width);
    }
    await page.locator('#mobile-android').focus();
    await page.keyboard.press('ArrowLeft');
    assert.ok(await page.locator('#mobile-ipad').isChecked());
    assert.ok(await preview.getByText(/Split View/).isVisible());
    assert.ok(await preview.getByText(/iPhone and iPad shown with a preview build/).isVisible());
  });
}

for (const width of [320, 390, 640, 641, 701, 761, 768, 820, 960, 1440]) {
  test('Blanc 2 homepage, navigation and Mail artwork at ' + width, async (t) => {
    const page = await home(t, width);
    const visible = (selector) => page.locator(selector).isVisible();
    assert.ok(await visible('.bar a[href="/mail"]'));
    assert.ok(await visible('.bar a[href="#download"]'));
    assert.ok(await visible('.bar [data-site-search]'));
    const search = page.getByRole('button', { name: 'Search Blanc', exact: true });
    const target = await search.boundingBox();
    assert.equal(target.width, 44);
    assert.equal(target.height, 44);
    assert.ok(await page.locator('.bar .button').evaluate(el => el.offsetHeight < 56), 'beta action stays on one line');
    const icons = await page.locator('.bar :is(.mail-link, [data-site-search]) svg').evaluateAll(svgs =>
      svgs.map(svg => {
        const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
        return [svg.getBBox().width * scale, parseFloat(getComputedStyle(svg).strokeWidth) * scale];
      }),
    );
    assert.equal(icons.length, 2);
    assert.deepEqual(icons[1], icons[0], 'Search matches the envelope’s drawn width and stroke');
    const nav = page.getByRole('navigation', { name: 'Primary navigation' });
    for (const [name, href] of [['Features', '/features'], ['Support', '/support']]) {
      const link = nav.getByRole('link', { name, exact: true });
      assert.ok(await link.isVisible());
      assert.equal(await link.getAttribute('href'), href);
    }
    assert.equal(await page.locator('.bar a[href="#island"]').count(), 0);
    assert.ok(await visible('.lead a[href="#island"]'));
    assert.equal(await page.locator('.bar a[href="#chromium"]').count(), 0);
    assert.ok(await visible('#chromium'));
    assert.ok(await visible('#chromium-updates > summary'));
    assert.equal(await page.locator('#faq-list details[open]').count(), 0);
    assert.equal(await page.locator('#example .pin:visible').count(), 8);
    assert.equal(await page.locator('#example .sample-tab:visible').count(), 10);
    assert.ok(await visible('#example .island-tools'));
    assert.equal(await page.locator('#example').evaluate((el) => getComputedStyle(el).colorScheme), 'dark');
    assert.equal(await page.locator('.legacy nav a').count(), 4);
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll('.bar a, .bar button')].every(
            (a) => a.getBoundingClientRect().right <= innerWidth,
          ),
      ),
    );
    await page.locator('#blanc-mail').scrollIntoViewIfNeeded();
    assert.ok(await visible('#blanc-mail a[href="/mail"]'));
    await page
      .locator('#post-name img')
      .evaluateAll((images) =>
        Promise.all(
          images.map(async (img) => {
            // Lazy images: decoding one that is still loading can be refused.
            if (!img.complete)
              await new Promise((done) => {
                img.addEventListener('load', done, { once: true });
                img.addEventListener('error', done, { once: true });
              });
            await img.decode().catch((error) => {
              throw new Error(`${img.currentSrc} (${img.naturalWidth} wide): ${error.message}`);
            });
          }),
        ),
      );
    const [sun, letters] = await page
      .locator('#post-name img')
      .evaluateAll((images) => images.map((img) => img.getBoundingClientRect().toJSON()));
    assert.ok(
      sun.right <= letters.left + 1 &&
        Math.abs(sun.top + sun.bottom - (letters.top + letters.bottom)) < 2,
    );
    assert.ok(
      await page.evaluate(() => {
        const post = document.querySelector('#blanc-mail');
        return (
          getComputedStyle(post).backgroundColor === 'rgb(255, 255, 255)' &&
          getComputedStyle(post).backgroundImage === 'none' &&
          !post.querySelector('[src*="/mail/postage/"]')
        );
      }),
    );
  });
}

for (const width of [390, 1360]) {
  test('the Island unfolds below the rail and keeps the selected tab at ' + width, async (t) => {
    const page = await home(t, width, { motion: 'no-preference' });
    await page.locator('.lead a[href="#island"]').click();
    const panel = page.locator('#example');
    await page.locator('#example:not([inert])').waitFor();
    const preview = page.locator('#island');
    const settle = () => preview.evaluate((el) =>
      Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished)),
    );
    await settle();
    await panel.getByRole('button', { name: 'Notion', exact: true }).click();
    assert.equal(await panel.locator('output').textContent(), 'https://notion.so/');
    await panel.getByRole('button', { name: 'Blanc 2 — Media kit' }).click();
    assert.equal(await panel.locator('output').textContent(), 'https://blanc.day/media');
    assert.equal(await panel.locator('[aria-pressed="true"]').count(), 1);

    await panel.getByRole('button', { name: 'Collapse Island' }).click();
    await settle();
    assert.ok(await panel.evaluate((el) => el.inert));
    const rail = await page.locator('#resting').boundingBox();
    await page.locator('#resting').click();
    await settle();
    const open = await panel.boundingBox();
    assert.ok(Math.abs(rail.y - open.y) < 1, 'the rail stays at the top');
    assert.ok(open.height > rail.height);
    assert.equal(await panel.locator('output').textContent(), 'https://blanc.day/media');

    // The collapsed preview must leave the button below it clickable.
    await preview.getByRole('button', { name: 'Close Island' }).click();
    await settle();
    await preview.getByRole('button', { name: 'Open Island', exact: true }).click();
    await settle();
    assert.ok(await panel.evaluate((el) => !el.inert));
  });
}

test('direct links open the relevant FAQ and preserve Expand all and Collapse all', async (t) => {
  const page = await home(t, 1280, { fragment: '#chromium-updates' });
  await page.locator('#chromium-updates[open] .update-targets').waitFor();
  await page.locator('#allAnswers').click();
  await page.getByRole('button', { name: 'Collapse all' }).click();
  assert.equal(await page.locator('#faq-list details[open]').count(), 0);
  await page.goto(base + '/#privacy-faq');
  await page.locator('#privacy-faq[open] p').first().waitFor();
  assert.equal(await page.locator('#faq-list details[open]').count(), 1);
});

test('the five homepage questions link to the beta disclosures without loading analytics on the policy', async (t) => {
  const tags = [];
  const page = await home(t, 390, { consent: 'granted', tags, fragment: '#faq' });
  const questions = page.locator('#faq-list details');
  assert.equal(await questions.count(), 5);
  await page.locator('#allAnswers').click();
  assert.equal(await page.locator('#faq-list details[open]').count(), 5);
  const privacy = questions.filter({ hasText: 'What data does Blanc 2 send?' });
  assert.ok(await privacy.locator('a[href="/trust#connections"]').isVisible());
  const report = privacy.locator('a[href="/privacy#usage-measurement"]');
  const faq = await privacy.innerText();
  tags.length = 0;
  await report.click();
  await page.waitForURL('**/privacy#usage-measurement');
  await page.waitForLoadState('load');
  const policy = await page.locator('#usage-measurement').innerText();
  for (const [platform, suffix] of [['Mac beta', ''], ['Windows build', '-windows'], ['Linux build', '-linux']]) {
    const { build } = JSON.parse(readFileSync(new URL('../../site/src/data/blanc-beta' + suffix + '.json', import.meta.url)));
    for (const text of [faq, policy]) assert.ok(text.includes(platform + ' ' + build), platform);
  }
  assert.match(policy, /never forward beta launches to Google Analytics/);
  assert.match(policy, /no automatic expiration/);
  assert.deepEqual(tags, []);
  assert.equal(await page.locator('script[src*="cloudflareinsights.com"]').count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('Inline Subscribe validates, closes with Escape, retries and confirms without navigating', async (t) => {
  const sent = [];
  const page = await home(t, 390, {
    subscribe: (body) => {
      sent.push(body);
      return sent.length === 1 ? 503 : 202;
    },
  });
  const url = page.url();
  const subscribe = page.locator('.end-subscribe');
  const email = page.locator('#newsletterEmail');
  await page.locator('#end-toggle').click();
  await subscribe.click();
  assert.ok(await page.locator('#newsletterEmail:focus').count());
  await email.press('Enter');
  assert.equal(sent.length, 0);
  await email.press('Escape');
  assert.ok(await subscribe.isVisible());
  await subscribe.click();
  await email.fill('reader@example.invalid');
  await email.press('Enter');
  await page.getByText(/try again later/).waitFor();
  await email.press('Enter');
  await page.getByText(/check your inbox.*24 hours/i).waitFor();
  assert.deepEqual(sent, Array(2).fill({ email: 'reader@example.invalid', website: '' }));
  assert.equal(await email.isVisible(), false);
  assert.equal(page.url(), url);
});

test('Blanc 1 keeps its gold mark and routes downloads to the desktop legacy chooser', async (t) => {
  const page = await home(t, 1280);
  await page.locator('.legacy summary').click();
  await page.locator('a[href="/blanc-1"]').click();
  await page.waitForURL(base + '/blanc-1');
  assert.equal(await page.locator('h1').innerText(), 'Blanc 1');
  assert.equal(await page.locator('.blanc-lockup-mark[href*="sunrise-mark"]').count(), 2);
  assert.equal(await page.locator('.sunrise-lake image').getAttribute('href'), '/lockup/sunrise-mark-2048.webp');
  assert.equal(await page.locator('.sunrise-lake').evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  assert.equal(await page.locator('.original-actions a').last().getAttribute('href'), '/download#betas');
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const sun = await page.locator('.lake-sun').boundingBox();
    assert.ok(Math.abs(sun.x + sun.width / 2 - width / 2) < 1);
    assert.ok((await page.locator('.original-actions').boundingBox()).y < sun.y);
  }
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll('.original-demo img')];
    return images.length === 2 && images.every(img => img.complete && img.naturalWidth > 0);
  });
  const toggle = page.getByRole('switch', { name: 'Expanded Island' });
  await page.locator('label[for="original-toggle"]').click();
  assert.ok(await toggle.isChecked());
  await toggle.press('Space');
  assert.ok(!await toggle.isChecked());
  await page.locator('.original-actions a[href="/download#legacy"]').click();
  await page.locator('#legacy[open] .dl-installer:visible').first().waitFor();
  assert.equal(page.url(), base + '/download#legacy');
});

test('old Blanc 1 bookmarks reach the unlisted original tour without losing their query', async (t) => {
  const page = await home(t, 390);
  await page.goto(base + '/blanc-1?ref=old#compare');
  await page.waitForURL(base + '/blanc-1/tour?ref=old#compare');
  await page.locator('#compare[open]').waitFor();
  assert.match(await page.locator('meta[name="robots"]').getAttribute('content'), /noindex/);
  const index = await (await page.request.get(base + '/search-index.json')).json();
  assert.ok(index.find(entry => entry.url === '/blanc-1').title.startsWith('Blanc 1 —'));
  assert.ok(!index.some(entry => entry.url.startsWith('/blanc-1/tour')));
});

test('Newsletter links open the field and legacy links retain their target', async (t) => {
  const page = await home(t, 1280, { fragment: '#newsletter' });
  await page.locator('#newsletterEmail:focus').waitFor();
  await page.goto(base + '/?from=test#switch');
  await page.waitForURL('**/blanc-1/tour?from=test#switch');
  await page.locator('#switch').waitFor({ state: 'attached' });
});

for (const consent of ['denied', 'granted']) {
  test(
    'Homepage GA4 uses the existing stream and distinguishes navigation from downloads with consent ' +
      consent,
    async (t) => {
      const tags = [];
      const page = await home(t, 1280, { consent, tags });
      const allowed = consent === 'granted';
      const stream = 'G-MN8BLY6GE9';
      const entries = await page.evaluate(() => {
        // Prevent navigation after site.js has observed each click. No data leaves the test.
        window.addEventListener('click', (event) => event.preventDefault());
        for (const selector of [
          '.bar .button',
          '.lead a',
          '.bar nav a',
          '#blanc-mail a',
          '#blocker a',
          '.platforms a',
          '.end-explore a[href="/download"]',
        ]) {
          for (const link of document.querySelectorAll(selector)) link.click();
        }
        return Array.from(window.dataLayer || [], (entry) => Array.from(entry));
      });
      assert.deepEqual(tags, allowed ? [stream] : []);
      assert.deepEqual(
        entries.filter(([command]) => command === 'config').map((row) => row[1]),
        allowed ? [stream] : [],
      );
      const events = entries.filter(([command]) => command === 'event');
      assert.ok(events.every(([, , params]) => params.source_page === 'home'));
      assert.deepEqual(
        events.map(([, name, params]) => [name, params.cta_position]),
        allowed
          ? [
              ['landing_page_view', undefined],
              ['feature_cta_click', 'home-beta-header'],
              ['feature_cta_click', 'home-island'],
              ['feature_cta_click', 'home-features-header'],
              ['feature_cta_click', 'home-support-header'],
              ['feature_cta_click', 'home-mail-header'],
              ['feature_cta_click', 'home-mail-detail'],
              ['feature_cta_click', 'home-blocker'],
              ['download_page_click', 'home-beta-mac'],
              ['download_page_click', 'home-beta-windows'],
              ['download_page_click', 'home-beta-linux'],
              ['download_page_click', 'home-close'],
            ]
          : [],
      );
    },
  );
}

test('the hero skater plays only with motion on, and keeps his still when the clip fails', async (t) => {
  const clip = /\/blanc-2\/skater-ride\.mp4$/;
  const quiet = await home(t, 1280);
  let asked = 0;
  quiet.on('request', (r) => clip.test(r.url()) && asked++);
  await quiet.reload({ waitUntil: 'networkidle' });
  assert.equal(asked, 0, 'reduced motion never downloads the footage');

  const page = await home(t, 1280, { motion: 'no-preference' });
  await page.route(clip, (route) => route.abort());
  const request = page.waitForRequest((r) => clip.test(r.url()));
  await page.reload();
  await request;
  const still = page.locator('.skate img');
  await still.evaluate((image) => image.decode());
  await page.waitForTimeout(300);
  assert.equal(await still.evaluate((image) => getComputedStyle(image).visibility), 'visible');
  assert.equal(await page.locator('.skate canvas').count(), 0);
});
