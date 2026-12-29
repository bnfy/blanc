'use strict';
// The generated Swift palette (tokens/generated/Tokens.swift) must carry every
// theme x plane role value from tokens/tokens.json, as typed accessors.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const spec = JSON.parse(fs.readFileSync(path.join(root, 'tokens/tokens.json'), 'utf8'));
const swift = fs.readFileSync(path.join(root, 'tokens/generated/Tokens.swift'), 'utf8');
const strings = JSON.parse(fs.readFileSync(path.join(root, 'chromium/blanc/settings-strings.json'), 'utf8'));

const ROLES = ['accent', 'canvas', 'glyph', 'ink', 'mutedSurface', 'onAccent', 'paper',
  'rowHover', 'secondary', 'selected', 'separator', 'surface', 'toggleOn'];
const HEX = /^#[0-9A-Fa-f]{6}$/;
const camel = id => id.replace(/-(\w)/g, (_, c) => c.toUpperCase());

// Pull "case .theme: case .plane: return BlancPalette(...)" bodies out of the
// generated palette(_:_:) function.
function paletteBlock(id, plane) {
  const fn = swift.slice(swift.indexOf('public static func palette('));
  assert.ok(fn.startsWith('public static func palette('), 'palette function exists');
  const themeAt = fn.indexOf(`case .${camel(id)}:`);
  assert.ok(themeAt >= 0, `theme case ${id}`);
  const rest = fn.slice(themeAt);
  const planeAt = rest.indexOf(`case .${plane}:`);
  assert.ok(planeAt >= 0, `${id} plane ${plane}`);
  const end = rest.indexOf(')', planeAt);
  return rest.slice(planeAt, end);
}

function roleValue(block, role) {
  const m = block.match(new RegExp(`${role}: "([^"]*)"`));
  assert.ok(m, `role ${role}`);
  return m[1];
}

test('BlancVisualTheme has one case per theme id', () => {
  const body = swift.slice(swift.indexOf('public enum BlancVisualTheme'));
  for (const id of Object.keys(spec.visualThemes)) {
    const c = camel(id);
    const re = id.includes('-') ? new RegExp(`case ${c} = "${id}"`) : new RegExp(`case ${c}\\b`);
    assert.match(body, re, id);
  }
  assert.equal(spec.defaultVisualTheme, 'golden');
  assert.equal(spec.visualThemes[spec.defaultVisualTheme].name, 'Blanc');
  assert.match(swift, /public static let defaultTheme: BlancVisualTheme = \.golden\b/);
  assert.match(swift, /init\?\(syncValue: String\)/);
});

test('palette returns every role from tokens.json for every theme and plane', () => {
  for (const [id, theme] of Object.entries(spec.visualThemes)) {
    for (const [plane, source] of [
      ['light', theme.light],
      ['dark', theme.dark],
      ['privateBrowsing', { ...theme.dark, ...theme.privatePlanes }],
    ]) {
      const block = paletteBlock(id, plane);
      for (const role of ROLES) {
        // A null rowHover (Muted Blues) falls back to the plane's surface.
        const expected = source[role] ?? source.surface;
        const got = roleValue(block, role);
        assert.match(got, HEX, `${id} ${plane} ${role} is hex`);
        assert.equal(got.toUpperCase(), expected.toUpperCase(), `${id} ${plane} ${role}`);
      }
    }
  }
});

test('theme names match the fork settings strings, in order', () => {
  const ids = Object.keys(spec.visualThemes);
  const names = Object.values(strings.themeNames);
  assert.equal(ids.length, names.length);
  ids.forEach((id, i) => assert.equal(spec.visualThemes[id].name, names[i], id));
  for (const name of names) assert.ok(swift.includes(`"${name}"`), name);
});
