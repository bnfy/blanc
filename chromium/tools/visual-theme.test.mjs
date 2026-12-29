// Reconstruct the desktop WebUI and exercise its actual template without a
// browser. The C++ table also has constexpr round-trip and migration checks.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, {after} from 'node:test';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {peer} from '../tests/android/support/sync-peer.cjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const tokens = JSON.parse(read('../tokens/tokens.json'));
const ids = Object.keys(tokens.visualThemes);
const header = read('blanc/common/visual_theme.h');
const ui = read('blanc/browser/ui/blanc_prototype_ui.cc');
const lane = JSON.parse(read('lanes/desktop.json'));
const staged = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-visual-theme-'));
after(() => fs.rmSync(staged, {recursive: true, force: true}));
fs.cpSync(path.join(root, lane.upstreamDir), staged, {recursive: true});
for (const patch of lane.patches)
  execFileSync('git', ['apply', path.join(root, patch)], {cwd: staged});
const browser = file => read(path.join(staged, 'chrome/browser', file));
const settings = file => browser('resources/settings/' + file);
const proxy = settings('blanc_settings_proxy.ts');
const page = settings('appearance_page/appearance_page.ts');
const html = settings('appearance_page/appearance_page.html.ts');
const themes = JSON.parse(JSON.stringify(vm.runInNewContext(
    proxy.match(/export const blancThemes = (\[[\s\S]*?\n\]);/)[1])));
const strings = JSON.parse(read('blanc/settings-strings.json'));

