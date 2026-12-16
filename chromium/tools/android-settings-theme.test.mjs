// Blanc's Settings colors (A5a): the Sunrise theme overlay holds exactly tokens/tokens.json's values.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const tokens = JSON.parse(fs.readFileSync(new URL('../../tokens/tokens.json', import.meta.url), 'utf8'));
const read = file => fs.readFileSync(new URL(`../blanc/android/island/res/${file}`, import.meta.url), 'utf8');
// token name -> Android color name
const COLORS = {
  'sunrise-bg': 'blanc_sunrise_bg', 'sunrise-surface': 'blanc_sunrise_surface',
  'sunrise-surface-raised': 'blanc_sunrise_surface_raised', 'sunrise-border': 'blanc_sunrise_border',
  'sunrise-text': 'blanc_sunrise_text', 'sunrise-text-dim': 'blanc_sunrise_text_dim', 'sunrise-accent': 'blanc_sunrise_accent',
};
const colors = xml => Object.fromEntries([...xml.matchAll(/<color name="([a-z_]+)">(#[0-9A-Fa-f]{6})<\/color>/g)].map(m => [m[1], m[2].toLowerCase()]));

for (const [mode, file] of [['light', 'values/blanc_settings_colors.xml'], ['dark', 'values-night/blanc_settings_colors.xml']]) {
  test(`the ${mode} Settings colors are the Sunrise tokens`, () => {
    const found = colors(read(file));
    for (const [token, name] of Object.entries(COLORS)) {
      const entry = tokens.tokens.find(t => t.name === token);
      assert.ok(entry, `token ${token} exists`);
      assert.equal(found[name], entry.values[mode].toLowerCase(), `${name} (${mode})`);
    }
  });
}

test('the overlay sets the attributes Chromium draws Settings with', () => {
  const style = read('values/blanc_settings_theme.xml');
  for (const attr of ['colorSurface', 'colorSurfaceContainerHigh', 'colorSurfaceBright', 'colorOnSurface',
    'colorOnSurfaceVariant', 'colorPrimary', 'colorOnPrimary', 'colorOutlineVariant']) {
    assert.match(style, new RegExp(`<item name="${attr}">@color/blanc_sunrise_`), attr);
  }
  assert.match(style, /<style name="ThemeOverlay.Blanc.Settings" parent="">/);
});

// WCAG relative luminance and contrast, for the switch's knob against its track.
const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("a checked switch's knob is Sunrise's raised surface and stands out from the gold track", () => {
  // Material 3 draws a checked switch's knob in colorOnPrimary; without it Chromium's own (blue in
  // dark) showed on the gold track. The desktop Sunrise sheet draws its checked knob the same way.
  assert.match(read('values/blanc_settings_theme.xml'), /<item name="colorOnPrimary">@color\/blanc_sunrise_surface_raised<\/item>/);
  for (const mode of ['light', 'dark']) {
    const value = token => tokens.tokens.find(t => t.name === token).values[mode];
    const ratio = contrast(value('sunrise-surface-raised'), value('sunrise-accent'));
    assert.ok(ratio >= 3, `${mode}: knob against track is ${ratio.toFixed(2)}:1, under 3:1`);
  }
});
