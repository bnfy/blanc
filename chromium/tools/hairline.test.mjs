// Hairline Icons in the fork (tools/hairline.mjs): the vendored set is
// exactly what the map uses, and the swap replaces mapped drawings in HTML
// and script strings, marks them with their grid, and leaves anything else
// for its caller to refuse.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {check, drawing, loadIcons, loadMap, mapIconNames, normalize, optical, pathData, shapes, shapesLiteral, swapIcons, weightCss} from './hairline.mjs';

const island = file => fs.readFileSync(new URL(`../blanc/island/${file}`, import.meta.url), 'utf8');

test('the Island uses mapped Hairline drawings and grid weights, including in the Trusted Types lists', () => {
  const map = loadMap(), icons = loadIcons();
  const drawn = ({icon, grid = 16, variant, optical: adjust}) => {
    const inner = drawing(icon, {grid, variant, icons});
    return adjust ? inner.replace(/\bd="([^"]*)"/g, (_, d) => `d="${optical(d, adjust, grid)}"`) : inner;
  };
  const drawings = new Set(map.markup.map(entry => `${entry.grid ?? 16}:${drawn(entry)}`));
  for (const name of map.tabMenu) drawings.add(`16:${drawing(name, {icons})}`);
  // The pill combines the two download paths into one.
  drawings.add(`16:<path d="${pathData('download').join(' ')}"/>`);
  for (const file of ['index.html', 'overlay.html', 'permission.html', 'renderer.js', 'overlay.js', 'vertical-tabs.js']) {
    const source = island(file).replaceAll('\\"', '"');
    const svgs = [...source.matchAll(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g)];
    assert.ok(svgs.length, file);
    for (const [, attrs, inner] of svgs) {
      const grid = attrs.match(/\bdata-hl="(\d+)"/)?.[1];
      assert.ok(drawings.has(`${grid}:${normalize(inner)}`), `${file}: ${attrs} ${inner}`);
    }
  }
  assert.ok(island('styles.css').includes(weightCss(map)));
});

test('the tab menu template maps every named glyph to its exact Hairline drawing', () => {
  const icons = loadIcons();
  const template = island('overlay.html').split('<template id="tabMenuIcons">')[1].split('</template>')[0];
  const glyphs = [...template.matchAll(/<svg data-icon="([^"]+)" data-hl="16"[^>]*>([\s\S]*?)<\/svg>/g)];
  assert.deepEqual(glyphs.map(([, name]) => name), loadMap().tabMenu);
  for (const [, name, markup] of glyphs) assert.equal(normalize(markup), drawing(name, {icons}), name);
});

test('the download, capture and Spaces controls draw the vendored shapes', () => {
  const renderer = island('renderer.js');
  assert.ok(renderer.includes(`const DOWNLOAD_D = '${pathData('download').join(' ')}';`));
  assert.ok(renderer.includes("underGlyph.append(svgEl('path', { d: DOWNLOAD_D }))"));
  assert.ok(renderer.includes(`checkGlyph.append(svgEl('path', { d: '${pathData('check').join(' ')}' }))`));
  const overlay = island('overlay.js');
  for (const [key, icon] of [['MIC_SHAPES', 'mic'], ['CAM_SHAPES', 'video']]) {
    const literal = overlay.split(`const ${key} = `)[1].split(';')[0];
    assert.deepEqual(structuredClone(vm.runInNewContext(literal)), shapes(icon), key);
  }
  const menu = island('workspace-ui.js');
  for (const [key, icon] of Object.entries({back: 'chevron-left', more: 'more', plus: 'plus', recover: 'refresh-ccw', import: 'download', trash: 'trash'}))
    assert.ok(menu.includes(`${key}: ${shapesLiteral(shapes(icon))}`), key);
  for (const source of [menu, overlay, renderer]) assert.ok(source.includes("svg.setAttribute('data-hl', '16')"));
});

