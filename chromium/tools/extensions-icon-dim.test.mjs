// Patch 0124: the Island's Extensions button is always the plain puzzle
// piece, dimmed where no extension may run. The owner didn't want Chromium's
// checkmark ("extensions allowed on this site") or its crossed-out variant
// (owner, 2026-11-30).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const PATCH = 'patches/0124-blanc-extensions-icon-dim.patch';

test('the indicator counts exactly the installed rows the dialog marks for attention', () => {
  const rule = read('blanc/browser/ui/island_extension_attention.cc');
  const dialog = read('blanc/browser/ui/blanc_prototype_ui.cc');
  assert.match(read('blanc/ui.gni'), /island_extension_attention\.cc/);
  assert.match(dialog, /ListIslandExtensions\(id, browser, original, tab\)/);
  assert.match(dialog, /if \(!IslandExtensionVisible\(\*extension\)\) continue;/);
  assert.match(dialog, /reason\(IslandExtensionReason\(profile, extension\)\)/);
  assert.match(dialog, /"status", !state\.reason\.empty\(\) \? "attention"/);
  assert.doesNotMatch(dialog, /bool IslandExtensionVisible\(|std::string IslandExtensionReason\(|reason = "policy"/);
  assert.match(rule, /!extensions::Manifest::IsComponentLocation[\s\S]+extension\.is_theme\(\) \|\|\s+extensions::ui_util::ShouldDisplayInExtensionSettings/);
  assert.match(rule, /profile->GetOriginalProfile\(\)[\s\S]+Get\(original\)\s*->GenerateInstalledExtensionsSet\(\)[\s\S]+IslandExtensionVisible\(\*extension\) &&\s+!IslandExtensionReason\(original, \*extension\)\.empty\(\)/);
  assert.deepEqual([...rule.matchAll(/return "(\w+)";/g)].map(m => m[1]),
    ['blocklisted', 'policy', 'developer', 'unsupported', 'corrupted', 'permissions', 'crashed', 'policy']);
  assert.match(rule, /terminated_extensions\(\)\.Contains\(id\)\)\s+return "crashed"/);
  assert.match(rule, /!enabled && extensions::ExtensionSystem[\s\S]+MustRemainDisabled[\s\S]+return "policy"/);
  assert.doesNotMatch(rule, /DISABLE_USER_ACTION/);
});

test('Island windows draw the default icon for every state, and only Island windows', () => {
  const patch = read(PATCH);
  assert.match(patch, /^\+\+\+ b\/chrome\/browser\/ui\/views\/extensions\/extensions_toolbar_button\.cc$/m);
  // The state picks the dimming; the icon is always kDefault's.
  assert.match(patch, /^\+ {2}if \(blanc_prototype::IsIslandWindow\(browser_\)\) \{\n\+\s+blanc_dimmed_ = state == ExtensionsToolbarViewModel::\n\+\s+ExtensionsToolbarButtonState::kAllExtensionsBlocked;\n\+\s+SetVectorIcon\(ExtensionsToolbarViewModel::GetToolbarButtonIcon\(\n\+\s+ExtensionsToolbarViewModel::ExtensionsToolbarButtonState::kDefault\)\);$/m);
  // Other windows keep Chromium's per-state icon.
  assert.match(patch, /^\+ {2}\} else \{\n\+ {4}SetVectorIcon\(ExtensionsToolbarViewModel::GetToolbarButtonIcon\(state\)\);\n\+ {2}\}$/m);
  // The original unconditional call and the baseline's fixed grays are the
  // only lines removed.
  assert.deepEqual(patch.match(/^-[^-].*$/gm), [
    '-  SetVectorIcon(ExtensionsToolbarViewModel::GetToolbarButtonIcon(state));',
    '-  const bool dark = GetNativeTheme()->preferred_color_scheme() == ui::NativeTheme::PreferredColorScheme::kDark;',
    '-  if (state == STATE_HOVERED || state == STATE_PRESSED)',
    '-    return dark ? SkColorSetRGB(245, 245, 245) : SkColorSetRGB(17, 17, 17);',
    '-  return dark ? SkColorSetRGB(156, 156, 156) : SkColorSetRGB(107, 107, 107);',
  ]);
});

test('the name and tooltip still follow the state, so screen readers hear it', () => {
  assert.match(read(PATCH), /^ {3}GetViewAccessibility\(\)\.SetName\(\n {7}ExtensionsToolbarViewModel::GetToolbarButtonAccessibleText\(state\)\);$/m);
});

test('the button takes the theme\'s colors, as the Island\'s own buttons do', () => {
  const patch = read(PATCH);
  const added = (patch.match(/^\+(?!\+\+).*$/gm) || []).join('\n');
  // No fixed colors: the Island's themes (and dark mode) decide them.
  assert.doesNotMatch(added, /SkColorSet(A?RGB)\(/);
  // At rest the glyph ink, the color the pill's buttons use (.pill-btn).
  assert.match(added, /return colors->GetColor\(ui::kColorSysOnSurfaceVariant\);/);
  assert.match(read('blanc/island/styles.css'), /\.pill-btn \{[^}]*\n {2}color: var\(--glyph\);/);
  assert.match(read('blanc/browser/ui/color/blanc_color_mixer.cc'),
    /mixer\[ui::kColorSysOnSurfaceVariant\] = \{p->glyph\};/);
  // Hover is the accent (.pill-btn:hover), deepened toward the ink on light
  // glass as --glass-accent is (half ink).
  assert.match(added, /const SkColor accent = colors->GetColor\(ui::kColorSysPrimary\);/);
  assert.match(added, /glass && color_utils::IsDark\(ink\)\n\+\s+\? color_utils::AlphaBlend\(ink, accent, SkAlpha\{128\}\)\n\+\s+: accent;/);
  assert.match(read('blanc/island/styles.css'), /\.pill-btn:hover \{[^}]*color: var\(--accent\);/);
  assert.match(read('blanc/island/prototype.css'), /--glass-accent: color-mix\(in srgb, var\(--ink\) 50%, var\(--accent\)\);/);
  // The glass check is the Island's own window, a child of the browser's.
  assert.match(added, /const bool glass = GetWidget\(\) && GetWidget\(\)->parent\(\);/);
});

test('dimmed is the pill\'s disabled ink, the dim color at 45%', () => {
  const patch = read(PATCH);
  const added = (patch.match(/^\+(?!\+\+).*$/gm) || []).join('\n');
  assert.match(added, /if \(blanc_dimmed_\) \{\n\+\s+const SkColor dim = colors->GetColor\(ui::kColorSysOnSurfaceSecondary\);\n\+\s+return SkColorSetA\(\n\+\s+glass \? color_utils::AlphaBlend\(ink, dim, SkAlpha\{140\}\) : dim, 115\);/);
  // 45% of 255, as the pill's own disabled buttons mix --text-dim, which is
  // the theme's secondary ink, and on glass 55% ink over it (140 of 255).
  assert.equal(Math.round(0.45 * 255), 115);
  assert.equal(Math.round(0.55 * 255), 140);
  assert.match(read('blanc/island/styles.css'),
    /\.pill-btn:disabled \{ color: color-mix\(in srgb, var\(--text-dim\) 45%, transparent\);/);
  assert.match(read('blanc/island/pages/visual-themes.css'), /--text-dim: var\(--secondary\);/);
  assert.match(read('blanc/island/prototype.css'), /--glass-secondary: color-mix\(in srgb, var\(--ink\) 55%, var\(--secondary\)\);/);
  assert.match(read('blanc/browser/ui/color/blanc_color_mixer.cc'),
    /mixer\[ui::kColorSysOnSurfaceSecondary\] = \{p->secondary\};/);
  assert.match(read('blanc/browser/ui/color/blanc_color_mixer.cc'),
    /mixer\[ui::kColorSysOnSurface\] = \{p->ink\};/);
});

test('the button redraws itself where no theme provider would (the Island\'s glass window)', () => {
  // ToolbarButton::SetVectorIcon redraws only under a theme provider, and a
  // top-level popup such as the Island's macOS glass window has none, so the
  // dimming never showed there.
  assert.match(read(PATCH), /ExtensionsToolbarButtonState::kDefault\)\);\n(\+ {4}\/\/.*\n)+\+ {4}if \(GetWidget\(\) && !GetThemeProvider\(\)\)\n\+ {6}UpdateIcon\(\);\n\+ {2}\} else \{/);
});

test('the flag starts undimmed and lives on the button', () => {
  const patch = read(PATCH);
  assert.match(patch, /^\+\+\+ b\/chrome\/browser\/ui\/views\/extensions\/extensions_toolbar_button\.h$/m);
  assert.match(patch, /^\+ {2}bool blanc_dimmed_ = false;$/m);
});

test('the desktop lane applies it after the baseline it builds on', () => {
  const {patches} = JSON.parse(read('lanes/desktop.json'));
  assert.ok(patches.includes(PATCH));
  assert.ok(patches.indexOf(PATCH) > patches.indexOf('patches/baseline/0001-foundation-baseline.patch'));
});
