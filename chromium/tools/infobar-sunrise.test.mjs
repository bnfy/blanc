// Owner, 2026-11-21 ("rebrand it"): the "Pin Blanc to your taskbar" bar kept
// Chromium's logo in dark mode and a blue button. Patch 0085's Island bar
// styling now swaps every Chromium product icon the bars use for the Sunrise,
// including dark mode's omnibox::kChromeProductIcon, and adapts the
// selected theme to the notice surface; patch 0098 names the Windows channel in
// the pin bar ("Pin Blanc Beta to your taskbar …").
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const file = rel => fileURLToPath(new URL(`../${rel}`, import.meta.url));
function added(patchName, name) {
  const patch = fs.readFileSync(file(`patches/${patchName}`), 'utf8');
  const start = patch.indexOf(`+++ b/${name}\n`);
  assert.ok(start >= 0, `${patchName} patches ${name}`);
  const end = patch.indexOf('\ndiff --git ', start);
  return patch.slice(start, end < 0 ? undefined : end).split('\n')
    .filter(l => l.startsWith('+') && !l.startsWith('+++')).map(l => l.slice(1)).join('\n');
}

test('Island bars swap every Chromium product icon for the Sunrise, dark mode\'s too', () => {
  const view = added('0085-blanc-infobar-band.patch', 'chrome/browser/ui/views/infobars/infobar_view.cc');
  assert.match(view, /blanc_prototype::InfoBarMark\(\)/);
  for (const icon of ['kProductRefreshIcon', 'kProductChromeRefreshOldIcon', 'kChromeProductIcon'])
    assert.ok(view.includes(`"${icon}"`), icon);
});

