// Writes Blanc for Android's vector drawables from Hairline Icons (MIT License,
// Copyright (c) 2026 Hairline UI; blanc/hairline/LICENSE), the fork's icon set
// since December 10, 2026: the Space symbols and the Spaces glyph, as
// blanc/hairline-map.json's files.space-identity.js names them, and every
// other drawable its `android` section lists. Each keeps the size and color it
// had; one of 16dp or less draws on Hairline's 16 grid, a larger one on the
// 20 grid, each at the map's `weight` for its grid (the desktop fork's).
//   node chromium/tools/android-space-icons.mjs [--check]
// --check fails when a file is stale; tools/hairline.mjs --check runs it too.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadIcons, loadMap, shapes} from './hairline.mjs';

const chromium = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(chromium, 'blanc/android/island/res/drawable');

export const gridFor = size => (size <= 16 ? 16 : 20);
const num = n => String(Math.round(n * 100) / 100);

// One SVG element as path data. Android's vector drawables draw paths only.
export function pathData([tag, a]) {
  const n = name => Number(a[name] ?? 0);
  if (tag === 'path') return a.d;
  if (tag === 'circle') {
    const cx = n('cx'), cy = n('cy'), r = n('r');
    return `M${num(cx - r)},${num(cy)}a${num(r)},${num(r)} 0 1,0 ${num(2 * r)},0a${num(r)},${num(r)} 0 1,0 ${num(-2 * r)},0`;
  }
  if (tag === 'rect') {
    const x = n('x'), y = n('y'), w = n('width'), h = n('height'), r = n('rx');
    return `M${num(x + r)},${num(y)}h${num(w - 2 * r)}a${num(r)},${num(r)} 0 0 1 ${num(r)},${num(r)}v${num(h - 2 * r)}a${num(r)},${num(r)} 0 0 1 ${num(-r)},${num(r)}h${num(-(w - 2 * r))}a${num(r)},${num(r)} 0 0 1 ${num(-r)},${num(-r)}v${num(-(h - 2 * r))}a${num(r)},${num(r)} 0 0 1 ${num(r)},${num(-r)}z`;
  }
  if (tag === 'line') return `M${a.x1},${a.y1}L${a.x2},${a.y2}`;
  throw Error(`unknown element ${tag}`);
}

// Android lint's VectorPath check (an error in release builds, which treat
// warnings as errors) refuses path data over 800 characters. A longer stroked
// path is drawn as several, each starting where the last ended; a closing Z
// becomes a line back to its start. With round caps and joins they draw the
// same line. Hairline draws only absolute M, L, C, A and Z.
export const MAX_PATH = 800;
export function splitPath(d, max = MAX_PATH) {
  if (d.length <= max) return [d];
  const commands = [...d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)].map(([, op, args]) => [op, args.trim()]);
  const pieces = [];
  let piece = '', start = null, end = null;
  for (const [op, args] of commands) {
    if (!'MLCAZ'.includes(op)) throw Error(`can't split path data with ${op}: ${d.slice(0, 60)}…`);
    const numbers = args.match(/-?\d*\.?\d+/g) ?? [];
    const text = op === 'Z' ? `L${start.join(' ')}` : `${op}${args}`;
    if (op === 'M') start = numbers.slice(0, 2);
    if (piece && op !== 'M' && piece.length + 1 + text.length > max) { pieces.push(piece); piece = `M${end.join(' ')}`; }
    else if (piece && op === 'M' && piece.length + 1 + text.length > max) { pieces.push(piece); piece = ''; }
    piece += (piece ? ' ' : '') + text;
    end = op === 'Z' ? start : numbers.slice(-2);
  }
  pieces.push(piece);
  for (const p of pieces) if (p.length > max) throw Error(`a single command is over ${max} characters: ${p.slice(0, 60)}…`);
  return pieces;
}

