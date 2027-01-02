// Two-finger swipe Back and Forward (#1638) in the real app: trusted,
// pixel-precise wheel events reach a tab's top-level page through Chromium's
// input path, the session preload recognizes the swipe, and main navigates
// the tab. A page that can still scroll sideways, or that prevents the wheel,
// keeps the gesture. Which way is Back follows this computer's settings
// (swipe-navigation.js), so the expected direction is read, not assumed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { _electron } from 'playwright';

const require = createRequire(import.meta.url);
const { swipeNavigationAction } = require('../../src/main/swipe-navigation.js');

const PAGES = {
  '/one': '<title>one</title><body>one</body>',
  '/two': '<title>two</title><body>two</body>',
  '/wide': '<title>wide</title><body style="margin:0"><div style="width:4000px;height:200px">wide</div>'
    + '<script>addEventListener("load", () => scrollTo(1000, 0))</script></body>',
  '/keeps': '<title>keeps</title><body>keeps<script>'
    + 'addEventListener("wheel", (e) => e.preventDefault(), { passive: false })</script></body>',
};
const server = http.createServer((req, res) => {
  const body = PAGES[req.url];
  res.writeHead(body ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
  res.end(body ?? 'not found');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-swipe-navigation-'));
const { ELECTRON_RUN_AS_NODE: _ignored, ...cleanEnv } = process.env;
void _ignored;
let electronApp;
try {
  electronApp = await _electron.launch({
    chromiumSandbox: true,
    args: [process.cwd(), `--user-data-dir=${profile}`],
    env: { ...cleanEnv, BLANC_TEST: '1' },
  });
  await electronApp.evaluate(() => new Promise((resolve) => {
    const timer = setInterval(() => {
      if (globalThis.__blanc?.startupReady?.()) { clearInterval(timer); resolve(); }
    }, 50);
  }));
  const prefs = await electronApp.evaluate(({ systemPreferences }) => {
    const read = (key) => {
      if (process.platform !== 'darwin') return '';
      const value = systemPreferences.getUserDefault(key, 'string');
      return typeof value === 'string' ? value : '';
    };
    return {
      platform: process.platform,
      swipeBetweenPages: read('AppleEnableSwipeNavigateWithScrolls'),
      naturalScrolling: read('com.apple.swipescrolldirection'),
    };
  });
  // Electron's sendInputEvent deltaX is the content's movement: a positive
  // value scrolls the page left, which the preload reports as 'left'.
  const scrollLeft = 25;
  const scrollRight = -25;
  const expected = {
    left: swipeNavigationAction('left', prefs),
    right: swipeNavigationAction('right', prefs),
  };
  console.log(`swipe settings ${JSON.stringify(prefs)}: left → ${expected.left}, right → ${expected.right}`);

  const id = await electronApp.evaluate((_, url) => {
    const hook = globalThis.__blanc;
    const tabId = hook.openTab(url);
    hook.activateTab?.(tabId);
    return tabId;
  }, `${base}/one`);

  const urlOf = () => electronApp.evaluate((_, tabId) => globalThis.__blanc.state().tabs.find((t) => t.id === tabId)?.url, id);
  const waitForUrl = async (url, label) => {
    const deadline = Date.now() + 8000;
    for (;;) {
      if (await urlOf() === url) {
        const ready = await electronApp.evaluate((_, tabId) =>
          globalThis.__blanc.workspacePageScript(tabId, 'document.readyState'), id).catch(() => null);
        if (ready === 'complete') return;
      }
      if (Date.now() > deadline) throw new Error(`${label}: expected ${url}, found ${await urlOf()}`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };
  const go = async (route) => {
    await electronApp.evaluate((_, [tabId, href]) => globalThis.__blanc.workspacePageScript(tabId, `location.href = ${JSON.stringify(href)}`), [id, `${base}${route}`]);
    await waitForUrl(`${base}${route}`, `load ${route}`);
  };
  // A trackpad swipe: many small, evenly spaced, pixel-precise events.
  const swipe = (deltaX) => electronApp.evaluate(async (_, [tabId, dx]) => {
    const hook = globalThis.__blanc;
    for (let i = 0; i < 14; i += 1) {
      hook.sendMouseInput(tabId, { type: 'mouseWheel', x: 300, y: 150, deltaX: dx, deltaY: 0, hasPreciseScrollingDeltas: true, canScroll: true });
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    // Let the gesture end, so the next swipe starts a new one.
    await new Promise((resolve) => setTimeout(resolve, 600));
  }, [id, deltaX]);

  await waitForUrl(`${base}/one`, 'first page');
  await go('/two');

  if (expected.left === null) {
    await swipe(scrollLeft);
    assert.equal(await urlOf(), `${base}/two`, 'with page swipes off, a swipe must not navigate');
    console.log('two-finger page swipes are off on this Mac: checked that a swipe does nothing');
  } else {
    const backDelta = expected.left === 'back' ? scrollLeft : scrollRight;
    const forwardDelta = -backDelta;
    await swipe(backDelta);
    await waitForUrl(`${base}/one`, 'swipe back');
    await swipe(forwardDelta);
    await waitForUrl(`${base}/two`, 'swipe forward');

    // One long swipe that keeps scrolling after it navigates (a Mac coasts
    // after the fingers lift) steps back once: the page it lands on reports
    // the rest as another swipe, which main must not take.
    const historyIndex = () => electronApp.evaluate(({ webContents }, origin) => webContents.getAllWebContents()
      .filter((wc) => wc.getURL().startsWith(origin)).map((wc) => wc.navigationHistory.getActiveIndex()), base);
    // Main freezes for 300 ms on the way, as it can while a page loads: longer
    // than the pause that ends a swipe, but nobody lifted a finger.
    // Two more pages behind this one, so a second step would show.
    await go('/one');
    await go('/two');
    const [startIndex] = await historyIndex();
    await electronApp.evaluate(async (_, [tabId, dx]) => {
      for (let i = 0; i < 120; i += 1) {
        if (i === 60) for (const until = Date.now() + 300; Date.now() < until;);
        globalThis.__blanc.sendMouseInput(tabId, { type: 'mouseWheel', x: 300, y: 150, deltaX: dx * (1 - i / 150), deltaY: 0, hasPreciseScrollingDeltas: true, canScroll: true });
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
      await new Promise((resolve) => setTimeout(resolve, 600));
    }, [id, backDelta]);
    assert.deepEqual(await historyIndex(), [startIndex - 1], 'one long swipe must step back exactly once');
    await waitForUrl(`${base}/one`, 'after one long swipe');
    await swipe(forwardDelta);
    await waitForUrl(`${base}/two`, 'a new swipe after a pause');

    // A page that can still scroll that way takes the gesture.
    await go('/wide');
    const before = await electronApp.evaluate((_, tabId) => globalThis.__blanc.workspacePageScript(tabId, 'scrollX'), id);
    assert.ok(before > 0, `the wide page should start scrolled right, found scrollX ${before}`);
    await swipe(scrollLeft);
    assert.equal(await urlOf(), `${base}/wide`, 'a page that can scroll sideways keeps the swipe');
    const after = await electronApp.evaluate((_, tabId) => globalThis.__blanc.workspacePageScript(tabId, 'scrollX'), id);
    assert.ok(after < before, `the swipe should have scrolled the page (scrollX ${before} → ${after})`);

    // A page that prevents the wheel keeps it too.
    await go('/keeps');
    await swipe(backDelta);
    assert.equal(await urlOf(), `${base}/keeps`, 'a page that prevents the wheel keeps the swipe');

    // A vertical scroll never navigates.
    await electronApp.evaluate(async (_, tabId) => {
      for (let i = 0; i < 14; i += 1) {
        globalThis.__blanc.sendMouseInput(tabId, { type: 'mouseWheel', x: 300, y: 150, deltaX: 0, deltaY: -40, hasPreciseScrollingDeltas: true, canScroll: true });
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
      await new Promise((resolve) => setTimeout(resolve, 600));
    }, id);
    assert.equal(await urlOf(), `${base}/keeps`, 'a vertical scroll must not navigate');
    console.log('swipe navigation: back, forward, sideways-scrolling page, prevented wheel and vertical scroll all behaved');
  }
} finally {
  await electronApp?.close().catch(() => {});
  server.close();
  // A development build keeps its data in `<user-data-dir>-Dev` (main.js).
  for (const dir of [profile, `${profile}-Dev`]) fs.rmSync(dir, { recursive: true, force: true });
}