test('the C++ table, CSS and Settings have exactly the eight canonical theme IDs', () => {
  const css = read('blanc/island/pages/visual-themes.css');
  const selectors = new Set([...css.matchAll(/data-visual-theme="([^"]+)"/g)].map(m => m[1]));
  // Old CSS aliases still style old documents. They are never valid pref IDs.
  for (const alias of Object.keys(tokens.visualThemeAliases)) assert.ok(selectors.delete(alias));
  assert.equal(ids.length, 8);
  assert.deepEqual([...selectors], ids);
  assert.deepEqual([...header.matchAll(/\{VisualTheme::k\w+, "([^"]+)"\}/g)].map(m => m[1]), ids);
  assert.deepEqual(themes.map(theme => theme.id), ids);
  assert.match(header, /ParseVisualTheme\(std::string_view id\)[^]*?if \(entry.id == id\)\s+return entry.theme;\s*}\s*return VisualTheme::kGolden;/);
  assert.match(browser('prefs/browser_prefs.cc'), /RegisterStringPref\("blanc.appearance.visual_theme", "golden"\)/);
  assert.match(browser('prefs/browser_prefs.cc'), /RegisterStringPref\("blanc.appearance.surface_style", "sunrise"\)/);
  const prefs = browser('extensions/api/settings_private/prefs_util.cc');
  assert.match(prefs, /\{"blanc\.appearance\.visual_theme", settings_api::PrefType::kString\},/);
  assert.match(prefs, /blanc::SetVisualTheme\(pref_service, blanc::ParseVisualTheme\(string_value\)\)/);
});

test('migration upgrades previous Champagne once and mirrors every new choice for old builds', () => {
  assert.match(header, /if \(!prefs->GetBoolean\(kBlancThemeMigrated\)\)[^]*?GetString\(\) == "champagne"[^]*?SetString\(kVisualThemePref, "golden"\)/);
  assert.match(header, /if \(!prefs->GetUserPrefValue\(kVisualThemePref\)\)\s+SetVisualTheme\(prefs, ThemeFromSurfaceStyle\(legacy\)\)/);
  assert.match(header, /return style == "neutral" \? VisualTheme::kMonochrome : VisualTheme::kGolden;/);
  assert.match(header, /return theme == VisualTheme::kMonochrome \? "neutral" : "sunrise";/);
  assert.match(header, /SetString\(kSurfaceStylePref, LegacySurfaceStyle\(theme\)\)/);
  assert.match(ui, /MigrateVisualTheme\(browser->GetProfile\(\)->GetOriginalProfile\(\)->GetPrefs\(\)\)/);
  assert.match(read('blanc/browser/ui/profile_import.inc'), /MigrateVisualTheme\(store, value.GetString\(\)\)/);
});

test('all pages bootstrap the profile palette and restyle live without replacing the document', () => {
  const files = JSON.parse(read('blanc/island-assets.json')).manifest;
  for (const file of Object.keys(files).filter(name => name.endsWith('.html')))
    assert.match(read('blanc/island/' + file), /<script src="(?:\.\.\/)?ui-language.js"><\/script>/, file);
  assert.match(ui, /path == "ui-language.js"[^]*?document.documentElement.dataset.visualTheme='[^]*?VisualThemeId\(theme\)/);
  assert.match(ui, /island_prefs_\.Add\(blanc::kVisualThemePref,\s*base::BindRepeating\(&Handler::OnSurfaceStyleChanged/);
  assert.match(ui, /root.dataset.visualTheme='[^]*?blanc-surface-changed/);
  assert.match(ui, /const bool neutral = profile &&\s*blanc::GetVisualTheme\(.*\) == blanc::VisualTheme::kMonochrome/);
  assert.match(read('blanc/island/host.js'), /hostRoot.dataset.visualTheme = snapshot.visualTheme/);
  assert.match(read('blanc/browser/ui/chromium_settings_handler.inc'), /blanc::kVisualThemePref,\s*kDefaultFontSizePref, prefs::kBrowserColorScheme/);
  assert.match(proxy, /root.dataset\['visualTheme'\] = palettes.id/);
  assert.match(proxy, /blancSettings.listen\(state => \{[^]*?visualTheme = state.visualTheme;/);
});

test('Settings follows live profile and system changes with the matching card and ink', () => {
  const palette = proxy.slice(proxy.indexOf('export function blancPalette'), proxy.indexOf('async function loadBlancFont'))
      .replace('export function blancPalette(id: string|undefined)', 'function blancPalette(id)')
      .replace('[0]!', '[0]')
      .replace('blancTokens(p: BlancPalette): Record<string, string>', 'blancTokens(p)');
  const listeners = proxy.slice(proxy.indexOf('applyBlancTheme();\ndarkQuery'), proxy.indexOf('loadBlancFont().catch'))
      .replace('zoom: number', 'zoom');
  const style = {setProperty(name, value) { this[name] = value; }};
  const root = {style, dataset: {}};
  const query = {matches: false, addEventListener(event, fn) { this[event] = fn; }};
  let changed;
  const blancSettings = {
    get: () => ({then: fn => fn({theme: 'system', visualTheme: 'sage', pageZoom: 1})}),
    listen: fn => { changed = fn; },
  };
  vm.runInNewContext(palette + listeners, {
    document: {documentElement: root, body: {style: {}}},
    window: {matchMedia: () => query}, blancThemes: themes, blancSettings,
  });
  assert.equal(root.dataset.visualTheme, 'sage');
  for (const id of ids) for (const scheme of ['light', 'dark', 'system']) {
    changed({visualTheme: id, theme: scheme, pageZoom: 1});
    for (const dark of [true, false]) {
      query.matches = dark;
      query.change();
      const mode = scheme === 'system' ? (dark ? 'dark' : 'light') : scheme;
      const colors = tokens.visualThemes[id][mode];
      assert.equal(root.dataset.visualTheme, id);
      assert.equal(root.dataset.blancAppearance, mode);
      assert.equal(style.backgroundColor, colors.canvas);
      assert.equal(style['--blanc-raised'], colors.surface);
      assert.equal(style['--cr-primary-text-color'], colors.ink);
      assert.equal(style['--cr-checked-color'], colors.accent);
    }
  }
  changed({visualTheme: 'constructor', theme: 'light', pageZoom: 1});
  assert.equal(root.dataset.visualTheme, 'golden');
});

// Stringify Lit's tagged templates, including the nested .map calls. Only
// static data and a stand-in for loadTimeData are needed for this section.
function render(selected) {
  const markup = html.match(/<div id="blancThemes"[^]*?<\/div>/)[0].replace(' as const', '');
  const palette = proxy.match(/function blancPalette\([^]*?\n}/)[0]
      .replace(': string|undefined', '').replace('[0]!', '[0]');
  return vm.runInNewContext(palette + '\nhtml`' + markup + '`', {
    blancThemes: themes,
    blancVisualThemePref_: {value: selected},
    blancPreview_: () => 'system',
    chrome: {settingsPrivate: {Enforcement: {ENFORCED: 'enforced'}}},
    loadTimeData: {getString: key => strings.themeNames[key]},
    html: (parts, ...values) => parts.reduce((out, part, i) =>
      out + (Array.isArray(values[i - 1]) ? values[i - 1].join('') : values[i - 1] ?? '') + part, ''),
  });
}

test('the named native radios render in token order with a single current choice', () => {
  assert.doesNotMatch(html, /blancSurfaceStyle|colorSchemeModeSelect" class="md-select/);
  assert.match(html, /id="blancThemeLabel">\$i18n\{blancTheme\}/);
  for (const selected of [...ids, 'invalid', 'neutral', undefined]) {
    const group = render(selected);
    assert.match(group, /role="radiogroup" aria-labelledby="blancThemeLabel"/);
    const labels = [...group.matchAll(/<label class="blanc-theme">([^]*?)<\/label>/g)].map(m => m[1]);
    assert.deepEqual(labels.map(row => row.match(/type="radio" name="blancVisualTheme" value="([^"]+)"/)[1]), ids);
    assert.deepEqual(labels.map(row => row.match(/<span>([^<]+)<\/span>/)[1]), Object.values(strings.themeNames));
    assert.equal(labels.filter(row => row.includes('.checked="true"')).length, 1);
    assert.match(labels[Math.max(0, ids.indexOf(selected))], /\.checked="true"/);
    assert.doesNotMatch(group, /tabindex/);
  }
  assert.match(page, /setPrefValue\('blanc.appearance.visual_theme', input.value\)/);
  assert.match(html, /@keydown="\$\{this.onBlancRadioKeydown_}/);
  assert.match(page, /event.key === 'Enter'[^]*?input.click\(\)/);
  assert.match(page, /input:focus-visible[^]*?outline: 1px solid var\(--cr-focus-outline-color\)/);
  assert.match(page, /prefers-reduced-motion: reduce/);
  assert.match(page, /prefers-contrast: more/);
});

test('one Light, System, Dark group drives the existing Chromium mode handler and split', () => {
  assert.equal(html.match(/id="colorSchemeModeSelect"/g).length, 1);
  assert.match(html, /name="blancMode"/);
  assert.deepEqual([...page.matchAll(/value: ColorSchemeMode\.([A-Za-z]+)/g)].map(m => m[1]), ['kLight', 'kSystem', 'kDark']);
  assert.match(page, /handler.setColorSchemeMode\(mode.value\)/);
  assert.match(page, /callbackRouter.setColorSchemeMode/);
  assert.match(page, /\[data-preview="system"\] .blanc-layer.dark\s*\{\s*clip-path: polygon/);
  assert.match(page, /\[data-preview="light"\] .blanc-layer.dark,\s*\[data-preview="dark"\] .blanc-layer.light \{ display: none/);
  for (const columns of [4, 2]) assert.ok(page.includes('grid-template-columns: repeat(' + columns + ', minmax(0, 1fr))'));
  assert.match(page, /grid-template-columns: minmax\(0, 1fr\)/);
});

test('every miniature uses the light and dark workbench tokens and cushioned tray colors', () => {
  const workbench = read('../docs/design-system/workbench.html');
  const trays = [...workbench.matchAll(/tray:'(#[\dA-F]+)'/g)].map(m => m[1]);
  const layers = [...render('champagne').matchAll(/class="blanc-layer (light|dark)" style="([^"]+)"/g)];
  assert.equal(layers.length, 16);
  for (const [index, [, mode, style]] of layers.entries()) {
    const id = ids[Math.floor(index / 2)];
    assert.equal(mode, index % 2 ? 'dark' : 'light');
    const selector = id === 'champagne' && mode === 'light' ? '/* Champagne Light */' :
        ':root' + (mode === 'dark' ? '[data-appearance="dark"]' : '') +
        '[data-theme="' + id.replace('muted-blues', 'mutedBlues') + '"] {';
    const table = workbench.split(selector)[1].split('}')[0];
    const colors = tokens.visualThemes[id][mode];
    assert.ok(style.includes('--tray:' + trays[index]));
    for (const role of ['canvas', 'surface', 'accent', 'ink', 'separator', 'mutedSurface']) {
      const value = colors[role];
      assert.ok(table.includes('--' + role.replace('mutedSurface', 'muted-surface') + ': ' + value), id + mode + role);
      assert.ok(style.includes('--' + role.replace('mutedSurface', 'muted') + ':' + value), id + mode + role);
    }
  }
});

function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255)
      .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}

test('radio names and controls clear WCAG AA on each Settings card', () => {
  assert.match(page, /\.blanc-theme \{[^}]*color: var\(--cr-primary-text-color\)/);
  assert.match(page, /#blancThemes \{[^}]*background: var\(--cr-card-background-color\)/);
  assert.match(page, /--cr-card-background-color: var\(--blanc-raised\)/);
  assert.match(proxy, /'--cr-primary-text-color': p.text/);
  for (const theme of themes) for (const mode of ['light', 'dark']) {
    const palette = theme[mode];
    for (const [role, plane, minimum] of [
      ['text', 'raised', 4.5], ['dim', 'raised', 4.5], ['accent', 'raised', 3],
      ['dim', 'bg', 4.5], ['dim', 'surface', 4.5],
    ]) {
      const pair = [palette[role], palette[plane]].map(luminance);
      const contrast = (Math.max(...pair) + .05) / (Math.min(...pair) + .05);
      assert.ok(contrast >= minimum, theme.id + ' ' + mode + ' ' + role + ' ' + contrast);
    }
  }
});

test('all six Settings catalogs include the localized labels and stable theme names', () => {
  const generated = read('blanc/common/settings_strings.h');
  for (const code of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) {
    const block = generated.split('kStrings_' + code.replace('-', '_') + ' = {{')[1].split('}};')[0];
    for (const [key, translations] of Object.entries(strings.appearance))
      assert.ok(block.includes('{"' + key + '", u"' + translations[code] + '"}'));
    for (const {label} of themes)
      assert.ok(block.includes('{"' + label + '", u"' + strings.themeNames[label] + '"}'));
  }
});

test('desktop Sync validates, clocks, merges and persists visualTheme independently of mode', () => {
  const device = (platform, stores) => peer(platform, 'http://127.0.0.1:1', {platform, stores}).module('settings');
  const first = device('darwin'), stores = {}, second = device('win32', stores);
  assert.equal(first.exportForSync().values.visualTheme, undefined);
  first.setSettings({theme: 'dark'});
  for (const id of ids) {
    first.setSettings({visualTheme: id});
    const blob = first.exportForSync();
    assert.equal(blob.values.visualTheme, id);
    assert.ok(blob.meta.visualTheme > 0);
    assert.ok(blob.tieBreakers.visualTheme);
    assert.equal(blob.values.surfaceStyle, undefined);
    second.mergeFromSync(blob);
    assert.equal(second.getSettings().visualTheme, id);
    assert.equal(second.getSettings().theme, 'dark');
  }
  second.flushSettings();
  const restored = device('linux', stores);
  assert.equal(restored.getSettings().visualTheme, 'muted-blues');
  for (const invalid of ['neutral', 'sunrise', 'other', 2, null])
    restored.setSettings({visualTheme: invalid});
  assert.equal(restored.exportForSync().values.visualTheme, 'muted-blues');
  const mobile = device('android');
  mobile.mergeFromSync(first.exportForSync());
  assert.equal(mobile.getSettings().visualTheme, 'muted-blues');
  mobile.setSettings({visualTheme: 'champagne'});
  const chosen = mobile.exportForSync();
  assert.match(chosen.tieBreakers.visualTheme, /^v2:/);
  first.mergeFromSync(chosen);
  assert.equal(first.getSettings().visualTheme, 'champagne');
  assert.equal(first.exportForSync().tieBreakers.visualTheme, chosen.tieBreakers.visualTheme);
  mobile.setSettings({visualTheme: 'muted-blues'});
  assert.equal(mobile.exportForSync().values.visualTheme, 'muted-blues');
  assert.match(read('blanc/browser/sync/desktop_sync_settings.h'), /"visualTheme", kVisualThemePref/);
  assert.match(read('blanc/browser/sync/desktop_sync_settings.cc'), /SetVisualTheme\(prefs, ParseVisualTheme\(value->GetString\(\)\)\)/);
});

test('reselecting Champagne supersedes the old raw value and survives restart and stale peers', () => {
  const stores = {};
  const open = () => peer('android', 'http://127.0.0.1:1', {platform: 'android', stores}).module('settings');
  const before = {values: {visualTheme: 'champagne'}, meta: {visualTheme: 1700000000000},
    tieBreakers: {visualTheme: 'legacy'}};
  const mobile = open();
  mobile.mergeFromSync(before);
  const old = mobile.exportForSync();
  assert.equal(old.tieBreakers.visualTheme, 'legacy');
  mobile.setSettings({visualTheme: 'champagne'});
  const choice = mobile.exportForSync();
  assert.ok(choice.meta.visualTheme > before.meta.visualTheme);
  assert.match(choice.tieBreakers.visualTheme, /^v2:/);
  mobile.flushSettings();
  const restarted = open();
  restarted.mergeFromSync(before);
  restarted.setSettings({theme: 'dark'});
  const after = restarted.exportForSync();
  assert.equal(after.values.visualTheme, 'champagne');
  assert.equal(after.meta.visualTheme, choice.meta.visualTheme);
  assert.equal(after.tieBreakers.visualTheme, choice.tieBreakers.visualTheme);
});

test('Android adopts a scheme saved by the old pass-through runner without changing its clock', () => {
  for (const [value, tie] of [['champagne', 'legacy'], ['champagne', 'v2:mac'], ['aurora', 'v2:future']]) {
    const entry = {value, at: 1700000000000, tie};
    const stores = {'settings-unknown.json': Buffer.from(JSON.stringify({visualTheme: entry}))};
    const open = () => peer('android', 'http://127.0.0.1:1', {platform: 'android', stores}).module('settings');
    const phone = open();
    phone.setSettings({theme: 'dark'});
    phone.flushSettings();
    const after = open().exportForSync();
    assert.equal(after.values.visualTheme, value);
    assert.equal(after.meta.visualTheme, entry.at);
    assert.equal(after.tieBreakers.visualTheme, tie);
  }
});
