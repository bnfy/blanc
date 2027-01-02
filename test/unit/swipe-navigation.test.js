'use strict';

// #1638: two-finger swipe Back and Forward.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { GESTURE_GAP_MS, SETTLE_MS, createSwipeGate, readSwipePreferences, swipeNavigationAction } = require('../../src/main/swipe-navigation');

const read = (file) => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');

test('scrolling past the left edge goes Back and past the right edge Forward', () => {
  for (const platform of ['win32', 'linux', 'darwin']) {
    assert.equal(swipeNavigationAction('left', { platform }), 'back');
    assert.equal(swipeNavigationAction('right', { platform }), 'forward');
  }
});

test('on a Mac a swipe follows the fingers when Natural scrolling is off', () => {
  const prefs = { platform: 'darwin', swipeBetweenPages: '', naturalScrolling: '0' };
  assert.equal(swipeNavigationAction('left', prefs), 'forward');
  assert.equal(swipeNavigationAction('right', prefs), 'back');
  assert.equal(swipeNavigationAction('left', { ...prefs, naturalScrolling: '1' }), 'back');
  // The macOS setting means nothing on other platforms.
  assert.equal(swipeNavigationAction('left', { ...prefs, platform: 'win32' }), 'back');
});

test('a Mac with two-finger page swipes turned off does not navigate', () => {
  assert.equal(swipeNavigationAction('left', { platform: 'darwin', swipeBetweenPages: '0' }), null);
  assert.equal(swipeNavigationAction('right', { platform: 'darwin', swipeBetweenPages: '0' }), null);
  assert.equal(swipeNavigationAction('left', { platform: 'darwin', swipeBetweenPages: '1' }), 'back');
  assert.equal(swipeNavigationAction('left', { platform: 'linux', swipeBetweenPages: '0' }), 'back');
});

test('one gesture navigates once, however long it keeps scrolling', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = createSwipeGate();
  assert.equal(gate.take(), true);
  // The Mac keeps scrolling after the fingers lift; the page it lands on
  // reports that as another swipe.
  for (let i = 0; i < 120; i += 1) {
    t.mock.timers.tick(16);
    gate.wheel();
    assert.equal(gate.take(), false);
  }
  // A pause ends the gesture: the next swipe counts.
  t.mock.timers.tick(GESTURE_GAP_MS);
  t.mock.timers.tick(SETTLE_MS);
  assert.equal(gate.take(), true);
  assert.equal(gate.take(), false);
});

test('a swipe still counts after a pause with no wheel events in between', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = createSwipeGate();
  assert.equal(gate.take(), true);
  t.mock.timers.tick(GESTURE_GAP_MS);
  t.mock.timers.tick(SETTLE_MS);
  assert.equal(gate.take(), true);
});

test('main freezing for longer than a pause does not end the gesture', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = createSwipeGate();
  assert.equal(gate.take(), true);
  gate.wheel();
  // Main comes back 300 ms later: the overdue timer runs first, then the
  // wheel events that waited.
  t.mock.timers.tick(GESTURE_GAP_MS);
  gate.wheel();
  t.mock.timers.tick(SETTLE_MS);
  assert.equal(gate.take(), false);
});

test('the preload ends a gesture on the same pause as main', () => {
  assert.match(read('src/main/swipe-navigation-preload.js'), new RegExp(`\\nconst GESTURE_GAP_MS = ${GESTURE_GAP_MS};\\n`));
});

test('anything but left or right is refused', () => {
  for (const direction of [undefined, null, '', 'up', 'back', 1, { toString: () => 'left' }]) {
    assert.equal(swipeNavigationAction(direction, { platform: 'darwin' }), null);
  }
});

test('the macOS settings are read as strings, and missing as never changed', () => {
  const values = { AppleEnableSwipeNavigateWithScrolls: '0', 'com.apple.swipescrolldirection': '1' };
  const prefs = { getUserDefault: (key, type) => { assert.equal(type, 'string'); return values[key] ?? ''; } };
  assert.deepEqual(readSwipePreferences(prefs, 'darwin'), { platform: 'darwin', swipeBetweenPages: '0', naturalScrolling: '1' });
  assert.deepEqual(readSwipePreferences({ getUserDefault: () => undefined }, 'darwin'),
    { platform: 'darwin', swipeBetweenPages: '', naturalScrolling: '' });
  let asked = false;
  assert.deepEqual(readSwipePreferences({ getUserDefault: () => { asked = true; return '0'; } }, 'win32'), { platform: 'win32' });
  assert.equal(asked, false);
});

