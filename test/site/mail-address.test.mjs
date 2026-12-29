import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import reservations from '../../site/src/data/mail-reservations.json' with { type: 'json' };

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const skip = !reservations.open && 'The build has reservations disabled';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });

async function visit(t, { width = 390, storage = true } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 840 }, reducedMotion: 'reduce' });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  const calls = [];
  const replies = {
    status: { open: true }, availability: { available: true }, start: {}, confirm: { address: 'sample@inbox.day' },
  };
  if (!storage) await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('Storage blocked'); } });
  });
  // Intercept every Worker request, including in a production build. Never
  // load a real challenge, send a verification email or hold an address.
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/ios-beta/status')) return route.fulfill({json:{status:'open'}});
    if (url.pathname.startsWith('/mail/api/v1/reservations/')) {
      const action = url.pathname.split('/').pop();
      calls.push({ action, body: request.postDataJSON() });
      const reply = replies[action];
      if (typeof reply === 'function') return reply(route);
      return route.fulfill({ json: reply });
    }
    if (url.hostname === 'challenges.cloudflare.com') {
      return route.fulfill({contentType:'application/javascript', body:
        'window.turnstile = {render(el, options){this.reset = () => options.callback("fixture"); this.reset()}};'});
    }
    if (url.origin !== new URL(base).origin || request.method() !== 'GET') return route.abort();
    if (process.env.MAIL_LOCAL_PREVIEW && request.isNavigationRequest()) {
      // Use the real request path instead of the dev server's offline simulator.
      const response = await route.fetch();
      return route.fulfill({ response, body: (await response.text()).replace(' data-api ', ' data-api="' + url.origin + '" ') });
    }
    return route.continue();
  });
  await page.goto(base + '/mail/address');
  await page.locator('.name-check button:enabled').waitFor();
  const name = page.locator('#mailName');
  const check = page.locator('.name-check button');
  const next = page.locator('.name-check a');
  const result = text => page.locator('#checkResult').filter({hasText:text}).waitFor();
  return { page, name, check, next, result, calls, replies };
}

test('only explicit checks send the name, then verification requires a valid code', {skip}, async t => {
  const {page, name, next, calls, replies, result} = await visit(t);
  await name.fill('Sample');
  await page.waitForTimeout(550);
  assert.deepEqual(calls, []);
  await name.press('Enter');
  await result('sample@inbox.day is available');
  assert.deepEqual(calls, [{action:'status',body:null},{action:'availability',body:{localPart:'sample'}}]);
  await next.click();
  await page.waitForURL(base + '/mail/reserve');
  const local = page.locator('[name="localPart"]');
  assert.equal(await local.inputValue(),'sample');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('blancmail-reservation-name')), null);
  await local.fill('another');
  await page.fill('[name="email"]','test@example.com');
  await page.waitForTimeout(550);
  assert.deepEqual(calls.map(c=>c.action),['status','availability','status']);
  replies.start = route => route.fulfill({status:409,json:{error:'taken'}});
  await page.click('[data-step="name"] button');
  await page.getByText('That name is taken.').waitFor();
  assert.deepEqual(calls.at(-1).body, {localPart:'another',email:'test@example.com',turnstileToken:'fixture'});
  replies.start = {};
  await local.fill('sample');
  await page.click('[data-step="name"] button');
  const code = page.locator('#mailReserveCode');
  await code.waitFor();
  assert.equal(await page.locator('[data-step="done"]').isVisible(),false);
  await page.click('[data-back]');
  await page.click('[data-step="name"] button');
  replies.confirm = route => route.fulfill({status:400,json:{error:'code'}});
  await code.fill('999999');
  await page.click('[data-confirm]');
  await page.getByText(/isn’t right/).waitFor();
  assert.equal(await page.locator('[data-step="done"]').isVisible(),false);
  replies.confirm = {address:'sample@inbox.day'};
  await code.fill('123456');
  await page.click('[data-confirm]');
  await page.locator('[data-step="done"]').waitFor();
  assert.equal(await page.locator('[data-address]').innerText(),'sample@inbox.day');
  assert.equal(calls.at(-1).action,'confirm');
  assert.equal(page.url(),base + '/mail/reserve');
});

test('invalid, closed, rate-limited, failed and taken checks stay distinct and retryable', {skip}, async t => {
  const {name,check,result,next,calls,replies,page} = await visit(t,{width:1280});
  await name.fill('a..b');
  await check.click();
  await result('at least three');
  assert.deepEqual(calls,[]);
  replies.status = {open:false};
  await name.fill('sample');
  await check.click();
  await result('Reservations are closed');
  assert.deepEqual(calls.map(c=>c.action),['status']);
  replies.status = {open:true};
  replies.availability = route => route.fulfill({status:429,json:{error:'rate_limited'}});
  await check.click();
  await result('Too many tries');
  replies.availability = route => route.abort();
  await check.click();
  await result('try again');
  assert.equal(await next.isVisible(),false);
  replies.availability = {available:false,reason:'taken'};
  await check.click();
  await result('taken');
  await next.click();
  await page.waitForURL(base+'/mail/reserve');
  assert.equal(await page.inputValue('#mailReserveName'),'sample');
});

test('edits invalidate late answers and blocked storage leaves an editable form', {skip}, async t => {
  const {name,check,next,replies,page,result} = await visit(t,{storage:false,width:320});
  let finish;
  const delayed = new Promise(resolve => { finish = resolve; });
  replies.availability = async route => { await delayed; await route.fulfill({json:{available:true}}); };
  await name.fill('first');
  const pending = page.waitForRequest('**/reservations/availability');
  await check.click();
  await pending;
  await name.fill('second');
  finish();
  await page.waitForTimeout(150);
  assert.equal(await next.isVisible(),false);
  replies.availability = {available:true};
  await check.click();
  await result('second@inbox.day is available');
  await name.fill('third');
  assert.equal(await next.isVisible(),false);
  await check.click();
  await next.click();
  await page.waitForURL(base+'/mail/reserve');
  assert.equal(await page.inputValue('#mailReserveName'),'');
  await page.fill('#mailReserveName','third');
  assert.equal(await page.inputValue('#mailReserveName'),'third');
});

test('expired prefills are cleared, and closure at submission stops verification', {skip}, async t => {
  const {page, replies} = await visit(t);
  await page.evaluate(() => sessionStorage.setItem('blancmail-reservation-name',JSON.stringify({
    localPart:'oldname', expires: Date.now()-1000,
  })));
  await page.goto(base+'/mail/reserve');
  assert.equal(await page.inputValue('#mailReserveName'),'');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('blancmail-reservation-name')),null);
  replies.start = route => route.fulfill({status:410,json:{error:'reservations_closed'}});
  await page.fill('#mailReserveName','sample');
  await page.fill('#mailReserveEmail','test@example.com');
  await page.click('[data-step="name"] button');
  await page.locator('[data-step="closed"]').waitFor();
  assert.equal(await page.locator('[data-step="code"]').isVisible(),false);
});
