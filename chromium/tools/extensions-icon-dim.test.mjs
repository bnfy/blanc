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
  assert.match(rule, /return IslandExtensionVisible\(extension\) &&\s+!IslandExtensionReason\(profile_\.get\(\), extension\)\.empty\(\)/);
  assert.match(rule, /registry_\.GetSource\(\)->GenerateInstalledExtensionsSet\(\)[\s\S]+if \(NeedsAttention\(\*extension\)\)\s+attention_ids_\.insert\(extension->id\(\)\)/);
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
  assert.match(patch, /^\+ {4}UpdateCachedTooltipText\(state\);\n\+ {4}return;\n\+ {2}\}\n {3}SetVectorIcon\(ExtensionsToolbarViewModel::GetToolbarButtonIcon\(state\)\);$/m);
  // Only the baseline's fixed grays are removed.
  assert.deepEqual(patch.match(/^-[^-].*$/gm), [
    '-  const bool dark = GetNativeTheme()->preferred_color_scheme() == ui::NativeTheme::PreferredColorScheme::kDark;',
    '-  if (state == STATE_HOVERED || state == STATE_PRESSED)',
    '-    return dark ? SkColorSetRGB(245, 245, 245) : SkColorSetRGB(17, 17, 17);',
    '-  return dark ? SkColorSetRGB(156, 156, 156) : SkColorSetRGB(107, 107, 107);',
  ]);
});

