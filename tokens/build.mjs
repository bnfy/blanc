// Blanc design-token generator (substrate S2).
//
//   node tokens/build.mjs           emit tokens/generated/{Tokens.swift,Tokens.kt,tokens.css,visual-themes.css}
//   node tokens/build.mjs --check   verify: (1) the live desktop CSS (styles.css /
//                                   pages.css) has not drifted from tokens.json, and
//                                   (2) the generated files are up to date. Exit 1 on drift.
//
// One source (tokens/tokens.json), many consumers. Desktop CSS is *guarded* here
// rather than rewritten (the chrome CSS can't be visually re-verified from a
// headless build); the mobile Swift/Kotlin files ARE generated, so the palette
// never has to be hand-copied into two more languages.

import { androidSpec, androidThemes } from './android.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'tokens', 'tokens.json');
const OUT = path.join(ROOT, 'tokens', 'generated');

const spec = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const isThemed = (t) => 'light' in t.values;
const forConsumer = (c) => spec.tokens.filter((t) => t.consumers.includes(c));
const camel = (n) => n.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

// ---- expected token maps per scope, from the source ----
function expected(consumer) {
  const light = new Map(), dark = new Map(), priv = new Map();
  for (const t of forConsumer(consumer)) {
    light.set(t.name, isThemed(t) ? t.values.light : t.values.common);
    if (isThemed(t)) { dark.set(t.name, t.values.dark); priv.set(t.name, t.values.private); }
  }
  return { light, dark, private: priv };
}

// ---- parse the :root / dark / private blocks out of a live CSS file ----
function parseCss(cssRaw) {
  // Strip comments first so a commented-out `--token: value;` (or a comment
  // containing `}`/`:root`) can't be parsed as a live declaration and let real
  // drift pass silently.
  const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, '');
  const bare = [...css.matchAll(/:root\s*\{([^}]*)\}/g)].map((m) => m[1]); // [0]=light, [1]=dark inner
  const priv = css.match(/:root\[data-theme="private"\]\s*\{([^}]*)\}/);
  const decls = (block) => {
    const map = new Map();
    for (const m of (block ?? '').matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) map.set(m[1], m[2].trim());
    return map;
  };
  return { light: decls(bare[0]), dark: decls(bare[1]), private: decls(priv?.[1]) };
}

function diffMaps(exp, act) {
  const problems = [];
  for (const [k, v] of exp) {
    if (!act.has(k)) problems.push(`  missing --${k} (expected "${v}")`);
    else if (act.get(k) !== v) problems.push(`  --${k}: css has "${act.get(k)}", source says "${v}"`);
  }
  for (const k of act.keys()) if (!exp.has(k)) problems.push(`  unexpected --${k}="${act.get(k)}" not in source`);
  return problems;
}

// ---- Blanc 2.0 (DESIGN-SYSTEM.md §3), separate from the Electron guard ----
const kebab = name => name.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
function wash(hex, opacity) {
  const rgb = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16));
  return `rgb(${rgb.join(' ')} / ${opacity})`;
}

function palette(id, appearance, theme = spec.visualThemes[id]) {
  const light = appearance === 'light';
  const priv = appearance === 'private';
  // §3.2 changes only the four planes. "One perceptual step" has no
  // numerical definition. Use the three specified Champagne values and
  // the signed-off workbench's darker plane swatches for the other steps.
  // Muted Blues' mutedSurface is #0E1419 (owner, December 11, 2026), one
  // step darker than Dark #141C23; the workbench's #18222B was lighter.
  const colors = priv ? { ...theme.dark, ...theme.privatePlanes } : theme[appearance];
  // MailThemeTokens.swift washBase uses secondary except for Muted Blues
  // (slate700 in Light and slate300 in Dark, also in the Phase 0 workbench).
  const base = id === 'muted-blues' ? colors.washBase : colors.secondary;
  const cardBorder = wash(base, light ? 0.09 : 0.14);
  const raisedEdge = id === 'monochrome' ? colors.separator
    : id === 'muted-blues' ? cardBorder : wash(colors.secondary, 0.18);
  return {
    ...colors,
    rowHover: colors.rowHover === null ? 'transparent' : colors.rowHover,
    washBase: base,
    subtleFill: wash(base, light ? 0.055 : 0.07),
    hairline: wash(base, 0.14),
    cardBorder,
    raisedEdge,
    cardShadow: `0 4px 12px rgb(0 0 0 / ${light ? 0.06 : 0.22})`,
    ...(priv && { privateEdge: `1px dashed ${raisedEdge}` }),
  };
}

