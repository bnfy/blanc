// Hairline Icons in the fork (tools/hairline.mjs): the vendored set is
// exactly what the map uses, and the swap replaces mapped drawings in HTML
// and script strings, marks them with their grid, and leaves anything else
// for its caller to refuse.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {check, drawing, loadIcons, loadMap, mapIconNames, normalize, swapIcons, weightCss} from './hairline.mjs';

test('the vendored icons are exactly the ones the map uses', () => {
  assert.ok(check() > 0);
  assert.deepEqual(Object.keys(loadIcons().icons).sort(), mapIconNames());
});

test('Hairline is credited beside its icons', () => {
  const license = fs.readFileSync(new URL('../blanc/hairline/LICENSE', import.meta.url), 'utf8');
  assert.match(license, /^MIT License\n\nCopyright \(c\) 2026 Hairline UI\n/);
  assert.match(loadIcons().about, /MIT, Copyright \(c\) 2026 Hairline UI/);
});

test('the weight is Blancmail\'s Mac and iPhone one', () => {
  assert.deepEqual(loadMap().weight, {16: 1, 20: 1.25});
  const css = weightCss();
  assert.match(css, /svg\[data-hl="16"\], svg\[data-hl="16"\] \* \{ stroke-width: 1 !important; \}/);
  assert.match(css, /svg\[data-hl="20"\], svg\[data-hl="20"\] \* \{ stroke-width: 1\.25 !important; \}/);
});

test('a mapped drawing is swapped in HTML, keeping its other attributes', () => {
  const html = '<svg id="x" class="caret" viewBox="0 0 10 10" aria-hidden="true">\n  <path d="M3.5 2 L7 5 L3.5 8"/>\n</svg>';
  const {text, left, used} = swapIcons(html);
  assert.deepEqual(left, []);
  assert.equal(used.size, 1);
  assert.equal(text, `<svg data-hl="16" id="x" class="caret" viewBox="0 0 16 16" aria-hidden="true">${drawing('chevron-right')}</svg>`);
});

test('a drawing inside an escaped script string stays escaped', () => {
  const js = 'const a = "<svg viewBox=\\"0 0 16 16\\"><path d=\\"M3.5 8h9\\"/></svg>";';
  const {text, left} = swapIcons(js);
  assert.deepEqual(left, []);
  assert.equal(text, `const a = "${`<svg data-hl="16" viewBox="0 0 16 16">${drawing('minus')}</svg>`.replaceAll('"', '\\"')}";`);
});

test('a swap is idempotent, and an unmapped drawing is left for the caller', () => {
  const once = swapIcons('<svg viewBox="0 0 16 16"><path d="M3.5 8h9"/></svg>').text;
  assert.equal(swapIcons(once).text, once);
  assert.deepEqual(swapIcons(once).left, []);
  const unknown = '<svg viewBox="0 0 16 16"><path d="M1 1h2"/></svg>';
  assert.deepEqual(swapIcons(unknown).left, [unknown]);
});

test('every source drawing is listed once', () => {
  const seen = new Set();
  for (const entry of loadMap().markup) for (const from of entry.from) {
    assert.ok(!seen.has(normalize(from)), from);
    seen.add(normalize(from));
  }
});

test('patch 0133 is what the WebUI icon table generates', async () => {
  const {webuiPatch, WEBUI_PATCH} = await import('./hairline.mjs');
  const committed = fs.readFileSync(new URL(`../${WEBUI_PATCH}`, import.meta.url), 'utf8');
  assert.equal(committed, await webuiPatch());
  const lane = JSON.parse(fs.readFileSync(new URL('../lanes/desktop.json', import.meta.url), 'utf8'));
  assert.ok(lane.patches.includes(WEBUI_PATCH));
});

test('every WebUI icon names a vendored Hairline icon', () => {
  const {icons} = loadIcons();
  for (const [set, ids] of Object.entries(loadMap().webui.sets))
    for (const [id, value] of Object.entries(ids)) assert.ok(icons[Array.isArray(value) ? value[0] : value], `${set}:${id}`);
});
