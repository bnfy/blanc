// Blanc Canvas Phase 0, Phase 1 (v1), Phase 2 (v2), and Phase 3 (v3) unit + Chromium-fork wiring tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = path.join(ROOT, 'blanc/island/pages');

const T = require(path.join(PAGES, 'paint-tools.js'));
const Stamps = require(path.join(PAGES, 'paint-stamps.js'));
const Fx = require(path.join(PAGES, 'paint-fx.js'));
const State = require(path.join(PAGES, 'paint-state.js'));
const Music = require(path.join(PAGES, 'paint-music.js'));
const Anim = require(path.join(PAGES, 'paint-anim.js'));
const Swat = require(path.join(PAGES, 'paint-swat.js'));
const { createPointerRouter, PEN_PALM_LATCH_MS } = require(path.join(PAGES, 'paint-canvas.js'));
const { CUES, STORAGE_KEY, createPaintSound } = require(path.join(PAGES, 'paint-sound.js'));
const { shippingPageUrl } = await import('../tests/lib/page-shim.mjs');
const { forkUrl } = await import('../tests/adapters/core.mjs');

function makeMockCtx() {
  let ops = 0;
  const noop = () => { ops += 1; };
  return {
    get ops() { return ops; },
    save: noop, restore: noop, translate: noop, rotate: noop, scale: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    quadraticCurveTo: noop, bezierCurveTo: noop, arc: noop, ellipse: noop,
    rect: noop, roundRect: noop, fill: noop, stroke: noop,
    fillRect: noop, strokeRect: noop, clearRect: noop, clip: noop,
    setLineDash: noop, drawImage: noop,
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
  };
}

test('paint-tools provides 25 pigments, smooth/pixel modes, Bresenham, splines, zoom, and dirty-rect undo', () => {
  assert.equal(T.CURATED_PALETTE.length, 25);
  assert.equal(new Set(T.CURATED_PALETTE).size, 25);
  assert.equal(T.CANVAS_MODES.smooth.width, 1280);
  assert.equal(T.CANVAS_MODES.pixel.width, 320);
  assert.equal(T.CANVAS_MODES.pixel.pixelated, true);

  assert.deepEqual(T.bresenhamLine(0, 0, 3, 3), [[0, 0], [1, 1], [2, 2], [3, 3]]);
  assert.ok(T.pressureWidth(20, 0.1, 'pen') < 10);
  assert.ok(T.pressureWidth(20, 1.0, 'pen') > 24);
  assert.equal(T.pressureWidth(20, 0.1, 'touch'), 20);

  const segs = T.midpointSegments([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 10 }]);
  assert.equal(segs.length, 2);
  assert.equal(segs[0].to.x, 5);
  assert.equal(segs[1].to.y, 10);

  const zoomed = T.zoomAroundPoint({ scale: 1, tx: 100, ty: 50 }, 2, 300, 250, 1200, 800, 1280, 800, T.CANVAS_MODES.smooth);
  assert.equal(zoomed.scale, 2);
  const before = T.clientToDoc(300, 250, { left: 0, top: 0 }, { scale: 1, tx: 100, ty: 50 });
  const after = T.clientToDoc(300, 250, { left: 0, top: 0 }, zoomed);
  assert.equal(Math.round(before.x), Math.round(after.x));
  assert.equal(Math.round(before.y), Math.round(after.y));

  const stack = T.createUndoStack({ maxSteps: 3, maxBytes: 100 });
  const entry = (bytes, tag) => ({
    rect: { x: 0, y: 0, width: 2, height: 2 },
    before: new Uint8ClampedArray(bytes),
    after: new Uint8ClampedArray(bytes),
    tag,
  });
  stack.push(entry(20, 'a'));
  stack.push(entry(20, 'b'));
  stack.push(entry(20, 'c'));
  assert.equal(stack.undoCount(), 2);
  assert.equal(stack.undo().tag, 'c');
  assert.equal(stack.canRedo(), true);
  stack.push(entry(10, 'd'));
  assert.equal(stack.canRedo(), false);
  assert.equal(stack.undo().tag, 'd');
  assert.equal(stack.redo().tag, 'd');
});

test('paint-canvas tri-modal pointer router handles pen palm latch, palm rejection, cancel rollback, and 2/3-finger undo/redo', () => {
  let clock = 1000;
  let fingerDraws = true;
  const log = [];
  const router = createPointerRouter({
    now: () => clock,
    isFingerDrawEnabled: () => fingerDraws,
    onStrokeStart: (_e, a) => log.push(['start', a.pointerType, a.overrideTool]),
    onStrokeCancel: (_a, reason) => log.push(['cancel', reason]),
    onEyedrop: () => log.push(['eyedrop']),
    onUndoGesture: () => log.push(['undo']),
    onRedoGesture: () => log.push(['redo']),
  });

  // Pen proximity arms 1500ms palm rejection latch.
  router.handleMove({ pointerId: 1, pointerType: 'pen', buttons: 0, clientX: 50, clientY: 50 });
  assert.equal(router.isPenLatched(), true);
  assert.equal(router.handleDown({ pointerId: 2, pointerType: 'touch', width: 10, height: 10, clientX: 80, clientY: 80 }).action, 'touch-pan');
  router.handleUp({ pointerId: 2, pointerType: 'touch', clientX: 80, clientY: 80 });

  clock += PEN_PALM_LATCH_MS + 20;
  assert.equal(router.handleDown({ pointerId: 3, pointerType: 'touch', width: 32, height: 28, clientX: 10, clientY: 10 }).action, 'palm-rejected');
  assert.equal(router.handleDown({ pointerId: 4, pointerType: 'pen', button: 5, buttons: 32, clientX: 10, clientY: 10 }).action, 'stroke-eraser');
  router.handleCancel({ pointerId: 4, pointerType: 'pen' });
  assert.equal(router.handleDown({ pointerId: 5, pointerType: 'mouse', button: 2, buttons: 2, clientX: 20, clientY: 20 }).action, 'eyedrop');

  // Let the pen palm-rejection latch expire so single-finger touch draws again.
  clock += PEN_PALM_LATCH_MS + 20;

  // Quick 2-finger tap -> Undo; 3-finger tap -> Redo.
  router.handleDown({ pointerId: 10, pointerType: 'touch', width: 10, height: 10, clientX: 100, clientY: 100 });
  router.handleDown({ pointerId: 11, pointerType: 'touch', width: 10, height: 10, clientX: 160, clientY: 100 });
  clock += 100;
  router.handleUp({ pointerId: 10, pointerType: 'touch', clientX: 101, clientY: 100 });
  assert.equal(router.handleUp({ pointerId: 11, pointerType: 'touch', clientX: 160, clientY: 100 }).action, 'undo-gesture');

  router.handleDown({ pointerId: 20, pointerType: 'touch', width: 10, height: 10, clientX: 100, clientY: 100 });
  router.handleDown({ pointerId: 21, pointerType: 'touch', width: 10, height: 10, clientX: 140, clientY: 100 });
  router.handleDown({ pointerId: 22, pointerType: 'touch', width: 10, height: 10, clientX: 180, clientY: 100 });
  clock += 100;
  router.handleUp({ pointerId: 20, pointerType: 'touch', clientX: 100, clientY: 100 });
  router.handleUp({ pointerId: 21, pointerType: 'touch', clientX: 140, clientY: 100 });
  assert.equal(router.handleUp({ pointerId: 22, pointerType: 'touch', clientX: 180, clientY: 100 }).action, 'redo-gesture');

  fingerDraws = false;
  assert.equal(router.handleDown({ pointerId: 30, pointerType: 'touch', width: 10, height: 10, clientX: 50, clientY: 50 }).action, 'touch-pan');

  assert.deepEqual(log, [
    ['start', 'pen', 'eraser'],
    ['cancel', 'pointercancel'],
    ['eyedrop'],
    ['start', 'touch', null],
    ['cancel', 'multitouch'],
    ['undo'],
    ['start', 'touch', null],
    ['cancel', 'multitouch'],
    ['redo'],
  ]);
});