const visualThemes = Object.keys(spec.visualThemes).map(id => [
  id, spec.themes.map(mode => [mode, palette(id, mode)]),
]);

// Explicit appearance wins. The fork normally sets only Private, leaving
// Light and Dark to the system, including live appearance changes.
function genVisualCss() {
  const aliases = {
    bg: 'canvas', 'surface-raised': 'surface', border: 'separator',
    text: 'ink', 'text-dim': 'secondary', 'accent-dim': 'subtle-fill', 'row-selected': 'selected',
    'sunrise-bg': 'canvas', 'sunrise-surface': 'muted-surface', 'sunrise-surface-raised': 'surface',
    'sunrise-border': 'separator', 'sunrise-text': 'ink', 'sunrise-text-dim': 'secondary',
    'sunrise-accent': 'accent', 'sunrise-accent-dim': 'subtle-fill',
  };
  let out = '/* GENERATED by tokens/build.mjs from tokens/tokens.json. */\n:root {\n';
  for (const [name, target] of Object.entries(aliases)) out += `  --${name}: var(--${target});\n`;
  for (const t of spec.tokens.filter(t => t.name.startsWith('space-'))) {
    out += `  --${t.name}: ${t.values.common.toUpperCase()};\n`;
  }
  out += '}\n';
  const shadows = spec.tokens.filter(t => ['shadow-island-resting', 'shadow-island-float', 'shadow-popover'].includes(t.name));
  const suffix = mode => mode === 'light' ? '' : `[data-theme="${mode}"]`;
  let systemDark = '';
  for (const mode of spec.themes) {
    const declarations = shadows.map(t => `  --${t.name}: ${t.values[mode]};\n`).join('');
    out += `\n:root${suffix(mode)} {\n${declarations}}\n`;
    if (mode === 'dark') systemDark += `:root:not([data-theme]) {\n${declarations}}\n`;
  }
  for (const [id, modes] of visualThemes) {
    const selectors = [`:root[data-visual-theme="${id}"]`];
    if (id === spec.defaultVisualTheme) selectors.unshift(':root:not([data-visual-theme])');
    for (const [alias, target] of Object.entries(spec.visualThemeAliases)) {
      if (target === id) selectors.unshift(`:root[data-visual-theme="${alias}"]`);
    }
    for (const [mode, colors] of modes) {
      const declarations = Object.entries(colors).map(([key, value]) =>
        `  --${kebab(key)}: ${value ?? 'initial'};\n`).join('');
      const block = ending => '\n' + selectors.map(s => s + ending).join(',\n') + ' {\n' + declarations + '}\n';
      // A private tab's hover card can appear over an ordinary active tab.
      if (mode === 'private') out += '\n' + selectors.map(s => s + ' [data-private="true"]').join(',\n') + ',';
      out += block(suffix(mode));
      if (mode === 'dark') systemDark += block(':not([data-theme])');
      // Native Island glass over a dark band in a light Island (host.js
      // setNativeGlass): the marked surface takes Dark's colors. The aliases
      // and the glass inks resolve at :root, so they're restated here.
      if (mode === 'dark') {
        const glass = `  --glass-secondary: color-mix(in srgb, ${colors.ink} 55%, ${colors.secondary});\n`
          + `  --glass-accent: ${colors.accent};\n`;
        out += '\n' + selectors.map(s => s + ' [data-glass-dark]').join(',\n') + ' {\n  color-scheme: dark;\n'
          + declarations + Object.entries(aliases).map(([name, target]) => `  --${name}: var(--${target});\n`).join('')
          + glass + '}\n';
      }
    }
  }
  return out + '\n@media (prefers-color-scheme: dark) {\n' + systemDark.replace(/^(?=.)/gm, '  ') + '}\n';
}

