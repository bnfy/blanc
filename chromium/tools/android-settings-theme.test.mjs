// Generated resources, native palette, overlays and picker must agree in both modes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {androidSpec} from '../../tokens/android.mjs';

const tokens = androidSpec(JSON.parse(fs.readFileSync(new URL('../../tokens/tokens.json', import.meta.url), 'utf8')));
const read = file => fs.readFileSync(new URL(`../blanc/android/island/res/${file}`, import.meta.url), 'utf8');

const roles = {
  colorSurface: 'canvas', colorSurfaceContainerHigh: 'paper', colorSurfaceBright: 'surface',
  colorOnSurface: 'ink', colorOnSurfaceVariant: 'secondary', colorPrimary: 'accent',
  colorOnPrimary: 'onAccent', colorControlActivated: 'toggleOn', colorOutlineVariant: 'separator',
  colorSurfaceContainerHighest: 'separator', colorOutline: 'secondary',
};
const styles = read('values/blanc_settings_theme.xml');
const hook = read('../../java/src/org/chromium/blanc/island/IslandTheme.java');
const native = read('../../java/src/org/chromium/blanc/settings/VisualThemes.java');

for (const [mode, dir] of [['light', 'values'], ['dark', 'values-night']]) {
  test(`all Android Settings overlays and Island colors use the ${mode} browser schemes`, () => {
    const xml = read(dir + '/blanc_settings_colors.xml');
    const ids = Object.keys(tokens.visualThemes);
    assert.equal(ids.length, 8);
    assert.equal(ids[0], tokens.defaultVisualTheme);
    assert.ok(native.includes('IDS = List.of(' + ids.map(id => JSON.stringify(id)).join(', ') + ')'));
    for (const [id, palette] of Object.entries(tokens.visualThemes)) {
      const name = id.replaceAll('-', '_');
      const block = styles.split(`<style name="ThemeOverlay.Blanc.Settings.${name}" parent="">`)[1]?.split('</style>')[0];
      assert.ok(block && hook.includes('R.style.ThemeOverlay_Blanc_Settings_' + name));
      for (const [attr, role] of Object.entries(roles)) {
        const res = 'blanc_' + name + '_' + role.toLowerCase();
        assert.ok(block.includes(`<item name="${attr}">@color/${res}</item>`));
        assert.ok(xml.includes(`<color name="${res}">${palette[mode][role]}</color>`));
      }
      const colors = p => [p.canvas, p.surface, p.ink, p.separator, p.accent]
        .map(hex => '0xFF' + hex.slice(1)).join(', ');
      assert.ok(native.includes('new Palette(' + colors(palette[mode]) + ')'));
      assert.ok(native.includes('new Palette(' + colors({...palette.dark, ...palette.privatePlanes}) + ')'));
      assert.notEqual(palette.privatePlanes.surface, palette.dark.surface);
    }
  });
}

// Off, Material draws the track in colorSurfaceContainerHighest and the knob and outline in colorOutline.
test('a switch that is off shows in every scheme', () => {
  for (const [id, palette] of Object.entries(tokens.visualThemes)) {
    for (const mode of ['light', 'dark']) assert.ok(contrast(palette[mode].secondary, palette[mode].separator) >= 3, id + ' ' + mode);
  }
});

test('Android internal pages use the native Blanc palette in each appearance', () => {
  const {defaultVisualTheme: id, visualThemes} = tokens;
  const {light, dark, privatePlanes} = visualThemes[id];
  const css = read('../../pages/android-blanc.css');
  assert.ok(JSON.parse(read('../../pages.json')).local.includes('android-blanc.css'));
  const root = `:root[data-visual-theme="${id}"]`;
  for (const [suffix, colors] of [
    ['', light], ['[data-theme="dark"]', dark], [':not([data-theme])', dark],
    ['[data-theme="private"]', {...dark, ...privatePlanes}],
  ]) {
    const block = css.split(root + suffix + ' {')[1]?.split('}')[0];
    for (const role of ['canvas', 'surface', 'ink', 'separator', 'accent']) {
      assert.ok(block?.includes(`--${role}: ${colors[role]};`), suffix + ' ' + role);
    }
  }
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

test('the checked Blanc switch and primary action have contrasting foregrounds', () => {
  for (const mode of ['light', 'dark']) {
    const colors = tokens.visualThemes.golden[mode];
    for (const track of [colors.accent, colors.toggleOn]) {
      assert.ok(contrast(colors.onAccent, track) >= 3, mode);
    }
  }
});
