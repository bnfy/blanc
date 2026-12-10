const MAX_CRASH_EVENTS = 50;
// uBlock Origin outages share the ledger but never push process crashes out
// of it: at most this many of the 50 entries are blocker events.
const MAX_BLOCKER_EVENTS = 20;
const EVENT_KINDS = new Set(['renderer', 'child-process', 'unclean-exit', 'blocker']);
// Blocker events say what happened to uBlock Origin, never where: no URL,
// profile or page (2026-12-07 outage spec §5).
const BLOCKER_STATES = new Set(['failed', 'restarting', 'recovered', 'exhausted']);
const BLOCKER_REASONS = new Set(['budget', 'deadline', 'ineligible']);
const SURFACES = new Set(['chrome', 'overlay', 'utility-sheet', 'tab', 'unknown']);

function safeToken(value, fallback = 'unknown') {
  const token = String(value ?? '').trim().toLowerCase();
  return /^[a-z0-9_-]{1,40}$/.test(token) ? token : fallback;
}

function safeTime(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function safeExitCode(value) {
  return Number.isInteger(value) && value >= -2147483648 && value <= 2147483647
    ? value
    : null;
}

function sanitizeEvent(value) {
  if (!value || typeof value !== 'object' || !EVENT_KINDS.has(value.kind)) return null;
  const at = safeTime(value.at);
  if (at === null) return null;

  if (value.kind === 'blocker') {
    if (!BLOCKER_STATES.has(value.state)) return null;
    const event = { at, kind: 'blocker', provider: 'ublock-origin', state: value.state, code: safeToken(value.code) };
    if (Number.isInteger(value.attempt) && value.attempt >= 0 && value.attempt <= 99) event.attempt = value.attempt;
    if (BLOCKER_REASONS.has(value.reason)) event.reason = value.reason;
    return event;
  }

  if (value.kind === 'unclean-exit') {
    const previousStartedAt = safeTime(value.previousStartedAt);
    return previousStartedAt === null
      ? null
      : { at, kind: 'unclean-exit', previousStartedAt };
  }

  const event = {
    at,
    kind: value.kind,
    reason: safeToken(value.reason),
  };
  const exitCode = safeExitCode(value.exitCode);
  if (exitCode !== null) event.exitCode = exitCode;
  if (value.kind === 'renderer') {
    event.surface = SURFACES.has(value.surface) ? value.surface : 'unknown';
  } else {
    event.processType = safeToken(value.processType);
  }
  return event;
}

function normalizeEvents(events) {
  if (!Array.isArray(events)) return [];
  return events.map(sanitizeEvent).filter(Boolean).slice(-MAX_CRASH_EVENTS);
}

function validCurrentRun(value) {
  return !!(value && typeof value === 'object' && safeTime(value.startedAt) !== null);
}

function appendEvent(data, event) {
  data.version = 1;
  const sanitized = sanitizeEvent(event);
  let events = normalizeEvents(data.events);
  if (sanitized) {
    const blockers = events.filter((item) => item.kind === 'blocker').length;
    // A blocker event takes a free slot or replaces the oldest blocker event,
    // so outages never push process crashes out of a full ledger.
    if (sanitized.kind === 'blocker' && (blockers >= MAX_BLOCKER_EVENTS || events.length >= MAX_CRASH_EVENTS)) {
      const oldest = events.findIndex((item) => item.kind === 'blocker');
      if (oldest < 0) { data.events = events; return; }
      events.splice(oldest, 1);
    }
    events.push(sanitized);
  }
  data.events = events.slice(-MAX_CRASH_EVENTS);
}

// Turns a uBO provider's status changes into ledger events: when it stops,
// each automatic restart, when restarts run out, and when it filters again
// (automatically or by a manual Retry). Startup itself records nothing.
function createBlockerTracker() {
  let down = false;
  let phase = null;
  let attempt = null;
  return function next(status) {
    if (!status || status.id !== 'ublock-origin') return null;
    const recovery = status.recovery;
    const previousPhase = phase;
    const previousAttempt = attempt;
    phase = status.phase;
    attempt = recovery?.attempt ?? null;
    const code = status.error ?? undefined;
    if (status.phase === 'recovering') {
      if (recovery?.kind !== 'restarting' || previousPhase === 'recovering' && previousAttempt === recovery.attempt) return null;
      down = true;
      return { state: 'restarting', code, attempt: recovery.attempt };
    }
    if (status.phase === 'failed') {
      if (previousPhase === 'failed') return null;
      down = true;
      return recovery?.kind === 'exhausted' && previousPhase === 'recovering'
        ? { state: 'exhausted', code, attempt: recovery.attempt, reason: recovery.reason }
        : { state: 'failed', code };
    }
    if (status.phase === 'ready' && down) {
      down = false;
      // Only a restart episode ends in 'recovering'; anything else was a manual Retry.
      return { state: 'recovered', attempt: previousPhase === 'recovering' && recovery?.kind === 'recovered' ? recovery.attempt : 0 };
    }
    return null;
  };
}

function createCrashLedger(store, { now = Date.now } = {}) {
  if (!store || typeof store.updateAndFlush !== 'function' || !store.data) {
    throw new TypeError('a flushable JSON store is required');
  }

  function startSession() {
    const at = now();
    const currentRun = { startedAt: at };
    return store.updateAndFlush((data) => {
      if (validCurrentRun(data.currentRun)) {
        appendEvent(data, {
          at,
          kind: 'unclean-exit',
          previousStartedAt: data.currentRun.startedAt,
        });
        data.recoveryPending = true;
      } else {
        data.version = 1;
        data.events = normalizeEvents(data.events);
        data.recoveryPending = data.recoveryPending === true;
      }
      data.currentRun = currentRun;
    });
  }

  function endSession() {
    return store.updateAndFlush((data) => {
      data.version = 1;
      data.events = normalizeEvents(data.events);
      data.currentRun = null;
      data.recoveryPending = data.recoveryPending === true;
    });
  }

  function recordRenderer({ surface = 'unknown', reason, exitCode } = {}) {
    return store.updateAndFlush((data) => appendEvent(data, {
      at: now(), kind: 'renderer', surface, reason, exitCode,
    }));
  }

  // Outages are not crash-time evidence: a routine save, never a synchronous
  // write inside the provider's state change.
  function recordBlocker(event = {}) {
    const record = (data) => appendEvent(data, { ...event, at: now(), kind: 'blocker' });
    if (typeof store.update !== 'function') return store.updateAndFlush(record);
    store.update(record);
    return true;
  }

  function recordChildProcess({ type, reason, exitCode } = {}) {
    return store.updateAndFlush((data) => appendEvent(data, {
      at: now(), kind: 'child-process', processType: type, reason, exitCode,
    }));
  }

  function resolveRecovery() {
    return store.updateAndFlush((data) => {
      data.version = 1;
      data.events = normalizeEvents(data.events);
      if (!validCurrentRun(data.currentRun)) data.currentRun = null;
      data.recoveryPending = false;
    });
  }

  function clear() {
    return store.updateAndFlush((data) => {
      data.version = 1;
      data.events = [];
      if (!validCurrentRun(data.currentRun)) data.currentRun = null;
      data.recoveryPending = data.recoveryPending === true;
    });
  }

  const snapshot = () => normalizeEvents(store.data.events).map((event) => ({ ...event }));
  return {
    startSession,
    endSession,
    hasActiveSession: () => validCurrentRun(store.data.currentRun),
    hasPendingRecovery: () => store.data.recoveryPending === true,
    recordRenderer,
    recordChildProcess,
    recordBlocker,
    resolveRecovery,
    clear,
    snapshot,
  };
}

function isoTime(value) {
  const time = safeTime(value);
  return time === null ? null : new Date(time).toISOString();
}

function safeVersion(value) {
  const text = String(value ?? '').trim();
  return /^[a-zA-Z0-9._ -]{1,80}$/.test(text) ? text : 'unknown';
}

function buildDiagnosticsReport({ generatedAt, appInfo = {}, systemInfo = {}, events = [] } = {}) {
  const crashes = normalizeEvents(events).map((event) => {
    const projected = { ...event, at: isoTime(event.at) };
    if (event.kind === 'unclean-exit') projected.previousStartedAt = isoTime(event.previousStartedAt);
    return projected;
  });
  return {
    schemaVersion: 1,
    generatedAt: isoTime(generatedAt) ?? new Date(0).toISOString(),
    application: {
      name: 'Blanc',
      version: safeVersion(appInfo.version),
      packaged: !!appInfo.packaged,
      electron: safeVersion(appInfo.electron),
      chromium: safeVersion(appInfo.chromium),
      node: safeVersion(appInfo.node),
    },
    system: {
      platform: safeToken(systemInfo.platform),
      architecture: safeToken(systemInfo.architecture),
      release: safeVersion(systemInfo.release),
    },
    crashLedger: { eventCount: crashes.length, events: crashes },
    privacy: {
      localOnlyUntilExported: true,
      excluded: [
        'URLs and page titles',
        'browsing history and downloads',
        'favorites and profile names',
        'cookies, site data, and permissions',
        'install IDs, sync credentials, and license keys',
        'quiet-tab and reopen-closed-tab snapshots',
      ],
    },
  };
}

module.exports = {
  MAX_BLOCKER_EVENTS,
  MAX_CRASH_EVENTS,
  createBlockerTracker,
  buildDiagnosticsReport,
  createCrashLedger,
  normalizeEvents,
  sanitizeEvent,
};