// Pages Chromium draws outside WebUI (network error pages, warnings, the PDF
// viewer and Print Preview's canvas) can't read the color mixer. The browser
// names the profile's theme in data-visual-theme, data-blanc-scheme="dark"
// forces dark (the PDF viewer) and data-blanc-private="true" takes the Private
// planes. --blanc-page-accent is the Light accent, for marks drawn on paper.
function genPageThemesCss() {
  const roles = ['canvas', 'paper', 'surface', 'mutedSurface', 'selected', 'ink',
    'secondary', 'glyph', 'accent', 'onAccent', 'separator'];
  const block = (selectors, colors, pageAccent) => selectors.join(',\n') + ' {\n' +
    roles.map(role => `  --blanc-${kebab(role)}: ${colors[role]};\n`).join('') +
    `  --blanc-page-accent: ${pageAccent};\n}\n`;
  const sections = { light: '', dark: '', forced: '', private: '' };
  for (const [id, theme] of Object.entries(spec.visualThemes)) {
    const own = scope => [`:root${scope}[data-visual-theme="${id}"]`]
      .concat(id === spec.defaultVisualTheme ? [`:root${scope}`] : []).reverse();
    const pageAccent = theme.light.accent;
    sections.light += block(own(''), theme.light, pageAccent);
    sections.dark += block(own(''), theme.dark, pageAccent);
    sections.forced += block(own('[data-blanc-scheme="dark"]'), theme.dark, pageAccent);
    sections.private += block(own('[data-blanc-private="true"]'), { ...theme.dark, ...theme.privatePlanes }, pageAccent);
  }
  return '/* GENERATED by tokens/build.mjs from tokens/tokens.json. Colors for the\n' +
    ' * pages Chromium draws outside WebUI; see genPageThemesCss(). */\n' + sections.light +
    '\n@media (prefers-color-scheme: dark) {\n' + sections.dark.replace(/^(?=.)/gm, '  ') + '}\n\n' +
    sections.forced + '\n' + sections.private;
}

// Keep the original BlancTokens API intact. Index the additional palettes
// by visual theme id, the existing appearance enum and semantic role.
function genVisualMaps(swift, scopes) {
  const [open, pair, close] = swift ? ['[', ': ', ']'] : ['mapOf(', ' to ', ')'];
  const prefix = swift ? 'public static let' : 'val';
  const type = swift ? ': [String: [BlancTheme: [String: String]]]' : '';
  const strings = (obj, indent) => Object.entries(obj)
    .filter(([, value]) => value !== null)
    .map(([key, value]) => indent + JSON.stringify(key) + pair + JSON.stringify(value))
    .join(',\n');
  let out = `    ${prefix} defaultVisualTheme = "${spec.defaultVisualTheme}"\n`;
  out += `    ${prefix} visualThemeAliases = ${open}\n${strings(spec.visualThemeAliases, '        ')}\n    ${close}\n`;
  out += `    ${prefix} visualThemes${type} = ${open}\n`;
  out += visualThemes.map(([id, modes]) => {
    const entries = modes.map(([mode, colors]) => {
      const key = (swift ? '.' : 'BlancTheme.') + scopes[mode];
      return `            ${key}${pair}${open}\n${strings(colors, '                ')}\n            ${close}`;
    });
    return `        "${id}"${pair}${open}\n${entries.join(',\n')}\n        ${close}`;
  }).join(',\n');
  return out + `\n    ${close}\n`;
}

// ---- generators ----
function genCss() {
  let out = '/* GENERATED from tokens/tokens.json — reference for a future flip to\n' +
            '   codegen. The live styles.css / pages.css are hand-written and guarded\n' +
            '   against drift by `npm run tokens:check`, not overwritten by this file. */\n';
  for (const consumer of Object.keys(spec.consumers)) {
    const toks = forConsumer(consumer);
    const line = (t, scope) => `  --${t.name}: ${scope === 'common' ? t.values.common : t.values[scope]};`;
    out += `\n/* ${consumer} — ${spec.consumers[consumer]} */\n:root {\n`;
    out += toks.map((t) => line(t, isThemed(t) ? 'light' : 'common')).join('\n') + '\n}\n';
    const themed = toks.filter(isThemed);
    out += `@media (prefers-color-scheme: dark) {\n  :root {\n`;
    out += themed.map((t) => '  ' + line(t, 'dark')).join('\n') + '\n  }\n}\n';
    out += `:root[data-theme="private"] {\n`;
    out += themed.map((t) => line(t, 'private')).join('\n') + '\n}\n';
  }
  return out;
}