test('paint-sound initializes Web Audio lazily and skips storage in private mode', () => {
  let created = 0;
  let closed = false;
  class FakeAudioContext {
    constructor() { created += 1; this.state = 'running'; this.currentTime = 1; this.destination = {}; }
    createOscillator() {
      return { type: 'sine', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} };
    }
    createGain() {
      return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
    }
    close() { closed = true; this.state = 'closed'; return Promise.resolve(); }
  }
  const map = new Map();
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  const sound = createPaintSound({ AudioContextClass: FakeAudioContext, storage });
  assert.equal(created, 0);
  for (const cue of Object.keys(CUES)) assert.equal(sound.play(cue), true, cue);
  assert.equal(created, 1);
  sound.setEnabled(false);
  assert.equal(closed, true);
  assert.equal(map.get(STORAGE_KEY), 'off');

  let privateTouched = false;
  const priv = createPaintSound({
    AudioContextClass: FakeAudioContext,
    storage: { getItem: () => { privateTouched = true; return 'off'; }, setItem: () => { privateTouched = true; } },
    persist: false,
  });
  priv.setEnabled(false);
  assert.equal(privateTouched, false);
});

test('paint.html enforces offline CSP, inline SVG symbols, script order, touch guards, and Chromium fork wiring', () => {
  const html = fs.readFileSync(path.join(PAGES, 'paint.html'), 'utf8');
  const css = fs.readFileSync(path.join(PAGES, 'paint.css'), 'utf8');
  const canvasJs = fs.readFileSync(path.join(PAGES, 'paint-canvas.js'), 'utf8');
  const uiCc = fs.readFileSync(path.join(ROOT, 'blanc/browser/ui/blanc_prototype_ui.cc'), 'utf8');
  const hostJs = fs.readFileSync(path.join(ROOT, 'blanc/island/host.js'), 'utf8');
  const overlayJs = fs.readFileSync(path.join(ROOT, 'blanc/island/overlay.js'), 'utf8');
  const newtabHtml = fs.readFileSync(path.join(PAGES, 'newtab.html'), 'utf8');
  const pageStrings = fs.readFileSync(path.join(PAGES, 'strings.js'), 'utf8');

  assert.match(html, /default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob:; media-src 'none'; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'/);
  assert.match(html, /<link rel="icon" type="image\/png" href="icon-sunrise\.png" \/>/);

  const order = [
    '../ui-language.js',
    'strings.js',
    'i18n.js',
    'paint-sound.js',
    'paint-tools.js',
    'paint-stamps.js',
    'paint-fx.js',
    'paint-state.js',
    'paint-music.js',
    'paint-anim.js',
    'paint-swat.js',
    'paint-canvas.js',
    'paint.js',
  ];
  let prev = -1;
  for (const script of order) {
    const idx = html.indexOf(`<script src="${script}"></script>`);
    assert.ok(idx > prev, `${script} must load in order`);
    prev = idx;
  }

  // Every <use href="#pt-..."> references an inline <symbol id="pt-..."> (Chromium chrome:// blocks external SVG <use>).
  const uses = [...html.matchAll(/<use href="#([\w-]+)"><\/use>/g)].map(m => m[1]);
  assert.ok(uses.length >= 18);
  for (const id of new Set(uses)) {
    assert.match(html, new RegExp(`<symbol id="${id}"`), `missing inline symbol #${id}`);
  }
  for (const wipe of Fx.CLEAR_WIPES) {
    assert.match(html, new RegExp(`<symbol id="${wipe.icon}"`), `missing wipe inline symbol #${wipe.icon}`);
  }

  assert.match(css, /\.pt-stage\s*\{[^}]*touch-action:\s*none;/);
  assert.match(css, /overscroll-behavior:\s*none;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(canvasJs, /desynchronized:\s*true/);
  assert.match(canvasJs, /getCoalescedEvents/);
  assert.match(canvasJs, /addEventListener\('wheel',\s*\(event\)\s*=>\s*\{\s*event\.preventDefault\(\);[\s\S]*\{\s*passive:\s*false\s*\}/);

  // Fork native & UI wiring.
  assert.match(uiCc, /method == "openPaint"/);
  assert.match(uiCc, /path\.starts_with\("pages\/paint\.html\?"\) \? "pages\/paint\.html"/);
  assert.match(uiCc, /:root:has\(body\.mahjong-body\),:root:has\(body\.paint-body\)\{zoom:1;--blanc-page-zoom:1\}/);
  assert.match(hostJs, /if \(name === 'paint'\)/);
  assert.match(overlayJs, /cmd:\s*'\/canvas'/);
  assert.match(newtabHtml, /id="paintLink"/);

  // URL shims.
  assert.equal(shippingPageUrl('chrome://blanc-prototype/pages/paint.html?private=1'), 'blanc://canvas/?private=1');
  assert.equal(forkUrl('blanc://canvas/?private=1'), 'chrome://blanc-prototype/pages/paint.html?private=1');

  // Every data-i18n* key in paint.html, static t() key in paint.js, and all 9 wipe keys
  // must resolve non-empty in blanc/island/pages/strings.js across all 6 languages.
  const paintJs = fs.readFileSync(path.join(PAGES, 'paint.js'), 'utf8');
  const requiredKeys = new Set(['start.paint.open']);
  for (const m of html.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)) requiredKeys.add(m[1]);
  for (const m of paintJs.matchAll(/\bt\(\s*['"]([^'"]+)['"]/g)) requiredKeys.add(m[1]);
  for (const wipe of Fx.CLEAR_WIPES) requiredKeys.add(`paint.wipe.${wipe.id}`);

  for (const lang of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) {
    const ctx = { navigator: { languages: [lang], language: lang }, __blancUiLanguage: lang, Intl };
    ctx.self = ctx;
    vm.runInNewContext(pageStrings, ctx);
    for (const key of requiredKeys) {
      assert.ok(ctx.blancStrings.messages[key], `missing ${key} for ${lang}`);
    }
  }
});

test('paint-tools Phase 1: 48 procedural patterns, scanline floodFill (solid, pattern, barrier), spray, shapes, transforms', () => {
  assert.equal(T.PATTERNS.length, 48);
  assert.equal(new Set(T.PATTERNS.map((p) => p.id)).size, 48);

  // Every pattern produces deterministic tile data with real ink variation.
  for (const p of T.PATTERNS) {
    const tile = T.buildPatternTileData(p.id, '#e04f33', p.tile);
    assert.equal(tile.data.length, p.tile * p.tile * 4, p.id);
    let hasInk = false;
    let hasBg = false;
    for (let y = 0; y < p.tile; y += 1) {
      for (let x = 0; x < p.tile; x += 1) {
        const w = T.patternInk(p.id, x, y);
        if (w > 0) hasInk = true;
        if (w < 1) hasBg = true;
      }
    }
    assert.ok(hasInk && hasBg, `pattern ${p.id} must have visible ink and paper contrast`);
  }

  // Scanline floodFill on 10x10 paper image split vertically by a barrier at x=5.
  const makePaper = (w, h) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      data[i * 4] = T.PAPER_RGB[0];
      data[i * 4 + 1] = T.PAPER_RGB[1];
      data[i * 4 + 2] = T.PAPER_RGB[2];
      data[i * 4 + 3] = 255;
    }
    return { width: w, height: h, data };
  };
  const img = makePaper(10, 10);
  const barrier = new Uint8ClampedArray(10 * 10 * 4);
  for (let y = 0; y < 10; y += 1) barrier[(y * 10 + 5) * 4 + 3] = 255;

  // Clicking directly on ink barrier is a no-op.
  assert.equal(T.floodFill(img, 5, 5, { color: '#e04f33', barrierData: barrier }), null);

  // Solid fill on left side stops cleanly at barrier x=5.
  const solid = T.floodFill(img, 1, 1, { color: '#e04f33', barrierData: barrier, tolerance: 0 });
  assert.deepEqual(solid, { x: 0, y: 0, width: 5, height: 10, pixels: 50 });
  assert.equal(img.data[0], 0xe0);
  assert.equal(img.data[(1 * 10 + 6) * 4], T.PAPER_RGB[0]);

  // Identical solid fill on already-filled left side is a no-op.
  assert.equal(T.floodFill(img, 1, 1, { color: '#e04f33', barrierData: barrier, tolerance: 0 }), null);

  // Pattern fill on right side fills x=6..9 with checker-sm pattern.
  const pat = T.floodFill(img, 7, 2, { color: '#2f6b97', patternId: 'checker-sm', barrierData: barrier, tolerance: 0 });
  assert.deepEqual(pat, { x: 6, y: 0, width: 4, height: 10, pixels: 40 });
  const rightColors = new Set();
  for (let y = 0; y < 10; y += 1) {
    for (let x = 6; x < 10; x += 1) {
      const i = (y * 10 + x) * 4;
      rightColors.add(`${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`);
    }
  }
  assert.equal(rightColors.size, 2);

  // Spray stipple density presets & bounded radius.
  let seed = 1;
  const rng = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  assert.equal(T.sprayDabs(50, 50, 12, 'fine', rng).length, 10);
  assert.equal(T.sprayDabs(50, 50, 12, 'medium', rng).length, 22);
  const bold = T.sprayDabs(50, 50, 12, 'bold', rng);
  assert.equal(bold.length, 38);
  assert.ok(bold.every((d) => Math.hypot(d.x - 50, d.y - 50) <= 12.01));

  // Shape constraints (Shift square & 45-degree line).
  const sq = T.constrainShape(10, 10, 40, 20, 'rect', true);
  assert.equal(sq.x1 - sq.x0, 30);
  assert.equal(sq.y1 - sq.y0, 30);
  const line45 = T.constrainShape(0, 0, 100, 10, 'line', true);
  assert.ok(Math.abs(line45.y1) < 1e-6);

  // Pixel buffer Flip H, Flip V, Rotate 90° CW, and 16x16 stamp capture.
  const buf = new Uint8ClampedArray([
    1, 0, 0, 255,   2, 0, 0, 255,
    3, 0, 0, 255,   4, 0, 0, 255,
  ]);
  const fh = T.flipRgbaH(buf, 2, 2);
  assert.deepEqual([fh[0], fh[4], fh[8], fh[12]], [2, 1, 4, 3]);
  const fv = T.flipRgbaV(buf, 2, 2);
  assert.deepEqual([fv[0], fv[4], fv[8], fv[12]], [3, 4, 1, 2]);
  const rot = T.rotateRgba90CW(buf, 2, 2);
  assert.equal(rot.width, 2);
  assert.equal(rot.height, 2);
  assert.deepEqual([rot.data[0], rot.data[4], rot.data[8], rot.data[12]], [3, 1, 4, 2]);

  const stampBuf = makePaper(16, 16);
  stampBuf.data[0] = 0xe0; stampBuf.data[1] = 0x4f; stampBuf.data[2] = 0x33; stampBuf.data[3] = 255;
  const captured = T.captureBufferAsStamp(stampBuf.data, 16, 16, 16);
  assert.equal(captured.length, 256);
  assert.equal(captured[0], '#e04f33');
  assert.equal(captured[1], null);
});

test('paint-stamps Phase 1: 8 categories, built-in stamps, 8 coloring pages, and 16x16 Stamp Maker symmetry', () => {
  assert.equal(Stamps.STAMP_CATEGORIES.length, 8);
  const catIds = new Set(Stamps.STAMP_CATEGORIES.map((c) => c.id));
  assert.ok(Stamps.BUILTIN_STAMPS.length >= 80, `expected >=80 stamps, got ${Stamps.BUILTIN_STAMPS.length}`);
  assert.equal(new Set(Stamps.BUILTIN_STAMPS.map((s) => s.id)).size, Stamps.BUILTIN_STAMPS.length);

  for (const stamp of Stamps.BUILTIN_STAMPS) {
    assert.ok(catIds.has(stamp.category), `unknown category ${stamp.category}`);
    const ctx = makeMockCtx();
    Stamps.renderStamp(ctx, stamp, 64, 64, { size: 48, rotationDeg: 15, color: '#e04f33' });
    assert.ok(ctx.ops > 0, `stamp ${stamp.id} drew nothing`);
  }

  assert.equal(Stamps.COLORING_PAGES.length, 8);
  assert.equal(new Set(Stamps.COLORING_PAGES.map((p) => p.id)).size, 8);
  for (const page of Stamps.COLORING_PAGES) {
    const ctx = makeMockCtx();
    page.draw(ctx, 1280, 800);
    assert.ok(ctx.ops > 0, `coloring page ${page.id} drew nothing`);
  }

  const grid = Stamps.createStampGrid(16);
  assert.equal(grid.hasInk(), false);
  const coords = grid.setPixel(2, 3, '#E04F33', { mirrorH: true, mirrorV: true });
  assert.equal(coords.length, 4);
  const pixels = grid.getPixels();
  assert.equal(pixels[3 * 16 + 2], '#e04f33');
  assert.equal(pixels[3 * 16 + 13], '#e04f33');
  assert.equal(pixels[12 * 16 + 2], '#e04f33');
  assert.equal(pixels[12 * 16 + 13], '#e04f33');
  assert.equal(grid.hasInk(), true);

  const customCtx = makeMockCtx();
  Stamps.renderStamp(customCtx, { kind: 'custom', gridSize: 16, pixels }, 32, 32, { size: 32 });
  assert.ok(customCtx.ops > 0);
  grid.clear();
  assert.equal(grid.hasInk(), false);
});

test('paint-fx Phase 1: 9 clear wipes match sound cues and respect reduced-motion sweep fallback', () => {
  assert.equal(Fx.CLEAR_WIPES.length, 9);
  assert.equal(new Set(Fx.CLEAR_WIPES.map((w) => w.id)).size, 9);
  for (const wipe of Fx.CLEAR_WIPES) {
    assert.ok(CUES[wipe.cue], `missing sound cue ${wipe.cue} for wipe ${wipe.id}`);
    assert.equal(Fx.resolveWipe(wipe.id, { reducedMotion: true }).id, 'sweep');
    assert.equal(Fx.resolveWipe(wipe.id, { reducedMotion: false }).id, wipe.id);
  }
  let completed = false;
  Fx.runClearWipe({
    wipeId: 'rocket',
    snapshotCanvas: {},
    liveCanvas: { width: 100, height: 100, getContext: () => makeMockCtx() },
    reducedMotion: true,
    onComplete: () => { completed = true; },
  });
  assert.equal(completed, true);
});

test('paint-state Phase 1: project validation and strict Private-tab RAM isolation', async () => {
  const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';
  const gridPixels = new Array(256).fill(null);
  gridPixels[0] = '#e04f33';
  const built = State.buildProjectPayload({
    title: 'Sunset Study',
    mode: 'pixel',
    coloringId: 'lighthouse',
    image: samplePng,
    customStamps: [{ id: 'st-1', name: 'Dot', pixels: gridPixels }],
  });
  const valid = State.validateProjectPayload(built);
  assert.equal(valid.ok, true);
  assert.equal(valid.project.mode, 'pixel');
  assert.equal(valid.project.coloringId, 'lighthouse');
  assert.equal(valid.project.customStamps.length, 1);

  assert.equal(State.validateProjectPayload({ ...built, version: 99 }).ok, false);
  assert.equal(State.validateProjectPayload({ ...built, mode: 'svg' }).ok, false);
  assert.equal(State.validateProjectPayload({ ...built, image: 'javascript:alert(1)' }).ok, false);
  assert.equal(State.validateProjectPayload({ ...built, image: 'data:image/svg+xml;base64,PHN2Zz4=' }).ok, false);

  // Private mode must NEVER open IndexedDB or touch disk.
  let idbOpened = false;
  const priv = State.createPaintState({
    isPrivate: true,
    indexedDBApi: { open: () => { idbOpened = true; } },
  });
  assert.equal(priv.isPersistent, false);
  const events = [];
  const unsub = priv.subscribe((kind) => events.push(kind));
  const saved = await priv.saveArtwork({ title: 'Secret', mode: 'smooth', dataUrl: samplePng });
  assert.equal((await priv.listArtworks()).length, 1);
  assert.equal(await priv.deleteArtwork(saved.id), true);
  assert.equal((await priv.listArtworks()).length, 0);

  const st = await priv.saveCustomStamp({ name: 'Mark', pixels: gridPixels });
  assert.equal((await priv.listCustomStamps()).length, 1);
  assert.equal(await priv.deleteCustomStamp(st.id), true);

  await priv.saveDraft('smooth', { dataUrl: samplePng });
  assert.equal((await priv.loadDraft('smooth')).dataUrl, samplePng);
  const song = await priv.saveSong({ title: 'Private Melody', timeSig: '3/4', bpm: 112, notes: [{ step: 0, slot: 4, voice: 'marimba', accidental: 0 }] });
  assert.equal((await priv.listSongs()).length, 1);
  assert.equal(await priv.deleteSong(song.id), true);
  const rec = await priv.saveSwatScore(2450, 3);
  assert.equal(rec.bestScore, 2450);
  assert.equal((await priv.getSwatRecord()).bestWave, 3);
  unsub();
  assert.equal(idbOpened, false);
  assert.deepEqual(events, ['artworks', 'artworks', 'stamps', 'stamps', 'songs', 'songs', 'swat']);
});

test('paint-music Phase 2: 15 voices, staff undo/polyphony, 3/4 & chromatic pitches, Web Audio synth, and 16-bit WAV export', async () => {
  assert.equal(Music.INSTRUMENTS.length, 15);
  assert.equal(new Set(Music.INSTRUMENTS.map((i) => i.id)).size, 15);
  assert.equal(Music.STAFF_PITCHES.length, 13);
  assert.equal(Music.DEMO_SONGS.length, 3);

  // Chromatic sharp/flat shift moves frequency by exactly 1 semitone.
  const c5 = Music.noteFrequency(4, 0);
  const c5Sharp = Music.noteFrequency(4, 1);
  const c5Flat = Music.noteFrequency(4, -1);
  assert.ok(Math.abs(c5Sharp / c5 - Math.pow(2, 1 / 12)) < 1e-6);
  assert.ok(Math.abs(c5 / c5Flat - Math.pow(2, 1 / 12)) < 1e-6);

  // Every voice draws its illustrated token AND synthesizes cleanly on a mock AudioContext.
  const mockAudioCtx = {
    sampleRate: 44100,
    destination: {},
    createOscillator: () => ({ type: 'sine', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} }),
    createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }),
    createBiquadFilter: () => ({ type: 'lowpass', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, Q: { setValueAtTime() {} }, connect() {} }),
    createBuffer: (_ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => ({ buffer: null, connect() {}, start() {}, stop() {} }),
  };
  for (const inst of Music.INSTRUMENTS) {
    const drawCtx = makeMockCtx();
    inst.drawIcon(drawCtx);
    assert.ok(drawCtx.ops > 0, `voice ${inst.id} drew nothing`);
    assert.equal(Music.synthesizeVoice(mockAudioCtx, mockAudioCtx.destination, inst.id, 440, 0.1, 0.25, 0.2), true, inst.id);
  }
  // Drums cover low kick, mid snare, and high hi-hat pitch bands.
  for (const freq of [240, 440, 740]) {
    assert.equal(Music.synthesizeVoice(mockAudioCtx, mockAudioCtx.destination, 'drums', freq, 0, 0.2, 0.2), true);
  }

  // Staff controller: 8-voice polyphony cap, toggle-remove, undo/redo, clear, 3/4 switch.
  const ctrl = Music.createStaffController({ title: 'Test', timeSig: '4/4', bpm: 120, measures: 4, notes: [] });
  for (let i = 0; i < 8; i += 1) {
    assert.equal(ctrl.placeNote({ step: 0, slot: i, voice: 'marimba' }).ok, true);
  }
  assert.deepEqual(ctrl.placeNote({ step: 0, slot: 8, voice: 'marimba' }), { ok: false, reason: 'polyphony' });
  // Tapping an existing identical note removes it.
  assert.deepEqual(ctrl.placeNote({ step: 0, slot: 0, voice: 'marimba' }), { ok: true, action: 'removed' });
  assert.equal(ctrl.notesAtStep(0).length, 7);
  assert.equal(ctrl.clearStaff(), true);
  assert.equal(ctrl.getSong().notes.length, 0);
  assert.equal(ctrl.undo(), true);
  assert.equal(ctrl.notesAtStep(0).length, 7);
  assert.equal(ctrl.setTimeSig('3/4'), true);
  assert.equal(ctrl.totalSteps(), 12);

  // Offline 16-bit PCM WAV export produces valid RIFF/WAVE headers and non-silent audio.
  const wav = await Music.renderSongToWav(Music.DEMO_SONGS[0], { sampleRate: 8000 });
  const ascii = (start, len) => String.fromCharCode(...wav.bytes.slice(start, start + len));
  assert.equal(ascii(0, 4), 'RIFF');
  assert.equal(ascii(8, 4), 'WAVE');
  assert.equal(ascii(12, 4), 'fmt ');
  assert.equal(ascii(36, 4), 'data');
  const view = new DataView(wav.bytes.buffer);
  assert.equal(view.getUint32(24, true), 8000);
  assert.equal(view.getUint16(34, true), 16);
  const dataLen = view.getUint32(40, true);
  assert.equal(wav.bytes.length, 44 + dataLen);
  let maxAbs = 0;
  for (let i = 44; i < wav.bytes.length; i += 2) {
    maxAbs = Math.max(maxAbs, Math.abs(view.getInt16(i, true)));
  }
  assert.ok(maxAbs > 1000, `expected audible PCM waveform, got peak ${maxAbs}`);
});

