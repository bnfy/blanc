const assert = require('node:assert/strict');
const test = require('node:test');
const { MAX_BLOCKER_EVENTS, MAX_CRASH_EVENTS, buildDiagnosticsReport, createBlockerTracker, createCrashLedger } =
  require('../../src/main/diagnostics-model');

function fakeStore(data = { version: 1, currentRun: null, recoveryPending: false, events: [] }) {
  return {
    data: structuredClone(data),
    updateAndFlush(fn) { fn(this.data); return true; },
  };
}

test('clean and unclean sessions keep a durable recovery marker', () => {
  const clean = fakeStore();
  const cleanLedger = createCrashLedger(clean, { now: () => 1000 });
  assert.equal(cleanLedger.startSession(), true);
  assert.equal(cleanLedger.hasActiveSession(), true);
  assert.equal(cleanLedger.endSession(), true);
  assert.equal(cleanLedger.hasActiveSession(), false);
  assert.deepEqual(cleanLedger.snapshot(), []);

  const crashed = fakeStore({
    version: 1,
    currentRun: { startedAt: 500 },
    recoveryPending: false,
    events: [],
  });
  const crashLedger = createCrashLedger(crashed, { now: () => 1000 });
  crashLedger.startSession();
  assert.equal(crashLedger.hasPendingRecovery(), true);
  assert.deepEqual(crashLedger.snapshot(), [{
    at: 1000, kind: 'unclean-exit', previousStartedAt: 500,
  }]);
  assert.equal(crashLedger.resolveRecovery(), true);
  assert.equal(crashLedger.hasPendingRecovery(), false);
});

test('events retain only bounded non-browsing metadata and cap at 50', () => {
  let now = 10;
  const store = fakeStore();
  const ledger = createCrashLedger(store, { now: () => now++ });
  ledger.startSession();
  ledger.recordRenderer({
    surface: 'tab', reason: 'crashed', exitCode: 9,
    url: 'https://private.example/secret', snapshot: { post: 'secret' },
  });
  ledger.recordChildProcess({
    type: 'GPU', reason: 'oom', exitCode: 12, serviceName: 'private-profile-name',
  });
  for (let index = 0; index < MAX_CRASH_EVENTS + 10; index += 1) {
    ledger.recordRenderer({ surface: 'tab', reason: 'crashed' });
  }
  assert.equal(ledger.snapshot().length, MAX_CRASH_EVENTS);
  assert.doesNotMatch(JSON.stringify(store.data), /private|secret|https|post/i);
});

test('clear preserves active and pending lifecycle markers', () => {
  const store = fakeStore({
    version: 1,
    currentRun: { startedAt: 500 },
    recoveryPending: true,
    events: [{ at: 600, kind: 'renderer', surface: 'tab', reason: 'crashed' }],
  });
  const ledger = createCrashLedger(store);
  assert.equal(ledger.clear(), true);
  assert.deepEqual(store.data.currentRun, { startedAt: 500 });
  assert.equal(store.data.recoveryPending, true);
  assert.deepEqual(ledger.snapshot(), []);
});

test('the report is readable and excludes injected product data', () => {
  const report = buildDiagnosticsReport({
    generatedAt: 2000,
    appInfo: { version: '1.10.0', packaged: true, electron: '44.0.0', installId: 'nope' },
    systemInfo: { platform: 'darwin', architecture: 'arm64', release: '27.0.0' },
    events: [{ at: 1500, kind: 'renderer', reason: 'crashed', surface: 'tab', url: 'https://private.example/' }],
  });
  const serialized = JSON.stringify(report);
  assert.equal(report.crashLedger.eventCount, 1);
  assert.equal(report.crashLedger.events[0].at, '1970-01-01T00:00:01.500Z');
  assert.equal(report.privacy.localOnlyUntilExported, true);
  assert.doesNotMatch(serialized, /nope|private\.example/);
});

test('uBlock Origin outages are recorded without any page, profile or URL detail', () => {
  const store = fakeStore();
  const ledger = createCrashLedger(store, { now: () => 5000 });
  ledger.recordBlocker({ state: 'exhausted', code: 'ubo-decision-timeout', attempt: 3, reason: 'budget',
    url: 'https://secret.example/', profileId: 'work', kind: 'renderer' });
  ledger.recordBlocker({ state: 'nonsense', code: 'x' });
  ledger.recordBlocker({ state: 'failed', code: 'https://secret.example/', attempt: 1000, reason: 'other' });
  assert.deepEqual(ledger.snapshot(), [
    { at: 5000, kind: 'blocker', provider: 'ublock-origin', state: 'exhausted', code: 'ubo-decision-timeout', attempt: 3, reason: 'budget' },
    { at: 5000, kind: 'blocker', provider: 'ublock-origin', state: 'failed', code: 'unknown' },
  ]);
  const report = JSON.stringify(buildDiagnosticsReport({ generatedAt: 6000, events: ledger.snapshot() }));
  assert.doesNotMatch(report, /secret|work/);
});

