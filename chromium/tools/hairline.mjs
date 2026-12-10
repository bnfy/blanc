#!/usr/bin/env node
// Hairline Icons in the fork (owner, December 10, 2026): every icon the fork
// draws becomes its Hairline equivalent where one fits, at the line weight of
// Blancmail's Mac and iPhone apps (1 on the 16 grid, 1.25 on the 20 grid).
//
// blanc/hairline-map.json names each drawing as the fork's sources have it and
// the Hairline icon that replaces it (`markup`), and the icons scripts build
// with createElementNS, which their generators swap (`scripted`). blanc/hairline/icons.json holds exactly
// the icons the map uses, as Hairline's registry draws them (MIT, Copyright
// (c) 2026 Hairline UI; blanc/hairline/LICENSE).
//   node chromium/tools/hairline.mjs --vendor <icons.json from hairlineui.com/r/icons.json>
//   node chromium/tools/hairline.mjs --check
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mapPath = path.join(root, 'blanc/hairline-map.json');
const iconsPath = path.join(root, 'blanc/hairline/icons.json');
export const REGISTRY_URL = 'https://hairlineui.com/r/icons.json';

export const loadMap = () => JSON.parse(fs.readFileSync(mapPath, 'utf8'));
export const loadIcons = () => JSON.parse(fs.readFileSync(iconsPath, 'utf8'));

// Every Hairline icon the map asks for.
export function mapIconNames(map = loadMap()) {
  return [...new Set([...map.markup, ...(map.scripted ?? [])].map(entry => entry.icon))].sort();
}

// A drawing's markup is collapsed between tags, so a source's formatting
// (one shape per line in HTML, one string in a script) doesn't matter.
export const normalize = markup => markup.replace(/>\s+</g, '><').trim();

// One icon's inner markup on a grid. Cut-out masks carry ids, which a
// document needs once per icon, so they're named after the icon.
export function drawing(name, {grid = 16, variant = 'outline', icons = loadIcons()} = {}) {
  const icon = icons.icons[name];
  if (!icon) throw Error(`Hairline icon not vendored: ${name}`);
  const key = `${variant === 'solid' ? 's' : 'o'}${grid}`;
  if (!(key in icon)) throw Error(`Hairline ${name} has no ${key} drawing`);
  return icon[key].replaceAll('__ID__', `hl-${name}-`);
}

// The weight rule every document that shows a swapped icon carries. A swapped
// icon is marked data-hl with its grid; the rule wins over the stroke widths
// the stylesheet gives the icon it replaced.
export function weightCss(map = loadMap()) {
  const rules = Object.entries(map.weight).map(([grid, width]) =>
    `svg[data-hl="${grid}"], svg[data-hl="${grid}"] * { stroke-width: ${width} !important; }`);
  return `\n/* Hairline Icons (fork, tools/hairline.mjs): the line weight of Blancmail's\n   Mac and iPhone apps, whatever a rule above gives the icon it replaced. */\n${rules.join('\n')}\nsvg[data-hl] { stroke-linecap: round; stroke-linejoin: round; }\n`;
}

function lookup(map) {
  const byMarkup = new Map();
  for (const entry of map.markup) for (const from of entry.from) {
    const key = normalize(from);
    if (byMarkup.has(key)) throw Error(`hairline-map.json lists a drawing twice: ${from}`);
    byMarkup.set(key, entry);
  }
  return byMarkup;
}