test('the standalone SVGs and Mahjong sprite draw the mapped icons at the right weight', () => {
  const {files, weight} = loadMap(), icons = loadIcons();
  for (const [file, {icon, sprite, grid}] of Object.entries(files)) {
    if (!icon && !sprite) continue;
    const svg = island(file);
    if (icon) {
      assert.ok(svg.includes(`stroke-width="${weight[grid]}"`), file);
      assert.equal(normalize(svg.match(/<svg\b[^>]*>([\s\S]*?)<\/svg>/)[1]), drawing(icon, {grid, icons}), file);
    }
    for (const [id, name] of Object.entries(sprite ?? {})) {
      const symbol = svg.split(`<symbol id="${id}"`)[1]?.split('</symbol>')[0];
      assert.ok(symbol?.includes(`stroke-width="${weight[grid]}"`), id);
      const expected = drawing(name, {grid, icons}).replaceAll(`hl-${name}-`, `hl-${id}-`);
      assert.equal(normalize(symbol.match(/<g\b[^>]*>([\s\S]*)<\/g>/)[1]), expected, id);
    }
  }
});

test('both Space identity scripts draw the mapped symbols and Spaces glyph', () => {
  const {symbols, spacesGlyph, grid} = loadMap().files['space-identity.js'];
  const icons = loadIcons();
  const expected = name => shapesLiteral(shapes(name, {grid, icons}));
  for (const file of ['space-identity.js', 'pages/space-identity.js']) {
    const context = {};
    vm.runInNewContext(island(file), context);
    const {SYMBOLS, SPACES_GLYPH} = context.SpaceIdentity;
    assert.deepEqual(Object.keys(SYMBOLS), Object.keys(symbols), file);
    for (const [id, name] of Object.entries(symbols))
      assert.equal(shapesLiteral(SYMBOLS[id]), expected(name), `${file}: ${id}`);
    assert.equal(shapesLiteral(SPACES_GLYPH), expected(spacesGlyph), file);
  }
});

test('the vendored icons are exactly the ones the map uses', () => {
  assert.ok(check() > 0);
  assert.deepEqual(Object.keys(loadIcons().icons).sort(), mapIconNames());
});

test('Hairline is credited beside its icons', () => {
  const license = fs.readFileSync(new URL('../blanc/hairline/LICENSE', import.meta.url), 'utf8');
  assert.match(license, /^MIT License\n\nCopyright \(c\) 2026 Hairline UI\n/);
  assert.match(loadIcons().about, /MIT, Copyright \(c\) 2026 Hairline UI/);
});

