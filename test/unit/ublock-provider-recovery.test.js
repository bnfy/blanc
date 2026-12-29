'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createProviderHarness, manualTimers, until, plain } = require('./support/ublock-provider-harness');
const { createRecoveryBudget } = require('../../src/main/ublock-recovery');

// Tests that are not about the episode deadline give it far longer than a
// restart takes, since the harness reinstalls the real package each time.
const fast = (options = {}) => ({ budget: createRecoveryBudget({ delaysMs: [0, 0, 0], ...options }), deadlineMs: 60000 });
async function ready(h) { await h.provider.initialize(); assert.equal(h.provider.status().phase, 'ready'); }

test('a crash after ready restarts uBO automatically', async t => {
  const h = createProviderHarness(t, { recovery: fast() });
  await ready(h);
  h.crashBackground();
  assert.equal(h.provider.status().phase, 'recovering');
  assert.equal(h.provider.status().recovery.kind, 'restarting');
  await until(() => h.provider.status().phase === 'ready');
  assert.deepEqual(plain(h.provider.status().recovery), { kind: 'recovered', attempt: 1 });
  assert.equal(h.created.extensions.filter(id => id === 'ublockorigin').length, 2);
});

test('a failure before the first ready keeps today\'s manual recovery', async t => {
  const h = createProviderHarness(t, { recovery: fast(), gates: { ready: true } });
  const started = h.provider.initialize(); started.catch(() => {});
  await until(() => h.provider.status().stage === 'ready');
  h.crashBackground();
  await assert.rejects(started);
  assert.equal(h.provider.status().phase, 'failed');
  assert.equal(h.provider.status().recovery, undefined);
});

test('an ineligible failure goes straight to manual recovery', async t => {
  const h = createProviderHarness(t, { recovery: fast() });
  await ready(h);
  const decision = h.provider.decide('onBeforeRequest', { id: 1, url: 'https://example.org/', resourceType: 'mainFrame', method: 'GET', webContentsId: 9 });
  await until(() => h.requests().length === 1);
  h.answer(h.requests()[0].message.id, 'not-an-object');
  assert.deepEqual(plain(await decision), { cancel: true });
  assert.equal(h.provider.status().phase, 'failed');
  assert.equal(h.provider.status().error, 'ubo-response-invalid');
});

test('an ineligible failure inside an automatic attempt ends the episode', async t => {
  const h = createProviderHarness(t, { recovery: fast() });
  await ready(h);
  h.setReadyNode(true); // the restarted background reports Node access
  h.crashBackground();
  await until(() => h.provider.status().phase === 'failed');
  assert.equal(h.provider.status().recovery.kind, 'exhausted');
  assert.equal(h.provider.status().recovery.reason, 'ineligible');
});

test('a failure after the budget is spent shows manual recovery', async t => {
  const h = createProviderHarness(t, { recovery: fast({ limit: 1 }) });
  await ready(h);
  h.crashBackground();
  await until(() => h.provider.status().phase === 'ready');
  h.crashBackground();
  assert.equal(h.provider.status().phase, 'failed');
  assert.equal(h.provider.status().recovery.reason, 'budget');
});

test('after the budget is spent, uBO tries again once the budget allows', async t => {
  // The budget's clock stands still until the test moves it, however long a restart takes.
  let clock = 0;
  const h = createProviderHarness(t, { recovery: { ...fast({ limit: 1, windowMs: 300, now: () => clock }), laterMinMs: 50 } });
  await ready(h);
  h.crashBackground();
  await until(() => h.provider.status().phase === 'ready');
  h.crashBackground();
  assert.equal(h.provider.status().phase, 'failed');
  assert.equal(h.provider.status().recovery.reason, 'budget');
  clock = 300;
  await until(() => h.provider.status().phase === 'ready');
  assert.deepEqual(plain(h.provider.status().recovery), { kind: 'recovered', attempt: 1 });
});

test('no later attempt follows an ineligible failure or disposal', async t => {
  const h = createProviderHarness(t, { recovery: { ...fast(), laterMinMs: 30 } });
  await ready(h);
  h.setReadyNode(true);
  h.crashBackground();
  await until(() => h.provider.status().phase === 'failed');
  const restarts = h.created.extensions.length;
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(h.created.extensions.length, restarts, 'the ineligible episode is not retried');

  // The budget's clock stands still, so the second crash finds the budget spent.
  let clock = 0;
  const later = createProviderHarness(t, { recovery: { ...fast({ limit: 1, windowMs: 200, now: () => clock }), laterMinMs: 30 } });
  await ready(later);
  later.crashBackground();
  await until(() => later.provider.status().phase === 'ready');
  later.crashBackground();
  assert.equal(later.provider.status().recovery.reason, 'budget');
  later.provider.dispose();
  clock = 200;
  const created = later.created.extensions.length;
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(later.created.extensions.length, created, 'a disposed provider never restarts');
});

