// Blanc Canvas setup: the page must finish wiring itself, and every image a
// Blanc page's stylesheet names must be a file the fork serves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import TabSections from '../blanc/island/tab-sections.js';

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
      // A fragment selects a view inside an SVG. Only the file is served.
      const file = path.posix.normalize(path.posix.join('pages', ref.split('#')[0]));
      if (!fs.existsSync(path.join(ROOT, 'blanc/island', file)) || !served.has(file)) missing.push(`${name} → ${ref}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('Canvas takes the visual theme instead of a palette of its own', () => {
  // Blanc 2.0 rebrand: Canvas's dark toolbar was a fixed cool gray beside
  // Champagne Dark's warm surfaces (owner, December 14, 2026).
  const css = fs.readFileSync(path.join(PAGES, 'paint.css'), 'utf8');
  const body = css.slice(css.indexOf('.paint-body {'), css.indexOf('}', css.indexOf('.paint-body {')));
  const palette = [...body.matchAll(/--pt-(bg|surface|surface-soft|border|text|text-dim|accent|on-accent|accent-soft):\s*([^;]+);/g)];
  assert.equal(palette.length, 9);
  for (const [, name, value] of palette) {
    assert.doesNotMatch(value, /#[0-9a-f]{3,8}\b|light-dark\(|rgb\(/i, `--pt-${name} names a color of its own`);
    assert.match(value, /var\(--(canvas|surface|muted-surface|separator|ink|secondary)\)/, `--pt-${name} follows the theme`);
  }
});

test('Canvas shows its public address in the Island only for the internal editor', () => {
  const url = 'chrome://blanc-prototype/pages/paint.html';
  assert.equal(TabSections.locationLabel(url), 'blanc://canvas');
  assert.equal(TabSections.locationLabel(url + '?private=1#paper', {stripWww: true}), 'blanc://canvas');
  assert.equal(TabSections.locationLabel(url + '.other'), 'blanc-prototype');
  assert.equal(TabSections.locationLabel('https://blanc-prototype/pages/paint.html'), 'blanc-prototype');
});