// A drawing the map scales about its box's center and moves, so it fills the
// box like its neighbors (`optical` on an android drawable, with its reason).
// The coordinates move, not the stroke, so the line keeps the map's weight.
// Only absolute M, L, C, A and Z, as Hairline draws its paths.
export function optical(d, {scale, dy = 0}, grid) {
  const c = grid / 2, x = v => num(c + (v - c) * scale), y = v => num(c + (v - c) * scale + dy);
  return [...d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)].map(([, op, args]) => {
    if (!'MLCAZ'.includes(op)) throw Error(`can't scale path data with ${op}: ${d.slice(0, 60)}…`);
    const n = (args.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (op === 'Z') return 'Z';
    if (op === 'A') {
      const out = [];
      for (let i = 0; i < n.length; i += 7)
        out.push(num(n[i] * scale), num(n[i + 1] * scale), n[i + 2], n[i + 3], n[i + 4], x(n[i + 5]), y(n[i + 6]));
      return `A${out.join(' ')}`;
    }
    const out = [];
    for (let i = 0; i < n.length; i += 2) out.push(x(n[i]), y(n[i + 1]));
    return `${op}${out.join(' ')}`;
  }).join(' ');
}

const GEOMETRY = new Set(['d', 'cx', 'cy', 'r', 'x', 'y', 'width', 'height', 'rx', 'x1', 'y1', 'x2', 'y2']);

// One Hairline icon as an Android vector drawable. shapes() refuses a drawing
// that nests elements (a mask), which a vector drawable can't cut out.
export function vector(icon, {size, color, what, optical: adjust}, {map = loadMap(), icons = loadIcons()} = {}) {
  const grid = gridFor(size), weight = map.weight[grid];
  const paths = shapes(icon, {grid, icons}).flatMap(([tag, attrs]) => {
    for (const key of Object.keys(attrs)) if (!GEOMETRY.has(key) && key !== 'fill' && key !== 'stroke')
      throw Error(`Hairline ${icon} draws a ${tag} with ${key}, which the Android drawables don't carry`);
    // A dot (more-vertical's, the gamepad's buttons) is filled, not stroked.
    const filled = attrs.fill && attrs.fill !== 'none';
    const d = adjust ? optical(pathData([tag, attrs]), adjust, grid) : pathData([tag, attrs]);
    // Only a stroke can be drawn in pieces; a fill would close each piece.
    if (filled && d.length > MAX_PATH) throw Error(`Hairline ${icon} fills a path over ${MAX_PATH} characters`);
    return splitPath(d).map(piece => {
      const lines = [`android:pathData="${piece}"`];
      if (filled) lines.push(`android:fillColor="${color}"`);
      if (attrs.stroke !== 'none')
        lines.push(`android:strokeColor="${color}"`, 'android:strokeLineCap="round"', 'android:strokeLineJoin="round"', `android:strokeWidth="${weight}"`);
      return `    <path\n${lines.map(line => `        ${line}`).join('\n')} />`;
    });
  });
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by chromium/tools/android-space-icons.mjs from blanc/hairline-map.json. Don't edit. -->
<!-- Hairline Icons "${icon}" (MIT License, Copyright (c) 2026 Hairline UI; chromium/blanc/hairline/LICENSE). ${what}. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${size}dp"
    android:height="${size}dp"
    android:viewportWidth="${grid}"
    android:viewportHeight="${grid}">
${paths.join('\n')}
</vector>
`;
}

// Every drawable the map names, by resource name.
export function files({map = loadMap(), icons = loadIcons()} = {}) {
  const {symbols, symbolSize: size, symbolColor: color, drawables} = map.android;
  const spaces = map.files[symbols];
  const out = {blanc_spaces_glyph: vector(spaces.spacesGlyph, {size, color, what: 'The Spaces glyph; tinted by its view'}, {map, icons})};
  for (const [name, spec] of Object.entries(drawables)) out[name] = vector(spec.icon, spec, {map, icons});
  for (const [id, icon] of Object.entries(spaces.symbols))
    out[`blanc_space_${id}`] = vector(icon, {size, color, what: `The Space symbol "${id}"; tinted by its tile`}, {map, icons});
  return out;
}

// The drawables that differ from what the map draws.
export function stale(options) {
  const problems = [];
  for (const [name, text] of Object.entries(files(options))) {
    let have = null;
    try { have = fs.readFileSync(path.join(OUT, `${name}.xml`), 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (have !== text) problems.push(`${name}.xml is stale; run tools/android-space-icons.mjs`);
  }
  return problems;
}

// Real paths: on macOS a temp or symlinked path (/var → /private/var) would otherwise never match.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  if (process.argv.includes('--check')) {
    const problems = stale();
    if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  } else {
    for (const [name, text] of Object.entries(files())) fs.writeFileSync(path.join(OUT, `${name}.xml`), text);
  }
  console.log(`${Object.keys(files()).length} Android drawables`);
}
