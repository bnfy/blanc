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

test('the flight and stamp stay clear of both choices at every width', async () => {
  const {page,context} = await openPage('/mail');
  try {
    for (const width of [320,360,375,390,430,520,700,701,768,800,801,901,951,1025,1100,1366,1440,1536,1920]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await fitsWidth(page), width+'px');
      const hero = page.locator('.mail-hero');
      assert.match(await hero.innerText(), /up to five accounts on Mac/);
      assert.match(await hero.innerText(), /encrypted inbox.day mailbox/);
      assert.deepEqual(await hero.locator('a').evaluateAll(links => links.map(a => a.getAttribute('href'))), ['#features','/mail/address']);
      const flight = await hero.locator('.mail-flight > img').boundingBox();
      assert.ok(flight.width > 0 && flight.height > 0);
      const stamp = await hero.locator('.stamp').boundingBox();
      for (const link of await hero.locator('a').all()) {
        const box = await link.boundingBox();
        assert.ok(box.x+box.width <= width && box.height >= 44, width+'px');
        for (const img of [flight,stamp]) assert.ok(box.y+box.height <= img.y || box.x+box.width <= img.x, width+'px');
      }
    }
  } finally { await context.close(); }
});

test('the four prints follow scroll where supported and hold still with Reduce Motion', async () => {
  const {page,context} = await openPage('/mail');
  try {
    const stamps = page.locator('.mail-home .stamp');
    assert.equal(await stamps.count(),4);
    const styles = () => stamps.evaluateAll(all => all.map(el => getComputedStyle(el).rotate));
    const initial = await styles();
    await page.evaluate(() => scrollTo(0,300));
    assert.deepEqual(await styles(), initial);
    if (await page.evaluate(() => CSS.supports('animation-timeline:view()'))) {
      await page.emulateMedia({reducedMotion:'no-preference'});
      await page.waitForFunction(() => document.querySelector('.stamp').getAnimations().length);
      const moved = await styles();
      await page.evaluate(() => scrollTo(0,0));
      await page.waitForFunction(rotate => getComputedStyle(document.querySelector('.stamp')).rotate !== rotate, moved[0]);
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.deepEqual(await styles(), initial);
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
      if (path === '/mail') urls.push(await page.locator('meta[property="og:image"]').getAttribute('content'));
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

test('Vacation Mode previews a reply, a local peek and the return in place', async () => {
  for (const width of [320, 390, 1440]) {
    const { page, context, pageErrors } = await openPage('/mail#vacation-mode', width);
    try {
      const trip = page.locator('#vacation-mode');
      const example = trip.locator('#vacation-example');
      const away = trip.getByRole('radio', { name: 'While away' });
      assert.ok(await away.isChecked());
      assert.equal(await trip.getByRole('heading').innerText(), 'Try Vacation Mode.');
      assert.ok(await trip.getByText('Jan 6').isVisible());
      assert.ok(await fitsWidth(page));
      await snapshot(page, 'vacation-' + width);
      await trip.getByRole('button', { name: 'Peek at Work' }).press('Enter');
      assert.ok(await example.getByText('January print run', { exact: true }).isVisible());
      await page.keyboard.press('Escape');
      assert.ok(await example.getByText('January print run', { exact: true }).isHidden());
      await away.press('ArrowLeft');
      await trip.getByRole('button', { name: 'See an automatic reply' }).click();
      assert.ok(await example.getByText(/until January 6/).isVisible());
      await trip.getByText('Back home').click();
      assert.ok(await example.getByText(/until January 6/).isHidden());
      await trip.getByRole('button', { name: 'See what you missed' }).click();
      assert.deepEqual(await example.locator('b:visible').allTextContents(), ['From people', 'Everything else']);
      assert.equal(await trip.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
      await trip.getByRole('button', { name: 'Close postcard' }).click();
      assert.ok(await trip.getByRole('img', { name: /bundle of mail/ }).isVisible());
      assert.deepEqual(pageErrors, []);
    } finally { await context.close(); }
  }
});

test('Vacation Mode still changes scenes without scripting', async () => {
  const { page, context } = await openPage('/mail#vacation-mode', 390, { javaScriptEnabled: false });
  try {
    const trip = page.locator('#vacation-mode');
    await trip.getByText('Before you go').click();
    assert.ok(await trip.getByText(/Choose accounts or a whole Space/).isVisible());
    assert.equal(await trip.getByRole('button').count(), 0);
  } finally { await context.close(); }
});

test('the closing envelope loads beside the download links or above them on phones', async () => {
  for (const width of [951,390]) {
    const {page,context} = await openPage('/mail#download',width);
    try {
      const envelope = page.locator('#download .letter img');
      await envelope.scrollIntoViewIfNeeded();
      await envelope.evaluate(img => img.decode());
      const stamp = page.locator('#download .letter image');
      assert.equal(await stamp.getAttribute('href'), '/mail/postage/airmail-small.webp');
      assert.ok(await stamp.isVisible());
      const image = await envelope.boundingBox();
      const copy = await page.locator('#download > div').boundingBox();
      assert.ok(image.width > 0 && image.height > 0);
      if (width <= 800) assert.ok(image.y + image.height <= copy.y + 1);
      else assert.ok(image.x + image.width <= copy.x + 1);
      if (qa) await page.locator('#download').screenshot({path:qa+'/closing-'+width+'.png'});
    } finally { await context.close(); }
  }
});

test('pricing stamps show both rates and link to the matching billing period without scripting', async () => {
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