test('the weight is the Blanc Blocker shield\'s', () => {
  assert.deepEqual(loadMap().weight, {16: 1.4, 20: 1.75});
  const css = weightCss();
  assert.match(css, /svg\[data-hl="16"\], svg\[data-hl="16"\] \* \{ stroke-width: 1\.4 !important; \}/);
  assert.match(css, /svg\[data-hl="20"\], svg\[data-hl="20"\] \* \{ stroke-width: 1\.75 !important; \}/);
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

test('Print Preview colors a Hairline icon it turns into an image, not only its fill', async () => {
  const {webuiPrintSource, WEBUI_PRINT_FILE} = await import('./hairline.mjs');
  const upstream = fs.readFileSync(new URL(`../upstream/${WEBUI_PRINT_FILE}`, import.meta.url), 'utf8');
  // The serialized icon's currentColor lines would otherwise be black, also in dark mode.
  assert.match(webuiPrintSource(upstream),
    /iconElement\.style\.fill = fillColor;\n[^\n]*\n[^\n]*\n  iconElement\.style\.color = fillColor;\n  const serializedIcon/);
  assert.match(fs.readFileSync(new URL('../patches/0133-blanc-hairline-webui-icons.patch', import.meta.url), 'utf8'),
    /^\+\+\+ b\/chrome\/browser\/resources\/print_preview\/print_preview_utils\.ts$/m);
});

test('every WebUI icon names a vendored Hairline icon', () => {
  const {icons} = loadIcons();
  for (const [set, ids] of Object.entries(loadMap().webui.sets))
    for (const [id, value] of Object.entries(ids)) assert.ok(icons[Array.isArray(value) ? value[0] : value], `${set}:${id}`);
});

test('patch 0134 is what the native icon map generates', async () => {
  const {nativePatch, NATIVE_PATCH} = await import('./hairline.mjs');
  const committed = fs.readFileSync(new URL(`../${NATIVE_PATCH}`, import.meta.url), 'utf8');
  assert.equal(committed, await nativePatch());
  const lane = JSON.parse(fs.readFileSync(new URL('../lanes/desktop.json', import.meta.url), 'utf8'));
  assert.ok(lane.patches.includes(NATIVE_PATCH));
});

test('SVG path data becomes absolute vector icon commands', async () => {
  const {pathCommands} = await import('./hairline.mjs');
  assert.deepEqual(pathCommands('M2 10 l2 0 h1 v-1 c1 1 2 2 3 3 a1 1 0 0 1 1 1 Z'), [
    'MOVE_TO, 2, 10', 'LINE_TO, 4, 10', 'LINE_TO, 5, 10', 'LINE_TO, 5, 9',
    'CUBIC_TO, 6, 10, 7, 11, 8, 12', 'ARC_TO, 1, 1, 0, 0, 1, 9, 13', 'CLOSE']);
});

test('a native icon keeps its header and RTL flip, and draws both sizes', async () => {
  const {nativeIcon} = await import('./hairline.mjs');
  const text = nativeIcon('// Copyright 2026 The Chromium Authors\n\nCANVAS_DIMENSIONS, 16,\nFLIPS_IN_RTL,\nMOVE_TO, 1, 1\n', 'chevron-right');
  assert.match(text, /^\/\/ Copyright 2026 The Chromium Authors\n\/\/ Blanc: Hairline Icons' chevron-right/);
  assert.deepEqual([...text.matchAll(/^CANVAS_DIMENSIONS, (\d+),\nFLIPS_IN_RTL,\nSTROKE, ([\d.]+f?),/gm)].map(m => [m[1], m[2]]), [['20', '1.75f'], ['16', '1.4f']]);
});

test('an icon with a mask erases its slash with PATH_MODE_CLEAR after the masked strokes', async () => {
  const {nativeIcon} = await import('./hairline.mjs');
  const rep = nativeIcon('', 'mic-off').split('\n\n')[1];
  const clear = rep.indexOf('PATH_MODE_CLEAR'), lastStroke = rep.lastIndexOf('STROKE, 1.75f');
  assert.ok(clear > 0 && lastStroke > clear, 'clear comes after the mic and before the slash');
});

test("Hairline's broken 16-grid circle-stop is vendored corrected, and extensions draw Hairline's blocks", async () => {
  const {loadIcons, loadMap} = await import('./hairline.mjs');
  const icons = loadIcons().icons, map = loadMap();
  for (const key of ['o16', 's16']) {
    assert.ok(!icons['circle-stop'][key].includes('A6.4 6.4'), key);
    assert.ok(icons['circle-stop'][key].includes('A6.25 6.25 0 1 0 14.25 8'), key);
  }
  // The owner's pick on December 11, 2026, in place of the puzzle drawn for Blanc.
  assert.equal(map.native.icons['components/vector_icons/chrome_extension.icon'], 'blocks');
  assert.deepEqual(map.native.icons['components/vector_icons/extension_filled.icon'], ['blocks', 'solid']);
  assert.equal(map.webui.sets.settings['chrome-extension'], 'blocks');
  assert.equal(map.webui.sets['extensions-icons']['chrome-extension'], 'blocks');
  assert.ok(icons.blocks);
  assert.ok(!JSON.stringify(map).includes('puzzle') && !icons['blanc-puzzle']);
});

test('a markup entry with optical redraws its icon scaled about the box, and applying twice changes nothing', () => {
  const map = {...loadMap(), markup: [{what: 'Reader', icon: 'book-open', from: ['<path d="M8 3.5c-2-1-4-1-6 0v9c2-1 4-1 6 0m0-9c2-1 4-1 6 0v9c-2-1-4-1-6 0m0-9v9"/>'],
    optical: {scale: 1.12, dy: -0.38, why: 'test'}}]};
  const plain = swapIcons('<svg viewBox="0 0 16 16"><path d="M8 3.5c-2-1-4-1-6 0v9c2-1 4-1 6 0m0-9c2-1 4-1 6 0v9c-2-1-4-1-6 0m0-9v9"/></svg>', {map}).text;
  assert.match(plain, /M6\.04 3\.21 L4\.64 2\.84/);
  const unadjusted = `<svg data-hl="16" viewBox="0 0 16 16">${drawing('book-open')}</svg>`;
  assert.equal(swapIcons(unadjusted, {map}).text, plain);
  assert.equal(swapIcons(plain, {map}).text, plain);
});
