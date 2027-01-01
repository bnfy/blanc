#!/usr/bin/env node
// Hairline Icons in the fork (owner, December 10, 2026): every icon the fork
// draws becomes its Hairline equivalent where one fits, at the line weight of
// the Island's Blanc Blocker shield (1.4 on the 16 grid, 1.75 on the 20 grid).
//
// blanc/hairline-map.json names each drawing as the fork's sources have it and
// the Hairline icon that replaces it (`markup`), and the icons scripts build
// with createElementNS (`scripted`). blanc/hairline/icons.json holds exactly
// the icons the map uses, as Hairline's registry draws them (MIT, Copyright
// (c) 2026 Hairline UI; blanc/hairline/LICENSE).
//   node chromium/tools/hairline.mjs --vendor <icons.json from hairlineui.com/r/icons.json>
//   node chromium/tools/hairline.mjs --apply     swap the icons in the map's forkFiles
//   node chromium/tools/hairline.mjs --webui     write patch 0133, Chromium's WebUI iconsets
//   node chromium/tools/hairline.mjs --native    write patch 0134, Chromium's vector icons
//   node chromium/tools/hairline.mjs --error-pages  inline icon masks for patch 0136
//   node chromium/tools/hairline.mjs --check     also refuses a stale Android drawable
//                                                (map.android; tools/android-space-icons.mjs writes them)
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
  const names = [...map.markup, ...(map.scripted ?? [])].map(entry => entry.icon);
  for (const spec of Object.values(map.files ?? {})) {
    if (spec.icon) names.push(spec.icon);
    for (const table of [spec.sprite, spec.symbols, spec.glyphs]) if (table) names.push(...Object.values(table));
    if (spec.spacesGlyph) names.push(spec.spacesGlyph);
  }
  for (const value of Object.values(map.native?.icons ?? {})) names.push(Array.isArray(value) ? value[0] : value);
  for (const spec of Object.values(map.android?.drawables ?? {})) names.push(spec.icon);
  names.push(...(map.tabMenu ?? []), ...(map.errorPages ?? []));
  for (const set of Object.values(map.webui?.sets ?? {}))
    for (const value of Object.values(set)) names.push(Array.isArray(value) ? value[0] : value);
  return [...new Set(names)].sort();
}

const round2 = n => String(Math.round(n * 100) / 100);

