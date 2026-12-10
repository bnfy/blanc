'use strict';

// Keep programmatic native navigation calls from overlapping on one guest.
// A newer request cancels an in-flight load, waits for its promise to settle,
// then rechecks the guest identity/owner before starting. No page data is held.
const navigations = new WeakMap();
function queueTabNavigation(wc, { run, isCurrent, startImmediately = false }) {
  if (!wc || wc.isDestroyed()) return Promise.resolve(false);
  let state = navigations.get(wc);
  const fresh = !state;
  if (!state) {
    state = { generation: 0, running: 0, tail: Promise.resolve() };
    navigations.set(wc, state);
  }
  const generation = ++state.generation;
  if (state.running && wc.isLoadingMainFrame()) wc.stop();
  const navigate = async () => {
    // Leave the previous native event stack before another navigation call.
    if (!startImmediately || !fresh) await new Promise(resolve => setImmediate(resolve));
    if (generation !== state.generation || wc.isDestroyed() || !isCurrent()) return false;
    state.running = generation;
    try {
      await run(wc);
      return true;
    } catch {
      return false; // did-fail-load owns presentation; cancellation is routine
    } finally {
      if (state.running === generation) state.running = 0;
    }
  };
  const previous = state.tail;
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  state.tail = pending;
  // Only a brand-new guest starts synchronously. Its initial navigation
  // belongs before activation/focus broadcasts, as in the original path.
  if (startImmediately && fresh) navigate().then(finish, () => finish(false));
  else previous.then(navigate, navigate).then(finish, () => finish(false));
  return pending;
}

function tabNavigationSuperseded(wc) {
  const state = navigations.get(wc);
  return !!state?.running && state.running !== state.generation;
}

function shouldPresentTabLoadFailure(wc, code, url) {
  return !!url && code !== -3 && !tabNavigationSuperseded(wc) &&
    !/^blanc:\/\/error(?:[/?#]|$)/i.test(url);
}

// Reloading Blanc's error page would only show the same error again: Reload
// there retries the address that failed, as the page's own Try again link
// does. Never for an inert tab's explanation or a kept local-file record,
// which offer no way to load the page; only http(s) addresses.
function errorPageRetryTarget(currentUrl) {
  let parsed;
  try { parsed = new URL(currentUrl); } catch { return null; }
  if (parsed.protocol !== 'blanc:' || parsed.hostname !== 'error') return null;
  const params = parsed.searchParams;
  if (params.get('kind') === 'inert' || params.get('code') === 'local-file') return null;
  const url = params.get('url') || '';
  return /^https?:\/\//i.test(url) ? url : null;
}

// Reload, or on an error page retry the failed address. Returns nothing.
function reloadOrRetry(wc, bypassCache = false) {
  const retry = errorPageRetryTarget(wc.getURL());
  if (retry) wc.loadURL(retry).catch(() => {}); // did-fail-load owns presentation
  else if (bypassCache) wc.reloadIgnoringCache();
  else wc.reload();
}

function reloadContents(wc, bypassCache = false) {
  return new Promise(resolve => {
    const finish = () => {
      for (const name of ['did-stop-loading', 'destroyed', 'will-prevent-unload']) wc.removeListener(name, finish);
      resolve();
    };
    for (const name of ['did-stop-loading', 'destroyed', 'will-prevent-unload']) wc.once(name, finish);
    try {
      reloadOrRetry(wc, bypassCache);
    } catch {
      finish();
    }
  });
}

module.exports = { queueTabNavigation, shouldPresentTabLoadFailure, reloadContents, reloadOrRetry, errorPageRetryTarget };
