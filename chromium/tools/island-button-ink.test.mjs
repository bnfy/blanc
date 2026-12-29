// Buttons on the Island stay visible (owner, 2026-12-19): disabled ones recede
// without vanishing, in every theme, and the window's own buttons on Windows
// and Linux read on the band behind them, not on the window's own colors.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {marks, contrastIn, words} from '../tests/android/private-look.mjs';

const read = name => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const css = read('blanc/island/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
const palettes = read('blanc/island/pages/visual-themes.css');
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('disabled Island, panel and Glance buttons share one ink, seen in every theme', () => {
  const rules = ['.pill-btn:disabled', '.act-btn:disabled', '.glance-header .glance-nav-btn:disabled'];
  const alphas = rules.map(rule => {
    const at = css.indexOf(`${rule} {`);
    assert.ok(at >= 0, rule);
    const mix = /color: color-mix\(in srgb, var\(--text-dim\) (\d+)%, transparent\);/.exec(css.slice(at, css.indexOf('}', at)));
    assert.ok(mix, `${rule} takes the dim ink, not the hairline border`);
    return Number(mix[1]) / 100;
  });
  assert.equal(new Set(alphas).size, 1);
  const schemes = [...palettes.matchAll(/:root\[data-visual-theme="([\w-]+)"\](?:\[data-theme="(dark|private)"\])? \{([^{}]+)\}/g)];
  assert.equal(schemes.length, 24);
  for (const [, theme, mode = 'light', body] of schemes) {
    const color = name => hex(new RegExp(`--${name}: (#[a-f0-9]{6});`, 'i').exec(body)[1]);
    const surface = color('surface'), drawn = color('secondary').map((c, i) => c * alphas[0] + surface[i] * (1 - alphas[0]));
    const disabled = contrast(drawn, surface), live = contrast(color('glyph'), surface);
    assert.ok(disabled >= (mode === 'light' ? 1.8 : 2.5), `${theme} ${mode}: ${disabled.toFixed(2)}`);
    assert.ok(disabled < live / 2, `${theme} ${mode} still reads as disabled`);
  }
});

test('the window\'s own buttons take their ink from the band, and repaint with it', () => {
  const patch = read('patches/0149-blanc-window-button-ink.patch'), ui = read('blanc/browser/ui/blanc_prototype_ui.cc');
  const windows = patch.slice(patch.indexOf('+++ b/chrome/browser/ui/views/frame/windows_caption_button.cc'));
  assert.match(windows, /GetBaseForegroundColor\(\) const \{\n(\+.*\n)+?\+ {2}if \(const auto band = blanc_prototype::WindowButtonBand\(/);
  assert.match(windows, /GetContrastRatio\(SK_ColorWHITE, \*band\) >=\n\+\s+color_utils::GetContrastRatio\(SK_ColorBLACK, \*band\)/);
  assert.match(patch, /blanc_prototype::WindowButtonBand\(GetBrowserView\(\)\)\n\+\s+\.value_or\(background_color\);\n\+#endif\n\s+frame_caption_button->SetBackgroundColor\(background_color\);/);
  // GNOME and the like draw them with the GTK theme: those images are inked again.
  assert.match(patch, /if \(button_band_ != band\) \{\n\+ {4}button_band_ = band;\n\+ {4}cache_ = std::nullopt;/);
  assert.match(patch, /if \(redraw && band\) \{[\s\S]+KeepWindowButtonReadable\(button, \*band\);/);
  assert.match(ui, /GetContrastRatio\(ink, band\) >= 3\) continue;/);
  // The symbol is the most opaque part; its shadow must not stand in for it.
  assert.match(ui, /SkColorGetA\(color\) \* 10 < opaque \* 9\) return;/);
  // Without a light theme's shadow, which would be inked as part of the symbol.
  assert.match(ui, /SkColorSetA\(ink_, SkColorGetA\(color\) \* away \/ full_\)/);
  assert.match(ui, /#if BUILDFLAG\(IS_LINUX\)\n[^\n]+\n {2}non_client->frame_view\(\)->InvalidateLayout\(\);/);
  const band = ui.slice(ui.indexOf('std::optional<SkColor> WindowButtonBand('), ui.indexOf('ui::ImageModel InfoBarMark() {'));
  assert.match(band, /!HasIsland\(browser_view\)[\s\S]+ForcedColors::kNone\)\n\s+return std::nullopt;[\s\S]+owner->band_color/);
  const handler = ui.slice(ui.indexOf('if (method == "bandColor"'), ui.indexOf('if (method == "glassSurfaces"'));
  assert.match(handler, /if \(changed && browser_view && browser_view->GetWidget\(\)\) RepaintWindowButtons\(browser_view\);/);
});

test('the Android look check reads Blanc\'s own controls, not the page', () => {
  const node = (id, cls, text, extra = '') => `<node package="me.bnfy.blanc.dev" resource-id="${id}" class="android.${cls}" text="${text}" content-desc="" enabled="true" bounds="[0,0][100,100]"${extra} />`;
  const island = '<node resource-id="me.bnfy.blanc.dev:id/compositor_view_holder" class="x" />' +
    node('me.bnfy.blanc.dev:id/blanc_island_domain', 'widget.TextView', 'Search') + node('', 'widget.TextView', 'Page text');
  assert.deepEqual(marks(island).map(m => [m.kind, m.id]), [['text', 'blanc_island_domain']]);
  assert.deepEqual(marks(node('', 'widget.TextView', 'New Tab')).map(m => m.id), ['New Tab']);
  const image = {width: 10, height: 10, at: (x, y) => x === 5 ? [255, 255, 255] : [0, 0, 0]};
  assert.equal(contrastIn(image, {left: 0, top: 0, right: 10, bottom: 10}).contrast, 21);
  // A short word in a wide row, as the palette's section headings are.
  const row = {width: 1000, height: 10, at: (x, y) => x > 4 && x < 8 && y === 5 ? [255, 255, 255] : [0, 0, 0]}, whole = {left: 0, top: 0, right: 1000, bottom: 10};
  assert.deepEqual(words(row, whole), {left: 5, top: 5, right: 8, bottom: 6});
  assert.ok(contrastIn(row, whole).contrast < 1.1);
});

test('over the Start Page\'s wallpaper the menu button takes its ink from the picture', () => {
  const host = read('blanc/island/host.js');
  assert.match(host, /if \(shown\) stripRoot\.dataset\.bandTone = hostRoot\.dataset\.bandTone;\n\s+else delete stripRoot\.dataset\.bandTone;/);
  // The tone turns at a luminance of .30, so each ink must read at the edge of its range.
  const edge = [149, 149, 149]; // luminance .30
  for (const [tone, band] of [['light', edge], ['light', [255, 255, 255]], ['dark', edge], ['dark', [0, 0, 0]]]) {
    const ink = new RegExp(`:root\\[data-band-tone="${tone}"\\] #strip > #mainMenuButton \\{ color: rgba\\((\\d+), (\\d+), (\\d+), ([\\d.]+)\\); \\}`).exec(css);
    assert.ok(ink, tone);
    const drawn = band.map((c, i) => Number(ink[i + 1]) * ink[4] + c * (1 - ink[4]));
    assert.ok(contrast(drawn, band) >= 2, `${tone} on ${band}: ${contrast(drawn, band).toFixed(2)}`);
  }
});
