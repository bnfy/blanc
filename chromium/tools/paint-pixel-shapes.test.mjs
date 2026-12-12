// Blanc Canvas, Pixel Crisp: shapes are whole pixels, like the brush. The
// canvas's own strokes anti-alias, which on the pixel grid left half-tinted
// fringe pixels along every line, rectangle and ellipse (owner, 2026-12-12).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = path.join(ROOT, 'blanc/island/pages');
const T = require(path.join(PAGES, 'paint-tools.js'));

const pixels = rects => {
  const set = new Set();
  for (const [x, y, w, h] of rects) {
    for (const n of [x, y, w, h]) assert.ok(Number.isInteger(n), `whole pixels only: ${[x, y, w, h]}`);
    assert.ok(w >= 1 && h >= 1);
    for (let j = y; j < y + h; j += 1) for (let i = x; i < x + w; i += 1) set.add(`${i},${j}`);
  }
  return set;
};
const connected = set => {
  const [first] = set;
  const seen = new Set([first]);
  const queue = [first];
  while (queue.length) {
    const [x, y] = queue.pop().split(',').map(Number);
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
      const key = `${x + dx},${y + dy}`;
      if (set.has(key) && !seen.has(key)) { seen.add(key); queue.push(key); }
    }
  }
  return seen.size === set.size;
};

test('a Pixel Crisp line is one connected run of whole pixels', () => {
  const { outline, fill } = T.pixelShape('line', 1.4, 2.2, 14.6, 7.8, 1);
  assert.deepEqual(fill, []);
  const set = pixels(outline);
  assert.ok(set.has('1,2') && set.has('15,8'));
  assert.equal(set.size, 15);
  assert.ok(connected(set));
});

test('a thick Pixel Crisp line keeps its width', () => {
  const set = pixels(T.pixelShape('line', 0, 0, 10, 0, 3).outline);
  for (let x = 0; x <= 10; x += 1) {
    assert.deepEqual([-2, -1, 0, 1, 2].filter(y => set.has(`${x},${y}`)), [-1, 0, 1], `column ${x}`);
  }
});

test('a Pixel Crisp rectangle is an exact frame of the line width', () => {
  const { outline, fill } = T.pixelShape('rect', 12, 9, 2, 3, 2);
  const set = pixels(outline);
  for (let y = 3; y <= 9; y += 1) for (let x = 2; x <= 12; x += 1) {
    const edge = x <= 3 || x >= 11 || y <= 4 || y >= 8;
    assert.equal(set.has(`${x},${y}`), edge, `${x},${y}`);
  }
  assert.equal(pixels(fill).size, 11 * 7);
});

test('a Pixel Crisp ellipse is a closed, symmetric ring inside its box', () => {
  const { outline, fill } = T.pixelShape('ellipse', 0, 0, 20, 12, 1);
  const ring = pixels(outline);
  const area = pixels(fill);
  assert.ok(connected(ring));
  for (const key of ring) {
    const [x, y] = key.split(',').map(Number);
    assert.ok(x >= 0 && x <= 20 && y >= 0 && y <= 12, key);
    assert.ok(ring.has(`${20 - x},${y}`) && ring.has(`${x},${12 - y}`), `mirror of ${key}`);
    assert.ok(area.has(key));
  }
  assert.ok(area.has('10,6') && !ring.has('10,6'));
  // A thin ring: no pixel with all four neighbours inside the shape.
  for (const key of ring) {
    const [x, y] = key.split(',').map(Number);
    const inside = [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => area.has(`${x + dx},${y + dy}`));
    assert.ok(!inside, `interior pixel ${key} drawn as outline`);
  }
});

test('a tiny Pixel Crisp ellipse still draws', () => {
  assert.ok(pixels(T.pixelShape('ellipse', 3, 3, 4, 3, 1).outline).size > 0);
});

test('the Shape tool draws whole pixels in Pixel Crisp and smooth paths otherwise', () => {
  const source = fs.readFileSync(path.join(PAGES, 'paint-canvas.js'), 'utf8');
  const body = source.slice(source.indexOf('function renderLiveShape'), source.indexOf('strokeCtx.dirty = {', source.indexOf('function renderLiveShape')));
  assert.match(body, /if \(cfg\.pixelated\) \{[^]*T\.pixelShape\(shapeKind/);
  assert.match(body, /liveCtx\.ellipse\(/);
});