test('paint-anim Phase 2: motion-path sampling, compaction, and pure-JS GIF89a LZW encoder', () => {
  assert.deepEqual([...Anim.FRAME_COUNTS], [4, 6, 9, 12]);
  assert.equal(Anim.GIF_PALETTE.length, 256 * 3);

  const rawPath = [
    { x: 0.1, y: 0.2, t: 1000 },
    { x: 0.5, y: 0.8, t: 1500 },
    { x: 0.9, y: 0.2, t: 2000 },
  ];
  const path = Anim.simplifyMotionPath(rawPath);
  assert.equal(path[0].t, 0);
  assert.equal(path[2].t, 1000);
  const mid = Anim.sampleMotionPath(path, 250);
  assert.ok(Math.abs(mid.x - 0.3) < 1e-6);
  assert.ok(Math.abs(mid.y - 0.5) < 1e-6);
  const looped = Anim.sampleMotionPath(path, 1250);
  assert.ok(Math.abs(looped.x - 0.3) < 1e-6);

  // Encode a 3-frame 16x16 animated GIF89a and verify binary structure.
  const makeFrame = (r, g, b) => {
    const rgba = new Uint8ClampedArray(16 * 16 * 4);
    for (let i = 0; i < 16 * 16; i += 1) {
      rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = 255;
    }
    return rgba;
  };
  const gif = Anim.encodeAnimatedGif({
    width: 16,
    height: 16,
    frames: [makeFrame(224, 79, 51), makeFrame(223, 155, 48), makeFrame(47, 129, 135)],
    delayCs: 12,
  });
  assert.equal(String.fromCharCode(...gif.slice(0, 6)), 'GIF89a');
  assert.equal(gif[6] | (gif[7] << 8), 16);
  assert.equal(gif[8] | (gif[9] << 8), 16);
  assert.equal(gif[gif.length - 1], 0x3b);
  assert.ok(Buffer.from(gif).includes(Buffer.from('NETSCAPE2.0')), 'missing infinite loop extension');
  // 3 Graphic Control Extensions (0x21 0xF9 0x04)
  let gceCount = 0;
  for (let i = 0; i < gif.length - 2; i += 1) {
    if (gif[i] === 0x21 && gif[i + 1] === 0xf9 && gif[i + 2] === 0x04) gceCount += 1;
  }
  assert.equal(gceCount, 3);
});

