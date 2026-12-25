const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.resolve(__dirname, '../../site/src/scripts/handheld-download.js')));
const settle = () => new Promise(resolve => setImmediate(resolve));

function fixture({ userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints = 5, share, clipboard } = {}) {
  const status = { textContent: '' };
  const note = { hidden: true };
  const store = { hidden: true };
  const playStore = { hidden: true };
  const desktopOnly = { hidden: false };
  const classes = new Set();
  const link = {
    href: 'https://blanc.day/download#legacy', textContent: 'Download Blanc', events: {}, classList: { add: name => classes.add(name), contains: name => classes.has(name) },
    dataset: { handheldShare: 'share-status', handheldLabel: 'Send to my computer', handheldText: 'Blanc is a desktop browser for macOS, Windows and Linux.', track: 'download_click' },
    addEventListener(type, handler) { this.events[type] = handler; },
  };
  const calls = { share: [], copy: [], assign: [] };
  const document = {
    querySelectorAll: selector => ({ 'a[data-handheld-share]': [link], '[data-handheld-note]': [note], '[data-ios-store]': [store], '[data-android-store]': [playStore], '[data-not-ios]': [desktopOnly] })[selector] || [],
    getElementById: id => (id === 'share-status' ? status : null),
  };
  const navigator = { userAgent, maxTouchPoints };
  if (share) navigator.share = async data => { calls.share.push(data); return share(data); };
  navigator.clipboard = { writeText: async text => { calls.copy.push(text); if (clipboard === 'fail') throw new Error('denied'); } };
  const view = { navigator, location: { assign: url => calls.assign.push(url) } };
  let prevented = 0;
  const click = async () => { await link.events.click({ preventDefault() { prevented++; } }); await settle(); };
  return { document, view, link, note, store, playStore, desktopOnly, status, calls, click, prevented: () => prevented };
}

