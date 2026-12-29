const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../../site/src/scripts/site.js'), 'utf8');

test('download measurement choices disclose the default without gating installers', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../../site/src/pages/download.astro'), 'utf8');
  assert.match(html, /<button type="button" data-consent-open aria-controls="consent">Measurement choices<\/button>/);
  assert.match(html, /on by default outside the EEA, UK and Switzerland/);
  // Disclaimers sit just above the footer, never in the hero (owner,
  // 2026-11-14): the disclosure is the last thing in <main>.
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  assert.ok(main.indexOf('class="download-measurement"') > main.indexOf('class="dl-facts"'));
  assert.match(main, /<aside class="download-measurement"[\s\S]*?<\/aside>\s*$/);
  for (const platform of ['mac-arm64', 'mac-x64', 'win', 'linux']) {
    assert.match(html, new RegExp(`href="/dl/${platform}"`));
  }
});

function page(choice, { unavailable = false, writeFails = false, optInRequired = false, href = 'https://blancbrowser.com/download?oppref=offline-fixture', userAgent = 'Macintosh' } = {}) {
  const local = new Map(choice ? [['measurement-consent-v2', choice]] : []);
  const session = new Map();
  let storageUnavailable = unavailable;
  let storageWriteFails = writeFails;
  const storage = (map) => ({
    getItem(key) {
      if (storageUnavailable) throw new Error('Storage unavailable');
      return map.get(key) ?? null;
    },
    setItem(key, value) { if (storageWriteFails || storageUnavailable) throw new Error('Storage unavailable'); map.set(key, value); },
    removeItem: (key) => map.delete(key),
  });
  const element = () => ({
    handlers: {}, hidden: true,
    focus() {}, setAttribute() {},
    classList: { add() {}, remove() {} },
    addEventListener(type, handler) { this.handlers[type] = handler; },
  });
  const banner = element();
  const allow = element();
  const deny = element();
  const close = element();
  const choiceButton = element();
  const status = element();
  const scripts = [];
  let reloads = 0;
  const location = { href, origin: 'https://blancbrowser.com', pathname: '/download', reload() { reloads++; } };
  const windowEvents = {};
  const links = ['mac-arm64', 'win'].map((platform) => ({
    href: `https://blancbrowser.com/dl/${platform}?keep=yes#download`,
    dataset: { platform, track: 'download_click', ctaPosition: 'platform-card' },
    closest() { return this; },
  }));
  const ctas = [{ href: 'https://blancbrowser.com/download', textContent: 'Download Blanc', dataset: { track: 'download_click', ctaPosition: 'hero' }, closest() { return this; } }];
  const clickHandlers = [];
  const document = {
    head: { appendChild(script) { scripts.push(script); } }, body: { dataset: { page: 'download' } },
    createElement: element,
    getElementById: (id) => ({ consent: banner, consentAllow: allow, consentDeny: deny, consentClose: close, consentStatus: status }[id]),
    querySelector: () => null,
    querySelectorAll(selector) {
      if (selector === '[data-download-cta]') return ctas;
      return selector.includes('data-download-link') ? links : selector === '[data-consent-open]' ? [choiceButton] : [];
    },
    addEventListener(type, handler) { if (type === 'click') clickHandlers.push(handler); },
  };
  const context = vm.createContext({
    URL, document, window: { addEventListener(type, handler) { windowEvents[type] = handler; }, history: { replaceState(_state, _title, url) { location.href = url; } } }, navigator: { userAgent },
    location,
    localStorage: storage(local), sessionStorage: storage(session),
    fetch: (url) => {
      if (url !== '/measurement-region') return Promise.resolve({ ok: false });
      const immediate = value => ({ then(fn) { return immediate(fn(value)); }, catch() { return immediate(value); } });
      return immediate({ ok: true, json: () => ({ optInRequired }) });
    },
    setTimeout: () => 1, clearTimeout() {}, requestAnimationFrame() {},
  });
  vm.runInContext(source, context);
  return {
    links, ctas, local, session, context, banner, scripts, status, location,
    googleScripts: () => scripts.filter(script => script.src && new URL(script.src).hostname === 'www.googletagmanager.com'),
    reloads: () => reloads,
    openChoice: () => choiceButton.handlers.click(),
    storageEvent: () => windowEvents.storage({ key: 'measurement-consent-v2' }),
    failWrites: () => { storageWriteFails = true; },
    allow: () => allow.handlers.click(),
    deny: () => deny.handlers.click(),
    click: (link = links[0], options = {}) => clickHandlers.forEach((handler) => handler({ target: link, ...options })),
    failStorage: () => { storageUnavailable = true; },
  };
}