// A drawing the map scales about its box's center and moves, so it fills the
// box like its neighbors (`optical` on an android drawable or a markup entry, with its reason).
// The coordinates move, not the stroke, so the line keeps the map's weight.
// Only absolute M, L, C, A and Z, as Hairline draws its paths.
export function optical(d, {scale, dy = 0}, grid) {
  const c = grid / 2, x = v => round2(c + (v - c) * scale), y = v => round2(c + (v - c) * scale + dy);
  return [...d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)].map(([, op, args]) => {
    if (!'MLCAZ'.includes(op)) throw Error(`can't scale path data with ${op}: ${d.slice(0, 60)}…`);
    const n = (args.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (op === 'Z') return 'Z';
    if (op === 'A') {
      const out = [];
      for (let i = 0; i < n.length; i += 7)
        out.push(round2(n[i] * scale), round2(n[i + 1] * scale), n[i + 2], n[i + 3], n[i + 4], x(n[i + 5]), y(n[i + 6]));
      return `A${out.join(' ')}`;
    }
    const out = [];
    for (let i = 0; i < n.length; i += 2) out.push(x(n[i]), y(n[i + 1]));
    return `${op}${out.join(' ')}`;
  }).join(' ');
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

// Error pages cannot fetch icons. Embed each SVG as a CSS mask so the
// foreground can change with the page's palette, including forced colors.
const errorIcons = path.join(root, 'blanc/error_pages/hairline.css');
function errorPageIcons(map = loadMap(), icons = loadIcons()) {
  const masks = map.errorPages.map(name => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="${map.weight[20]}" stroke-linecap="round" stroke-linejoin="round">${drawing(name, {grid: 20, icons})}</svg>`;
    return `  --hl-${name}: url("data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}");`;
  });
  return `/* Generated by chromium/tools/hairline.mjs --error-pages.
   Hairline Icons, Copyright (c) 2026 Hairline UI, MIT (blanc/hairline/LICENSE). */
:root {
${masks.join('\n')}
}
`;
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

// An entry's drawing, moved and scaled on its box when the entry says so.
function adjustedDrawing(entry, icons) {
  const grid = entry.grid ?? 16;
  const inner = drawing(entry.icon, {grid, variant: entry.variant, icons});
  if (!entry.optical) return inner;
  if (/<(mask|g|circle|rect)\b/.test(inner)) throw Error(`${entry.icon}: optical needs a drawing of paths only`);
  return inner.replace(/\bd="([^"]*)"/g, (_, d) => `d="${optical(d, entry.optical, grid)}"`);
}

// Replaces every mapped <svg> in a file's text, in HTML or inside a script's
// string (where its quotes may be escaped). Returns the new text, the map
// entries it used and every <svg> it left as it was.
export function swapIcons(text, {map = loadMap(), icons = loadIcons()} = {}) {
  const byMarkup = lookup(map);
  const byPlain = new Map(map.markup.filter(entry => entry.optical).map(entry =>
    [normalize(drawing(entry.icon, {grid: entry.grid ?? 16, variant: entry.variant, icons})), entry]));
  const used = new Set();
  const left = [];
  const out = text.replace(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g, (whole, rawAttrs, rawInner) => {
    const escaped = whole.includes('\\"');
    const unescape = s => (escaped ? s.replaceAll('\\"', '"') : s);
    // Already Hairline: swapped earlier, or drawn by a generator's own edit.
    if (/\bdata-hl="/.test(unescape(rawAttrs))) {
      // An entry's optical adjustment applies to a drawing swapped before it
      // was added, and is a no-op once applied.
      const plain = byPlain.get(normalize(unescape(rawInner)));
      if (!plain) return whole;
      const adjusted = adjustedDrawing(plain, icons);
      const svg = unescape(whole).replace(/>[\s\S]*<\/svg>$/, `>${adjusted}</svg>`);
      used.add(plain);
      return escaped ? svg.replaceAll('"', '\\"') : svg;
    }
    const entry = byMarkup.get(normalize(unescape(rawInner)));
    if (!entry) { left.push(unescape(whole)); return whole; }
    used.add(entry);
    const grid = entry.grid ?? 16;
    const inner = adjustedDrawing(entry, icons);
    let attrs = unescape(rawAttrs).replace(/\s*\bdata-hl="[^"]*"/, '');
    // A box that isn't square (a drag handle) keeps its proportions.
    const box = attrs.match(/\bviewBox="([^"]*)"/)?.[1].split(/\s+/).map(Number);
    const viewBox = entry.crop && box ? cropBox(inner, box[2], box[3], map.weight[grid]) : `0 0 ${grid} ${grid}`;
    attrs = box ? attrs.replace(/\bviewBox="[^"]*"/, `viewBox="${viewBox}"`) : ` viewBox="${viewBox}"${attrs}`;
    // A drawing whose own shapes carried the stroke keeps it on the <svg>.
    if (/\sstroke="/.test(rawInner) && !/\sstroke="/.test(attrs)) attrs += ' fill="none" stroke="currentColor"';
    if (inner.includes("'")) throw Error(`Hairline ${entry.icon} has a quote a script string can't hold`);
    const svg = `<svg data-hl="${grid}"${attrs}>${inner}</svg>`;
    return escaped ? svg.replaceAll('"', '\\"') : svg;
  }).replace(/data:image\/svg\+xml,(%3Csvg[\s\S]*?%3C\/svg%3E)/g, (whole, encoded) => {
    // An icon in CSS: a URL-encoded <svg> with single quotes. It can't take a
    // stylesheet's weight rule, so it carries Hairline's weight itself.
    const svg = encoded.replaceAll('%3C', '<').replaceAll('%3E', '>').replaceAll('%23', '#');
    const [, rawAttrs, rawInner] = svg.match(/^<svg\b([^>]*)>([\s\S]*)<\/svg>$/);
    if (/\bdata-hl='/.test(rawAttrs)) return whole;
    const entry = byMarkup.get(normalize(rawInner.replaceAll("'", '"')));
    if (!entry) { left.push(svg); return whole; }
    used.add(entry);
    const grid = entry.grid ?? 16, weight = map.weight[grid];
    const inner = drawing(entry.icon, {grid, variant: entry.variant, icons}).replaceAll('"', "'");
    const box = rawAttrs.match(/\bviewBox='([^']*)'/)[1].split(/\s+/).map(Number);
    const viewBox = entry.crop ? cropBox(inner.replaceAll("'", '"'), box[2], box[3], weight) : `0 0 ${grid} ${grid}`;
    let attrs = rawAttrs.replace(/\bviewBox='[^']*'/, `viewBox='${viewBox}'`)
      .replace(/\bstroke-width='[^']*'/, `stroke-width='${weight}'`)
      .replace(/\s*\bstroke-line(cap|join)='[^']*'/g, '');
    attrs = ` data-hl='${grid}'${attrs} stroke-linecap='round' stroke-linejoin='round'`;
    return 'data:image/svg+xml,' + `<svg${attrs}>${inner}</svg>`.replaceAll('#', '%23').replaceAll('<', '%3C').replaceAll('>', '%3E');
  });
  return {text: out, used, left};
}

// One icon as [tag, attributes] elements, the form the fork's scripts draw from.
export function shapes(name, {grid = 16, icons = loadIcons()} = {}) {
  const markup = drawing(name, {grid, icons});
  if (/<\/|<(mask|g|defs)\b/.test(markup)) throw Error(`Hairline ${name} nests elements; a shape list can't draw it`);
  return [...markup.matchAll(/<(\w+)\b([^>]*?)\/>/g)].map(([, tag, attrs]) =>
    [tag, Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]))]);
}

// An icon as one path's data, for scripts that draw only <path d>.
export function pathData(name, options) {
  return shapes(name, options).map(([tag, attrs]) => {
    if (tag !== 'path') throw Error(`Hairline ${name} draws a <${tag}>, not only paths`);
    return attrs.d;
  });
}

const ATTRIBUTION = name => `<!-- Hairline Icons "${name}" (MIT License, Copyright (c) 2026 Hairline UI), for Blanc's fork (tools/hairline.mjs). -->`;
const numberish = value => (/^-?\d+(\.\d+)?$/.test(value) ? String(Number(value)) : `'${value}'`);
export const shapesLiteral = list => `[${list.map(([tag, attrs]) =>
  `['${tag}', { ${Object.entries(attrs).map(([key, value]) => `${/^[a-z]+$/.test(key) ? key : `'${key}'`}: ${numberish(value)}`).join(', ')} }]`).join(', ')}]`;