test('native banners share the default profile artwork without replacing custom avatars', () => {
  const ui = fs.readFileSync(file('blanc/browser/ui/blanc_prototype_ui.cc'), 'utf8');
  const mark = ui.slice(ui.indexOf('ui::ImageModel InfoBarMark()'), ui.indexOf('void RestoreExtensions('));
  assert.match(mark, /GetImageSkiaNamed\(IDR_PRODUCT_LOGO_32\)/);
  assert.doesNotMatch(mark, /sunrise-mark\.png/);
  const profile = added('0038-blanc-settings-design.patch', 'chrome/browser/ui/webui/settings/profile_info_handler.cc');
  assert.match(profile, /if \(entry->IsUsingDefaultAvatar\(\)\) \{\s*icon_url = "chrome:\/\/theme\/current-channel-logo";/);
});

test('Island notices keep their own readable theme over a site-tinted band', () => {
  const view = added('0085-blanc-infobar-band.patch', 'chrome/browser/ui/views/infobars/infobar_view.cc');
  const ui = fs.readFileSync(file('blanc/browser/ui/blanc_prototype_ui.cc'), 'utf8');
  const style = ui.slice(ui.indexOf('std::optional<InfoBarStyle> InfoBarStyleFor('), ui.indexOf('std::optional<SkColor> WindowButtonBand('));
  assert.doesNotMatch(style + view, /SkColorSetRGB|gfx::kGoogle|0x[0-9a-f]+/i);
  assert.match(style, /background = colors->GetColor\(ui::kColorSysSurface\)/);
  assert.match(style, /\*owner->band_color/);
  assert.match(style, /BlendForMinContrast\(colors->GetColor\(id\), background\)/);
  assert.match(style, /readable\(kColorInfoBarForeground\)/);
  assert.match(style, /readable\(ui::kColorLinkForeground\)/);
  const branch = view.split('ui::ButtonStyle::kProminent')[1].split('continue;')[0];
  assert.match(branch, /BlendForMinContrast\(\s*style->foreground,\s*style->background, std::nullopt, 3\.0f\)/);
  assert.match(branch, /SetBgColorOverride\(fill\)/);
  assert.match(branch, /SetEnabledTextColors\(color_utils::BlendForMinContrast\(\s*style->background, fill\)/);
  assert.match(branch, /SetTextColor\(\s*views::Button::STATE_DISABLED,\s*color_utils::BlendForMinContrast\(\s*GetColorProvider\(\)->GetColor\(ui::kColorLabelForegroundDisabled\),\s*fill\)/);
  assert.doesNotMatch(branch, /AsViewClass<views::Label>/, 'stop the walk before the button label');
});

test('the shared notice sizes to its content and keeps dismissal beside the actions', () => {
  const patch = '0085-blanc-infobar-band.patch';
  const view = added(patch, 'chrome/browser/ui/views/infobars/infobar_view.cc');
  const container = added(patch, 'chrome/browser/ui/views/infobars/infobar_container_view.cc');
  assert.match(view, /SetFillsBoundsOpaquely\(false\)/);
  assert.match(view, /DrawRoundRect\(rect, rect.height\(\) \/ 2/);
  assert.match(view, /left_balancer_->SetVisible\(false\)/);
  assert.match(view, /close_button_->SetPreferredSize\(gfx::Size\(28, 28\)\)/);
  assert.match(container, /content_shadow_->SetVisible\(!style\)/);
  assert.match(container, /std::min\(span,\s*child->GetLayoutManager\(\)->GetPreferredSize\(child\).width\(\)\)/);
  assert.match(container, /SetBounds\(\(width\(\) - span\) \/ 2/);
});

test('only a committed Start Page can have a floating notice over the content', () => {
  const layout = added('0085-blanc-infobar-band.patch',
    'chrome/browser/ui/views/frame/layout/browser_view_tabbed_layout_impl.cc');
  const ui = fs.readFileSync(file('blanc/browser/ui/blanc_prototype_ui.cc'), 'utf8');
  const style = ui.slice(ui.indexOf('std::optional<InfoBarStyle> InfoBarStyleFor('), ui.indexOf('std::optional<SkColor> WindowButtonBand('));
  assert.match(style, /!HasSplitPresentation\(active\)/);
  assert.match(style, /IsBandStartPage\(active->GetPrimaryMainFrame\(\)->GetLastCommittedURL\(\)\)/);
  assert.match(style, /IsBandStartPage\(active->GetVisibleURL\(\)\)/);
  assert.match(layout, /style && style->over_wallpaper[\s\S]+ClampToCenteredSize[\s\S]+else \{\s*params.SetTop\(params.visual_client_area.y\(\) \+ infobar_height\)/);
});

test('the Windows pin bar names the channel', () => {
  const pin = added('0098-blanc-windows-identity.patch',
    'chrome/browser/ui/startup/default_browser_prompt/pin_infobar/pin_infobar_controller.cc');
  assert.match(pin, /Pin \$1 to your taskbar to get to it quickly anytime/);
  assert.match(pin, /u"Pin \$1"/);
  assert.match(pin, /install_static::GetBaseAppName\(\)/);
});

// Windows, 2026-11-21: the band color reached the native side after the bars
// were themed, and Widget::ThemeChanged() didn't reach them again (a VM
// diagnostic build logged the color arriving with two bars showing, and no
// second style pass). The bandColor handler restyles each bar directly.
test('a band color arriving restyles each bar directly, not through the widget', () => {
  const ui = fs.readFileSync(file('blanc/browser/ui/blanc_prototype_ui.cc'), 'utf8');
  const start = ui.indexOf('if (method == "bandColor"');
  assert.ok(start >= 0, 'the bandColor handler');
  const handler = ui.slice(start, ui.indexOf('\n    }\n', start));
  assert.match(handler, /views::AsViewClass<InfoBarView>\(child\)/);
  assert.match(handler, /infobar->OnThemeChanged\(\)/);
  assert.doesNotMatch(handler, /GetWidget\(\)->ThemeChanged\(\)/);
});

test('Extensions uses the same channel artwork as Profiles at both scales, including dark mode', () => {
  const script = fs.readFileSync(file('blanc/browser/ui/blanc_extensions_branding.h'), 'utf8');
  assert.match(script, /const logo = 'chrome:\/\/theme\/current-channel-logo';/);
  assert.match(script, /el\.srcset = logo \+ '@2x 2x';\s+el\.src = logo;/);
  assert.doesNotMatch(script, /data:image\/png|#product-logo\s*\{[^}]*filter:/);
});
