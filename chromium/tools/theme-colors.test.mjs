// Check the actual native table and the patched Chromium entry points offline.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, {after} from 'node:test';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const {visualThemes, visualThemeDanger} = JSON.parse(read('../tokens/tokens.json'));
const ids = Array.from(read('blanc/common/visual_theme.h').matchAll(
  /\{VisualTheme::k\w+, "([^"]+)"\}/g), m => m[1]);
const dir = 'blanc/browser/ui/color/';
const mixer = read(dir + 'blanc_color_mixer.cc');
const table = read(dir + 'blanc_theme_colors.inc');
const patch = 'patches/0135-blanc-color-mixer.patch';
const added = read(patch).split('\n').filter(line => /^\+[^+]/.test(line)).join('\n');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-colors-'));
after(() => fs.rmSync(work, {recursive: true, force: true}));
for (const [, file] of read(patch).matchAll(/^\+\+\+ b\/(.+)$/gm)) {
  fs.mkdirSync(path.dirname(path.join(work, file)), {recursive: true});
  fs.copyFileSync(path.join(root, 'upstream', file), path.join(work, file));
}
execFileSync('git', ['apply', path.join(root, patch)], {cwd: work});
const service = read(path.join(work, 'chrome/browser/themes/theme_service.cc'));
const sys = read(path.join(work, 'ui/color/sys_color_mixer.cc'));

test('desktop uses one supplier per theme only in the per-profile key path', () => {
  assert.ok(JSON.parse(read('lanes/desktop.json')).patches.includes(patch));
  assert.ok(!JSON.parse(read('lanes/android.json')).patches.includes(patch));
  const body = service.split('ThemeService::GetColorProviderKey(')[1].split('\n}')[0];
  assert.equal((added + mixer).match(/\.app_controller\s*=(?!=)/g)?.length, 1);
  assert.match(body, /key\.app_controller =\s*blanc::GetColorSupplier\(blanc::GetVisualTheme\(profile_->GetPrefs\(\)\)\)/);
  const guard = body.slice(0, body.indexOf('key.app_controller ='));
  for (const check of ['!is_isolated', '!key.app_controller', '!key.custom_theme', '!GetThemeSupplier()',
    '!UsingPolicyTheme()', 'GetIsBaseline()', '!GetIsGrayscale()', '!UsingDeviceTheme()',
    'ContrastMode::kNormal', 'ForcedColors::kNone']) assert.ok(guard.includes(check), check);
  assert.match(body, /profile->IsOffTheRecord\(\)[^]*?GetIncognitoOrIsolatedColorProviderKey\(std::move\(key\), true\)/);
  assert.match(service, /is_incognito \? ui::ColorProviderKey::UserColorSource::kGrayscale/);
  assert.match(mixer, /static base::NoDestructor<Suppliers>/);
  assert.match(mixer, /std::array<Supplier, kVisualThemes.size\(\)>/);
  assert.match(mixer, /kVisualThemes\[i\]\.theme == theme[^]*?&GetSuppliers\(\)\[i\]/);
  assert.match(mixer, /key\.app_controller\.get\(\) == &suppliers\[i\]/);
  assert.match(mixer, /kGrayscale[^]*?return &kColors\[i\]\.private_browsing/);
  assert.match(mixer, /kDark \? &kColors\[i\]\.dark\s*: &kColors\[i\]\.light/);
});

test('both pref cache paths observe changes and the system hook runs after native palette setup', () => {
  const init = service.split('void ThemeService::Init() {')[1].split('\n}')[0];
  assert.match(init, /\n  }\n  pref_change_registrar_.Add\(\s*blanc::kVisualThemePref,\s*base::BindRepeating\(&ThemeService::NotifyThemeChanged,/);
  assert.match(sys, /AddThemedSysColorOverrides\(mixer, key\);[^]*?if \(key\.app_controller\)[^]*?hook\(mixer, key\);/);
  assert.match(mixer, /SetSystemColorHook\(&AddSystemColors\)/);
  assert.match(mixer, /Supplier::AddColorMixers[^]*?provider->AddMixer\(\)/);
  assert.doesNotMatch(added + mixer + read(dir + 'blanc_color_mixer.h'), /0x[\da-f]+|SkColorSetRGB|gfx::kGoogle|dynamic_cast/i);
});

test('the system and final mixers use semantic roles for Views colors', () => {
  const [early, late] = mixer.split('void Supplier::AddColorMixers');
  function check(code, pairs) {
    for (const [id, role] of Object.entries(pairs))
      assert.ok(code.includes('mixer[' + id + '] = {p->' + role + '}'), id);
  }
  check(early, {
    'ui::kColorSysSurface': 'surface', 'ui::kColorSysSurfaceVariant': 'muted_surface',
    'ui::kColorSysOnSurface': 'ink', 'ui::kColorSysOnSurfaceSecondary': 'secondary',
    'ui::kColorSysPrimary': 'accent', 'ui::kColorSysOnPrimary': 'on_accent',
    'ui::kColorSysError': 'danger', 'ui::kColorSysOnError': 'surface',
    'ui::kColorSysOutline': 'secondary', 'ui::kColorSysDivider': 'separator',
    'ui::kColorSysTonalContainer': 'selected', 'ui::kColorSysOnTonalContainer': 'ink',
  });
  check(late, {
    'ui::kColorDialogBackground': 'surface', 'ui::kColorBubbleBackground': 'surface',
    'ui::kColorTextfieldBackground': 'muted_surface', 'ui::kColorMenuBackground': 'surface',
    'ui::kColorMenuItemBackgroundSelected': 'selected', 'ui::kColorMenuItemForegroundSelected': 'ink',
    'ui::kColorFocusableBorderFocused': 'accent', 'ui::kColorLinkForeground': 'accent',
    kColorInfoBarBackground: 'canvas', kColorInfoBarForeground: 'ink',
    kColorDownloadToolbarButtonActive: 'accent', kColorDownloadToolbarButtonRingBackground: 'separator',
  });
});

const roles = Array.from(mixer.matchAll(/SkColor (\w+);/g),
  m => m[1].replace(/_(.)/g, (_, c) => c.toUpperCase()));
const blocks = [...table.matchAll(/\{  \/\/ ([\w-]+)\n([^]*?)\n  },/g)];
test('native rows follow the existing VisualTheme order and workbench danger colors', () => {
  assert.equal(ids.length, 8);
  assert.match(mixer, /Palette light;\s*Palette dark;\s*Palette private_browsing;/);
  assert.deepEqual(blocks.map(m => m[1]), ids);
  assert.deepEqual(Object.keys(visualThemes).sort(), [...ids].sort());
  assert.deepEqual([...read('../docs/design-system/workbench.html').matchAll(/--danger: (#[\dA-F]+);/g)]
    .map(m => m[1]), [visualThemeDanger.light, visualThemeDanger.dark]);
});

function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(x => parseInt(x, 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const [, id, block] of blocks) {
  const theme = visualThemes[id];
  const rows = [...block.matchAll(/\{([^}]+)\}/g)];
  for (const [index, mode] of ['light', 'dark', 'private'].entries()) {
    test(id + ' ' + mode + ' matches tokens and passes native contrast', () => {
      assert.equal(rows.length, 3);
      const source = mode === 'private' ? {...theme.dark, ...theme.privatePlanes} : theme[mode];
      const expected = {...source, danger: mode === 'light' ? visualThemeDanger.light : theme.darkDanger ?? visualThemeDanger.dark};
      const values = Array.from(rows[index][1].matchAll(/0xFF([\dA-F]{6})\b/g), m => '#' + m[1]);
      assert.equal(values.length, roles.length);
      const colors = Object.fromEntries(roles.map((role, i) => [role, values[i]]));
      for (const role of roles) assert.equal(colors[role], expected[role], role);
      function check(fg, bg, min) {
        const a = luminance(colors[fg]), b = luminance(colors[bg]);
        const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
        assert.ok(ratio >= min, fg + ' on ' + bg + ' ' + ratio);
      }
      for (const bg of ['surface', 'paper', 'canvas', 'mutedSurface', 'selected']) {
        for (const fg of ['ink', 'secondary', 'accent', 'danger']) check(fg, bg, 4.5);
        check('glyph', bg, 3);
      }
      check('onAccent', 'accent', 4.5);
      check('surface', 'danger', 4.5);
      check('accent', 'separator', 3); // Progress ring and track.
    });
  }
}