// Replaces `from` exactly once in a derived file's text.
function once(text, from, to, where) {
  const at = text.indexOf(from);
  if (at < 0 || text.indexOf(from, at + 1) >= 0) throw Error(`${where}: expected exactly one ${JSON.stringify(from.slice(0, 80))}`);
  return text.slice(0, at) + to + text.slice(at + from.length);
}
function between(text, start, end, to, where) {
  const at = text.indexOf(start);
  const stop = text.indexOf(end, at + start.length);
  if (at < 0 || stop < 0 || text.indexOf(start, at + 1) >= 0) throw Error(`${where}: no single block from ${JSON.stringify(start)}`);
  return text.slice(0, at) + to + text.slice(stop + end.length);
}

// The bounds of a drawing's coordinates, for an icon drawn in a crop: path
// points (control points too, which only ever widen it a little), circles and
// rects.
function bounds(inner) {
  const xs = [], ys = [];
  for (const [, d] of inner.matchAll(/\bd="([^"]*)"/g)) {
    const numbers = d.match(/-?\d*\.?\d+/g).map(Number);
    numbers.forEach((n, i) => (i % 2 ? ys : xs).push(n));
  }
  for (const [, cx, cy, r] of inner.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g))
    xs.push(+cx - +r, +cx + +r), ys.push(+cy - +r, +cy + +r);
  for (const [, x, y, w, h] of inner.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g))
    xs.push(+x, +x + +w), ys.push(+y, +y + +h);
  return {x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys)};
}
// A viewBox around the drawing with the proportions of the box it replaces.
function cropBox(inner, boxW, boxH, pad) {
  const b = bounds(inner);
  const scale = Math.max((b.w + 2 * pad) / boxW, (b.h + 2 * pad) / boxH);
  const w = boxW * scale, h = boxH * scale;
  return [b.x + b.w / 2 - w / 2, b.y + b.h / 2 - h / 2, w, h].map(n => Math.round(n * 100) / 100).join(' ');
}

