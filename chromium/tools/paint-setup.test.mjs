// Blanc Canvas setup: the page must finish wiring itself, and every image a
// Blanc page's stylesheet names must be a file the fork serves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = path.join(ROOT, 'blanc/island/pages');
const paint = fs.readFileSync(path.join(PAGES, 'paint.js'), 'utf8');
const paintCanvas = fs.readFileSync(path.join(PAGES, 'paint-canvas.js'), 'utf8');

test('creating the drawing surface reports history before it returns', () => {
  // setMode() at the end of createPaintCanvas emits history synchronously, so
  // the page's onHistoryChanged runs before its own `canvas` is assigned.
  const create = paintCanvas.slice(paintCanvas.indexOf('function createPaintCanvas'));
  assert.match(create, /setMode\('smooth', \{ fit: true \}\);\s*\n\s*return \{/);
});

test('the page never reads canvas before createPaintCanvas returns', () => {
  // A `const canvas = createPaintCanvas(...)` whose callbacks read `canvas`
  // throws "Cannot access 'canvas' before initialization", which stops the
  // rest of setup: no palette, patterns, buttons, Gallery or Export.
  assert.doesNotMatch(paint, /const canvas = CanvasMod\.createPaintCanvas\(/);
  assert.match(paint, /let canvas = null;[^]*?canvas = CanvasMod\.createPaintCanvas\(/);
  const start = paint.indexOf('canvas = CanvasMod.createPaintCanvas(');
  const options = paint.slice(start, paint.indexOf('\n  });', start));
  for (const use of options.matchAll(/\bcanvas(\??)\.(\w+)/g)) {
    assert.equal(use[1], '?', `setup callback reads canvas.${use[2]} before it exists`);
  }
});

test('every image a Blanc page stylesheet names is a served file', () => {
  const served = new Set(fs.readFileSync(path.join(ROOT, 'blanc/island_resources/served.txt'), 'utf8')
    .split('\n').map(line => line.trim()).filter(Boolean));
  const missing = [];
  for (const name of fs.readdirSync(PAGES).filter(file => file.endsWith('.css'))) {
    const css = fs.readFileSync(path.join(PAGES, name), 'utf8').replace(/\/\*[^]*?\*\//g, '');
    for (const [, ref] of css.matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/g)) {
      if (/^(data:|https?:|chrome:|#|var\()/.test(ref)) continue;
      const file = path.posix.normalize(path.posix.join('pages', ref));
      if (!fs.existsSync(path.join(ROOT, 'blanc/island', file)) || !served.has(file)) missing.push(`${name} → ${ref}`);
    }
  }
  assert.deepEqual(missing, []);
});