function genSwift() {
  const themed = spec.tokens.filter(isThemed);
  const common = spec.tokens.filter((t) => !isThemed(t));
  const scopeCase = { light: 'light', dark: 'dark', private: 'privateBrowsing' };
  let out = '// GENERATED by tokens/build.mjs from tokens/tokens.json — do not edit by hand.\n' +
            '// Blanc design tokens; values mirror the desktop CSS custom properties.\n' +
            '// Colors are hex/rgba strings; wrap them in Color/UIColor at the call site.\n\n' +
            'import Foundation\n\n' +
            'public enum BlancTheme: String, CaseIterable {\n    case light\n    case dark\n    case privateBrowsing\n}\n\n' +
            'public enum BlancTokens {\n';
  for (const t of themed) {
    out += `    public static func ${camel(t.name)}(_ theme: BlancTheme) -> String {\n        switch theme {\n`;
    for (const s of spec.themes) out += `        case .${scopeCase[s]}: return ${JSON.stringify(t.values[s])}\n`;
    out += '        }\n    }\n';
  }
  for (const t of common) out += `    public static let ${camel(t.name)} = ${JSON.stringify(t.values.common)}\n`;
  out += genVisualMaps(true, scopeCase);
  out += genSwiftPalette();
  out += '}\n';
  return out;
}

// Typed palette over visualThemes (Swift only; Kotlin and CSS ignore it). A
// role that isn't #RRGGBB (Muted Blues' null rowHover, which CSS draws as
// transparent) falls back to the plane's surface, so every field is hex.
const PALETTE_ROLES = ['accent', 'canvas', 'glyph', 'ink', 'mutedSurface', 'onAccent', 'paper',
  'rowHover', 'secondary', 'selected', 'separator', 'surface', 'toggleOn'];
const HEX6 = /^#[0-9A-Fa-f]{6}$/;
function genSwiftPalette() {
  const ids = Object.keys(spec.visualThemes);
  const swiftCase = id => id.replace(/-(\w)/g, (_, c) => c.toUpperCase());
  let out = '';
  out += `}\n\npublic enum BlancVisualTheme: String, CaseIterable {\n`;
  for (const id of ids) {
    out += swiftCase(id) === id ? `    case ${id}\n` : `    case ${swiftCase(id)} = "${id}"\n`;
  }
  out += `\n    public static let defaultTheme: BlancVisualTheme = .${swiftCase(spec.defaultVisualTheme)}\n\n`;
  out += `    /// Canonical id or legacy alias, as stored in synced settings.\n`;
  out += `    public init?(syncValue: String) {\n`;
  out += `        let canonical = BlancTokens.visualThemeAliases[syncValue] ?? syncValue\n`;
  out += `        self.init(rawValue: canonical)\n    }\n\n`;
  out += `    /// Untranslated theme name.\n    public var name: String {\n        switch self {\n`;
  for (const id of ids) out += `        case .${swiftCase(id)}: return ${JSON.stringify(spec.visualThemes[id].name)}\n`;
  out += `        }\n    }\n}\n\n`;
  out += `public struct BlancPalette {\n`;
  out += PALETTE_ROLES.map(r => `    public let ${r}: String\n`).join('');
  out += `}\n\nextension BlancTokens {\n`;
  out += `    public static func palette(_ theme: BlancVisualTheme, _ plane: BlancTheme) -> BlancPalette {\n`;
  out += `        switch theme {\n`;
  const planeCase = { light: 'light', dark: 'dark', private: 'privateBrowsing' };
  for (const id of ids) {
    const t = spec.visualThemes[id];
    out += `        case .${swiftCase(id)}:\n            switch plane {\n`;
    for (const mode of spec.themes) {
      const colors = mode === 'private' ? { ...t.dark, ...t.privatePlanes } : t[mode];
      const value = role => {
        const v = colors[role] ?? colors.surface;
        if (!HEX6.test(v) || !HEX6.test(colors.surface)) throw new Error(`palette: ${id} ${mode} ${role} is not #RRGGBB`);
        return JSON.stringify(v);
      };
      out += `            case .${planeCase[mode]}:\n                return BlancPalette(\n`;
      out += PALETTE_ROLES.map(r => `                    ${r}: ${value(r)}`).join(',\n') + '\n                )\n';
    }
    out += `            }\n`;
  }
  out += `        }\n    }\n`;
  return out;
}