// Redraw icons in supplied source text. Favorites uses this to compare its
// pinned start-pins.js with the fork's shared script.
export function deriveFile(served, shipped, {map = loadMap(), icons = loadIcons()} = {}) {
  let spec = map.files?.[served];
  if (!spec) throw Error(`hairline-map.json files has no entry for ${served}`);
  if (spec.as) spec = map.files[spec.as];
  const grid = spec.grid ?? 16, weight = map.weight[grid];
  let text = shipped.toString();
  if (spec.icon) {
    // A whole SVG file, shown as an <img> or a mask: its own weight and caps.
    const root = text.match(/<svg\b([^>]*)>/);
    if (!root) throw Error(`${served}: no <svg>`);
    const attr = name => root[1].match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
    // A color the file draws in (an <img> or background can't take currentColor).
    const color = attr('stroke') ?? text.match(/\sstroke="(#[0-9a-fA-F]{3,8})"/)?.[1] ?? 'currentColor';
    const inner = drawing(spec.icon, {grid, icons});
    let viewBox = `0 0 ${grid} ${grid}`, size = '';
    if (spec.crop) {
      // Keep the file's own box (a select caret): the drawing cropped to it.
      const [, , boxW, boxH] = attr('viewBox').split(/\s+/).map(Number);
      viewBox = cropBox(inner, boxW, boxH, weight);
    }
    if (attr('width')) size = ` width="${attr('width')}" height="${attr('height')}"`;
    return `${ATTRIBUTION(spec.icon)}\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${size} fill="none" stroke="${color}" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round">\n  ${inner}\n</svg>\n`;
  }
  if (spec.sprite) {
    // An SVG sprite of <symbol>s, each drawn whole by <use>.
    for (const [id, name] of Object.entries(spec.sprite))
      text = between(text, `  <symbol id="${id}" `, '</symbol>',
        `  <symbol id="${id}" viewBox="0 0 ${grid} ${grid}">\n    <g fill="none" stroke="currentColor" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round">\n      ${drawing(name, {grid, icons}).replaceAll(`hl-${name}-`, `hl-${id}-`)}\n    </g>\n  </symbol>`, served);
    return once(text, '<svg xmlns="http://www.w3.org/2000/svg">', `${ATTRIBUTION(Object.values(spec.sprite).join('", "'))}\n<svg xmlns="http://www.w3.org/2000/svg">`, served);
  }
  if (spec.symbols) {
    // Blanc Spaces' symbols: same ids, so a Space keeps its symbol everywhere
    // it syncs; only the drawing is Hairline's, as Blancmail draws them.
    text = once(text, "// Symbol geometry is Lucide's (ISC; see THIRD-PARTY-NOTICES.md).",
      `// Symbol geometry is Hairline Icons' (MIT; see THIRD-PARTY-NOTICES.md), on Blancmail's\n// choices (fork, tools/hairline.mjs).`, served);
    const rows = Object.entries(spec.symbols).map(([id, name]) => `    ${id}: ${shapesLiteral(shapes(name, {grid, icons}))},`);
    text = between(text, '  // Each symbol is a list of SVG elements on a 24×24 grid: [tag, attributes].\n  const SYMBOLS = Object.freeze({', '\n  });',
      `  // Each symbol is a list of SVG elements on a ${grid}×${grid} grid: [tag, attributes].\n  const SYMBOLS = Object.freeze({\n${rows.join('\n')}\n  });`, served);
    text = between(text, '  // The Spaces glyph itself', '\n  ]);',
      `  // The Spaces glyph itself, not a space's symbol: Hairline's orbit, the\n  // glyph Blancmail draws for Spaces. The Island's quiet mark draws it from here.\n  const SPACES_GLYPH = Object.freeze([\n${shapes(spec.spacesGlyph, {grid, icons}).map(shape => `    ${shapesLiteral([shape]).slice(1, -1)},\n`).join('')}  ]);`, served);
    const ids = [...text.matchAll(/^ {4}(\w+): \[\[/gm)].map(m => m[1]);
    const shippedIds = [...shipped.toString().matchAll(/^ {4}(\w+): \[\[/gm)].map(m => m[1]);
    if (ids.join() !== shippedIds.join()) throw Error(`${served}: symbol ids must stay ${shippedIds.join(', ')}`);
    return text;
  }
  if (spec.glyphs) {
    // The Start Page's path-only glyphs.
    text = once(text, '  const GLYPHS = {\n', `  // Hairline Icons (MIT License, Copyright (c) 2026 Hairline UI), for Blanc's fork (tools/hairline.mjs).\n  const GLYPHS = {\n`, served);
    for (const [key, name] of Object.entries(spec.glyphs))
      text = text.replace(new RegExp(`^(    ${key}: )\\[[^\\]]*\\],$`, 'm'), (_, head) => `${head}[${pathData(name, {grid, icons}).map(d => `'${d}'`).join(', ')}],`);
    return once(text, "    svg.setAttribute('viewBox', '0 0 16 16');", `    svg.setAttribute('viewBox', '0 0 ${grid} ${grid}');\n    svg.setAttribute('data-hl', '${grid}');`, served);
  }
  throw Error(`${served}: a files entry needs icon, sprite, symbols or glyphs`);
}

// Drawings the map keeps as they are, each with its reason (no Hairline icon
// fits, or it isn't an icon).
const kept = (svg, map) => (map.keep ?? []).some(entry => svg.includes(entry.match));

// The fork's own files that draw icons are swapped in place (--apply); the
// check finds any drawing left that the map neither swaps nor keeps, and the
// weight rule in each stylesheet the map names.
const WEIGHT_BEGIN = '/* Begin Hairline weight (tools/hairline.mjs --apply). */';
const WEIGHT_END = '/* End Hairline weight. */';
export function applyForkFiles({write = false, map = loadMap(), icons = loadIcons()} = {}) {
  const problems = [];
  const islandRoot = path.join(root, 'blanc/island');
  for (const file of map.forkFiles ?? []) {
    const before = fs.readFileSync(path.join(islandRoot, file), 'utf8');
    let {text, left} = swapIcons(before, {map, icons});
    if ((map.weightCss ?? []).includes(file)) {
      const block = `${WEIGHT_BEGIN}${weightCss(map)}${WEIGHT_END}\n`;
      const at = text.indexOf(WEIGHT_BEGIN);
      text = at < 0 ? text + '\n' + block : text.slice(0, at) + block + text.slice(text.indexOf(WEIGHT_END, at) + WEIGHT_END.length + 1);
    }
    for (const svg of left.filter(svg => !kept(svg, map))) problems.push(`${file}: a drawing hairline-map.json neither swaps nor keeps: ${svg.slice(0, 160)}`);
    if (text !== before) {
      if (write) fs.writeFileSync(path.join(islandRoot, file), text);
      else problems.push(`${file}: not swapped; run tools/hairline.mjs --apply`);
    }
  }
  return problems;
}

// Chromium's WebUI iconsets (patch 0133): cr_iconset.ts draws the mapped
// Hairline icon in place of the icon with that id. The patch is generated
// from the pinned upstream copy, so it never drifts from the map.
export const WEBUI_FILE = 'ui/webui/resources/cr_elements/cr_icon/cr_iconset.ts';
export const WEBUI_PATCH = 'patches/0133-blanc-hairline-webui-icons.patch';
// Print Preview turns an icon into an image and colors only its fill, which
// would leave Hairline's currentColor lines black on the dark sidebar.
export const WEBUI_PRINT_FILE = 'chrome/browser/resources/print_preview/print_preview_utils.ts';
export function webuiPrintSource(upstream) {
  return once(upstream, '  iconElement.style.fill = fillColor;\n', `  iconElement.style.fill = fillColor;
  // Blanc: Hairline icons (patch 0133) draw with currentColor, which an
  // image would otherwise resolve to black.
  iconElement.style.color = fillColor;
`, WEBUI_PRINT_FILE);
}

// An icon as a tree of [tag, attributes, children?] elements, masks
// included, the solid drawing or the outline.
function tree(markup) {
  const rootNode = ['g', {}, []], stack = [rootNode];
  for (const [whole, close, tag, attrs, selfClosing] of markup.matchAll(/<(\/?)(\w+)\b([^>]*?)(\/?)>/g)) {
    if (close) { stack.pop(); continue; }
    const node = [tag, Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]))];
    stack.at(-1)[2].push(node);
    if (!selfClosing) { node.push([]); stack.push(node); }
  }
  return rootNode[2];
}
function webuiShapes(name, variant, grid, icons) {
  // Mask ids name the set's icon; each cr-icon draws in its own shadow root.
  return tree(drawing(name, {grid, variant, icons}));
}

export function webuiSource(upstream, {map = loadMap(), icons = loadIcons()} = {}) {
  const {grid, sets} = map.webui;
  const weight = map.weight[grid];
  const quote = value => `'${value}'`;
  const table = Object.entries(sets).map(([set, ids]) => `  '${set}': {\n${Object.entries(ids).sort(([a], [b]) => a.localeCompare(b)).map(([id, value]) => {
    const [name, variant] = Array.isArray(value) ? value : [value, 'outline'];
    const literal = ([tag, attrs, children]) =>
      `[${quote(tag)}, {${Object.entries(attrs).map(([k, v]) => `${/^[a-z]+$/.test(k) ? k : quote(k)}: ${quote(v)}`).join(', ')}}${children ? `, [${children.map(literal).join(', ')}]` : ''}]`;
    const list = webuiShapes(name, variant, grid, icons).map(literal);
    return `    '${id}': [${list.join(', ')}],  // ${name}${variant === 'solid' ? ' (solid)' : ''}\n`;
  }).join('')}  },\n`).join('');
  const block = `