// A minimal page for swipe-navigation-preload.js. Boxes carry their own
// overflowX, direction and scroll metrics.
function runPreload({ isMainFrame = true, protocol = 'https:', root = {}, body = {}, scale = 1 } = {}) {
  class Element {
    constructor({ overflowX = 'visible', direction = 'ltr', scrollWidth = 1000, clientWidth = 1000, scrollLeft = 0 } = {}) {
      Object.assign(this, { overflowX, direction, scrollWidth, clientWidth, scrollLeft });
    }
  }
  const documentElement = new Element(root);
  const bodyElement = new Element(body);
  const listeners = {};
  const timers = [];
  const sent = [];
  const window = {
    location: { protocol },
    visualViewport: { scale },
    addEventListener(type, fn, options) { assert.equal(options?.passive, true); listeners[type] = fn; },
    getComputedStyle: (el) => ({ overflowX: el.overflowX, direction: el.direction }),
  };
  vm.runInNewContext(read('src/main/swipe-navigation-preload.js'), {
    require: (name) => {
      assert.equal(name, 'electron');
      return { ipcRenderer: { send: (channel, value) => sent.push([channel, value]) } };
    },
    process: { isMainFrame },
    window,
    document: { scrollingElement: documentElement, documentElement, body: bodyElement },
    Element,
    setTimeout: (fn) => timers.push(fn),
  });
  let now = 1000;
  const flush = () => { while (timers.length) timers.shift()(); };
  // One wheel event; the page's own listeners may prevent it before the
  // preload's deferred check runs.
  const wheel = (deltaX, deltaY = 0, { gap = 16, isTrusted = true, path = [], prevent = false, deltaMode = 0, ...mods } = {}) => {
    now += gap;
    const event = {
      deltaX, deltaY, deltaMode, isTrusted, timeStamp: now, defaultPrevented: false,
      ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods,
      composedPath: () => [...path, bodyElement, documentElement],
    };
    listeners.wheel?.(event);
    if (prevent) event.defaultPrevented = true;
    flush();
    return event;
  };
  const swipe = (deltaX, count = 10, options = {}) => {
    for (let i = 0; i < count; i += 1) wheel(deltaX, 0, i === 0 ? { gap: 1000, ...options } : options);
  };
  return { sent, listeners, wheel, swipe, Element, documentElement };
}

const SENT_LEFT = [['swipe-navigation:swipe', 'left']];
const SENT_RIGHT = [['swipe-navigation:swipe', 'right']];

test('a sideways swipe at the page edge is reported once, with its scroll direction', () => {
  const page = runPreload();
  page.swipe(-30, 20);
  assert.deepEqual(page.sent, SENT_LEFT);
  page.swipe(30, 20);
  assert.deepEqual(page.sent, [...SENT_LEFT, ...SENT_RIGHT]);
});

test('a short or slow swipe is not a swipe', () => {
  const page = runPreload();
  page.swipe(-30, 4); // 120px
  page.swipe(-200, 1); // one big step: a mouse, not a trackpad
  for (let i = 0; i < 10; i += 1) page.wheel(-30, 0, { gap: 400 }); // a pause ends each gesture
  assert.deepEqual(page.sent, []);
});

test('a mostly vertical gesture stays a scroll, even when it later drifts sideways', () => {
  const page = runPreload();
  page.wheel(-2, 20, { gap: 1000 });
  for (let i = 0; i < 20; i += 1) page.wheel(-30, 0);
  page.wheel(-15, 15, { gap: 1000 });
  for (let i = 0; i < 20; i += 1) page.wheel(-30, 0);
  assert.deepEqual(page.sent, []);
});

test('modifiers, line deltas and untrusted events never swipe', () => {
  for (const options of [{ ctrlKey: true }, { shiftKey: true }, { altKey: true }, { metaKey: true }, { deltaMode: 1 }, { isTrusted: false }]) {
    const page = runPreload();
    for (let i = 0; i < 20; i += 1) page.wheel(-30, 0, { ...options, gap: i === 0 ? 1000 : 16 });
    assert.deepEqual(page.sent, [], JSON.stringify(options));
  }
});

test('a gesture that starts where the page can scroll sideways stays the page\'s', () => {
  // The page itself is scrolled right, so a left swipe scrolls it.
  const page = runPreload({ root: { scrollWidth: 2000, clientWidth: 1000, scrollLeft: 300 } });
  page.swipe(-30, 30);
  assert.deepEqual(page.sent, []);
  // At its right edge, a swipe further right is past the edge.
  const atRight = runPreload({ root: { scrollWidth: 2000, clientWidth: 1000, scrollLeft: 1000 } });
  atRight.swipe(30, 10);
  assert.deepEqual(atRight.sent, SENT_RIGHT);
  atRight.swipe(-30, 10);
  assert.equal(atRight.sent.length, 1);
});