test('paint-swat Phase 3: 10 interactive title toys, multi-touch swatting, combos, Queen boss defeat, and game over', () => {
  assert.equal(Swat.TITLE_TOYS.length, 11);
  assert.equal(Swat.TITLE_TOYS.map((t) => t.letter).join(''), 'BLANCCANVAS');
  for (const toy of Swat.TITLE_TOYS) {
    assert.ok(CUES[toy.cue], `missing sound cue ${toy.cue} for title letter ${toy.letter}`);
  }
  assert.equal(Swat.WAVES.length, 3);

  let seed = 42;
  const rng = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const eng = Swat.createSwatEngine({ width: 960, height: 560, rng });
  eng.startGame();
  assert.equal(eng.getState().status, 'playing');
  assert.equal(eng.getState().wave, 1);

  // Two simultaneous multi-touch swats hit two separate bugs on the same frame and build combo.
  const b1 = eng.spawnEntity('gnat', { x: 200, y: 200, vx: 0, vy: 0 });
  const b2 = eng.spawnEntity('moth', { x: 700, y: 300, vx: 0, vy: 0 });
  const hit1 = eng.swatAt(b1.x + 15, b1.y, { pointerType: 'touch' });
  const hit2 = eng.swatAt(b2.x - 15, b2.y, { pointerType: 'touch' });
  assert.equal(hit1.hit, true);
  assert.equal(hit2.hit, true);
  assert.equal(eng.getState().combo, 2);
  assert.equal(eng.getState().score, 100 * 1 + 150 * 2);

  // Wave 3 Queen Ink-Beetle boss takes 12 hits (respecting invulnerability flash) -> victory!
  eng.startWave(3);
  assert.equal(eng.getState().bossSpawned, true);
  const boss = eng.getState().entities.find((e) => e.kind === 'boss');
  assert.equal(boss.hp, 12);
  for (let i = 0; i < 12; i += 1) {
    const cur = eng.getState().entities.find((e) => e.kind === 'boss');
    const res = eng.swatAt(cur.x, cur.y, { pointerType: 'touch' });
    assert.equal(res.hit, true);
    // Advance clock past boss invulnerability flash (260ms)
    for (let k = 0; k < 6; k += 1) eng.step(50);
  }
  assert.equal(eng.getState().status, 'victory');

  // Encore wave advances to Wave 4 with faster speed & bonus life cap.
  eng.continueEncore();
  assert.equal(eng.getState().status, 'playing');
  assert.equal(eng.getState().wave, 4);

  // Unswatted spores drain lives to game over cleanly.
  eng.startGame();
  for (let i = 0; i < Swat.MAX_LIVES; i += 1) {
    eng.spawnEntity('spore', { x: 480, y: 280, vx: 0, vy: 0 });
    for (let k = 0; k < 70; k += 1) eng.step(50);
  }
  assert.equal(eng.getState().lives, 0);
  assert.equal(eng.getState().status, 'gameover');
});

