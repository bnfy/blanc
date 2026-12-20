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
    events: [], calls: [], hiddenAtHide: null,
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
    async function request(name) { calls.push(name); return null; }
    async function restHeight() {}
    function reportGeometry() { calls.push('geometry'); }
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
    // The caller goes on at once (switching the tab it chose, focusing the
    // page): only the pixels wait for the retract.
    await ctx.close(false);
    const hide = ctx.events.find(([name]) => name === 'onOverlayHide');
    assert.deepEqual({ ...hide[1] }, { retract: true });
    assert.equal(ctx.opened, false);
    assert.equal(ctx.overlayMode, null);
    assert.equal(ctx.overlay.hidden, false, 'the overlay stays up while the panel shrinks');
    assert.equal(ctx.overlay.style.pointerEvents, 'none', 'and takes no clicks meanwhile');
    // As shipping does: the page takes clicks and the resting pointer is
    // sampled at once, not after the exit.
    assert.deepEqual([...ctx.calls], ['geometry', 'sampleIslandCursor']);
    assert.equal(timers.length, 1);
    timers.shift()();
    await tick();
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

test('the panel starts growing on its first frame', () => {
  const ease = section(overlaySource, '  function morphEase(x) {', '\n  }\n') + '\n  }';
  const morphEase = vm.runInNewContext(`(${ease.replace('function morphEase', 'function')})`);
  const MORPH_MS = Number(/const MORPH_MS = (\d+);/.exec(overlaySource)[1]);
  // One frame at 60 Hz must already show visible growth; the old curve
  // moved under 1% there and only 15% after 67 ms, an empty bar over the pill.
  assert.ok(morphEase(16.7 / MORPH_MS) > 0.08, 'first frame moves');
  assert.ok(morphEase(67 / MORPH_MS) > 0.5, 'more than half way by 67 ms');
  assert.equal(morphEase(0), 0);
  assert.equal(morphEase(1), 1);
});

