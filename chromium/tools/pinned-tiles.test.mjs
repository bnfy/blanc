// Pinned tiles (#1915): the Pinned section draws its tabs as a grid of site
// icons in the side list and the ⌘L panel, and a pin dragged among the tiles
// lands by where the pointer is across each row, not by height alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const island = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../blanc/island');
const read = (file) => fs.readFileSync(path.join(island, file), 'utf8');

const context = vm.createContext({});
vm.runInContext(read('tab-drag.js'), context);
const {resolveTabDrop} = context.blancTabDrag;

// Two rows of four 40px tiles with 6px gaps, then a loose run of rows.
const tile = (id, row, col) => ({id, pinned: true, top: 10 + row * 54, bottom: 58 + row * 54, left: 8 + col * 46, right: 48 + col * 46});
const pins = ['1', '2', '3', '4', '5', '6', '7', '8'].map((id, i) => tile(id, Math.floor(i / 4), i % 4));
const model = (tiles = true) => ({
  top: 0, bottom: 400, left: 0, right: 200,
  sections: [
    {kind: 'pinned', groupId: null, collapsed: false, tiles, top: 8, bottom: 114, header: null, rows: pins},
    {kind: 'loose', groupId: null, collapsed: false, tiles: false, top: 120, bottom: 200, header: null,
      rows: [{id: '9', pinned: false, top: 120, bottom: 160, left: 0, right: 200}, {id: '10', pinned: false, top: 160, bottom: 200, left: 0, right: 200}]},
  ],
});
const pin = (id) => ({kind: 'tab', id, pinned: true, groupId: null, title: ''});

test('a pin dropped on a tile\'s left half lands before that tile', () => {
  const hit = resolveTabDrop(model(), pin('1'), 90, pins[5].left + 5);
  assert.equal(hit.intent.beforeId, '6');
  assert.equal(hit.intent.groupId, null);
  assert.deepEqual({...hit.indicator}, {type: 'vline', x: pins[5].left - 3, top: pins[5].top, bottom: pins[5].bottom});
});

test('the drop line stays inside the list when a row is partly scrolled away', () => {
  const m = model();
  m.top = 30; m.bottom = 80;
  const top = resolveTabDrop(m, pin('8'), 40, pins[1].left + 2).indicator;
  assert.equal(top.top, 30);
  const bottom = resolveTabDrop(m, pin('1'), 70, pins[5].left + 2).indicator;
  assert.equal(bottom.bottom, 80);
});

test('past a row\'s last tile, a pin lands before the next row\'s first', () => {
  const hit = resolveTabDrop(model(), pin('1'), 30, pins[3].right - 2);
  assert.equal(hit.intent.beforeId, '5');
  assert.equal(hit.indicator.x, pins[3].right + 2);
});

test('past the last tile, a pin goes to the end of the pins', () => {
  assert.equal(resolveTabDrop(model(), pin('2'), 80, pins[7].right + 1).intent.beforeId, null);
});

test('the dragged pin is never its own target', () => {
  assert.equal(resolveTabDrop(model(), pin('4'), 30, pins[3].left + 2).intent.beforeId, '5');
});

test('a gap between rows takes the nearer row', () => {
  // The rows' middles are 34 and 88, so the gap from 58 to 64 splits at 61.
  assert.equal(resolveTabDrop(model(), pin('8'), 60, pins[1].left + 2).intent.beforeId, '2');
  assert.equal(resolveTabDrop(model(), pin('8'), 62, pins[5].left + 2).intent.beforeId, '6');
});

test('other drops resolve by height, as before', () => {
  // An ordinary tab over the tiles, a pin with no x, and a pin over rows that aren't tiles.
  assert.equal(resolveTabDrop(model(), {kind: 'tab', id: '9', pinned: false, groupId: null}, 30, pins[1].left + 2)?.indicator.type ?? null, null);
  assert.equal(resolveTabDrop(model(), pin('1'), 90).indicator.type, 'line');
  assert.equal(resolveTabDrop(model(false), pin('1'), 90, pins[5].left + 5).indicator.type, 'line');
  // Below the tiles a pin has nowhere to go.
  assert.equal(resolveTabDrop(model(), pin('1'), 180, 20), null);
});

