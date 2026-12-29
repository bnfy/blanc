'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createProviderHarness, until, plain } = require('./support/ublock-provider-harness');
const { createRecoveryBudget } = require('../../src/main/ublock-recovery');

const PAGE = 'https://example.org/article';
const errorUrl = token => `blanc://error/?${new URLSearchParams({ url: PAGE, code: '-20', desc: 'ERR_BLOCKED_BY_CLIENT', ...(token ? { outage: token } : {}) })}`;
function setup(t, extra = {}) {
  const reloads = [];
  const h = createProviderHarness(t, { recovery: { budget: createRecoveryBudget({ delaysMs: [0, 0, 0] }), deadlineMs: 60000, ...extra },
    hooks: { reloadAfterOutage: entry => reloads.push(entry) } });
  return { h, reloads };
}
async function cancelledByOutage(h, details) {
  await h.provider.initialize();
  const decision = h.provider.decide('onBeforeRequest', { webContentsId: 9, resourceType: 'mainFrame', method: 'GET', url: PAGE, ...details });
  decision.catch(() => {});
  await until(() => h.requests().length >= 1);
  h.crashBackground();
  await assert.rejects(decision);
}

test('the outage\'s own failure claims a token, and the page reloads after commit and recovery', async t => {
  const { h, reloads } = setup(t);
  await cancelledByOutage(h, { id: 10 });
  const token = h.provider.claimOutage(9, PAGE);
  assert.match(token, /^[0-9a-f]{32}$/);
  h.provider.noteMainFrameCommitted(9, errorUrl(token));
  assert.equal(reloads.length, 0, 'waits for uBO');
  await until(() => h.provider.status().phase === 'ready');
  assert.deepEqual(plain(reloads), [{ webContentsId: 9, token, url: PAGE }]);
});

test('recovery may finish before the error page commits', async t => {
  const { h, reloads } = setup(t);
  await cancelledByOutage(h, { id: 11 });
  const token = h.provider.claimOutage(9, PAGE);
  await until(() => h.provider.status().phase === 'ready');
  assert.equal(reloads.length, 0, 'waits for the error page');
  h.provider.noteMainFrameCommitted(9, errorUrl(token));
  assert.deepEqual(plain(reloads), [{ webContentsId: 9, token, url: PAGE }]);
});

test('a later navigation to the same URL cannot claim the older record', async t => {
  const { h } = setup(t);
  await cancelledByOutage(h, { id: 12 });
  // A later POST to the same URL starts in that tab (new request id).
  h.provider.decide('onBeforeRequest', { id: 13, webContentsId: 9, resourceType: 'mainFrame', method: 'POST', url: PAGE }).catch(() => {});
  assert.equal(h.provider.claimOutage(9, PAGE), null);
});

test('a stale record cannot be claimed', async t => {
  const { h } = setup(t, { outageClaimMs: 30 });
  await cancelledByOutage(h, { id: 14 });
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(h.provider.claimOutage(9, PAGE), null);
});

test('POST and subresource cancellations are never recorded', async t => {
  for (const details of [{ id: 15, method: 'POST' }, { id: 16, resourceType: 'script' }]) {
    const { h } = setup(t);
    await cancelledByOutage(h, details);
    assert.equal(h.provider.claimOutage(9, PAGE), null);
  }
});

test('leaving the error page drops its token', async t => {
  const { h, reloads } = setup(t);
  await cancelledByOutage(h, { id: 17 });
  const token = h.provider.claimOutage(9, PAGE);
  h.provider.noteMainFrameCommitted(9, 'https://elsewhere.example/');
  await until(() => h.provider.status().phase === 'ready');
  h.provider.noteMainFrameCommitted(9, errorUrl(token));
  assert.equal(reloads.length, 0);
});

test('a page cancelled after recovery gave up reloads once a manual Retry brings uBO back', async t => {
  const { h, reloads } = setup(t, { budget: createRecoveryBudget({ limit: 0 }) });
  await h.provider.initialize();
  h.crashBackground();
  assert.equal(h.provider.status().phase, 'failed');
  assert.deepEqual(plain(await h.provider.decide('onBeforeRequest', { id: 20, webContentsId: 9, resourceType: 'mainFrame', method: 'GET', url: PAGE })), { cancel: true });
  const token = h.provider.claimOutage(9, PAGE);
  assert.match(token, /^[0-9a-f]{32}$/);
  h.provider.noteMainFrameCommitted(9, errorUrl(token));
  assert.equal(reloads.length, 0, 'waits for uBO');
  await until(() => !h.provider.status().phase || h.provider.status().phase === 'failed');
  await new Promise(resolve => setImmediate(resolve)); // fail()'s background cleanup
  await h.provider.retry();
  assert.deepEqual(plain(reloads), [{ webContentsId: 9, token, url: PAGE }]);
});

test('a POST cancelled while uBO is down is never recorded', async t => {
  const { h } = setup(t, { budget: createRecoveryBudget({ limit: 0 }) });
  await h.provider.initialize();
  h.crashBackground();
  await h.provider.decide('onBeforeRequest', { id: 21, webContentsId: 9, resourceType: 'mainFrame', method: 'POST', url: PAGE });
  assert.equal(h.provider.claimOutage(9, PAGE), null);
});

test('in a long outage the newest blocked page wins over the oldest token', async t => {
  const { h, reloads } = setup(t, { budget: createRecoveryBudget({ limit: 0 }) });
  await h.provider.initialize();
  h.crashBackground();
  const { MAX_OUTAGE_TOKENS } = require('../../src/main/ublock-recovery');
  const tokens = [];
  for (let id = 100; id <= 100 + MAX_OUTAGE_TOKENS; id++) {
    await h.provider.decide('onBeforeRequest', { id, webContentsId: id, resourceType: 'mainFrame', method: 'GET', url: PAGE });
    const token = h.provider.claimOutage(id, PAGE);
    assert.match(token, /^[0-9a-f]{32}$/, 'a closed tab\'s token never blocks a new one');
    h.provider.noteMainFrameCommitted(id, errorUrl(token));
    tokens.push(token);
  }
  await new Promise(resolve => setImmediate(resolve)); // fail()'s background cleanup
  await h.provider.retry();
  assert.equal(reloads.length, MAX_OUTAGE_TOKENS);
  assert.ok(!reloads.some(entry => entry.token === tokens[0]), 'the oldest token was dropped');
  assert.equal(reloads.at(-1).token, tokens.at(-1));
});