function genKotlin() {
  const themed = spec.tokens.filter(isThemed);
  const common = spec.tokens.filter((t) => !isThemed(t));
  const scopeEnum = { light: 'LIGHT', dark: 'DARK', private: 'PRIVATE' };
  let out = '// GENERATED by tokens/build.mjs from tokens/tokens.json — do not edit by hand.\n' +
            '// Blanc design tokens; values mirror the desktop CSS custom properties.\n' +
            '// Colors are hex/rgba strings; wrap them in Color at the call site.\n\n' +
            'package me.bnfy.blanc.tokens\n\n' +
            'enum class BlancTheme { LIGHT, DARK, PRIVATE }\n\n' +
            'object BlancTokens {\n';
  for (const t of themed) {
    out += `    fun ${camel(t.name)}(theme: BlancTheme): String = when (theme) {\n`;
    for (const s of spec.themes) out += `        BlancTheme.${scopeEnum[s]} -> ${JSON.stringify(t.values[s])}\n`;
    out += '    }\n';
  }
  for (const t of common) out += `    const val ${camel(t.name)}: String = ${JSON.stringify(t.values.common)}\n`;
  out += genVisualMaps(false, scopeEnum);
  out += '}\n';
  return out;
}

const ARTIFACTS = { 'Tokens.swift': genSwift(), 'Tokens.kt': genKotlin(), 'tokens.css': genCss(), 'visual-themes.css': genVisualCss() };
const android = androidSpec(spec);
for (const [file, content] of Object.entries(androidThemes(android))) {
  ARTIFACTS['../../chromium/blanc/android/' + file] = content;
}
// Android serves the shared Start Page unchanged. Override only the new Blanc
// palette until the desktop's copy of visual-themes.css ships the same colors.
function androidBlancCss() {
  const id = android.defaultVisualTheme;
  const selector = `:root[data-visual-theme="${id}"]`;
  const block = (mode, suffix) => {
    const colors = palette(id, mode, android.visualThemes[id]);
    return selector + suffix + ' {\n' + Object.entries(colors).map(([key, value]) =>
      `  --${kebab(key)}: ${value};\n`).join('') + '}\n';
  };
  return '/* GENERATED by tokens/build.mjs from tokens/tokens.json. */\n' +
    block('light', '') + block('dark', '[data-theme="dark"]') +
    block('private', '[data-theme="private"]') +
    '@media (prefers-color-scheme: dark) {\n' + block('dark', ':not([data-theme])') + '}\n';
}
ARTIFACTS['../../chromium/blanc/android/pages/android-blanc.css'] = androidBlancCss();
const islandThemes = path.join(ROOT, 'chromium/blanc/island/pages/visual-themes.css');
const pageThemes = path.join(ROOT, 'chromium/blanc/error_pages/visual-themes.css');
const PAGE_THEMES_CSS = genPageThemesCss();

// ---- modes ----
function build() {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, content] of Object.entries(ARTIFACTS)) {
    fs.writeFileSync(path.join(OUT, name), content);
    console.log(`wrote ${path.relative(ROOT, path.join(OUT, name))}`);
  }
  fs.writeFileSync(islandThemes, ARTIFACTS['visual-themes.css']);
  fs.writeFileSync(pageThemes, PAGE_THEMES_CSS);
}

function check() {
  let failed = false;

  // (1) live CSS drift
  for (const [consumer, rel] of Object.entries(spec.consumers)) {
    const css = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const act = parseCss(css);
    const exp = expected(consumer);
    for (const scope of ['light', 'dark', 'private']) {
      const problems = diffMaps(exp[scope], act[scope]);
      if (problems.length) {
        failed = true;
        console.error(`DRIFT: ${rel} [${scope}]\n${problems.join('\n')}`);
      }
    }
  }

  // (2) generated files freshness
  for (const [name, content] of Object.entries(ARTIFACTS)) {
    const p = path.join(OUT, name);
    const onDisk = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
    if (onDisk !== content) {
      failed = true;
      console.error(`STALE: ${path.relative(ROOT, path.join(OUT, name))} — run \`npm run tokens:build\``);
    }
  }

  if (!fs.existsSync(islandThemes) || fs.readFileSync(islandThemes, 'utf8') !== ARTIFACTS['visual-themes.css']) {
    failed = true;
    console.error('STALE: Island visual-themes.css — run node tokens/build.mjs');
  }
  if (!fs.existsSync(pageThemes) || fs.readFileSync(pageThemes, 'utf8') !== PAGE_THEMES_CSS) {
    failed = true;
    console.error('STALE: chromium/blanc/error_pages/visual-themes.css — run node tokens/build.mjs');
  }
  if (failed) { console.error('\ntokens:check failed.'); process.exit(1); }
  console.log('tokens:check OK — desktop CSS matches the source, generated files current.');
}

process.argv.includes('--check') ? check() : build();