// Blanc: Hairline Icons (MIT License, Copyright (c) 2026 Hairline UI,
// hairlineui.com) in place of Chromium's, at the line weight of Blancmail's
// Mac and iPhone apps (owner, December 10, 2026). Generated by
// chromium/tools/hairline.mjs --webui from chromium/blanc/hairline-map.json;
// an icon not listed keeps Chromium's drawing.
type BlancHairlineShape =
    [string, Record<string, string>, BlancHairlineShape[]?];
const BLANC_HAIRLINE_GRID: number = ${grid};
const BLANC_HAIRLINE: Record<string, Record<string, BlancHairlineShape[]>> = {
${table}};

function blancHairlineIcon(set: string, id: string): SVGGElement|null {
  const shapes = BLANC_HAIRLINE[set]?.[id];
  if (!shapes) {
    return null;
  }
  const ns = 'http://www.w3.org/2000/svg';
  const group = document.createElementNS(ns, 'g');
  group.setAttribute('fill', 'none');
  group.setAttribute('stroke', 'currentColor');
  group.setAttribute('stroke-width', '${weight}');
  group.setAttribute('stroke-linecap', 'round');
  group.setAttribute('stroke-linejoin', 'round');
  const append = (parent: Element, list: BlancHairlineShape[]) => {
    for (const [tag, attrs, children] of list) {
      const node = document.createElementNS(ns, tag);
      for (const [key, value] of Object.entries(attrs)) {
        node.setAttribute(key, value);
      }
      if (children) {
        append(node, children);
      }
      parent.appendChild(node);
    }
  };
  append(group, shapes);
  return group;
}
`;
  const edits = [
    ["const APPLIED_ICON_CLASS: string = 'cr-iconset-svg-icon_';\n", "const APPLIED_ICON_CLASS: string = 'cr-iconset-svg-icon_';\n" + block],
    [`    const svgClone = this.$.baseSvg.cloneNode(true) as SVGElement;
    const content = sourceSvg.cloneNode(true) as SVGGElement;
    content.removeAttribute('id');
    const contentViewBox = content.getAttribute('viewBox');
    if (contentViewBox) {
      svgClone.setAttribute('viewBox', contentViewBox);
    }
`, `    const svgClone = this.$.baseSvg.cloneNode(true) as SVGElement;
    const blancIcon = blancHairlineIcon(this.name, id);
    const content = blancIcon || sourceSvg.cloneNode(true) as SVGGElement;
    content.removeAttribute('id');
    const contentViewBox = content.getAttribute('viewBox');
    if (contentViewBox) {
      svgClone.setAttribute('viewBox', contentViewBox);
    }
    if (blancIcon) {
      svgClone.setAttribute(
          'viewBox', \`0 0 \${BLANC_HAIRLINE_GRID} \${BLANC_HAIRLINE_GRID}\`);
    }
`],
  ];
  let text = upstream;
  for (const [from, to] of edits) text = once(text, from, to, WEBUI_FILE);
  return text;
}

// The patch, as git writes it, from the pinned upstream copies to
// webuiSource and webuiPrintSource.
export async function webuiPatch() {
  const {execFileSync} = await import('node:child_process');
  const os = await import('node:os');
  const files = [[WEBUI_FILE, webuiSource], [WEBUI_PRINT_FILE, webuiPrintSource]];
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-hairline-'));
  try {
    const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false', ...args], {cwd: work, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
    git('init', '-q');
    for (const [file, source] of files) {
      const upstream = fs.readFileSync(path.join(root, 'upstream', file), 'utf8');
      fs.mkdirSync(path.join(work, path.dirname(file)), {recursive: true});
      fs.writeFileSync(path.join(work, file), upstream);
      git('add', file);
      fs.writeFileSync(path.join(work, file), source(upstream));
    }
    return git('diff', '--no-color', '--no-ext-diff', ...files.map(([file]) => file));
  } finally {
    fs.rmSync(work, {recursive: true, force: true});
  }
}

// Chromium's vector icons (patch 0134): each mapped .icon file becomes the
// Hairline icon at a 20 and a 16 canvas, as Chromium's path commands.
export const NATIVE_PATCH = 'patches/0134-blanc-hairline-native-icons.patch';
export const NATIVE_JOIN_FILE = 'ui/gfx/paint_vector_icon.cc';

const num = value => {
  const n = Math.round(Number(value) * 100) / 100;
  if (!Number.isFinite(n)) throw Error(`Not a number: ${value}`);
  return Number.isInteger(n) ? String(n) : `${n}f`;
};