// --- Review fixes (bnfy/blanc#1939) -----------------------------------------
const HOST = fs.readFileSync(path.join(ROOT, 'blanc/island/host.js'), 'utf8');

function braceBlock(source, start) {
  assert.ok(start >= 0, 'block start found');
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error('unbalanced block');
}

test('every native request the Island host sends is one the browser handles', () => {
  const native = fs.readFileSync(path.join(ROOT, 'blanc/browser/ui/blanc_prototype_ui.cc'), 'utf8');
  const codec = fs.readFileSync(path.join(ROOT, 'blanc/island/browser-api-codec.js'), 'utf8');
  const requests = new Set([...HOST.matchAll(/\brequest\('([A-Za-z0-9]+)'/g)].map((m) => m[1]));
  const typed = new Set([...HOST.matchAll(/\btyped\('([A-Za-z0-9]+)'/g)].map((m) => m[1]));
  assert.ok(requests.has('switchTab') && typed.has('navigate'));
  assert.deepEqual([...requests].filter((name) => !native.includes(`"${name}"`)), []);
  assert.deepEqual([...typed].filter((name) => !codec.includes(`"${name}"`) && !codec.includes(`'${name}'`)), []);
});

function paintHost(snapshot) {
  const helpers = ['const PAINT_PAGE', 'function paintPageUrl', 'function tabById']
    .map((head) => HOST.split('\n').find((line) => line.trim().startsWith(head)));
  assert.ok(helpers.every(Boolean), 'Paint helpers are in host.js');
  const open = braceBlock(HOST, HOST.indexOf("if (name === 'paint') {"));
  const typedStart = HOST.indexOf('if (/^blanc:\\/\\/canvas');
  const navigate = braceBlock(HOST, typedStart);
  const calls = [];
  const context = {
    snapshot,
    calls,
    // JSON copies: arrays made inside the vm realm fail deepStrictEqual.
    request: async (method, args) => { calls.push(JSON.parse(JSON.stringify([method, args]))); },
    typed: async (method, args) => { calls.push(JSON.parse(JSON.stringify([method, args]))); return { status: 'ok' }; },
    refresh: async () => {},
    nativeId: (id) => Number(id),
  };
  vm.runInNewContext(`${helpers.join('\n')}
    globalThis.openPaint = async (name) => { ${open} };
    globalThis.typePaint = async (id, value) => { ${navigate} return null; };`, context);
  return context;
}

test('/canvas opens Blanc Canvas in the active tab’s profile, or switches to its open tab', async () => {
  const fresh = paintHost({ activeTabId: 7, tabs: [{ id: 7, private: true, url: 'https://example.com/' }] });
  await fresh.openPaint('paint');
  assert.deepEqual(fresh.calls, [['createTab', ['chrome://blanc-prototype/pages/paint.html?private=1', true]]]);

  const open = paintHost({ activeTabId: 3, tabs: [
    { id: 3, private: false, url: 'https://example.com/' },
    { id: 9, private: true, url: 'chrome://blanc-prototype/pages/paint.html?private=1' },
    { id: 11, private: false, url: 'chrome://blanc-prototype/pages/paint.html' },
  ] });
  await open.openPaint('paint');
  assert.deepEqual(open.calls, [['switchTab', [11]]]);
});

test('a typed blanc://canvas/ takes its private flag from the tab, never the address', async () => {
  const host = paintHost({ activeTabId: 1, tabs: [{ id: 1, private: false }, { id: 2, private: true }] });
  await host.typePaint('1', 'blanc://canvas/?private=1');
  await host.typePaint('2', 'BLANC://canvas');
  assert.deepEqual(host.calls, [
    ['navigate', ['1', 'chrome://blanc-prototype/pages/paint.html']],
    ['navigate', ['2', 'chrome://blanc-prototype/pages/paint.html?private=1']],
  ]);
});

// A small IndexedDB: writes commit (or abort) after the current task.
function fakeIndexedDB({ abortWrites = false } = {}) {
  const stores = new Map();
  const keyPaths = new Map();
  const later = (fn) => setTimeout(fn, 0);
  const db = {
    objectStoreNames: { contains: (name) => stores.has(name) },
    createObjectStore(name, { keyPath }) { stores.set(name, new Map()); keyPaths.set(name, keyPath); },
    transaction(name, mode) {
      const data = stores.get(name);
      const pending = [];
      const tx = { error: null };
      const request = (read) => { const req = {}; later(() => { req.result = read(); req.onsuccess?.(); }); return req; };
      tx.objectStore = () => ({
        put(record) { pending.push(() => data.set(record[keyPaths.get(name)], structuredClone(record))); return {}; },
        delete(key) { pending.push(() => data.delete(key)); return {}; },
        getAll: () => request(() => [...data.values()].map((r) => structuredClone(r))),
        get: (key) => request(() => (data.has(key) ? structuredClone(data.get(key)) : undefined)),
      });
      later(() => {
        if (mode === 'readwrite' && abortWrites) {
          tx.error = new Error('QuotaExceededError');
          tx.onabort?.();
          return;
        }
        for (const op of pending) op();
        tx.oncomplete?.();
      });
      return tx;
    },
  };
  return {
    stores,
    open() { const req = {}; later(() => { req.result = db; req.onupgradeneeded?.(); req.onsuccess?.(); }); return req; },
  };
}
const quietChannel = class { postMessage() {} };

test('the saved studio keeps at most 64 stamps and 32 songs, as in a private tab', async () => {
  const idb = fakeIndexedDB();
  const store = State.createPaintState({ indexedDBApi: idb, BroadcastChannelClass: quietChannel });
  const pixels = Array.from({ length: 256 }, (_, i) => (i % 2 ? '#112233' : null));
  for (let i = 0; i < 70; i += 1) await store.saveCustomStamp({ name: `Stamp ${i}`, pixels });
  for (let i = 0; i < 40; i += 1) await store.saveSong({ title: `Tune ${i}`, notes: [] });
  assert.equal(idb.stores.get('stamps').size, 64);
  assert.equal(idb.stores.get('songs').size, 32);
});

test('a save the open database refuses fails, and nothing claims it was saved', async () => {
  const idb = fakeIndexedDB({ abortWrites: true });
  const store = State.createPaintState({ indexedDBApi: idb, BroadcastChannelClass: quietChannel });
  const pixels = Array.from({ length: 256 }, () => '#abcdef');
  const attempts = [
    store.saveArtwork({ title: 'Big', mode: 'smooth', dataUrl: 'data:image/png;base64,AAAA' }),
    store.saveCustomStamp({ name: 'Dot', pixels }),
    store.saveSong({ title: 'Tune', notes: [] }),
    store.saveDraft('smooth', { dataUrl: 'data:image/png;base64,AAAA' }),
    store.deleteArtwork('x'),
  ];
  const outcomes = await Promise.race([
    Promise.allSettled(attempts),
    new Promise((resolve) => setTimeout(() => resolve('hung'), 1000)),
  ]);
  assert.notEqual(outcomes, 'hung');
  for (const outcome of outcomes) {
    assert.equal(outcome.status, 'rejected');
    assert.ok(outcome.reason instanceof State.PaintSaveError);
  }
  // Nothing was kept anywhere that a list would later show.
  assert.deepEqual(await store.listArtworks(), []);
  assert.deepEqual(await store.listCustomStamps(), []);
});

test('without a database at all, Paint keeps its work in memory and lists it', async () => {
  const store = State.createPaintState({ indexedDBApi: { open() { throw new Error('blocked'); } }, BroadcastChannelClass: quietChannel });
  const saved = await store.saveArtwork({ title: 'Kept', mode: 'smooth', dataUrl: 'data:image/png;base64,AAAA' });
  assert.deepEqual((await store.listArtworks()).map((a) => a.id), [saved.id]);
});

test('drafts keep their own mode, and imported stamps never reuse the file’s ids', async () => {
  const idb = fakeIndexedDB();
  const store = State.createPaintState({ indexedDBApi: idb, BroadcastChannelClass: quietChannel });
  await store.saveDraft('pixel', { mode: 'smooth', dataUrl: 'data:image/png;base64,AAAA' });
  assert.equal((await store.loadDraft('pixel')).mode, 'pixel');

  const pixels = Array.from({ length: 256 }, () => '#abcdef');
  const mine = await store.saveCustomStamp({ id: 'mine', name: 'Mine', pixels });
  const check = State.validateProjectPayload({
    format: 'blanc-canvas', version: State.PROJECT_VERSION, mode: 'smooth',
    image: 'data:image/png;base64,AAAA', customStamps: [{ id: mine.id, name: 'Theirs', pixels }],
  });
  assert.equal(check.ok, true);
  assert.equal(check.project.customStamps[0].id, undefined);
  await store.saveCustomStamp(check.project.customStamps[0]);
  const names = (await store.listCustomStamps()).map((s) => s.name).sort();
  assert.deepEqual(names, ['Mine', 'Theirs']);
});

test('Paint restores the newer of its two drafts, writes a pending draft on leaving, and leaves Space to focused controls', () => {
  const page = fs.readFileSync(path.join(PAGES, 'paint.js'), 'utf8');
  const canvasSource = fs.readFileSync(path.join(PAGES, 'paint-canvas.js'), 'utf8');
  assert.match(page, /store\.loadDraft\('smooth'\), store\.loadDraft\('pixel'\)/);
  assert.match(page, /\.sort\(\(a, b\) => \(a\.updatedAt \|\| 0\) - \(b\.updatedAt \|\| 0\)\)/);
  assert.match(page, /shouldApply: \(\) => !pictureChanged/);
  assert.match(canvasSource, /if \(shouldApply && !shouldApply\(\)\) return false;/);
  assert.match(page, /window\.addEventListener\('pagehide', flushAutosave\)/);
  assert.match(page, /document\.visibilityState === 'hidden'\) flushAutosave\(\)/);
  assert.equal((page.match(/recordUndo: true \}\);\n\s+scheduleAutosave\(\);/g) || []).length, 2, 'both Gallery opens autosave');
  assert.match(page, /if \(!opened\) \{\n\s+announce\(t\('paint\.status\.openFailed'\)\);\n\s+return;\n\s+\}\n\s+scheduleAutosave\(\);/,
    'an imported project autosaves only once its picture opened');
  assert.match(page, /event\.code === 'Space' && event\.target instanceof Element &&\n\s+event\.target\.closest\(FOCUSED_CONTROL\)\) return;/);
});