test('a scrollable box under the pointer takes the gesture until its edge', () => {
  const page = runPreload();
  const carousel = new page.Element({ overflowX: 'auto', scrollWidth: 3000, clientWidth: 600, scrollLeft: 0 });
  page.swipe(-30, 10, { path: [carousel] });
  assert.deepEqual(page.sent, SENT_LEFT); // nothing to its left
  page.sent.length = 0;
  page.swipe(30, 10, { path: [carousel] });
  assert.deepEqual(page.sent, []);
  // A box that clips its overflow can't be scrolled by the person.
  const clipped = new page.Element({ overflowX: 'hidden', scrollWidth: 3000, clientWidth: 600 });
  page.swipe(30, 10, { path: [clipped] });
  assert.deepEqual(page.sent, SENT_RIGHT);
});

test('a right-to-left box measures its room from the right', () => {
  const page = runPreload();
  // At its start (the right end): room only to the left.
  const rtl = new page.Element({ overflowX: 'auto', direction: 'rtl', scrollWidth: 2000, clientWidth: 500, scrollLeft: 0 });
  page.swipe(30, 10, { path: [rtl] });
  assert.deepEqual(page.sent, SENT_RIGHT);
  page.swipe(-30, 10, { path: [rtl] });
  assert.equal(page.sent.length, 1);
});

test('a page whose root hides its sideways overflow is at its edge', () => {
  const page = runPreload({ root: { overflowX: 'hidden', scrollWidth: 2000, clientWidth: 1000, scrollLeft: 300 } });
  page.swipe(-30, 10);
  assert.deepEqual(page.sent, SENT_LEFT);
  const body = runPreload({ body: { overflowX: 'clip' }, root: { scrollWidth: 2000, clientWidth: 1000, scrollLeft: 300 } });
  body.swipe(-30, 10);
  assert.deepEqual(body.sent, SENT_LEFT);
});

test('a pinch-zoomed page pans instead', () => {
  const page = runPreload({ scale: 2 });
  page.swipe(-30, 20);
  assert.deepEqual(page.sent, []);
});

test('a page that prevents the wheel keeps the gesture', () => {
  const page = runPreload();
  page.swipe(-30, 20, { prevent: true });
  assert.deepEqual(page.sent, []);
  // Even if only the event that would have navigated was prevented.
  const late = runPreload();
  for (let i = 0; i < 4; i += 1) late.wheel(-40, 0, { gap: i === 0 ? 1000 : 16, prevent: i === 3 });
  assert.deepEqual(late.sent, []);
});

test('only a web or Blanc page in a main frame listens', () => {
  for (const options of [{ isMainFrame: false }, { protocol: 'chrome-extension:' }, { protocol: 'data:' }]) {
    const page = runPreload(options);
    assert.equal(page.listeners.wheel, undefined, JSON.stringify(options));
  }
  for (const protocol of ['https:', 'http:', 'blanc:', 'file:']) {
    assert.equal(typeof runPreload({ protocol }).listeners.wheel, 'function', protocol);
  }
});

test('main registers the preload for every browsing session and navigates only a visible tab', () => {
  const main = read('src/main/main.js');
  assert.match(main, /filePath: path\.join\(__dirname, 'swipe-navigation-preload\.js'\),/);
  const handler = main.slice(main.indexOf('ipcMain.on(SWIPE_NAVIGATION_CHANNEL'));
  const body = handler.slice(0, handler.indexOf('\n});\n'));
  assert.match(body, /if \(!event\.senderFrame \|\| event\.senderFrame\.parent\) return;/);
  assert.match(body, /if \(!wc \|\| wc !== event\.sender\) return;/);
  assert.match(body, /!isVisiblePaneId\(owner, tab\.id\)/);
  assert.match(body, /readSwipePreferences\(systemPreferences, process\.platform\)/);
  assert.match(body, /if \(!swipeGateFor\(wc\)\.take\(\)\) return;/);
  assert.match(main, /wc\.on\('input-event', \(_event, input\) => \{ if \(input\.type === 'mouseWheel'\) gate\.wheel\(\); \}\);/);
  assert.match(main, /const SWIPE_NAVIGATION_CHANNEL = 'swipe-navigation:swipe';/);
});
