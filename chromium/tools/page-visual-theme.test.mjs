// Pages Chromium draws outside WebUI (network error pages, warnings, the PDF
// viewer and Print Preview's canvas) take the profile's visual theme: patch
// 0143 names it, blanc/error_pages/visual-themes.css (generated from
// tokens/tokens.json) colors it. They had been Champagne in every theme.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const {visualThemes, defaultVisualTheme} = JSON.parse(read('../tokens/tokens.json'));
const sheet = read('blanc/error_pages/visual-themes.css');
const browser = read('patches/0143-blanc-page-visual-theme.patch');
const print = read('patches/0141-blanc-print-preview-theme.patch');

// The added lines of one file's diff in a patch.
function added(patch, name) {
  const start = patch.indexOf(`+++ b/${name}\n`);
  assert.ok(start >= 0, name);
  const end = patch.indexOf('\ndiff --git ', start);
  return patch.slice(start, end < 0 ? undefined : end).split('\n')
    .filter(l => l.startsWith('+') && !l.startsWith('+++')).map(l => l.slice(1)).join('\n');
}

test('the page sheet is generated from the tokens and current', () => {
  execFileSync(process.execPath, [path.join(root, '../tokens/build.mjs'), '--check'], {stdio: 'pipe'});
  const [light, rest] = sheet.split('@media (prefers-color-scheme: dark) {');
  for (const [id, theme] of Object.entries(visualThemes)) {
    const block = (text, selector) => text.match(new RegExp(
      selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^{]*\\{([^}]+)\\}'))?.[1];
    const forced = block(rest, `:root[data-blanc-scheme="dark"][data-visual-theme="${id}"]`);
    const privatePlanes = block(rest, `:root[data-blanc-private="true"][data-visual-theme="${id}"]`);
    assert.match(block(light, `:root[data-visual-theme="${id}"]`), new RegExp(`--blanc-canvas: ${theme.light.canvas};`));
    assert.match(forced, new RegExp(`--blanc-canvas: ${theme.dark.canvas};`));
    assert.match(privatePlanes, new RegExp(`--blanc-canvas: ${theme.privatePlanes.canvas};`));
    assert.match(privatePlanes, new RegExp(`--blanc-ink: ${theme.dark.ink};`));
    assert.match(forced, new RegExp(`--blanc-page-accent: ${theme.light.accent};`));
  }
  // A page without a theme name is the default theme.
  assert.match(light, new RegExp(`^:root,\\n:root\\[data-visual-theme="${defaultVisualTheme}"\\] \\{`, 'm'));
});

test('the browser names the theme wherever these pages are built', () => {
  assert.match(added(browser, 'chrome/common/renderer_configuration.mojom'), /^  string blanc_visual_theme;$/m);
  const updater = added(browser, 'chrome/browser/profiles/renderer_updater.cc');
  assert.match(updater, /if \(pref_service->FindPreference\(blanc::kVisualThemePref\)\) \{\s*blanc_visual_theme_\.Init\(\s*blanc::kVisualThemePref, pref_service,\s*base::BindRepeating\(&RendererUpdater::UpdateAllRenderers,/);
  assert.match(updater, /std::string\(blanc::PageVisualThemeId\(blanc_visual_theme_\.prefs\(\)\)\)/);
  assert.match(added(browser, 'chrome/browser/chrome_content_browser_client.cc'), /^          std::string\(\)$/m);
  // Every builder of the three templates sets both keys, or the template
  // replacement CHECKs. Only net_error_helper.cc builds neterror.html, and
  // every warning goes through SecurityInterstitialPage::GetHTMLContents().
  for (const file of ['chrome/renderer/net/net_error_helper.cc',
    'components/security_interstitials/content/security_interstitial_page.cc']) {
    const code = added(browser, file);
    assert.match(code, /"blancVisualTheme"/, file);
    assert.match(code, /"blancPrivate",[\s\S]*\? "true" : "false"/, file);
  }
  assert.match(added(browser, 'chrome/renderer/net/net_error_helper.cc'),
      /const std::string& theme = process_state::BlancVisualTheme\(\);\s*page_state\.strings\.Set\("blancVisualTheme",\s*theme\.empty\(\) \? std::string\("champagne"\) : theme\);/);
  assert.match(added(browser, 'chrome/renderer/chrome_render_thread_observer.cc'),
      /process_state::SetBlancVisualTheme\(params->blanc_visual_theme\);/);
  assert.match(added(browser, 'chrome/browser/ui/webui/print_preview/print_preview_ui.cc'),
      /source->AddString\("blancVisualTheme",\s*blanc::PageVisualThemeId\(profile->GetPrefs\(\)\)\);/);
  // The helper never reads an unregistered preference.
  assert.match(read('blanc/common/visual_theme.h'),
      /inline std::string_view PageVisualThemeId\(const PrefService\* prefs\) \{\s*const PrefService::Preference\* pref =\s*prefs \? prefs->FindPreference\(kVisualThemePref\) : nullptr;/);
});

// One file after its patch, applied to the pinned upstream copy.
function patched(patchFile, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-page-theme-'));
  try {
    const files = [...read(patchFile).matchAll(/^\+\+\+ b\/(.+)$/gm)].map(m => m[1]);
    for (const file of files) {
      fs.mkdirSync(path.join(dir, path.dirname(file)), {recursive: true});
      fs.copyFileSync(path.join(root, 'upstream', file), path.join(dir, file));
    }
    execFileSync('git', ['apply', path.join(root, patchFile)], {cwd: dir});
    return fs.readFileSync(path.join(dir, name), 'utf8');
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

test('Print Preview names the theme and paints its PDF canvas with it', () => {
  const html = added(print, 'chrome/browser/resources/pdf/index_print.html');
  assert.match(html, /<html is-print-preview data-visual-theme="\$i18n\{blancVisualTheme\}" /);
  assert.match(html, /<link rel="stylesheet" href="visual-themes\.css">/);
  const ts = patched('patches/0141-blanc-print-preview-theme.patch', 'chrome/browser/resources/pdf/pdf_viewer_print.ts');
  assert.doesNotMatch(print, /0xfff5efe1|0xff120e08|Champagne/);
  const body = ts.match(/private themeCanvas_\(\): number\|null \{([\s\S]+?)\n  \}/)[1];
  const canvas = value => runInNewContext(`(() => {${body}})()`, {
    document: {documentElement: {}},
    getComputedStyle: () => ({getPropertyValue: key => key === '--blanc-canvas' ? value : ''}),
  });
  assert.equal(canvas(' #0E140E'), 0xff0e140e);
  for (const value of ['', '#123', 'var(--x)']) assert.equal(canvas(value), null);
  assert.match(ts, /return this\.themeCanvas_\(\) \?\? PRINT_PREVIEW_BACKGROUND_COLOR;/);
  assert.match(ts, /this\.themeCanvas_\(\) \?\?\s*\(this\.dark_ \? PRINT_PREVIEW_DARK_BACKGROUND_COLOR :/);
});