// --- Codex review fixes (bnfy/blanc#1939) -----------------------------------
const read = (name) => fs.readFileSync(path.join(PAGES, name), 'utf8');

test('a live smooth stroke draws each segment exactly as midpointSegments does', () => {
  const points = Array.from({ length: 9 }, (_, i) => ({ x: i * 7.5, y: Math.sin(i) * 20, pressure: 0.2 + i * 0.07 }));
  for (let n = 2; n <= points.length; n += 1) {
    const slice = points.slice(0, n);
    const whole = T.midpointSegments(slice);
    whole.forEach((seg, i) => assert.deepEqual(T.midpointSegmentAt(slice, i), seg, `segment ${i} of ${n}`));
  }
  const canvasSource = read('paint-canvas.js');
  assert.match(canvasSource, /for \(let i = strokeCtx\.drawnSegments; i < finished; i \+= 1\)/, 'finished segments are drawn once');
  assert.ok(!/T\.midpointSegments\(points\)/.test(canvasSource), 'no full redraw of the stroke on each move');
});

test('every built-in Paint name has words in every language', () => {
  const own = JSON.parse(fs.readFileSync(path.join(ROOT, 'blanc/fork-strings.json'), 'utf8'));
  const languages = ['en', 'de', 'es', 'fr', 'it', 'pt-BR'];
  const groups = {
    category: Stamps.STAMP_CATEGORIES,
    stamp: Stamps.BUILTIN_STAMPS,
    coloring: Stamps.COLORING_PAGES,
    pattern: T.PATTERNS,
    instrument: Music.INSTRUMENTS,
  };
  for (const [group, items] of Object.entries(groups)) {
    for (const item of items) {
      const entry = own[`paint.catalog.${group}.${item.id}`];
      assert.ok(entry, `paint.catalog.${group}.${item.id}`);
      assert.equal(entry.en, item.name || item.label, `${group} ${item.id} English matches the catalog`);
      for (const lang of languages) assert.ok(entry[lang]?.trim(), `${group} ${item.id} ${lang}`);
    }
  }
  const page = read('paint.js');
  for (const group of Object.keys(groups)) assert.match(page, new RegExp(`catalogName\\('${group}'`), group);
  for (const key of ['paint.status.saveFailed', 'paint.status.openFailed', 'paint.status.projectOpened']) {
    for (const lang of languages) assert.ok(own[key]?.[lang]?.trim(), `${key} ${lang}`);
  }
});

