import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });

async function openPage(path, width = 1440, options = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));
  page.on('console', msg => {
    if (msg.type() === 'error' && msg.location().url.startsWith(baseURL)) pageErrors.push(msg.location().url + ' ' + msg.text());
  });
  // No analytics or other remote requests leave these tests.
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort());
  // Static preview servers have no Cloudflare Worker.
  if (!process.env.MAIL_LOCAL_PREVIEW) {
    await page.route('**/measurement-region', route => route.fulfill({json:{optInRequired:true}}));
  }
  await page.addInitScript(() => { try { localStorage.setItem('measurement-consent-v2', 'denied'); } catch {} });
  await page.goto(`${baseURL}${path}`);
  await page.evaluate(() => document.fonts.ready);
  return { page, context, pageErrors };
}

const fitsWidth = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const reservations = JSON.parse(readFileSync(new URL('../../site/src/data/mail-reservations.json', import.meta.url)));
const iphoneBeta = JSON.parse(readFileSync(new URL('../../site/src/data/mail-iphone-beta.json', import.meta.url)));
const macRelease = JSON.parse(readFileSync(new URL('../../site/src/data/mail-mac-release.json', import.meta.url)));
const qa = process.env.MAIL_QA_DIR;
const snapshot = async (page, name, fullPage = false) => {
  if (qa) await page.screenshot({ path: qa + '/' + name + '.png', fullPage });
};

test('the film fills the first screen and both choices stay clear of its controls', async () => {
  const {page,context} = await openPage('/mail');
  try {
    const title = page.locator('#mail-hero-title');
    assert.equal(await title.textContent(), 'Private email for Mac and iPhone.');
    assert.equal(await page.title(), 'Blancmail — Private email for Mac and iPhone');
    assert.equal(await page.locator('.mail-footer .website-footer-identity p').textContent(), await title.textContent());
    for (const width of [320,360,375,390,430,520,700,701,768,800,801,901,951,1025,1100,1366,1440,1536,1920]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await fitsWidth(page), width+'px');
      const hero = page.locator('.mail-hero');
      assert.match(await hero.innerText(), /up to five accounts on Mac/);
      assert.match(await hero.innerText(), /encrypted inbox.day mailbox/);
      assert.deepEqual(await hero.locator('a').evaluateAll(links => links.map(a => a.getAttribute('href'))), ['#features','/mail/address']);
      const frame = await hero.locator('.mail-film').boundingBox();
      assert.equal(frame.y, 0, width+'px');
      assert.equal(frame.width, width);
      assert.ok(frame.height >= 843, width+'px');
      const toggle = await hero.locator('.film-toggle').boundingBox();
      for (const link of await hero.locator('a').all()) {
        const box = await link.boundingBox();
        assert.ok(box.x+box.width <= width && box.height >= 44, width+'px');
        assert.ok(box.x+box.width <= toggle.x || box.y+box.height <= toggle.y || toggle.y+toggle.height <= box.y, width+'px');
      }
    }
  } finally { await context.close(); }
});

test('device previews settle once and the FAQ works with or without motion', async () => {
  const {page, context} = await openPage('/mail', 1280, {reducedMotion:'no-preference'});
  try {
    const lines = page.locator('#mail-hero-title > span');
    const delays = await lines.evaluateAll(nodes => nodes.map(el => parseFloat(getComputedStyle(el).animationDelay)));
    assert.equal(delays.length, 3);
    assert.ok(delays[0] < delays[1] && delays[1] < delays[2]);
    const device = page.locator('#mac .mail-device');
    await device.scrollIntoViewIfNeeded();
    await page.waitForSelector('#mac .mail-tour-photo[data-arrived]');
    assert.equal(await device.evaluate(el => getComputedStyle(el).animationName), 'mail-device-in');
    const portrait = page.locator('#address .mail-person');
    await portrait.scrollIntoViewIfNeeded();
    await page.waitForSelector('#address .mail-tour-photo[data-arrived]');
    assert.match(await portrait.evaluate(el => getComputedStyle(el).animationName), /mail-portrait-in/);
    const summary = page.locator('#support summary').first();
    await summary.press('Enter');
    const answer = page.locator('#support details[open] p').first();
    await answer.waitFor({ state: 'visible', timeout: 2000 });
    assert.equal(await answer.evaluate(el => getComputedStyle(el).animationName), 'mail-unfold');
    await page.emulateMedia({reducedMotion:'reduce'});
    for (const el of [lines.first(), device, portrait, answer]) {
      assert.equal(await el.evaluate(node => getComputedStyle(node).animationName), 'none');
    }
    await summary.press('Enter');
    assert.equal(await answer.count(), 0);
  } finally { await context.close(); }
});