test('the width and the contents follow the height', () => {
  const fn = name => vm.runInNewContext(`(${section(overlaySource, `  function ${name}(p) {`, '\n  }\n')
    .replace(`function ${name}`, 'function')}\n  })`);
  const width = fn('morphWidthProgress');
  const contents = fn('morphContentOpacity');
  // The height leads: the width holds at the pill's while the panel starts
  // to open, then grows and lands with the height.
  assert.equal(width(0), 0);
  assert.equal(width(0.3), 0);
  for (const p of [0.4, 0.5, 0.7]) assert.ok(width(p) > 0 && width(p) < p, `width follows at ${p}`);
  assert.ok(width(0.9) > 0.8 && width(0.9) < 1, 'nearly there as the height lands');
  assert.equal(width(1), 1);
  // The contents appear as the width starts to grow, so the address row
  // widens with the island, and are in full well before it lands.
  assert.equal(contents(0.3), 0);
  assert.ok(contents(0.5) > 0 && contents(0.5) < 1);
  assert.ok(contents(0.7) > 0.999);
  assert.equal(contents(1), 1);
  // No timer of their own: the contents' opacity is the morph's value.
  assert.match(stylesSource, /#islandPanel\.morph-run > \* \{ opacity: var\(--morph-content, 1\); \}/);
  assert.match(overlaySource, /setProperty\('--morph-content', morphContentOpacity\(p\)/);
  assert.match(section(overlaySource, '  function clearMorphStyles() {', '\n  }\n'), /removeProperty\('--morph-content'\)/);
});

// The panel measures the size it grows to as it opens, against the overlay's
// viewport, which follows the host view's height a frame or more after the
// height request. Opened before that, it grew only in width (December 10,
// 2026, on the Mac Studio: a 68px viewport capped its target at 44px).
test('the panel opens only once the host view has grown', async () => {
  const show = section(hostSource, '  async function showSurface(', '\n  }\n');
  const wait = show.indexOf("await viewGrown(height, restingHeight)");
  assert.ok(wait > show.indexOf("await request('height', [height])"), 'after the height request');
  assert.ok(wait < show.indexOf("emit('onOverlayShow'"), 'before the overlay opens');

  const source = section(hostSource, '  async function viewGrown(', '\n  }\n') + '\n  }';
  const run = async ({ heights, height, before }) => {
    let frames = 0;
    const ctx = { innerHeight: heights[0], setTimeout: () => {}, Promise };
    ctx.requestAnimationFrame = (cb) => { frames += 1; ctx.innerHeight = heights[Math.min(frames, heights.length - 1)]; cb(); };
    vm.createContext(ctx);
    vm.runInContext(source + ';globalThis.viewGrown = viewGrown;', ctx);
    await ctx.viewGrown(height, before);
    return frames;
  };
  // Waits until the view has grown.
  assert.equal(await run({ heights: [68, 68, 640], height: 640, before: 68 }), 2);
  // Already tall enough: no wait.
  assert.equal(await run({ heights: [640], height: 640, before: 68 }), 0);
  // A window shorter than the request grows only to its own height.
  assert.equal(await run({ heights: [68, 500], height: 10000, before: 68 }), 1);
  // A view that never grows is waited on for six frames at most.
  assert.equal(await run({ heights: [500], height: 640, before: 500 }), 6);
});

test('the morph interpolates from the closed Island\'s corner and retracts to it at all three sizes', () => {
  const draw = section(overlaySource, '    const paint = (p) => {', '    clearTimeout(morphTimer);');
  const retract = section(overlaySource, '  function retractPanelIntoPill()', '\n  }\n') + '\n  }';
  const corner = section(overlaySource, '  function restingCorner(height)', '\n  }\n') + '\n  }';
  const root = {'--island-resting-corner': ' 0.4432', '--island-resting-shape': ' 1.25'};
  for (const height of [44, 50, 56]) {
    const style = {setProperty() {}};
    const from = {width: 400, height, x: 0, y: 10, radius: height * 0.4432, shape: 1.25};
    const to = {width: 600, height: 500, left: 0, top: 10};
    const ctx = vm.createContext({
      from, to, lastPillRect: from, morphTimer: null, morphFrame: 0, morphGeneration: 0,
      islandPanel: {style, classList: {add() {}}, getBoundingClientRect: () => to},
      morphWidthProgress: p => p, morphContentOpacity: p => p, prefersReducedMotion: () => false,
      clearTimeout() {}, cancelAnimationFrame() {}, requestAnimationFrame: fn => fn(),
      document: {documentElement: {}}, getComputedStyle: () => ({getPropertyValue: key => root[key] ?? ''}),
    });
    vm.runInContext(draw + retract + corner, ctx);
    assert.deepEqual({...ctx.restingCorner(height)}, {radius: height * 0.4432, shape: 1.25});
    vm.runInContext('paint(0)', ctx);
    assert.equal(style.cornerShape, 'superellipse(1.2500)');
    assert.equal(style.borderRadius, `calc(${(height * 0.4432).toFixed(3)}px + var(--island-panel-radius) * 0.0000)`);
    vm.runInContext('paint(1)', ctx);
    assert.equal(style.cornerShape, 'superellipse(2.0000)');
    assert.equal(style.borderRadius, 'calc(0.000px + var(--island-panel-radius) * 1.0000)');
    assert.equal(ctx.retractPanelIntoPill(), true);
    assert.equal(style.cornerShape, 'superellipse(1.25)');
    assert.equal(style.borderRadius, `${(height * 0.4432).toFixed(3)}px`);
  }
  // Without the style sheet's values the panel falls back to a round pill.
  const bare = vm.createContext({document: {documentElement: {}}, getComputedStyle: () => ({getPropertyValue: () => ''})});
  vm.runInContext(corner, bare);
  assert.deepEqual({...bare.restingCorner(44)}, {radius: 22, shape: 1});
});

test('opening an extension releases the overlay without retracting or focusing the page', async () => {
  const { ctx, timers } = harness(null);
  ctx.extensionsOpened = true;
  let hidden = false;
  ctx.extensionsPanel.hide = () => { hidden = true; };
  await ctx.close(false);
  assert.equal(hidden, true);
  assert.equal(ctx.extensionsOpened, false);
  assert.equal(ctx.calls.includes('focusPage'), false);
  assert.equal(timers.length, 0);
});