test('consent-required regions stay off, without a popup, until the visitor turns measurement on', () => {
  const p = page(undefined, { optInRequired: true });
  assert.equal(p.googleScripts().length, 0);
  assert.equal(p.banner.hidden, true);
  p.click();
  assert.equal(new URL(p.links[0].href).searchParams.has('oppref'), false);
  p.openChoice();
  assert.equal(p.banner.hidden, false);
  p.allow();
  p.click();
  assert.equal(p.googleScripts().length, 1);
  assert.equal(new URL(p.links[0].href).searchParams.get('oppref'), 'offline-fixture');
});

test('the panel never opens by itself, whatever the region or saved choice', () => {
  for (const optInRequired of [false, true]) {
    for (const choice of [undefined, 'denied', 'granted']) {
      assert.equal(page(choice, { optInRequired }).banner.hidden, true, `${optInRequired} / ${choice}`);
    }
    assert.equal(page(undefined, { optInRequired, unavailable: true }).banner.hidden, true, `${optInRequired} / storage unavailable`);
  }
});

test('the hero names the platform only when it downloads directly', () => {
  assert.equal(page(null, { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }).ctas[0].textContent, 'Download for Windows');
  assert.equal(page(null, { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }).ctas[0].textContent, 'Download for Linux');
  const mac = page(null, { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' }).ctas[0];
  assert.equal(mac.textContent, 'Download Blanc');
  assert.equal(new URL(mac.href).pathname, '/download');
  const phone = page(null, { userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)' }).ctas[0];
  assert.equal(phone.textContent, 'Download Blanc');
  assert.equal(new URL(phone.href).pathname, '/download');
});

test('a download forwards the pending ad reference by default', () => {
  const p = page();
  p.click();
  assert.equal(new URL(p.links[0].href).searchParams.get('oppref'), 'offline-fixture');
});

test('withdrawing consent immediately cleans already-used links and future clicks', () => {
  const p = page('granted');
  p.links.forEach(p.click);
  p.deny();
  assert.equal(p.session.has('openai-oppref'), false);
  for (const link of p.links) {
    assert.equal(new URL(link.href).searchParams.has('oppref'), false);
    assert.equal(new URL(link.href).searchParams.get('keep'), 'yes');
    assert.equal(new URL(link.href).hash, '#download');
    p.click(link);
    assert.equal(new URL(link.href).searchParams.has('oppref'), false);
  }
});

test('a changed saved choice removes a stale link reference on the next click', () => {
  const p = page('granted');
  p.click();
  p.local.set('measurement-consent-v2', 'denied');
  p.click();
  assert.equal(new URL(p.links[0].href).searchParams.has('oppref'), false);
});

test('unavailable consent storage does not leave a previously decorated download', () => {
  const p = page('granted');
  p.click();
  p.failStorage();
  assert.doesNotThrow(() => p.click());
  assert.equal(new URL(p.links[0].href).searchParams.has('oppref'), false);
});

test('granting again after withdrawal does not resurrect the discarded reference', () => {
  const p = page('granted');
  p.click(); p.deny(); p.allow(); p.click();
  assert.equal(new URL(p.links[0].href).searchParams.has('oppref'), false);
});

test('attribution never changes an external or non-download destination', () => {
  const p = page('granted');
  for (const href of ['https://example.com/dl/win?oppref=external', 'https://blancbrowser.com/privacy?keep=yes']) {
    p.links[0].href = href;
    p.click();
    assert.equal(p.links[0].href, href);
  }
});

test('denied and inaccessible storage load no Google script or event queue and show no prompt', () => {
  for (const p of [page('denied'), page('granted', { unavailable: true })]) {
    assert.equal(p.googleScripts().length, 0);
    assert.equal(p.context.window.gtag, undefined);
    assert.equal(p.banner.hidden, true);
    assert.ok(p.scripts.some(script => new URL(script.src).hostname === 'static.cloudflareinsights.com'));
    p.click();
    assert.equal(new URL(p.links[0].href).pathname, '/dl/mac-arm64');
    assert.equal(new URL(p.links[0].href).searchParams.has('oppref'), false);
  }
});

test('the default and saved grant load Google exactly once', () => {
  const p = page();
  p.openChoice();
  assert.equal(p.banner.hidden, false);
  assert.equal(p.googleScripts().length, 1);
  p.allow(); p.allow();
  assert.equal(p.googleScripts().length, 1);
  assert.equal(page('granted').googleScripts().length, 1);
});

test('withdrawal denies, stops dispatch, clears references and reloads the granted library', () => {
  const p = page('granted');
  p.click();
  assert.ok(p.context.window.dataLayer.length > 0);
  p.deny(); p.click();
  p.context.window.gtag('event', 'late-event');
  assert.equal(p.local.get('measurement-consent-v2'), 'denied');
  assert.equal(p.context.window['ga-disable-G-MN8BLY6GE9'], true);
  assert.equal(p.context.window.dataLayer.length, 0);
  assert.equal(p.reloads(), 1);
  assert.equal(new URL(p.location.href).searchParams.has('oppref'), false);
  const reloaded = page('denied', { href: p.location.href });
  reloaded.allow(); reloaded.click();
  assert.equal(new URL(reloaded.links[0].href).searchParams.has('oppref'), false);
});

test('a grant that cannot be stored fails closed and leaves downloads working', () => {
  const p = page('denied', { writeFails: true });
  p.openChoice(); p.allow(); p.click();
  assert.equal(p.googleScripts().length, 0);
  assert.equal(p.banner.hidden, false);
  assert.match(p.status.textContent, /Could not save/);
  assert.equal(new URL(p.links[0].href).searchParams.has('oppref'), false);
});

test('failed denial storage still stops this page and discards the reference', () => {
  const p = page('granted');
  p.click(); p.failWrites(); p.deny(); p.click();
  assert.equal(new URL(p.links[0].href).searchParams.has('oppref'), false);
  assert.equal(p.context.window.dataLayer.length, 0);
  assert.match(p.status.textContent, /could not be saved/);
});

test('withdrawal in another tab disables this page and reloads', () => {
  const p = page('granted');
  p.local.set('measurement-consent-v2', 'denied'); p.storageEvent(); p.click();
  assert.equal(p.reloads(), 1);
  assert.equal(p.context.window.dataLayer.length, 0);
  assert.equal(new URL(p.links[0].href).searchParams.has('oppref'), false);
});


test('homepage navigation is not an installer conversion and respects measurement choice', () => {
  const home = fs.readFileSync(path.resolve(__dirname, '../../site/src/pages/blanc-1/tour.astro'), 'utf8');
  assert.match(home, /<a class="planned-action" href=\{iphoneBeta\.joinUrl\} target="_blank" rel="noopener">Join the iPhone beta/);
  const anchors = [...home.matchAll(/<a\b[^>]*>/g)].map(([tag]) => {
    const attributes = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]));
    return {
      href: new URL(attributes.href, 'https://blancbrowser.com').href,
      dataset: Object.fromEntries(Object.entries(attributes).filter(([key]) => key.startsWith('data-')).map(([key, value]) => [key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()), value])),
      closest(selector) {
        if (selector === '[data-track], a[href]') return this;
        return /\bdata-download-cta\b/.test(tag) ? this : null;
      },
    };
  });
  for (const [position, event, feature] of [
    ['hero', 'download_page_click', undefined],
    ['home-close', 'download_page_click', undefined],
    ['home-spaces', 'download_page_click', undefined],
    ['home-spaces-detail', 'feature_cta_click', 'named-workspaces'],
    ['home-mail-detail', 'feature_cta_click', 'blanc-mail'],
    ['home-spaces-groups', 'feature_cta_click', 'tab-groups'],
    ['home-island', 'feature_cta_click', 'island'],
  ]) {
    const anchor = anchors.find(link => link.dataset.ctaPosition === position);
    assert.ok(anchor, `${position}: missing conversion hook`);
    for (const consent of [undefined, 'denied', 'granted']) {
      const p = page(consent);
      if (p.context.window.dataLayer) p.context.window.dataLayer.length = 0;
      p.context.document.body.dataset.page = 'home';
      p.click(anchor);
      const events = Array.from(p.context.window.dataLayer || []).filter(item => item[0] === 'event');
      assert.equal(events.length, consent === 'denied' ? 0 : 1, `${position}: measurement choice`);
      if (events.length) {
        assert.equal(events[0][1], event);
        assert.equal(events[0][2].source_page, 'home');
        assert.equal(events[0][2].cta_position, position);
        assert.equal(events[0][2].feature, feature);
      }
    }
  }
});