test('reduced motion starts on the poster and leaves playback to the visitor', async () => {
  const {page,context} = await openPage('/mail', 390);
  try {
    const movie = page.locator('.mail-film video');
    await page.locator('.mail-film img').evaluate(img => img.decode());
    const bar = page.locator('.mail-bar');
    assert.equal(await bar.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
    await page.evaluate(() => scrollTo({top:120,behavior:'instant'}));
    await page.waitForFunction(() => document.querySelector('.mail-bar').hasAttribute('data-scrolled'));
    assert.equal(await bar.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)');
    assert.equal(await movie.getAttribute('src'), null);
    assert.ok(await movie.evaluate(el => el.paused && el.muted && el.loop && el.playsInline));
    const button = page.getByRole('button', { name: 'Play film' });
    await page.evaluate(() => scrollTo({top:0,behavior:'instant'}));
    await button.click();
    assert.equal(await movie.getAttribute('src'), await movie.getAttribute('data-src'));
  } finally { await context.close(); }
});

test('the overview, address and comparison pages use the Blanc canvas without decorative postage', async () => {
  const {page,context} = await openPage('/mail', 951);
  try {
    for (const path of ['/mail','/mail/address','/mail/compare']) {
      await page.goto(baseURL + path);
      assert.equal(await page.locator('[src*="/mail/postage/"],.stamp,.postmark').count(), 0);
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor),'rgb(255, 255, 255)');
      const downloads = page.locator('#download');
      if (await downloads.count()) assert.equal(await downloads.evaluate(el=>getComputedStyle(el).backgroundImage),'none');
    }
  } finally { await context.close(); }
});

test('each Mail screenshot URL changes with its image, including responsive sizes and the share card', async () => {
  for (const path of ['/blanc-1/tour', '/mail']) {
    const { page, context } = await openPage(path);
    try {
      const shots = page.locator('.mail-shot img');
      assert.ok(await shots.count() > 0, path);
      const urls = await shots.evaluateAll(images => images.flatMap(img => [
        img.src,
        ...img.srcset.split(',').filter(Boolean).map(candidate => candidate.trim().split(' ')[0]),
      ]));
      if (path === '/mail') {
        urls.push(await page.locator('meta[property="og:image"]').getAttribute('content'),
          await page.locator('.mail-film img').getAttribute('src'),
          await page.locator('.mail-film video').getAttribute('data-src'));
      }
      for (const href of new Set(urls)) {
        const url = new URL(href, baseURL);
        const bytes = readFileSync(new URL('../../site/public' + url.pathname, import.meta.url));
        const version = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
        assert.equal(url.searchParams.get('v'), version, href);
      }
    } finally { await context.close(); }
  }
});

test('both offerings and real device captures are visible without changing tabs', async () => {
  const {page,context} = await openPage('/mail#features');
  try {
    for (const id of ['iphone','address','mac']) {
      await page.locator('#'+id).scrollIntoViewIfNeeded();
      assert.ok(await page.locator('#'+id+' .mail-shot img').first().isVisible());
      assert.equal(await page.locator('.mail-chapter:visible').count(),3);

      await page.waitForFunction(id => {
        const image = document.querySelector('#'+id+' .mail-shot img');
        return image.complete && image.naturalWidth > 0;
      }, id, {timeout:5000});
      await snapshot(page, id);
    }
    assert.equal(await page.locator('#address a[href="/mail/address"]').count(), 1);
    assert.equal(await page.locator('.mail-modes .mail-shot:visible').count(),2);
    assert.match(await page.locator('#mac').innerText(), /five accounts in total/);
    assert.match(await page.locator('#pricing').innerText(), /five accounts/);
    await page.locator('#everything summary').press('Enter');
    assert.equal(await page.locator('#everything li:visible').count(),20);
    assert.equal(await page.locator('.mail-compare-links a').count(),4);
  } finally { await context.close(); }
});