test('blocker events never push process crashes out of the ledger', () => {
  const store = fakeStore();
  let now = 0;
  const ledger = createCrashLedger(store, { now: () => ++now });
  ledger.recordChildProcess({ type: 'GPU', reason: 'crashed', exitCode: 34 });
  for (let i = 0; i < 100; i++) ledger.recordBlocker({ state: 'restarting', code: 'ubo-background-crashed', attempt: 1 });
  const events = ledger.snapshot();
  assert.equal(events.filter(event => event.kind === 'blocker').length, MAX_BLOCKER_EVENTS);
  assert.equal(events[0].kind, 'child-process', 'the GPU crash is kept');
  assert.equal(events.at(-1).at, now, 'the newest blocker events are the ones kept');
  assert.ok(events.length <= MAX_CRASH_EVENTS);
});

test('the blocker tracker records each stop, restart, give-up and recovery once', () => {
  const track = createBlockerTracker();
  const ubo = (phase, extra = {}) => ({ id: 'ublock-origin', phase, error: null, ...extra });
  const seen = [
    ubo('initializing'), ubo('ready'),                                   // startup: nothing
    ubo('recovering', { error: 'ubo-background-crashed', recovery: { kind: 'restarting', attempt: 1 } }),
    ubo('recovering', { error: 'ubo-background-crashed', recovery: { kind: 'restarting', attempt: 1 } }), // repeat broadcast
    ubo('recovering', { error: 'ubo-startup-timeout', recovery: { kind: 'restarting', attempt: 2 } }),
    ubo('failed', { error: 'ubo-background-crashed', recovery: { kind: 'exhausted', attempt: 2, reason: 'deadline' } }),
    ubo('failed', { error: 'ubo-background-crashed', recovery: { kind: 'exhausted', attempt: 2, reason: 'deadline' } }),
    ubo('initializing', { recovery: { kind: 'exhausted', attempt: 2, reason: 'deadline' } }), // manual Retry
    ubo('ready', { recovery: { kind: 'exhausted', attempt: 2, reason: 'deadline' } }),
    ubo('failed', { error: 'ubo-response-invalid' }),
    ubo('recovering', { error: 'ubo-decision-timeout', recovery: { kind: 'restarting', attempt: 1 } }),
    ubo('ready', { recovery: { kind: 'recovered', attempt: 1 } }),
    { id: 'blanc', phase: 'failed' },
  ].map(track).filter(Boolean);
  assert.deepEqual(seen, [
    { state: 'restarting', code: 'ubo-background-crashed', attempt: 1 },
    { state: 'restarting', code: 'ubo-startup-timeout', attempt: 2 },
    { state: 'exhausted', code: 'ubo-background-crashed', attempt: 2, reason: 'deadline' },
    { state: 'recovered', attempt: 0 },
    { state: 'failed', code: 'ubo-response-invalid' },
    { state: 'restarting', code: 'ubo-decision-timeout', attempt: 1 },
    { state: 'recovered', attempt: 1 },
  ]);
});

test('a full ledger of process crashes keeps every crash when outages are recorded', () => {
  const store = fakeStore();
  let now = 0;
  const ledger = createCrashLedger(store, { now: () => ++now });
  for (let i = 0; i < MAX_CRASH_EVENTS; i++) ledger.recordChildProcess({ type: 'GPU', reason: 'crashed', exitCode: 34 });
  for (let i = 0; i < 6; i++) ledger.recordBlocker({ state: 'restarting', code: 'ubo-background-crashed', attempt: 1 });
  assert.equal(ledger.snapshot().filter(event => event.kind === 'child-process').length, MAX_CRASH_EVENTS);
  // Outages recorded first give their slots back to later crashes.
  const mixed = createCrashLedger(fakeStore(), { now: () => ++now });
  for (let i = 0; i < 10; i++) mixed.recordBlocker({ state: 'restarting', code: 'ubo-background-crashed', attempt: 1 });
  for (let i = 0; i < MAX_CRASH_EVENTS; i++) mixed.recordChildProcess({ type: 'GPU', reason: 'crashed', exitCode: 34 });
  mixed.recordBlocker({ state: 'recovered', attempt: 0 });
  const kept = mixed.snapshot();
  assert.equal(kept.length, MAX_CRASH_EVENTS);
  assert.equal(kept.filter(event => event.kind === 'child-process').length, MAX_CRASH_EVENTS);
});

test('a manual Retry after an earlier automatic recovery is not credited to that restart', () => {
  const track = createBlockerTracker();
  const ubo = (phase, extra = {}) => ({ id: 'ublock-origin', phase, error: null, ...extra });
  const old = { recovery: { kind: 'recovered', attempt: 1 } };
  const seen = [
    ubo('ready'),
    ubo('failed', { error: 'ubo-response-invalid', ...old }),
    ubo('initializing', old), ubo('ready', old),
  ].map(track).filter(Boolean);
  assert.deepEqual(seen, [{ state: 'failed', code: 'ubo-response-invalid' }, { state: 'recovered', attempt: 0 }]);
});

test('outage records use a routine save, never a synchronous flush', () => {
  const store = fakeStore();
  let flushed = 0; let saved = 0;
  store.updateAndFlush = function (fn) { flushed++; fn(this.data); return true; };
  store.update = function (fn) { saved++; fn(this.data); };
  const ledger = createCrashLedger(store, { now: () => 1 });
  assert.equal(ledger.recordBlocker({ state: 'failed', code: 'ubo-background-crashed' }), true);
  assert.equal(flushed, 0);
  assert.equal(saved, 1);
  assert.equal(ledger.snapshot().length, 1);
});