test('phones and tablets are recognised, including iPadOS with a desktop user agent', async () => {
  const { isHandheld } = await load();
  const cases = [
    [{ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)', maxTouchPoints: 5 }, true],
    [{ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 }, true],
    [{ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', maxTouchPoints: 5 }, true],
    [{ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 }, true],
    [{ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 }, false],
    [{ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 10 }, false],
    [{ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', maxTouchPoints: 0 }, false],
    [{}, false],
  ];
  for (const [nav, expected] of cases) assert.equal(isHandheld(nav), expected, JSON.stringify(nav));
});

test('iPhones and iPads are offered the App Store; Android phones Google Play', async () => {
  const { isAppleHandheld, initHandheldDownload } = await load();
  assert.equal(isAppleHandheld({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }), true);
  assert.equal(isAppleHandheld({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_4 like Mac OS X)' }), true);
  // iPadOS asks for desktop sites with a Mac user agent; touch gives it away.
  assert.equal(isAppleHandheld({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 }), true);
  assert.equal(isAppleHandheld({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 }), false);
  assert.equal(isAppleHandheld({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)' }), false);

  for (const nav of [{}, { userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_4 like Mac OS X)' }, { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 }]) {
    const apple = fixture(nav);
    initHandheldDownload(apple);
    assert.equal(apple.store.hidden, false, `the App Store button shows: ${JSON.stringify(nav)}`);
    assert.equal(apple.desktopOnly.hidden, true, `desktop-only copy hides: ${JSON.stringify(nav)}`);
    assert.ok(apple.link.classList.contains('is-secondary'), 'sending the link becomes the second choice');
    assert.equal(apple.playStore.hidden, true, 'no Google Play button on Apple devices');
  }

  const android = fixture({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)' });
  initHandheldDownload(android);
  assert.equal(android.store.hidden, true);
  // Blanc for Android 1.0.0 is on Google Play since December 10, 2026.
  assert.equal(android.playStore.hidden, false, 'the Google Play button shows on Android');
  assert.equal(android.desktopOnly.hidden, false);
  assert.ok(android.link.classList.contains('is-secondary'), 'sending the link becomes the second choice');
  const desk = fixture({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 });
  initHandheldDownload(desk);
  assert.equal(desk.store.hidden, true);
  assert.equal(desk.playStore.hidden, true);
});

test('desktop pages are left exactly as they are', async () => {
  const { initHandheldDownload } = await load();
  const f = fixture({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 });
  assert.equal(initHandheldDownload(f), false);
  assert.equal(f.link.textContent, 'Download Blanc');
  assert.equal(f.link.dataset.track, 'download_click');
  assert.equal(f.link.events.click, undefined);
  assert.equal(f.note.hidden, true);
});

test('on a phone the link offers the share sheet and is not counted as a download', async () => {
  const { initHandheldDownload } = await load();
  const f = fixture({ share: () => undefined });
  assert.equal(initHandheldDownload(f), true);
  assert.equal(f.link.textContent, 'Send to my computer');
  assert.equal(f.link.dataset.track, undefined);
  assert.equal(f.note.hidden, false);
  await f.click();
  assert.equal(f.prevented(), 1);
  assert.deepEqual(f.calls.share, [{ title: 'Blanc Browser', text: 'Blanc is a desktop browser for macOS, Windows and Linux.', url: 'https://blanc.day/download#legacy' }]);
  assert.deepEqual(f.calls.copy, []);
  assert.deepEqual(f.calls.assign, []);
});

test('cancelling the share sheet does nothing else', async () => {
  const { initHandheldDownload } = await load();
  const f = fixture({ share: () => { throw Object.assign(new Error('cancelled'), { name: 'AbortError' }); } });
  initHandheldDownload(f);
  await f.click();
  assert.deepEqual(f.calls.copy, []);
  assert.deepEqual(f.calls.assign, []);
  assert.equal(f.status.textContent, '');
});

test('a failed or missing share sheet copies the link and says so', async () => {
  const { initHandheldDownload } = await load();
  for (const share of [() => { throw new Error('not allowed'); }, undefined]) {
    const f = fixture({ share });
    initHandheldDownload(f);
    await f.click();
    assert.deepEqual(f.calls.copy, ['https://blanc.day/download#legacy']);
    assert.equal(f.status.textContent, 'Link copied');
    assert.deepEqual(f.calls.assign, []);
  }
});

test('when copying also fails the visitor still reaches the download page', async () => {
  const { initHandheldDownload } = await load();
  const f = fixture({ clipboard: 'fail' });
  initHandheldDownload(f);
  await f.click();
  assert.deepEqual(f.calls.assign, ['https://blanc.day/download#legacy']);
  assert.equal(f.status.textContent, '');
});

const fs = require('node:fs');
const read = file => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8');

test('the homepage hero carries the phone markup and loads the module; /download needs neither', () => {
  const home = read('site/src/pages/blanc-1/tour.astro');
  const hero = home.match(/<a class="planned-action"[^>]*data-cta-position="hero"[^>]*>/)[0];
  assert.match(hero, /href="\/download#legacy"/);
  assert.match(hero, /data-handheld-share="hero-share-status"/);
  assert.match(hero, /data-handheld-label="Send to my computer"/);
  assert.match(home, /<p class="handheld-note" data-handheld-note hidden>/);
  assert.match(home, /id="hero-share-status" role="status"/);
  assert.match(read('site/src/scripts/home.js'), /import \{ initHandheldDownload \} from "\.\/handheld-download\.js"/);
  assert.match(read('site/src/scripts/home.js'), /initHandheldDownload\(\{ document, view \}\);/);

  // The App Store button is in the page but hidden until the script sees an iPhone or iPad.
  assert.match(home, /<a class="planned-action" href=\{ios\.storeUrl\} rel="noopener" data-ios-store hidden>Get it on the App Store<\/a>/);
  assert.doesNotMatch(home.match(/<a class="planned-action" href=\{ios\.storeUrl\}[^>]*>/)[0], /data-track/, 'no new measured event: the privacy policy lists them all');
  // The Google Play button likewise waits for an Android phone, and is not measured either.
  assert.match(home, /<a class="planned-action" href=\{androidStoreUrl\} rel="noopener" data-android-store hidden>Get it on Google Play<\/a>/);
  assert.match(home, /const androidStoreUrl = "https:\/\/play\.google\.com\/store\/apps\/details\?id=me\.bnfy\.blanc";/);

  const download = read('site/src/pages/download.astro');
  assert.doesNotMatch(home + download, /data-(?:not-)?iphone/, 'the old iPhone-only hooks are gone');
  // The platform switcher opens on the iPhone tab for iPhones and iPads and on
  // the Android tab for Android phones, so /download has no phone box (owner,
  // November 14, 2026).
  assert.doesNotMatch(download, /data-handheld|download-handheld|handheld-download/);
});
