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

test('postage frames the headline, with the device action first and no overflow', async () => {
  for (const [width, height] of [[1536,1024],[390,844],[320,640],[360,720],[375,667],[430,932],[520,880],[700,990],[701,800],[768,1024],[901,720],[951,779],[1366,768],[1440,900],[1920,1080]]) {
    const { page, context, pageErrors } = await openPage('/mail', width, {viewport:{ width, height }});
    try {
      const hero = page.locator('.mail-hero');
      await snapshot(page, 'hero-'+width);
      if ([390,1536].includes(width)) await snapshot(page, 'overview-'+width, true);
      assert.deepEqual(pageErrors, []);
      assert.ok(await fitsWidth(page), width+'px');
      assert.equal((await hero.locator('h1').innerText()).replace(/\s+/g, ' '), 'Look forward to the mail.');
      assert.equal(await hero.locator('.print').count(), 4);
      assert.equal(await hero.locator('.stamp img').evaluateAll(images => images.every(i => i.naturalWidth > 0)), true);
      assert.equal(await hero.locator('.mail-phone-link').getAttribute('href'), iphoneBeta.joinUrl);
      const downloads = page.locator('a[href="' + macRelease.downloadUrl + '"]');
      assert.equal(await downloads.count(), 3);
      assert.deepEqual((await downloads.allTextContents()).map(text => text.trim()), Array(3).fill('Download Mac beta'));
      assert.match(await page.locator('#mac small').innerText(), /Mac beta/);
      if (width > 700) assert.match(await hero.locator('.mail-access small').innerText(), /Mac beta free for 14 days/);
      assert.match(await page.locator('#pricing').innerText(), /Mac beta free for 14 days/);
      if (width > 900) {
        const note = await hero.locator('.mail-access small').boundingBox();
        assert.ok(note.y + note.height <= height, width + 'px: the trial terms fit in the first viewport');
      }
      const primary = width <= 700 ? '.mail-phone-link' : '.mail-mac-link';
      assert.equal(await hero.locator(primary).evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(35, 28, 17)');
      const signIn = page.locator('.mail-bar .mail-sign-in');
      assert.ok(await signIn.isVisible());
      assert.equal(await signIn.getAttribute('href'), 'https://mail.inbox.day/');
      assert.equal(await hero.locator('h1').evaluate(el => Math.round(el.clientHeight/parseFloat(getComputedStyle(el).lineHeight))), 2, width+'px');
    } finally { await context.close(); }
  }
});

test('four different stamps move with scroll, reverse, and hold still with Reduce Motion', async () => {
  for (const width of [390,701,768,951,1440]) {
    const {page, context} = await openPage('/mail',width, {reducedMotion:'no-preference'});
    try {
      const transforms = () => page.locator('.stamp').evaluateAll(stamps => stamps.map(s => getComputedStyle(s).transform));
      const rest = await transforms();
      const scroll = async y => page.evaluate(y => window.scrollTo({top:y,behavior:'instant'}),y);
      await scroll(245);
      await page.waitForFunction(() => Number(document.querySelector('.postage').style.getPropertyValue('--travel')) > .15);
      await snapshot(page, 'scroll-'+width);
      const hero = await page.locator('.mail-hero').boundingBox();
      await scroll(hero.height * .58);
      await page.waitForFunction(() => Number(document.querySelector('.postage').style.getPropertyValue('--travel')) > .6);
      await snapshot(page, 'edge-'+width);
      const moved = await transforms();
      assert.ok(moved.every((t,i) => t !== rest[i]));
      assert.equal(new Set(moved).size,4);
      await scroll(0);
      await page.waitForFunction(() => document.querySelector('.postage').style.getPropertyValue('--travel') === '0');
      assert.deepEqual(await transforms(),rest);
      await page.emulateMedia({ reducedMotion:'reduce' });
      await scroll(260);
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      assert.deepEqual(await transforms(),rest);
    } finally { await context.close(); }
  }
});


test('the paper ends in perforations and the lower pair clears the tour in both motion settings', async () => {
  for (const width of [320,390,700,701,951,1536]) {
    const {page, context} = await openPage('/mail',width);
    try {
      for (const reducedMotion of ['reduce','no-preference']) {
        await page.emulateMedia({reducedMotion});
        await page.evaluate(() => window.scrollTo({top:document.querySelector('.mail-hero').offsetHeight * .51,behavior:'instant'}));
        if (reducedMotion === 'no-preference') {
          await page.waitForFunction(() => Number(document.querySelector('.postage').style.getPropertyValue('--travel')) > .5);
        }
        const result = await page.evaluate(() => {
          const paper = document.querySelector('.postage .paper');
          const edge = paper.getBoundingClientRect().bottom;
          const next = document.querySelector('#tour-title').getBoundingClientRect().top;
          return {
            perforated: getComputedStyle(paper,'::before').maskImage.includes('radial-gradient'),
            overhang: ['.poppy','.pear'].map(name => {
              const stamp = document.querySelector('.postage '+name).getBoundingClientRect();
              return stamp.top < edge && stamp.bottom > edge && stamp.bottom < next;
            }),
          };
        });
        assert.deepEqual(result,{perforated:true,overhang:[true,true]},width+'px '+reducedMotion);
      }
    } finally { await context.close(); }
  }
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

test('the tour selects each real device capture and links to the gated reservation form', async () => {
  const {page,context} = await openPage('/mail#features');
  try {
    for (const id of ['iphone','address','mac']) {
      await page.locator('.mail-tour header a[href="#'+id+'"]').click();
      assert.ok(await page.locator('#'+id+' .mail-shot img').first().isVisible());
      assert.equal(await page.locator('.mail-chapter:visible').count(),1);
      // WebKit can switch responsive sources as a hidden chapter opens.
      await page.waitForFunction(id => {
        const image = document.querySelector('#'+id+' .mail-shot img');
        return image.complete && image.naturalWidth > 0;
      }, id, {timeout:5000});
      await snapshot(page, id);
    }
    assert.equal(await page.locator('#address a[href="/mail/reserve"]').count(), Number(reservations.open));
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
      assert.equal(await trip.getByRole('heading').innerText(), 'Vacation Mode');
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
    assert.equal(await page.locator('#support details').count(),6);
    await page.locator('#support summary').first().press('Enter');
    assert.ok(await page.locator('#support details p').first().isVisible());
    assert.equal(await page.locator('#download .mail-phone-link').getAttribute('href'),iphoneBeta.joinUrl);
    assert.equal(await page.locator('#download .mail-mac-link').getAttribute('href'),macRelease.downloadUrl);
  } finally { await context.close(); }
});

test('Mail pages keep their actions on screen', async () => {
  for(const path of ['compare','reserve','keep','keep/done','reserve/release','privacy','terms','survey']) {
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
    await page.goto(baseURL+'/mail/pricing');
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