test('the accessible name follows Chromium and only the description and tooltip carry attention', () => {
  const patch = read(PATCH);
  assert.match(patch, /blanc_state_ = state;[\s\S]+GetToolbarButtonTooltipText\(state\)[\s\S]+GetToolbarButtonAccessibleText\(state\)/);
  assert.match(patch, /if \(HasBlancAttention\(\)\)\n\+ +tooltip\.append\(u"\\n"\)\.append\(blanc_notice_\);/);
  assert.match(patch, /SetTooltipText\(tooltip\);[\s\S]*GetViewAccessibility\(\)\.SetName\(\n\+ +ExtensionsToolbarViewModel::GetToolbarButtonAccessibleText\(state\)\);/);
  assert.match(patch, /if \(weak && GetViewAccessibility\(\)\.GetCachedDescription\(\) != blanc_notice_\)[\s\S]+SetDescription\(\n\+ +blanc_notice_, blanc_notice_\.empty\(\)\n\+ +\? ax::mojom::DescriptionFrom::kAttributeExplicitlyEmpty\n\+ +: ax::mojom::DescriptionFrom::kAriaDescription/);
  assert.match(patch, /blanc_dot_->SetVisible\(!blanc_notice_\.empty\(\)\);\n\+ +UpdateCachedTooltipText\(blanc_state_\)/);
});

test('the Island owns the slot even when the last toolbar action crashes', () => {
  const patch = read(PATCH);
  assert.match(patch, /if \(blanc_prototype::IsIslandWindow\(browser_\)\) \{\n\+ +blanc_dot_ = views::DotIndicator::Install\(this\);/);
  assert.match(patch, /blanc_dot_->SetProperty\(views::kViewIgnoredByLayoutKey, true\)/);
  assert.match(patch, /blanc_dot_->GetViewAccessibility\(\).SetIsIgnored\(true\)/);
  assert.match(patch, /UpdateContainerVisibility\(\) \{[\s\S]+if \(blanc_prototype::IsIslandWindow\(browser_\)\)\n\+ +return;\n +bool was_visible = GetVisible\(\);\n +SetVisible\(ShouldContainerBeVisible\(\)\)/);
});

test('Island visibility transitions reset the extension layout, including fullscreen', () => {
  const ui = read('blanc/browser/ui/blanc_prototype_ui.cc');
  const layout = ui.slice(ui.indexOf('void LayoutIsland('), ui.indexOf('std::unique_ptr<settings::SettingsPageUIHandler> CreateSettingsHandler('));
  assert.equal(layout.match(/extensions->SetVisible\(/g)?.length, 1);
  assert.equal(layout.match(/ResetLayout\(\)/g)?.length, 1);
  assert.match(layout, /set_extensions_visible = \[extensions\]\(bool visible\) \{\s+const bool was_visible = extensions->GetVisible\(\);\s+extensions->SetVisible\(visible\);\s+if \(was_visible != extensions->GetVisible\(\)\)\s+extensions->GetAnimatingLayoutManager\(\)->ResetLayout\(\);/);
  assert.match(layout, /if \(page_fullscreen\) \{\s+set_extensions_visible\(false\);\s+return;/);
  assert.match(layout, /set_extensions_visible\(owner->height == owner->strip_height && !bounds\.IsEmpty\(\) &&\s+\(IslandFloating\(owner\)/);
});

test('attention follows the original profile and both services can shut down first', () => {
  const watch = read('blanc/browser/ui/island_extension_attention.cc');
  assert.match(watch, /make_unique<AttentionWatch>\(profile->GetOriginalProfile\(\)/);
  assert.match(watch, /registry_\.Observe\(extensions::ExtensionRegistry::Get\(original\)\)/);
  assert.match(watch, /prefs_\.Observe\(extensions::ExtensionPrefs::Get\(original\)\)/);
  assert.match(watch, /ready\(\)\.Post\([\s\S]+AttentionWatch::ScheduleRefresh/);
  for (const event of ['Loaded', 'Unloaded', 'Installed', 'Uninstalled', 'DisableReasonsChanged'])
    assert.match(watch, new RegExp('OnExtension' + event + '\\([^}]+ScheduleRefresh\\(\\)'));
  assert.match(watch, /OnShutdown\([^}]+Stop\(\)/);
  assert.match(watch, /OnExtensionPrefsWillBeDestroyed\([^}]+Stop\(\)/);
  assert.match(watch, /void Stop\(\) \{\s+weak_factory_\.InvalidateWeakPtrs\(\);\s+registry_\.Reset\(\);\s+prefs_\.Reset\(\);/);
  assert.match(watch, /AttentionWatch::Refresh,\s+weak_factory_\.GetWeakPtr\(\)/);
  assert.match(watch, /const bool attention = !attention_ids_\.empty\(\);[\s\S]+blanc::menu::ForLocale\(g_browser_process->GetApplicationLocale\(\)\)/);
  const patch = read(PATCH);
  assert.match(patch, /IslandExtensionAttentionWatch::Create\(\s*\+ +browser_->GetProfile\(\),[\s\S]+blanc_weak_factory_\.GetWeakPtr\(\)/);
  assert.match(patch, /~ExtensionsToolbarButton\(\) \{\n\+ +blanc_weak_factory_\.InvalidateWeakPtrs\(\);\n\+ +blanc_watch_\.reset\(\);/);
});

test('preference writes recheck only changed IDs and skip redundant button refreshes', () => {
  const watch = read('blanc/browser/ui/island_extension_attention.cc');
  const prefs = watch.slice(watch.indexOf('void OnExtensionPrefsUpdated('), watch.indexOf('void OnShutdown('));
  const check = watch.slice(watch.indexOf('void CheckUpdatedPrefs('), watch.indexOf('void Refresh()'));
  const refresh = watch.slice(watch.indexOf('void Refresh()'), watch.indexOf('void RefreshButton()'));
  assert.match(prefs, /pending_ \|\| registry_\.GetSource\(\)->enabled_extensions\(\)\.Contains\(id\)/);
  assert.match(prefs, /updated_ids_\.insert\(id\)\.second && updated_ids_\.size\(\) == 1/);
  assert.match(prefs, /AttentionWatch::CheckUpdatedPrefs,\s+weak_factory_\.GetWeakPtr\(\)/);
  assert.doesNotMatch(prefs + check, /ScheduleRefresh\(|\bRefresh\(|GenerateInstalledExtensionsSet/);
  assert.match(check, /std::exchange\(updated_ids_, \{\}\)[\s\S]+if \(pending_ \|\| !profile_/);
  assert.match(check, /for \(const auto& id : ids\)[\s\S]+GetInstalledExtension\(id\);\s+const bool contributes = extension && NeedsAttention\(\*extension\);/);
  assert.match(check, /if \(contributes == attention_ids_\.contains\(id\)\)\s+continue;/);
  assert.match(check, /if \(contributes\)\s+attention_ids_\.insert\(id\);\s+else\s+attention_ids_\.erase\(id\);\s+changed = true;/);
  assert.match(check, /if \(changed\)\s+RefreshButton\(\);/);
  assert.match(refresh, /attention_ids_\.clear\(\);[\s\S]+GenerateInstalledExtensionsSet\(\)[\s\S]+RefreshButton\(\);/);
});

test('the upper-right dot is solid, opaque dialog amber with no ring', () => {
  const patch = read(PATCH);
  assert.match(patch, /offset = icon_size \/ 2 - 1;[\s\S]+kRadius = 4;[\s\S]+SetBounds\(center\.x\(\) \+ offset - kRadius,\s*\+ +center\.y\(\) - offset - kRadius/);
  const colors = patch.split('void ExtensionsToolbarButton::OnThemeChanged()')[1].split('bool ExtensionsToolbarButton::')[0];
  assert.match(colors, /GetColor\(ui::kColorSysSurface\)/);
  const amber = colors.match(/kAttentionAmber = 0xff([a-f0-9]{6});/)[1];
  assert.ok(read('blanc/island/extensions.css').includes('#' + amber));
  const min = colors.match(/BlendForMinContrast\(\n\+ +kAttentionAmber, surface, std::nullopt, ([0-9.]+)f\)/);
  assert.ok(Number(min[1]) >= 3);
  assert.match(colors, /blanc_dot_->SetColor\(amber\.color, amber\.color\)/);
  assert.doesNotMatch(colors, /blanc_dimmed_|STATE_HOVERED|SkColorSetA/);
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

test('under a Linux GTK or Qt theme the button keeps Blanc\'s palette, as the Island does', () => {
  // A new Linux profile starts on Appearance's "Theme: GTK". ThemeService
  // then installs no Blanc palette (patch 0135 needs no theme supplier), so
  // the native button drew GNOME's ink beside the Island's themed buttons
  // (161 VM check, December 17, 2026).
  const patch = read(PATCH).replace(/^\+/gm, '');
  assert.match(patch, /BlancColors\(\) const \{[^]*?#endif\n[^]*?IslandSystemThemeColors\(\s+GetWidget\(\), browser_->GetProfile\(\)\)\)\s+return colors;\s+return GetColorProvider\(\);/);
  const ui = read('blanc/browser/ui/blanc_prototype_ui.cc');
  const fn = ui.slice(ui.indexOf('const ui::ColorProvider* IslandSystemThemeColors('), ui.indexOf('bool OpenExtensions('));
  // Linux only, and only when a system theme displaced Blanc's palette.
  assert.match(fn, /#if BUILDFLAG\(IS_LINUX\)[^]*#else\n {2}return nullptr;\n#endif/);
  assert.match(fn, /!themes->UsingSystemTheme\(\) \|\|\s+!themes->IsSystemThemeDistinctFromDefaultTheme\(\)/);
  assert.match(fn, /widget->GetNativeTheme\(\)->GetColorProviderKey\(nullptr\);/);
  assert.match(fn, /themes->GetBrowserColorScheme\(\);\n {2}if \(scheme != ThemeService::BrowserColorScheme::kSystem\) \{/);
  // Policy, device, accent and grayscale palettes and accessibility modes
  // stay Chromium's, as they do without a system theme (patch 0135).
  for (const call of ['UsingPolicyTheme()', 'UsingDeviceTheme()', '!themes->GetIsBaseline()', 'GetIsGrayscale()', 'IsEnterpriseIsolatedModeProfile()'])
    assert.ok(fn.includes(call), call);
  assert.match(fn, /key\.contrast_mode != ui::ColorProviderKey::ContrastMode::kNormal \|\|\s+key\.forced_colors != ui::ColorProviderKey::ForcedColors::kNone/);
  assert.match(read('patches/0135-blanc-color-mixer.patch'),
    /!UsingPolicyTheme\(\) && !GetThemeSupplier\(\) && GetIsBaseline\(\) &&\n\+\s+!GetIsGrayscale\(\) && !UsingDeviceTheme\(\)/);
  // GTK's own mixers and theme supplier come off; Blanc's supplier goes on,
  // with the private palette for an off-the-record profile.
  assert.match(fn, /key\.system_theme = ui::SystemTheme::kDefault;\s+key\.custom_theme = nullptr;/);
  assert.match(fn, /key\.app_controller =\s+blanc::GetColorSupplier\(blanc::GetVisualTheme\(original->GetPrefs\(\)\)\);/);
  assert.match(fn, /if \(profile->IsOffTheRecord\(\)\) \{[^}]*ColorMode::kDark;[^}]*UserColorSource::kGrayscale;/);
  assert.match(read('blanc/ui.gni'), /"\/\/blanc:color_mixer_headers",\n\s+"\/\/ui\/native_theme",/);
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
  assert.match(read(PATCH), /ExtensionsToolbarButtonState::kDefault\)\);\n(\+ {4}\/\/.*\n)+\+ {4}if \(GetWidget\(\) && !GetThemeProvider\(\)\)\n\+ {6}UpdateIcon\(\);\n\+ {4}UpdateCachedTooltipText\(state\);/);
});

test('the flag starts undimmed and lives on the button', () => {
  const patch = read(PATCH);
  assert.match(patch, /^\+\+\+ b\/chrome\/browser\/ui\/views\/extensions\/extensions_toolbar_button\.h$/m);
  assert.match(patch, /^\+ {2}bool blanc_dimmed_ = false;$/m);
});

test('only test launches can ask Views to paint the button and its child layers', () => {
  const ui = read('blanc/browser/ui/blanc_prototype_ui.cc');
  const hook = ui.slice(ui.indexOf('static void PaintButtonLayers('), ui.indexOf('class FocusObservation'));
  assert.match(ui, /#if BUILDFLAG\(ENABLE_BLANC_TEST_HOOKS\)\n(  \/\/.*\n)+  static void PaintButtonLayers/);
  assert.match(hook, /root \|\| view->layer\(\)/);
  assert.match(hook, /view->Paint\(views::PaintInfo::CreateRootPaintInfo/);
  assert.match(hook, /GetChildrenInZOrder\(\)[\s\S]+PaintButtonLayers\(child/);
  assert.match(hook, /button->IsDrawn\(\)[\s\S]+ui::CanvasPainter painter[\s\S]+PaintButtonLayers\(button/);
  for (const field of ['HasBlancAttention()', 'GetCachedName()', 'GetCachedDescription()', 'GetTooltipText()', 'webui::GetBitmapDataUrl(bitmap)'])
    assert.ok(hook.includes(field), field);
  const handler = ui.slice(ui.indexOf('void HandleTest('), ui.indexOf('auto ink = [button]'));
  assert.match(handler, /!blanc::BlancTestLaunch\(\)[\s\S]+"extensionsButtonState"[\s\S]+Reply\(id, true, ExtensionsButtonState\(button\)\)/);
  assert.doesNotMatch(ui.slice(ui.indexOf('auto ink = [button]')), /"extensionsButtonState"/);
});

test('the desktop lane applies it after the baseline it builds on', () => {
  const {patches} = JSON.parse(read('lanes/desktop.json'));
  assert.ok(patches.includes(PATCH));
  assert.ok(patches.indexOf(PATCH) > patches.indexOf('patches/baseline/0001-foundation-baseline.patch'));
  assert.ok(patches.indexOf(PATCH) > patches.indexOf('patches/0081-blanc-extension-open-popup.patch'));
});

test('glass changes the Extensions palette without changing the host color scheme', () => {
  const ui = read('blanc/browser/ui/blanc_prototype_ui.cc');
  const handler = ui.slice(ui.indexOf('method == "glassSurfaces"'), ui.indexOf('method == "pillBounds"'));
  assert.match(handler, /const bool dark = args\[2\]\.GetBool\(\);[\s\S]+SetIslandGlassTone\(owner, dark\);[\s\S]+SetSurfaces\([^;]+\bdark, zoom/);
  const tone = ui.slice(ui.indexOf('void SetIslandGlassTone(Owner* owner, std::optional<bool> dark) {')).split('\n}')[0];
  assert.match(tone, /GetExtensionsButton\(\)[\s\S]+button->SetBlancGlassTone\(dark\)/);
  assert.match(ui, /void SendGlassState\(bool enabled\) \{[^}]*if \(!enabled\)[^}]*SetIslandGlassTone\([^;]+std::nullopt\);/);
  assert.match(ui, /SetIslandGlassTone\(owner, std::nullopt\);\s+owner->glass\.reset\(\);/);
  // A widget-wide override changes prefers-color-scheme, which makes the
  // host retract the dark request and immediately ask for it again.
  const widget = ui.slice(ui.indexOf('class IslandWidget :'), ui.indexOf('class IslandWindow :'));
  assert.doesNotMatch(tone + widget, /SetColorModeOverride|GetColorProviderKeyForTesting/);
  assert.match(widget, /auto key = GetColorProviderKey\(\);\s+key.color_mode = ui::ColorProviderKey::ColorMode::kDark;\s+return ui::ColorProviderManager::Get\(\).GetColorProviderFor\(key\);/);
  const patch = read(PATCH).replace(/^\+/gm, '');
  assert.match(patch, /SetBlancGlassTone\(std::optional<bool> dark\) \{[^}]*blanc_glass_dark_ == dark[^}]*blanc_glass_dark_ = dark;[^}]*UpdateIcon\(\);\s+UpdateBlancDotColor\(\);/);
  assert.match(patch, /BlancColors\(\) const \{[^]*?blanc_glass_dark_[^]*?DarkIslandColors\(GetWidget\(\)\)[^]*?return GetColorProvider\(\);/);
  assert.match(patch, /UpdateBlancDotColor\(\) \{[^}]*BlancColors\(\)[^}]*kColorSysSurface/);
  assert.match(patch, /GetForegroundColor\(ButtonState state\) const [^]*?colors = BlancColors\(\);/);
});

test('the dimmed Extensions menu stays actionable on live glass in both modes', () => {
  const patch = read(PATCH).replace(/^\+/gm, '');
  const dim = patch.match(/if \(blanc_dimmed_ && blanc_glass_dark_\.has_value\(\)\)\s+return SkColorSetA\(ink, (\d+)\);/);
  assert.ok(dim, 'live glass needs more contrast than disabled controls');
  assert.equal(Number(dim[1]), Math.round(.65 * 255));
  assert.match(patch, /if \(blanc_glass_dark_\.value_or\(false\)\)/);
});

test('while a private tab is in front the button takes the private palette on every platform', () => {
  // The tab's window is an ordinary one, so on a light system its native
  // palette drew navy ink on the dark private Island (beta.25, 2026-12-19).
  const ui = read('blanc/browser/ui/blanc_prototype_ui.cc');
  const fn = ui.slice(ui.indexOf('const ui::ColorProvider* PrivateTabColors('),
    ui.indexOf('const ui::ColorProvider* IslandSystemThemeColors('));
  // The Island's own window on macOS stands for its browser window.
  assert.match(fn, /widget->parent\(\) \? widget->parent\(\) : widget;/);
  assert.match(fn, /IsPrivateTab\([^]*?GetActiveWebContents\(\)\)\)\s+return nullptr;/);
  assert.match(fn, /ColorMode::kDark;[^]*UserColorSource::kGrayscale;[^]*GetColorSupplier\(/);
  assert.doesNotMatch(fn, /BUILDFLAG/);
  const all = ui.slice(ui.indexOf('const ui::ColorProvider* IslandSystemThemeColors('), ui.indexOf('bool OpenExtensions('));
  const first = all.indexOf('PrivateTabColors(widget, profile)');
  assert.ok(first > 0 && first < all.indexOf('#if BUILDFLAG(IS_LINUX)'));
  // Switching between a private and an ordinary tab redraws it.
  assert.match(ui, /if \(!selection\.active_tab_changed\(\)\) return;[^]{0,200}SyncExtensionsPrivacy\(this\);/);
  assert.match(ui, /owner->extensions_private = is_private;\s+button->OnThemeChanged\(\);/);
});