// An SVG path's data as absolute MOVE_TO, LINE_TO, CUBIC_TO, QUADRATIC_TO,
// ARC_TO and CLOSE commands.
export function pathCommands(d) {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const out = [];
  let i = 0, cmd = null, x = 0, y = 0, sx = 0, sy = 0, cx = null, cy = null, qx = null, qy = null;
  const next = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
    else if (!cmd) throw Error(`Path data starts with a number: ${d}`);
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') { out.push('CLOSE'); x = sx; y = sy; cx = cy = qx = qy = null; cmd = null; continue; }
    if (C === 'M') { x = ox + next(); y = oy + next(); sx = x; sy = y; out.push(`MOVE_TO, ${num(x)}, ${num(y)}`); cmd = rel ? 'l' : 'L'; cx = cy = qx = qy = null; continue; }
    if (C === 'L') { x = ox + next(); y = oy + next(); out.push(`LINE_TO, ${num(x)}, ${num(y)}`); cx = cy = qx = qy = null; continue; }
    if (C === 'H') { x = ox + next(); out.push(`LINE_TO, ${num(x)}, ${num(y)}`); cx = cy = qx = qy = null; continue; }
    if (C === 'V') { y = oy + next(); out.push(`LINE_TO, ${num(x)}, ${num(y)}`); cx = cy = qx = qy = null; continue; }
    if (C === 'C' || C === 'S') {
      let x1, y1;
      if (C === 'C') { x1 = ox + next(); y1 = oy + next(); } else { x1 = cx === null ? x : 2 * x - cx; y1 = cy === null ? y : 2 * y - cy; }
      const x2 = ox + next(), y2 = oy + next(); x = ox + next(); y = oy + next();
      out.push(`CUBIC_TO, ${[x1, y1, x2, y2, x, y].map(num).join(', ')}`); cx = x2; cy = y2; qx = qy = null; continue;
    }
    if (C === 'Q' || C === 'T') {
      let x1, y1;
      if (C === 'Q') { x1 = ox + next(); y1 = oy + next(); } else { x1 = qx === null ? x : 2 * x - qx; y1 = qy === null ? y : 2 * y - qy; }
      x = ox + next(); y = oy + next();
      out.push(`QUADRATIC_TO, ${[x1, y1, x, y].map(num).join(', ')}`); qx = x1; qy = y1; cx = cy = null; continue;
    }
    if (C === 'A') {
      const rx = next(), ry = next(), rot = next(), large = next(), sweep = next();
      x = ox + next(); y = oy + next();
      out.push(`ARC_TO, ${[rx, ry, rot].map(num).join(', ')}, ${large ? 1 : 0}, ${sweep ? 1 : 0}, ${num(x)}, ${num(y)}`); cx = cy = qx = qy = null; continue;
    }
    throw Error(`Unsupported path command ${cmd}`);
  }
  return out;
}

// One element's geometry as commands.
function shapeCommands([tag, a]) {
  if (tag === 'path') return pathCommands(a.d);
  if (tag === 'circle') return [`CIRCLE, ${num(a.cx)}, ${num(a.cy)}, ${num(a.r)}`];
  if (tag === 'ellipse') return [`OVAL, ${num(a.cx)}, ${num(a.cy)}, ${num(a.rx)}, ${num(a.ry)}`];
  if (tag === 'rect') return [`ROUND_RECT, ${num(a.x ?? 0)}, ${num(a.y ?? 0)}, ${num(a.width)}, ${num(a.height)}, ${num(a.rx ?? a.ry ?? 0)}`];
  if (tag === 'line') return [`MOVE_TO, ${num(a.x1)}, ${num(a.y1)}`, `LINE_TO, ${num(a.x2)}, ${num(a.y2)}`];
  if (tag === 'polyline' || tag === 'polygon') {
    const p = a.points.trim().split(/[\s,]+/).map(Number), out = [];
    for (let k = 0; k < p.length; k += 2) out.push(`${k ? 'LINE_TO' : 'MOVE_TO'}, ${num(p[k])}, ${num(p[k + 1])}`);
    if (tag === 'polygon') out.push('CLOSE');
    return out;
  }
  throw Error(`Unsupported element <${tag}>`);
}