test('both lists mark their Pinned section as tiles, keeping splits, names and focus', () => {
  // A section holding a pinned split stays a list, so the split stays one item.
  const rail = read('vertical-tabs.js');
  assert.match(rail, /if \(kind === 'pinned' && !tabs\.some\(\(tab\) => tab\.splitId\)\) section\.dataset\.tiles = '';/);
  const overlay = read('overlay.js');
  assert.match(overlay, /if \(kind === 'pinned' && !nodes\.some\(\(node\) => node\.classList\?\.contains\('split-row'\)\)\) \{\n\s+section\.dataset\.tiles = '';/);
  // A renamed pin's tooltip carries both names (F46).
  assert.match(overlay, /primary\.dataset\.tooltip = page && page !== name \? `\$\{name\} — \$\{page\}` : name;/);
  assert.match(rail, /primary\.title = `\$\{title\} — \$\{tab\.pageTitle\}`;/);
  // Focus after a rebuild falls back to the tile when its control is hidden.
  assert.match(overlay, /\(control\?\.getClientRects\(\)\.length \? control : row\?\.querySelector\('\.row-primary'\)\)\?\.focus\(\);/);
  const css = read('prototype.css');
  assert.match(css, /\.vertical-tabs-section\[data-tiles\] \{\s*grid-template-columns: repeat\(4,/);
  assert.match(css, /\.island-drag-section\[data-tiles\] \{ grid-template-columns: repeat\(8,/);
  // The rail's close button stays focusable, shown only while focused.
  assert.match(css, /\[data-tiles\] > \.vertical-tab-row \.vertical-tab-close:focus-visible \{ opacity: 1; pointer-events: auto;/);
  assert.doesNotMatch(css, /:is\(\.vertical-tab-title, \.vertical-tab-pin, \.vertical-tab-private, \.vertical-tab-close\)/);
});

test("the panel's tab menu takes clicks where it hangs past the panel", () => {
  const host = read('host.js');
  assert.match(host, /const tabMenu = opened \? overlay\.contentDocument\?\.querySelector\('body > \.prototype-tab-menu'\) : null;/);
  assert.match(host, /const b = menuBox\?\.width \?/);
  assert.match(host, /menuChanges\.observe\(tabMenu, \{ attributes: true, attributeFilter: \['style'\], childList: true \}\);/);
  assert.match(host, /\}\)\.observe\(win\.document\.body, \{ childList: true \}\);/);
});

test('the docked rail keeps its solid ground, spaced rows and raised 48px pins', () => {
  const styles = read('styles.css');
  assert.match(styles, /\.vertical-tabs-rail \{[^}]*top: 0;\s*bottom: 0;[^}]*background: var\(--canvas\);/);
  assert.doesNotMatch(styles, /\.vertical-tabs-rail \{[^}]*background-image:/);
  assert.match(styles, /\.vertical-tabs-rail::after \{[^}]*inset: 0 0 0 auto;\s*width: 1px;[^}]*background: var\(--hairline\);/);
  assert.match(styles, /\.vertical-tabs-section \{[^}]*gap: 4px;/);
  assert.doesNotMatch(styles, /\.vertical-tab-row \{[^}]*\b(?:border|box-shadow):/);
  assert.match(styles, /\.vertical-tab-row\.active:not\(\.selected\) \{\s*background: var\(--island-paper\);\s*box-shadow: var\(--island-lift\);/);
  const tiles = read('prototype.css');
  assert.match(tiles, /\[data-tiles\] > \.vertical-tab-row,[^}]*height: 48px;/);
  assert.match(tiles, /\[data-tiles\] > \.vertical-tab-row,\s*\.island-drag-section[^{}]+\{[^}]*border-radius: 14px;\s*box-shadow: var\(--island-lift\);/);
  assert.match(tiles, /\[data-tiles\] > \.vertical-tab-row \.vertical-tab-favicon,[^}]*width: 23px;\s*height: 23px;/);
  assert.match(tiles, /\[data-tiles\] > \.vertical-tab-row\.active,[^}]*background: var\(--island-paper\);\s*box-shadow: inset 0 0 0 1\.5px var\(--accent\), var\(--island-lift\);/);
});