test('Vacation Mode appears once beside Ghost Mode, with its native screen and no demo', async () => {
  for (const width of [320, 390, 1440]) {
    const { page, context } = await openPage('/mail#vacation-mode', width, { javaScriptEnabled: false });
    try {
      const mode = page.locator('.mail-modes #vacation-mode');
      assert.equal(await page.getByRole('heading', { name: /Vacation Mode/ }).count(), 1);
      assert.equal(await mode.getByRole('heading').innerText(), 'Vacation Mode.');
      assert.ok(await page.locator('.mail-modes #ghost-mode').isVisible());
      assert.ok(await mode.locator('img[src*="/iphone-vacation."]').isVisible());
      assert.equal(await page.locator('[name="vacation-stage"], #vacation-example').count(), 0);
      assert.ok(await fitsWidth(page));
      await snapshot(page, 'vacation-' + width);
    } finally { await context.close(); }
  }
});

async function assertOrangeButton(link) {
  const colors = await link.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.color, style.backgroundColor, Number(style.fontWeight), parseFloat(style.fontSize)];
  });
  assert.deepEqual(colors.slice(0, 2), ['rgb(255, 255, 255)', 'rgb(240, 74, 10)']);
  assert.ok(colors[2] >= 700 && colors[3] >= 18.67, 'white-on-orange actions use large bold text');
}

test('the closing section pairs each download with its requirements', async () => {
  for (const width of [1440,951,900,701,390,320]) {
    const {page,context} = await openPage('/mail#download',width);
    try {
      const section = page.locator('#download');
      await section.evaluate(el => el.scrollIntoView({block:'center'}));
      await page.waitForFunction(() => [...document.querySelectorAll('#download img')].every(img => img.naturalWidth > 0));
      assert.ok(await section.getByRole('heading',{name:'Get Blancmail.'}).isVisible());
      const mac = section.locator('.mail-mac-link');
      const phone = section.locator('.mail-phone-link');
      assert.match(await section.locator('#mac-trial').innerText(), /macOS .*14 days free/s);
      assert.match(await section.locator('#iphone-trial').innerText(), /iOS .*TestFlight/s);
      await assertOrangeButton(width <= 700 ? phone : mac);
      const a = await mac.boundingBox(), b = await phone.boundingBox();
      if (width <= 700) assert.ok(b.y + b.height < a.y);
      else assert.ok(a.x + a.width < b.x && Math.abs(a.y - b.y) < 1);
      assert.ok(await fitsWidth(page));
      if (qa) await section.screenshot({path:qa+'/closing-'+width+'.png'});
    } finally { await context.close(); }
  }
});

test('pricing rows show both rates and link to the matching billing period without scripting', async () => {
  const { checkoutHrefFor, priceFor, reserverFirstYearPrice } = await import('../../site/src/data/mail-commerce.mjs');
  for (const width of [320, 390, 768, 901, 1440]) {
    const {page, context} = await openPage('/mail#pricing', width, {javaScriptEnabled:false});
    try {
      const section = page.locator('#pricing');
      assert.ok(await fitsWidth(page), width + 'px');
      assert.ok((await section.innerText()).includes(reserverFirstYearPrice()));
      assert.match(await section.locator('.savings').innerText(), /30%/);
      const heights = [];
      for (const [plan, period] of [['annual','year'], ['monthly','month']]) {
        const link = section.locator('[data-plan="' + plan + '"]');
        if (plan === 'annual') await assertOrangeButton(link);
        const price = section.locator('#rate-' + plan);
        assert.equal((await price.innerText()).replace(/\s+/g, ' '), priceFor(plan) + ' per ' + period);
        assert.equal(await link.getAttribute('href'), process.env.MAIL_LOCAL_PREVIEW ? '#preview-' + plan : checkoutHrefFor(plan));
        assert.equal(await link.getAttribute('aria-describedby'), 'rate-' + plan);
        assert.ok(await link.evaluate(el => el.offsetHeight >= 44));
        heights.push([await price.evaluate(el => el.offsetHeight), await link.evaluate(el => el.offsetHeight)]);
      }
      assert.deepEqual(heights[0], heights[1], width + 'px');
      if (qa) await section.screenshot({ path: qa + '/pricing-' + width + '.png' });
    } finally { await context.close(); }
  }
});