// The paths of one drawing: [{fill, stroke, clear, commands}], strokes at weight
// unless an element sets its own width. A masked group draws first, then its
// mask's black shapes clear it, then everything else draws.
function iconPaths(markup, weight) {
  const nodes = tree(markup), masks = new Map(), first = [], rest = [];
  const paint = (node, list, clear = false) => {
    const [tag, a, children] = node;
    if (tag === 'g') { for (const child of children ?? []) paint(child, list, clear); return; }
    const fill = clear ? a.fill === '#000' : a.fill === 'currentColor';
    const stroke = clear ? a.stroke === '#000' : a.stroke !== 'none';
    const width = a['stroke-width'] !== undefined ? Number(a['stroke-width']) : weight;
    const commands = shapeCommands(node);
    if (fill) list.push({fill: true, clear, commands});
    if (stroke) list.push({stroke: width, clear, commands});
  };
  for (const node of nodes) if (node[0] === 'mask') masks.set(node[1].id, node[2]);
  const masked = nodes.filter(node => node[0] === 'g' && node[1].mask);
  if (masked.length > 1) throw Error('More than one masked group');
  for (const node of masked) {
    paint(['g', {}, node[2]], first);
    const shapes = masks.get(node[1].mask.replace(/^url\(#|\)$/g, ''));
    if (!shapes) throw Error(`Missing mask ${node[1].mask}`);
    const [reveal, ...hide] = shapes;
    if (reveal[0] !== 'rect' || reveal[1].fill !== '#fff') throw Error('A mask must start by revealing the whole canvas');
    for (const shape of hide) paint(shape, first, true);
  }
  for (const node of nodes) if (node[0] !== 'mask' && !(node[0] === 'g' && node[1].mask)) paint(node, rest);
  return [...first, ...rest];
}

export function nativeIcon(original, value, {map = loadMap(), icons = loadIcons()} = {}) {
  const [name, variant] = Array.isArray(value) ? value : [value, 'outline'];
  const header = original.match(/^(?:\/\/[^\n]*\n)+/)?.[0] ?? '';
  const flips = /^\s*FLIPS_IN_RTL\s*,/m.test(original);
  const reps = [20, 16].map(grid => {
    const lines = [`CANVAS_DIMENSIONS, ${grid},`];
    if (flips) lines.push('FLIPS_IN_RTL,');
    iconPaths(drawing(name, {grid, variant, icons}), map.weight[grid]).forEach((path, index) => {
      if (index) lines.push('NEW_PATH,');
      if (path.clear) lines.push('PATH_MODE_CLEAR,');
      if (path.stroke !== undefined) lines.push(`STROKE, ${num(path.stroke)},`);
      for (const command of path.commands) lines.push(`${command},`);
    });
    lines[lines.length - 1] = lines.at(-1).replace(/,$/, '');
    return lines.join('\n');
  });
  const credit = map.custom?.[name]
    ? `// Blanc: ${name}${variant === 'solid' ? ' (solid)' : ''}, drawn for Blanc in Hairline Icons' style (MIT\n// License, part of Blanc), generated by chromium/tools/hairline.mjs`
    : `// Blanc: Hairline Icons' ${name}${variant === 'solid' ? ' (solid)' : ''} (MIT License, Copyright (c)\n// 2026 Hairline UI, hairlineui.com), generated by chromium/tools/hairline.mjs`;
  return `${header}${credit}
// --native from chromium/blanc/hairline-map.json.

${reps.join('\n\n')}
`;
}

export function nativeSources(read, {map = loadMap(), icons = loadIcons()} = {}) {
  const files = {};
  for (const [file, value] of Object.entries(map.native.icons)) files[file] = nativeIcon(read(file), value, {map, icons});
  files[NATIVE_JOIN_FILE] = once(read(NATIVE_JOIN_FILE),
    '      flags_array.back().setStrokeCap(cc::PaintFlags::kRound_Cap);\n',
    '      flags_array.back().setStrokeCap(cc::PaintFlags::kRound_Cap);\n' +
    '      // Blanc: round joins, as Hairline Icons draw (patch 0134).\n' +
    '      flags_array.back().setStrokeJoin(cc::PaintFlags::kRound_Join);\n', NATIVE_JOIN_FILE);
  return files;
}

// A patch from the pinned upstream copies to the given sources, as git writes it.
async function upstreamPatch(sources) {
  const {execFileSync} = await import('node:child_process');
  const os = await import('node:os');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-hairline-'));
  try {
    const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false', ...args], {cwd: work, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024});
    git('init', '-q');
    const files = Object.keys(sources).sort();
    for (const file of files) {
      fs.mkdirSync(path.join(work, path.dirname(file)), {recursive: true});
      fs.copyFileSync(path.join(root, 'upstream', file), path.join(work, file));
    }
    git('add', '--', ...files);
    for (const file of files) fs.writeFileSync(path.join(work, file), sources[file]);
    return git('diff', '--no-color', '--no-ext-diff', '--', ...files);
  } finally {
    fs.rmSync(work, {recursive: true, force: true});
  }
}

export async function nativePatch() {
  return upstreamPatch(nativeSources(file => fs.readFileSync(path.join(root, 'upstream', file), 'utf8')));
}

// The icons, as Hairline's registry draws them, for exactly the names the map
// uses.
export function vendor(registry, map = loadMap()) {
  const bytes = fs.readFileSync(registry);
  const parsed = JSON.parse(bytes);
  const byName = new Map(parsed.files.map(file => [path.basename(file.path, '.tsx'), file.content]));
  const icons = {};
  for (const name of mapIconNames(map)) {
    const custom = map.custom?.[name];
    if (custom) {
      if (byName.has(name)) throw Error(`${name}: a custom icon can't take a Hairline icon's name`);
      icons[name] = Object.fromEntries(['o16', 's16', 'o20', 's20'].map(key => [key, custom[key]]));
      continue;
    }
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
    for (const [key, edits] of Object.entries(map.fixes?.[name] ?? {})) {
      if (key === 'why') continue;
      for (const [from, to] of edits) {
        if (drawings[key].split(from).length !== 2) throw Error(`${name} ${key}: the fix's from text must occur once`);
        drawings[key] = drawings[key].replace(from, to);
      }
    }
    icons[name] = drawings;
  }
  return {
    about: 'Hairline Icons, MIT, Copyright (c) 2026 Hairline UI (LICENSE beside this file). The icons tools/hairline.mjs vendors for blanc/hairline-map.json, as the registry draws them but for the corrections in its fixes, and the icons its custom section draws for Blanc.',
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
    if (entry.optical && (!(entry.optical.scale > 0) || typeof (entry.optical.dy ?? 0) !== 'number' || !entry.optical.why))
      throw Error(`hairline-map.json markup ${entry.icon}.optical needs a scale above 0, a numeric dy and why`);
    if (entry.grid && !(String(entry.grid) in map.weight)) throw Error(`${entry.icon}: no weight for grid ${entry.grid}`);
  }
  for (const [served, spec] of Object.entries(map.files ?? {}))
    if (!(spec.what || spec.as) || (spec.as && !map.files[spec.as])) throw Error(`hairline-map.json files.${served} needs what (or as, naming another entry)`);
  for (const entry of map.scripted ?? [])
    if (!entry.what || !entry.icon || !entry.where) throw Error(`hairline-map.json scripted entry needs what, icon and where: ${JSON.stringify(entry)}`);
  for (const [name, custom] of Object.entries(map.custom ?? {})) {
    if (name === 'about') continue;
    if (!custom.why) throw Error(`hairline-map.json custom.${name} needs why`);
    for (const key of ['o16', 's16', 'o20', 's20'])
      if (!custom[key] || (wanted.includes(name) && icons.icons[name]?.[key] !== custom[key])) throw Error(`custom ${name} ${key} isn't in blanc/hairline/icons.json; run --vendor`);
  }
  if (map.android) {
    const {symbols, symbolSize, symbolColor, drawables} = map.android;
    if (!map.files?.[symbols]?.symbols || !(symbolSize > 0) || !/^#[0-9A-F]{8}$/.test(symbolColor ?? ''))
      throw Error('hairline-map.json android needs symbols (a files entry with symbols), symbolSize and an #AARRGGBB symbolColor');
    for (const [name, spec] of Object.entries(drawables ?? {}))
      if (!/^blanc_[a-z0-9_]+$/.test(name) || !spec.what || !spec.icon || !(spec.size > 0) || !/^#[0-9A-F]{8}$/.test(spec.color ?? ''))
        throw Error(`hairline-map.json android.drawables.${name} needs what, icon, size and an #AARRGGBB color`);
    for (const [name, spec] of Object.entries(drawables ?? {}))
      if (spec.optical && (!(spec.optical.scale > 0) || typeof (spec.optical.dy ?? 0) !== 'number' || !spec.optical.why))
        throw Error(`hairline-map.json android.drawables.${name}.optical needs a scale above 0, a numeric dy and why`);
  }
  for (const [name, fix] of Object.entries(map.fixes ?? {})) {
    if (name === 'about') continue;
    if (!fix.why) throw Error(`hairline-map.json fixes.${name} needs why`);
    for (const [key, edits] of Object.entries(fix)) {
      if (key === 'why') continue;
      const drawn = icons.icons[name]?.[key] ?? '';
      for (const [from, to] of edits)
        if (drawn.includes(from) || !drawn.includes(to)) throw Error(`${name} ${key}: the fix isn't in blanc/hairline/icons.json; run --vendor`);
    }
  }
  lookup(map);
  return wanted.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--vendor' && args[1]) {
    fs.writeFileSync(iconsPath, JSON.stringify(vendor(args[1]), null, 2) + '\n');
    console.log(`Vendored ${mapIconNames().length} Hairline icons`);
  } else if (args[0] === '--apply') {
    const problems = applyForkFiles({write: true});
    if (problems.length) throw Error(problems.join('\n'));
    console.log(`Swapped the icons in ${loadMap().forkFiles.length} fork files`);
  } else if (args[0] === '--native') {
    fs.writeFileSync(path.join(root, NATIVE_PATCH), await nativePatch());
    console.log(`Wrote ${NATIVE_PATCH}`);
  } else if (args[0] === '--webui') {
    fs.writeFileSync(path.join(root, WEBUI_PATCH), await webuiPatch());
    console.log(`Wrote ${WEBUI_PATCH}`);
  } else if (args[0] === '--error-pages') {
    fs.writeFileSync(errorIcons, errorPageIcons());
    console.log(`Wrote ${errorIcons}`);
  } else if (args[0] === '--check') {
    const problems = applyForkFiles();
    if (loadMap().android) {
      // Its own process: it imports this module, which is still running here.
      const {spawnSync} = await import('node:child_process');
      const android = spawnSync(process.execPath, [path.join(root, 'tools/android-space-icons.mjs'), '--check'], {encoding: 'utf8'});
      if (android.status !== 0) problems.push(android.stderr.trim() || 'Android drawables are stale; run tools/android-space-icons.mjs');
    }
    if (fs.readFileSync(path.join(root, WEBUI_PATCH), 'utf8') !== await webuiPatch()) problems.push(`${WEBUI_PATCH} is stale; run tools/hairline.mjs --webui`);
    if (fs.readFileSync(path.join(root, NATIVE_PATCH), 'utf8') !== await nativePatch()) problems.push(`${NATIVE_PATCH} is stale; run tools/hairline.mjs --native`);
    if (fs.readFileSync(errorIcons, 'utf8') !== errorPageIcons()) problems.push('Error icons are stale. Run tools/hairline.mjs --error-pages');
    if (problems.length) throw Error(problems.join('\n'));
    console.log(`Hairline: ${check()} icons vendored, every one the map uses; fork files swapped`);
  } else {
    throw Error('Usage: hairline.mjs --vendor <registry icons.json> | --apply | --webui | --native | --error-pages | --check');
  }
}
