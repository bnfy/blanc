'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { queueTabNavigation, shouldPresentTabLoadFailure, reloadContents, reloadOrRetry, errorPageRetryTarget } = require('../../src/main/tab-navigation');
const turn = () => new Promise(resolve => setImmediate(resolve));
function contents() {
  const wc = new EventEmitter();
  Object.assign(wc, { loading: false, stops: 0, destroyed: false, getURL: () => 'https://example.org/',
    isDestroyed: () => wc.destroyed, isLoadingMainFrame: () => wc.loading,
    stop: () => { wc.stops++; wc.loading = false; wc.finish?.(); wc.emit('did-stop-loading'); },
  });
  return wc;
}
const start = async predicate => { for (let i = 0; i < 8 && !predicate(); i++) await turn(); assert.ok(predicate()); };

test('same-turn navigation requests coalesce to the newest destination', async () => {
  const wc = contents(), calls = [];
  const first = queueTabNavigation(wc, { isCurrent: () => true, run: () => calls.push('first') });
  const second = queueTabNavigation(wc, { isCurrent: () => true, run: () => calls.push('second') });
  assert.deepEqual(await Promise.all([first, second]), [false, true]);
  assert.deepEqual(calls, ['second']);
});

test('rapid navigation interrupts and settles the first load before the next call', async () => {
  const wc = contents(), calls = [];
  const first = queueTabNavigation(wc, { isCurrent: () => true, run: () => {
    wc.loading = true; calls.push('first');
    return new Promise(resolve => { wc.finish = resolve; });
  } });
  await start(() => calls.length === 1);
  const second = queueTabNavigation(wc, { isCurrent: () => true, run: () => calls.push('second') });
  assert.equal(shouldPresentTabLoadFailure(wc, -2, 'blanc://newtab/'), false, 'superseded native failures do not replace the newest request');
  await Promise.all([first, second]);
  assert.equal(wc.stops, 1);
  assert.deepEqual(calls, ['first', 'second']);
});

test('queued navigation rejects changed identity/ownership and destroyed guests', async () => {
  const wc = contents();
  let current = true, calls = 0;
  const pending = queueTabNavigation(wc, { isCurrent: () => current, run: () => calls++ });
  current = false;
  assert.equal(await pending, false);
  assert.equal(calls, 0);
  wc.destroyed = true;
  assert.equal(await queueTabNavigation(wc, { isCurrent: () => true, run: () => calls++ }), false);
});

test('error presentation excludes cancellation and recursive local errors but keeps network/certificate failures', () => {
  const wc = contents();
  assert.equal(shouldPresentTabLoadFailure(wc, -3, 'https://example.com'), false);
  assert.equal(shouldPresentTabLoadFailure(wc, -2, 'blanc://error/?url=failed'), false);
  assert.equal(shouldPresentTabLoadFailure(wc, -2, 'https://example.com'), true);
  assert.equal(shouldPresentTabLoadFailure(wc, -202, 'https://example.com'), true);
});

test('reload waits for the native lifecycle and preserves an unload objection', async () => {
  for (const event of ['did-stop-loading', 'destroyed', 'will-prevent-unload']) {
    const wc = contents();
    let reloaded = false, settled = false;
    wc.reloadIgnoringCache = () => { reloaded = true; };
    const pending = reloadContents(wc, true).then(() => { settled = true; });
    await Promise.resolve();
    assert.equal(reloaded, true);
    assert.equal(settled, false);
    wc.emit(event, { preventDefault: () => assert.fail('must not override unsaved work') });
    await pending;
    assert.equal(wc.listenerCount('did-stop-loading'), 0);
    assert.equal(wc.listenerCount('will-prevent-unload'), 0);
  }
});


test('a fresh guest starts before activation, while a subsequent navigation stays serialized', async () => {
  const wc = contents(), calls = [];
  const first = queueTabNavigation(wc, { startImmediately: true, isCurrent: () => true, run: () => {
    calls.push('initial'); wc.loading = true;
    return new Promise(resolve => { wc.finish = resolve; });
  } });
  assert.deepEqual(calls, ['initial'], 'initial native navigation starts before focus/UI broadcasts');
  const second = queueTabNavigation(wc, { startImmediately: true, isCurrent: () => true, run: () => calls.push('next') });
  assert.deepEqual(calls, ['initial']);
  await Promise.all([first, second]);
  assert.deepEqual(calls, ['initial', 'next']);
});

const errorPage = params => `blanc://error/?${new URLSearchParams(params)}`;

test('reload on an error page retries the failed address, never the error page itself', () => {
  const page = 'https://example.org/a?b=1';
  assert.equal(errorPageRetryTarget(errorPage({ url: page, code: '-20', desc: 'ERR_BLOCKED_BY_CLIENT', outage: 'abc' })), page);
  assert.equal(errorPageRetryTarget(errorPage({ url: page, code: 'crashed' })), page);
  assert.equal(errorPageRetryTarget(errorPage({ url: page, code: '-202', kind: 'certificate' })), page);
  // Pages that offer no way to load the page, and addresses Reload must not open.
  assert.equal(errorPageRetryTarget(errorPage({ url: page, kind: 'inert' })), null);
  assert.equal(errorPageRetryTarget(errorPage({ url: 'file:///tmp/a.html', code: 'local-file' })), null);
  assert.equal(errorPageRetryTarget(errorPage({ url: 'javascript:alert(1)', code: '-20' })), null);
  assert.equal(errorPageRetryTarget(errorPage({ code: '-20' })), null);
  assert.equal(errorPageRetryTarget(page), null);
  assert.equal(errorPageRetryTarget('blanc://newtab/'), null);
  assert.equal(errorPageRetryTarget('not a url'), null);

  const calls = [];
  const wc = { url: '', getURL: () => wc.url, reload: () => calls.push('reload'), reloadIgnoringCache: () => calls.push('hard'),
    loadURL: url => { calls.push(url); return Promise.reject(new Error('ERR_BLOCKED_BY_CLIENT')); } };
  wc.url = errorPage({ url: page, code: '-20' });
  assert.equal(reloadOrRetry(wc, true), undefined);
  wc.url = page;
  reloadOrRetry(wc); reloadOrRetry(wc, true);
  assert.deepEqual(calls, [page, 'reload', 'hard']);
});