test('canvas loads decode first, land in their own mode, and undo their coloring page', () => {
  const src = read('paint-canvas.js');
  const load = src.slice(src.indexOf('async function loadDataUrl'), src.indexOf('const router = createPointerRouter'));
  assert.ok(load.indexOf('await decodePng(dataUrl)') < load.indexOf('setMode(target'), 'no mode change before the image decodes');
  assert.match(load, /if \(!img \|\| generation !== loadGeneration\) return false;/);
  assert.match(load, /coloringBefore,\n\s+coloringAfter: coloringId \|\| null,/);
  assert.match(src, /if \('coloringBefore' in entry\) applyColoring\(entry\.coloringBefore\);/);
  assert.match(src, /if \('coloringAfter' in entry\) applyColoring\(entry\.coloringAfter\);/);
});

test('a touch bucket fill waits for the tap to finish, and pointer positions skip the borders', () => {
  const src = read('paint-canvas.js');
  assert.match(src, /if \(active\.pointerType === 'touch'\) \{\n\s+strokeCtx = \{ tool: 'bucket-pending'/);
  assert.match(src, /if \(strokeCtx\.tool === 'bucket-pending'\) \{[\s\S]{0,120}executeBucketFill\(pt, state\);/);
  assert.equal(src.split('stage.getBoundingClientRect()').length - 1, 1, 'every measurement goes through stageBox()');
  assert.match(src, /left: r\.left \+ stage\.clientLeft,/);
  const css = read('paint.css');
  const frame = css.slice(css.indexOf('.pt-canvas-frame {'), css.indexOf('}', css.indexOf('.pt-canvas-frame {')));
  assert.ok(!/(^|;)\s*border:/m.test(frame), 'the frame has no layout border');
  assert.match(frame, /outline: 1px solid var\(--pt-border\)/);
});

test('autosave snapshots without ending a selection', () => {
  const src = read('paint-canvas.js');
  const snap = src.slice(src.indexOf('function snapshotDataUrl'), src.indexOf('function exportThumbDataUrl'));
  assert.ok(snap.length > 0 && !snap.includes('commitSelection'), 'snapshot never commits');
  assert.match(read('paint.js'), /store\.saveDraft\(canvas\.getMode\(\), \{\n\s+dataUrl: canvas\.snapshotDataUrl\(\),/);
});

test('Theater exports are clean and as long as the preview; frame counts and music sync keep work', () => {
  const src = read('paint-anim.js');
  assert.match(src, /if \(!clean && motionPath\.length > 1/);
  assert.equal((src.match(/renderTheater\((?:t|el), null, \{ clean: true \}\)/g) || []).length, 2, 'GIF and WebM render clean');
  assert.match(src, /delayCs: Math\.max\(2, Math\.round\(totalMs \/ 10 \/ count\)\)/);
  // 5 s at the 48-frame cap: each frame holds 10.4 cs, not 100/12.
  assert.equal(Math.max(2, Math.round(5000 / 10 / 48)), 10);
  assert.match(src, /const all = frames\.concat\(spareFrames\);/);
  assert.match(src, /getMusicWorkspace\(\)\?\.stop\?\.\(\{ keepScroll: true \}\);\n\s+\}\n\s+\},/, 'turning sync off stops the music');
  assert.match(read('paint.js'), /stamp: state\.activeStamp,/);
});

test('a live tempo change keeps the next beat on time', () => {
  const src = read('paint-music.js');
  const rebase = src.slice(src.indexOf('function rebaseTempo'), src.indexOf('function schedulerTick'));
  const run = new Function(`${rebase}; let playStartAudioTime = 10, nextStepIndex = 8, anchoredStepSec = 0.5;
    rebaseTempo(0.5); const due = playStartAudioTime + nextStepIndex * anchoredStepSec;
    rebaseTempo(0.25); return { due, after: playStartAudioTime + nextStepIndex * 0.25, stepSec: anchoredStepSec };`
    .replace('function rebaseTempo', 'function rebaseTempo'));
  const { due, after, stepSec } = run();
  assert.equal(after, due);
  assert.equal(stepSec, 0.25);
  assert.match(src, /rebaseTempo\(stepSec\);\n\s+const elapsed/);
  assert.match(src, /const isDark = effectiveDark\(\);/);
  assert.match(src, /matchMedia\('\(prefers-color-scheme: dark\)'\)/);
});

test('Swat, keyboard and drawer fixes', () => {
  const page = read('paint.js');
  assert.match(page, /\} else if \(activeStudio === 'paint'\) \{\n\s+if \(event\.shiftKey\) performRedo\(\);\n\s+else performUndo\(\);\n\s+\}/);
  assert.match(page, /if \(stampPopover\.hidden && togglePopover\(stampPopover\)\) showStampTab\('stamps'\);/);
  const html = fs.readFileSync(path.join(PAGES, 'paint.html'), 'utf8');
  assert.match(html, /<button id="ptOpenProject" class="pt-chip-btn" type="button" data-i18n="paint\.gallery\.openProject">/);
  assert.ok(!/<label[^>]*>\s*<span data-i18n="paint\.gallery\.openProject"/.test(html));
  assert.match(page, /getElementById\('ptOpenProject'\)\.addEventListener\('click', \(\) => importProjectInput\.click\(\)\)/);
});
