// Blanc for Android's vector drawables are Hairline Icons, generated from
// blanc/hairline-map.json (tools/android-space-icons.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {files, gridFor, MAX_PATH, optical, pathData, splitPath, vector} from './android-space-icons.mjs';
import {loadIcons, loadMap} from './hairline.mjs';

const tools = path.dirname(fileURLToPath(import.meta.url));
const drawables = path.join(tools, '../blanc/android/island/res/drawable');
// Drawables Android draws that aren't icons, which the map leaves alone.
const NOT_ICONS = ['blanc_settings_lockup', 'blanc_sync_card', 'blanc_sync_divider', 'blanc_sync_entry', 'blanc_walkthrough_close_circle', 'blanc_walkthrough_primary', 'blanc_walkthrough_sheet'];

test('every icon drawable is generated and current', () => {
  const generated = Object.keys(files()).sort();
  assert.equal(generated.length, 59);
  const onDisk = fs.readdirSync(drawables).filter(f => f.endsWith('.xml')).map(f => f.slice(0, -4));
  assert.deepEqual(onDisk.filter(name => !NOT_ICONS.includes(name)).sort(), generated);
  const result = spawnSync(process.execPath, [path.join(tools, 'android-space-icons.mjs'), '--check'], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
});

test('no Android drawable draws or names Lucide', () => {
  for (const file of fs.readdirSync(drawables))
    assert.doesNotMatch(fs.readFileSync(path.join(drawables, file), 'utf8'), /Lucide/i, file);
  for (const [name, text] of Object.entries(files())) assert.match(text, /Hairline Icons "[a-z0-9-]+" \(MIT License, Copyright \(c\) 2026 Hairline UI/, name);
});

test("16dp or less draws on the 16 grid, larger on the 20 grid, each at the map's weight", () => {
  assert.equal(gridFor(14), 16); assert.equal(gridFor(16), 16); assert.equal(gridFor(18), 20); assert.equal(gridFor(24), 20);
  const {weight} = loadMap(), all = files();
  assert.ok(all.blanc_palette_close.includes('android:viewportWidth="16"') && all.blanc_palette_close.includes(`android:strokeWidth="${weight[16]}"`));
  assert.ok(all.blanc_island_plus.includes('android:viewportWidth="20"') && all.blanc_island_plus.includes(`android:strokeWidth="${weight[20]}"`));
  for (const [name, text] of Object.entries(all))
    for (const [, w] of text.matchAll(/android:strokeWidth="([^"]+)"/g))
      assert.ok(Object.values(weight).map(String).includes(w), `${name} draws at ${w}`);
  assert.match(all.blanc_space_book, /android:width="24dp"[\s\S]*android:viewportWidth="20"[\s\S]*android:strokeColor="#FFFFFFFF"/);
});

test('the Space symbols keep their ids, the ones SpacesCard draws', () => {
  const {symbols} = loadMap().files['space-identity.js'];
  const card = fs.readFileSync(path.join(tools, '../blanc/android/java/src/org/chromium/blanc/spaces/SpacesCard.java'), 'utf8');
  const ids = [...card.matchAll(/case "(\w+)": return R\.drawable\.blanc_space_\1;/g)].map(m => m[1]);
  assert.deepEqual(Object.keys(symbols).sort(), ids.sort());
  for (const id of ids) assert.ok(files()[`blanc_space_${id}`], id);
});

test('a dot is filled and a line is stroked', () => {
  const more = files().blanc_grid_more;
  assert.match(more, /android:fillColor="#FF000000"/);
  assert.doesNotMatch(more, /strokeColor/);
});

test('a drawing with a mask is refused, not emulated', () => {
  const icons = {icons: {cutout: {o20: '<mask id="__ID__m"><rect x="0" y="0" width="20" height="20" fill="white"/></mask><path d="M1 1 L2 2" mask="url(#__ID__m)"/>'}}};
  assert.throws(() => vector('cutout', {size: 20, color: '#FF000000', what: 'x'}, {icons}), /nests elements/);
  const odd = {icons: {odd: {o20: '<path d="M1 1 L2 2" opacity="0.5"/>'}}};
  assert.throws(() => vector('odd', {size: 20, color: '#FF000000', what: 'x'}, {icons: odd}), /opacity/);
});

test('no path is longer than Android lint allows (VectorPath, an error in release builds)', () => {
  for (const [name, text] of Object.entries(files()))
    for (const [, d] of text.matchAll(/android:pathData="([^"]*)"/g)) assert.ok(d.length <= MAX_PATH, `${name}: ${d.length}`);
  assert.ok((files().blanc_palette_settings.match(/<path/g) ?? []).length > 2, 'the gear is drawn in pieces');
});

test('a long path splits where a command ends, each piece starting where the last ended', () => {
  const d = 'M1 1 L2 2 C3 3 4 4 5 5 A1 1 0 0 1 6 6 L7 7 Z M10 10 L11 11';
  assert.deepEqual(splitPath(d), [d]);
  assert.deepEqual(splitPath(d, 24), ['M1 1 L2 2 C3 3 4 4 5 5', 'M5 5 A1 1 0 0 1 6 6 L7 7', 'M7 7 L1 1 M10 10 L11 11']);
  assert.throws(() => splitPath('M1 1 l2 2 l3 3', 5), /can't split/);
});

test('shapes become path data', () => {
  assert.equal(pathData(['circle', {cx: 6, cy: 18, r: 3}]), 'M3,18a3,3 0 1,0 6,0a3,3 0 1,0 -6,0');
  assert.equal(pathData(['circle', {cx: '9.72', cy: '3.67', r: '1.76'}]), 'M7.96,3.67a1.76,1.76 0 1,0 3.52,0a1.76,1.76 0 1,0 -3.52,0');
  assert.throws(() => pathData(['polygon', {}]));
});

test('a stale drawable fails the check', t => {
  const map = loadMap(), icons = loadIcons();
  const changed = structuredClone(map);
  changed.android.drawables.blanc_palette_close.icon = 'plus';
  assert.notEqual(files({map: changed, icons}).blanc_palette_close, files({map, icons}).blanc_palette_close);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'android-icons-'));
  t.after(() => fs.rmSync(work, {recursive: true, force: true}));
  for (const dir of ['chromium/tools', 'chromium/blanc/hairline', 'chromium/blanc/android/island/res/drawable']) fs.mkdirSync(path.join(work, dir), {recursive: true});
  for (const file of ['tools/android-space-icons.mjs', 'tools/hairline.mjs', 'blanc/hairline-map.json', 'blanc/hairline/icons.json'])
    fs.copyFileSync(path.join(tools, '..', file), path.join(work, 'chromium', file));
  const tool = path.join(work, 'chromium/tools/android-space-icons.mjs');
  assert.equal(spawnSync(process.execPath, [tool], {encoding: 'utf8'}).status, 0);
  assert.equal(spawnSync(process.execPath, [tool, '--check'], {encoding: 'utf8'}).status, 0);
  fs.appendFileSync(path.join(work, 'chromium/blanc/android/island/res/drawable/blanc_space_sun.xml'), '<!-- edited -->\n');
  const result = spawnSync(process.execPath, [tool, '--check'], {encoding: 'utf8'});
  assert.equal(result.status, 1);
  assert.match(result.stderr, /blanc_space_sun\.xml is stale/);
});

test('optical scales and moves a drawing about its box, keeping the stroke and arc flags', () => {
  assert.equal(optical('M2 2 L18 18 A2 2 0 0 1 10 10 C2 2 4 4 6 6 Z', {scale: 0.5, dy: 1}, 20),
    'M6 7 L14 15 A1 1 0 0 1 10 11 C6 7 7 8 8 9 Z');
  assert.throws(() => optical('M2 2 l4 4', {scale: 1}, 20), /can't scale path data with l/);
  const map = loadMap(), {optical: adjust} = map.android.drawables.blanc_palette_bookmark;
  const text = files().blanc_palette_bookmark;
  assert.ok(adjust?.why, 'the bookmark says why it is adjusted');
  assert.ok(text.includes(`android:strokeWidth="${map.weight[20]}"`), 'the stroke keeps the map weight');
  assert.ok(text.includes(`android:pathData="${optical(pathData(['path', {d: /M9\.07 2 [^"]+/.exec(loadIcons().icons.bookmark.o20)[0]}]), adjust, 20)}"`));
});