test('only supported same-origin installer requests dispatch download_click', () => {
  for (const platform of ['mac-arm64', 'mac-x64', 'win', 'linux']) {
    const p = page('granted');
    p.links[0].href = `https://blancbrowser.com/dl/${platform}?keep=yes`;
    p.context.window.dataLayer.length = 0;
    p.click();
    const events = Array.from(p.context.window.dataLayer).filter(item => item[0] === 'event');
    assert.equal(events.length, 1);
    assert.equal(events[0][1], 'download_click');
    assert.equal(events[0][2].platform, platform);
  }
  for (const href of ['https://example.com/dl/win', '/dl/mac', '/dl/unknown', '/privacy', '/dl/win/extra']) {
    const p = page('granted');
    p.links[0].href = href;
    p.context.window.dataLayer.length = 0;
    p.click();
    assert.equal(Array.from(p.context.window.dataLayer).filter(item => item[0] === 'event').length, 0, href);
  }
});

test('direct Windows and Linux hero requests count, canceled navigation does not', () => {
  for (const userAgent of ['Windows', 'Linux']) {
    const p = page('granted', { userAgent });
    p.context.window.dataLayer.length = 0;
    p.click(p.ctas[0], { defaultPrevented: true });
    assert.equal(Array.from(p.context.window.dataLayer).filter(item => item[0] === 'event').length, 0);
    p.click(p.ctas[0]);
    const events = Array.from(p.context.window.dataLayer).filter(item => item[0] === 'event');
    assert.equal(events.length, 1);
    assert.equal(events[0][1], 'download_click');
  }
});

test('funnel views start once by default and feature links respect turning measurement off', () => {
  const p = page();
  const names = () => Array.from(p.context.window.dataLayer || []).filter(item => item[0] === 'event').map(item => item[1]);
  assert.deepEqual(names(), ['landing_page_view', 'download_page_view']);
  p.allow();
  assert.deepEqual(names(), ['landing_page_view', 'download_page_view']);
  const link = { href: '/features/glance', dataset: {}, closest() { return this; } };
  p.click(link);
  assert.equal(names().at(-1), 'feature_cta_click');
  p.deny();
  p.click(link);
  assert.deepEqual(names(), []);
});