// Replaces every mapped <svg> in a file's text, in HTML or inside a script's
// string (where its quotes may be escaped). Returns the new text, the map
// entries it used and every <svg> it left as it was.
export function swapIcons(text, {map = loadMap(), icons = loadIcons()} = {}) {
  const byMarkup = lookup(map);
  const used = new Set();
  const left = [];
  const out = text.replace(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g, (whole, rawAttrs, rawInner) => {
    const escaped = whole.includes('\\"');
    const unescape = s => (escaped ? s.replaceAll('\\"', '"') : s);
    // Already Hairline: swapped earlier, or drawn by a generator's own edit.
    if (/\bdata-hl="/.test(unescape(rawAttrs))) return whole;
    const entry = byMarkup.get(normalize(unescape(rawInner)));
    if (!entry) { left.push(unescape(whole)); return whole; }
    used.add(entry);
    const grid = entry.grid ?? 16;
    let attrs = unescape(rawAttrs).replace(/\s*\bdata-hl="[^"]*"/, '');
    attrs = /\bviewBox="/.test(attrs)
      ? attrs.replace(/\bviewBox="[^"]*"/, `viewBox="0 0 ${grid} ${grid}"`)
      : ` viewBox="0 0 ${grid} ${grid}"${attrs}`;
    const inner = drawing(entry.icon, {grid, variant: entry.variant, icons});
    if (inner.includes("'")) throw Error(`Hairline ${entry.icon} has a quote a script string can't hold`);
    const svg = `<svg data-hl="${grid}"${attrs}>${inner}</svg>`;
    return escaped ? svg.replaceAll('"', '\\"') : svg;
  });
  return {text: out, used, left};
}

// The icons, as Hairline's registry draws them, for exactly the names the map
// uses.
export function vendor(registry, map = loadMap()) {
  const bytes = fs.readFileSync(registry);
  const parsed = JSON.parse(bytes);
  const byName = new Map(parsed.files.map(file => [path.basename(file.path, '.tsx'), file.content]));
  const icons = {};
  for (const name of mapIconNames(map)) {
    const source = byName.get(name);
    if (!source) throw Error(`Hairline has no icon named ${name}`);
    // A line glyph (an arrow, the plus) has no inside to fill, so its data
    // gives the outline for solid too: `{ o20, s20: o20, o16, s16: o16 }`.
    const consts = Object.fromEntries([...source.matchAll(/^const (\w+) = '((?:[^'\\]|\\.)*)';$/gm)].map(m => [m[1], m[2]]));
    const data = source.match(/^const data = \{([^}]*)\};$/m);
    if (!data) throw Error(`${name}: no drawings in the registry`);
    const drawings = {};
    for (const part of data[1].split(',')) {
      const [key, value = key] = part.split(':').map(s => s.trim());
      if (!(value in consts)) throw Error(`${name}: ${key} names no drawing`);
      drawings[key] = consts[value];
    }
    for (const key of ['o16', 's16', 'o20', 's20'])
      if (!drawings[key]) throw Error(`${name}: no ${key} drawing in the registry`);
    icons[name] = drawings;
  }
  return {
    about: 'Hairline Icons, MIT, Copyright (c) 2026 Hairline UI (LICENSE beside this file). The icons tools/hairline.mjs vendors for blanc/hairline-map.json, as the registry draws them.',
    source: REGISTRY_URL,
    registrySha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    icons,
  };
}

export function check(map = loadMap(), icons = loadIcons()) {
  const wanted = mapIconNames(map);
  const have = Object.keys(icons.icons).sort();
  const missing = wanted.filter(name => !have.includes(name));
  const extra = have.filter(name => !wanted.includes(name));
  if (missing.length) throw Error(`Hairline icons the map uses but blanc/hairline/icons.json lacks: ${missing.join(', ')}; run --vendor`);
  if (extra.length) throw Error(`Hairline icons vendored but unused: ${extra.join(', ')}; run --vendor`);
  for (const entry of map.markup) {
    if (!entry.what || !entry.icon || !entry.from?.length) throw Error(`hairline-map.json entry needs what, icon and from: ${JSON.stringify(entry)}`);
    if (entry.grid && !(String(entry.grid) in map.weight)) throw Error(`${entry.icon}: no weight for grid ${entry.grid}`);
  }
  for (const entry of map.scripted ?? [])
    if (!entry.what || !entry.icon || !entry.where) throw Error(`hairline-map.json scripted entry needs what, icon and where: ${JSON.stringify(entry)}`);
  lookup(map);
  return wanted.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--vendor' && args[1]) {
    fs.writeFileSync(iconsPath, JSON.stringify(vendor(args[1]), null, 2) + '\n');
    console.log(`Vendored ${mapIconNames().length} Hairline icons`);
  } else if (args[0] === '--check') {
    console.log(`Hairline: ${check()} icons vendored, every one the map uses`);
  } else {
    throw Error('Usage: hairline.mjs --vendor <registry icons.json> | --check');
  }
}