test('pricing, disclosures and sign-off are reachable without scripting', async () => {
  const {page,context} = await openPage('/mail',390,{javaScriptEnabled:false});
  try {
    assert.equal(await page.locator('.mail-chapter:visible').count(),3);
    assert.match(await page.locator('#pricing').innerText(),/15 GB/);
    assert.equal(await page.locator('#support details').count(),7);
    await page.locator('#support summary').first().press('Enter');
    assert.ok(await page.locator('#support details p').first().isVisible());
    assert.equal(await page.locator('#download .mail-phone-link').getAttribute('href'),iphoneBeta.joinUrl);
    assert.equal(await page.locator('#download .mail-mac-link').getAttribute('href'),macRelease.downloadUrl);
  } finally { await context.close(); }
});

test('Mail pages keep their actions on screen', async () => {
  for(const path of ['address','compare','reserve','keep','keep/done','reserve/release','privacy','terms','survey']) {
    for(const width of [390,1440]) {
      const {page,context}=await openPage('/mail/'+path,width);
      try {
        await snapshot(page,path.replace('/','-')+'-'+width);
        assert.ok(await fitsWidth(page), path+' '+width+'px');
        assert.ok(await page.locator('h1').first().isVisible(),path);
      } finally { await context.close(); }
    }
  }
});

// Opt in only on a paired, offline Astro development server. Committed
// production builds retain the real purchase and Worker URLs.
test('the offline preview never sends reservation or checkout requests', {skip: !process.env.MAIL_LOCAL_PREVIEW}, async () => {
  const {page,context} = await openPage('/mail/reserve', 1152);
  const requests = [];
  page.on('request', r => {
    if (r.method() === 'POST' || r.url().includes('polar.sh')) requests.push(r.url());
  });
  try {
    if (reservations.open) {
      await page.goto(baseURL+'/mail/address');
      await page.fill('#mailName','sample');
      await page.press('#mailName','Enter');
      await page.click('.name-check a');
      await page.waitForURL(baseURL+'/mail/reserve');
      assert.equal(await page.inputValue('[name="localPart"]'),'sample');
    }
    assert.match(await page.locator('.mail-preview-note').innerText(), /Local preview/);
    await page.fill('[name="localPart"]','sample');
    await page.fill('[name="email"]','reader@example.com');
    await page.click('[data-step="name"] button',{timeout:5000});
    await page.fill('[name="code"]','999999');
    await page.click('[data-confirm]');
    await page.waitForSelector('.mail-reserve-status:not(:empty)',{timeout:3000});
    await page.fill('[name="code"]','123456');
    await page.click('[data-confirm]');
    await page.waitForSelector('[data-step="done"]:visible, .mail-reserve-status:not(:empty)',{timeout:3000});
    await snapshot(page,'code-check');
    assert.equal(await page.locator('.mail-reserve-status').innerText(), '');
    assert.equal(await page.locator('[data-address]').innerText(),'sample@inbox.day');
    await page.goto(baseURL+'/mail/reserve/release?t=preview');
    await page.click('.mail-release-button');
    assert.ok(await page.locator('[data-state="done"]').isVisible());
    await page.goto(baseURL+'/mail/keep#t=preview');
    await page.check('[value="monthly"]');
    await snapshot(page,'keep-preview');
    await page.click('.mail-keep-button');
    await page.waitForURL(baseURL+'/mail/keep/done',{timeout:4000});
    await page.goto(baseURL+'/mail#pricing');
    for (const plan of ['annual','monthly']) {
      const link = page.locator('[data-plan="'+plan+'"]');
      assert.equal(await link.getAttribute('href'),'#preview-'+plan);
      await link.click();
      assert.ok(await page.locator('#preview-'+plan).isVisible());
    }
    assert.deepEqual(requests, []);
  } finally { await context.close(); }
});

test('the offline beta survey starts at question one and follows the short path', {skip: !process.env.MAIL_LOCAL_PREVIEW}, async () => {
  const {page,context} = await openPage('/mail/beta-survey',390);
  try {
    assert.equal(await page.locator('#question').getAttribute('data-endpoint'),'');
    await snapshot(page,'survey-welcome');
    await page.click('#start');
    assert.equal(await page.locator('#position').innerText(),'Question 1');
    await snapshot(page,'survey-question');
    for (let n=0; n<4; n++) {
      if (await page.locator('#choices input:visible').count()) await page.locator('#choices input').first().check();
      await page.click('#next', {timeout:3000});
    }
    assert.ok(await page.locator('#thanks').isVisible());
  } finally { await context.close(); }
});
