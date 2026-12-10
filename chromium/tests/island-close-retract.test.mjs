// The Island's panel and palette shrink back into the pill when they close,
// as shipping's hideOverlay does (owner, 2026-12-10: closing in one frame read
// as a cut). The host keeps the overlay up while overlay.js retracts the
// panel, and a hover-opened panel the pointer leaves still closes at once.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const hostSource = fs.readFileSync(new URL('../blanc/island/host.js', import.meta.url), 'utf8');
const overlaySource = fs.readFileSync(new URL('../blanc/island/overlay.js', import.meta.url), 'utf8');
const stylesSource = fs.readFileSync(new URL('../blanc/island/styles.css', import.meta.url), 'utf8');

function section(source, start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, start);
  const to = source.indexOf(end, from);
  assert.notEqual(to, -1, end);
  return source.slice(from, to);
}

// close() with every collaborator stubbed. Timers run when the test says so,
// so the overlay's state can be read while the retract is still running.
function harness(mode) {
  const timers = [];
  const ctx = {
    events: [], hiddenAtHide: null,
    overlay: { hidden: false, dataset: {}, style: {} },
    strip: { style: {}, contentWindow: { focus() {} }, getBoundingClientRect: () => ({ x: 0, y: 0 }) },
    tooltip: { hidden: false },
    extensionsPanel: { hide() {} },
    sheet: { page: null },
    hover: {},
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    Promise,
  };
  vm.createContext(ctx);
  vm.runInContext(`
    var focusLeftWindow = false, overlayDragging = false, findShowEpoch = 1, overlayClosing = null,
      extensionsOpened = false, opened = true, overlayMode = ${JSON.stringify(mode)}, overlayPurpose = null,
      shieldTrigger = null, findTabId = null;
    function invalidateFindShow() {}
    async function dismissPaneMenu() {}
    function groupMenuClosed() { return null; }
    function emit(name, payload) {
      events.push([name, payload]);
      if (name === 'onOverlayHide') hiddenAtHide = overlay.hidden;
    }
    async function request() { return null; }
    async function restHeight() {}
    function reportGeometry() {}
    function wakeProximity() {}
    function updateHover() {}
  ` + section(hostSource, '  async function close(', '  const extensionsPanel = ') + `
    ;globalThis.close = close;`, ctx);
  return { ctx, timers };
}

const tick = () => new Promise(resolve => setImmediate(resolve));

for (const mode of ['panel', 'palette']) {
  test(`closing the ${mode} retracts it into the pill before the overlay hides`, async () => {
    const { ctx, timers } = harness(mode);
    const done = ctx.close(false);
    await tick();
    const hide = ctx.events.find(([name]) => name === 'onOverlayHide');
    assert.deepEqual({ ...hide[1] }, { retract: true });
    assert.equal(ctx.overlay.hidden, false, 'the overlay stays up while the panel shrinks');
    assert.equal(ctx.overlay.style.pointerEvents, 'none', 'and takes no clicks meanwhile');
    assert.equal(timers.length, 1);
    timers.shift()();
    await done;
    assert.equal(ctx.overlay.hidden, true);
  });
}

test('a hover-opened panel the pointer leaves closes at once', async () => {
  const { ctx, timers } = harness('panel');
  await ctx.close(true, null, false);
  const hide = ctx.events.find(([name]) => name === 'onOverlayHide');
  assert.deepEqual({ ...hide[1] }, {});
  assert.equal(ctx.hiddenAtHide, false);
  assert.equal(ctx.overlay.hidden, true);
  assert.equal(timers.length, 0);
});

test('other surfaces close as before', async () => {
  for (const mode of ['shield', 'find', 'capture']) {
    const { ctx, timers } = harness(mode);
    await ctx.close(false);
    assert.deepEqual({ ...ctx.events.find(([name]) => name === 'onOverlayHide')[1] }, {}, mode);
    assert.equal(ctx.overlay.hidden, true, mode);
    assert.equal(timers.length, 0, mode);
  }
});

test('closeOverlay passes hover-leave as a close without the retract', () => {
  const api = section(hostSource, '    closeOverlay: async reason => {', '    reportIslandRect:');
  assert.match(api, /if \(reason === 'hover-leave'\) return close\(true, null, false\);/);
});

test('the panel starts growing and showing its contents on its first frame', () => {
  const ease = section(overlaySource, '  function morphEase(x) {', '\n  }\n') + '\n  }';
  const morphEase = vm.runInNewContext(`(${ease.replace('function morphEase', 'function')})`);
  const MORPH_MS = Number(/const MORPH_MS = (\d+);/.exec(overlaySource)[1]);
  // One frame at 60 Hz must already show visible growth; the old curve
  // moved under 1% there and only 15% after 67 ms.
  assert.ok(morphEase(16.7 / MORPH_MS) > 0.08, 'first frame moves');
  assert.ok(morphEase(67 / MORPH_MS) > 0.5, 'more than half way by 67 ms');
  assert.equal(morphEase(0), 0);
  assert.equal(morphEase(1), 1);
  // No delay before the contents start fading in.
  const rule = /#islandPanel\.morph-run > \* \{ transition: ([^}]*); \}/.exec(stylesSource)[1];
  assert.doesNotMatch(rule, /\d+ms\s+\S+\s+\d+ms/, 'no transition delay');
});