test('an attempt still starting at the episode deadline is cancelled', async t => {
  const h = createProviderHarness(t, { recovery: { budget: createRecoveryBudget({ delaysMs: [0, 0, 0] }), deadlineMs: 150 } });
  await ready(h);
  h.stall.ready = 'never'; // the restarted uBO never reports ready
  h.crashBackground();
  await until(() => h.provider.status().phase === 'failed');
  assert.equal(h.provider.status().recovery.reason, 'deadline');
  assert.equal(h.provider.status().error, 'ubo-background-crashed');
  // The cancelled run closes its views as its rejected step unwinds.
  await until(() => h.created.views.every(view => view.webContents.destroyed));
});

test('recovery ends at uBO ready even when a tool page never finishes restoring', async t => {
  const toolWc = { id: 50, url: 'chrome-extension://ublockorigin/dashboard.html', session: null, mainFrame: { framesInSubtree: [] },
    loads: [], getURL: () => toolWc.url, getTitle: () => 'Dashboard', isDestroyed: () => false, isLoading: () => false,
    on() { return toolWc; }, removeListener() { return toolWc; },
    loadURL(url) { toolWc.loads.push(url); if (url.startsWith('chrome-extension://')) return new Promise(() => {}); toolWc.url = url; return Promise.resolve(); } };
  const tab = { id: 't1', profileId: 'personal', private: false, runtimeId: 'r1' };
  const h = createProviderHarness(t, { recovery: fast(), hooks: { listTabs: () => [tab], liveContents: () => toolWc } });
  toolWc.session = h.background.session;
  await ready(h);
  h.crashBackground();
  assert.match(toolWc.loads[0], /uBlock%20Origin%20is%20restarting/);
  await until(() => h.provider.status().phase === 'ready');
  await until(() => toolWc.loads.includes('chrome-extension://ublockorigin/dashboard.html'));
  assert.equal(h.provider.status().phase, 'ready', 'the never-settling restore does not hold recovery');
});

test('the budget-exhaustion hook is refused outside the unpackaged test build', async t => {
  const h = createProviderHarness(t, { recovery: fast() });
  assert.throws(() => h.provider.exhaustRecoveryForTest(), /test-only/);
});

test('a later timer armed before a manual Restart cannot outlive an ineligible ending', async t => {
  // The test fires both timers itself: with real ones, a slow restart outlasted
  // them (hosted Intel, December 23 to 26, 2026).
  const DEADLINE = 3600000, LATER = 7200000;
  const timers = manualTimers(DEADLINE, LATER);
  let clock = 0;
  const h = createProviderHarness(t, { timers, recovery: { ...fast({ limit: 3, windowMs: 100000, now: () => clock }), deadlineMs: DEADLINE, laterMinMs: LATER } });
  await ready(h);
  h.stall.ready = 'never';
  h.reached.delete('ready');
  h.crashBackground();
  await until(() => h.reached.has('ready'));
  timers.fire(DEADLINE); // episode 1 runs out its deadline and arms the later timer
  assert.equal(h.provider.status().phase, 'failed');
  assert.equal(h.provider.status().recovery.reason, 'deadline');
  assert.equal(timers.pending(LATER), 1, 'the later timer is armed');
  // Restart is refused until the cancelled run has unwound and closed its views.
  await until(() => h.created.views.every(view => view.webContents.destroyed));
  h.reached.delete('ready');
  void h.provider.retry().catch(() => {}); // the user's Restart, still waiting on ready
  await until(() => h.reached.has('ready'));
  h.stall.ready = undefined;
  h.setReadyNode(true); // episode 2's start is ineligible
  h.crashBackground();  // a recoverable crash starts episode 2
  await until(() => h.provider.status().phase === 'failed' && h.provider.status().recovery?.reason === 'ineligible');
  const restarts = h.created.extensions.length;
  timers.fire(LATER); // the stale timer's time comes
  assert.equal(h.provider.status().phase, 'failed', 'the stale later timer starts nothing');
  assert.equal(h.provider.status().recovery.reason, 'ineligible');
  assert.equal(timers.pending(LATER), 0, 'nothing is armed after an ineligible ending');
  assert.equal(h.created.extensions.length, restarts);
});

test('a manual Restart that fails to start does not end later recovery', async t => {
  const realPackage = require('../../src/main/ublock-package');
  let breakInstall = false;
  let clock = 0;
  const h = createProviderHarness(t, {
    install: async options => { if (breakInstall) throw new Error('disk'); return realPackage.installVerifiedPackageAsync(options); },
    recovery: { ...fast({ limit: 1, windowMs: 300, now: () => clock }), laterMinMs: 300 },
  });
  await ready(h);
  h.crashBackground();
  await until(() => h.provider.status().phase === 'ready');
  h.crashBackground(); // the budget is spent: a later attempt is armed
  assert.equal(h.provider.status().recovery.reason, 'budget');
  breakInstall = true;
  await new Promise(resolve => setImmediate(resolve)); // fail()'s background cleanup
  await assert.rejects(h.provider.retry()); // the user's Restart fails to start
  assert.equal(h.provider.status().phase, 'failed');
  assert.equal(h.provider.status().error, 'ubo-initialization-failed');
  breakInstall = false;
  clock = 300;
  await until(() => h.provider.status().phase === 'ready');
});
