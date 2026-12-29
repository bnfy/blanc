// Owner, 2026-12-21 ("Fix both"), after the first full stable build ran: About
// gave Chromium's number instead of 2.0.0, an empty build number and the word
// "stable" on Linux, and a dialog calling the app an unsigned preview; and
// Chromium thought the Linux release was on no known channel.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const read = rel => fs.readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8');
const NAME = 'patches/0152-blanc-stable-about-channel.patch';
function added(name) {
  const patch = read(NAME), start = patch.indexOf(`+++ b/${name}\n`);
  assert.ok(start >= 0, `0152 patches ${name}`);
  const end = patch.indexOf('\ndiff --git ', start);
  return patch.slice(start, end < 0 ? undefined : end).split('\n')
    .filter(l => l.startsWith('+') && !l.startsWith('+++')).map(l => l.slice(1)).join('\n');
}

test('patch 0152 follows 0151 in the desktop lane', () => {
  const {patches} = JSON.parse(read('lanes/desktop.json'));
  assert.equal(patches.indexOf(NAME), patches.indexOf('patches/0151-blanc-windows-linux-stable.patch') + 1);
});

test('the desktop version page uses the Blanc 2 lockup in the page ink', () => {
  const html = added('components/webui/version/resources/about_version.html');
  const mark = read('blanc/island/pages/blanc-2-wordmark-light.svg');
  const shapes = svg => svg.slice(svg.indexOf('<g '), svg.indexOf('</svg>')).replace(/>\s+</g, '><').trim();
  assert.equal(shapes(html), shapes(mark).replace('#24211F', 'currentColor'));
  assert.match(html, /role="img" aria-label="\$i18n\{logo_alt_text\}"/);
});

test('only a release build carries a version of its own', () => {
  const gn = read('blanc/BUILD.gn');
  assert.match(gn, /source_set\("release_version"\) \{[^}]*_version = ""\n  if \(blanc_release_channel\) \{\n    _version = blanc_release_version\n  \}\n  defines = \[ "BLANC_RELEASE_VERSION=\\"\$_version\\"" \]\n\}/);
  // The Windows and Linux nights refuse to build when a generated flag header
  // appears or changes (build.mjs --reject-buildflags), so there is one only.
  assert.equal(gn.match(/buildflag_header\(/g).length, 1);
  assert.doesNotMatch(gn.slice(gn.indexOf('buildflag_header('), gn.indexOf('source_set("release_version")')), /RELEASE_VERSION/);
});

test('About names a release by its own version, and other builds as before', () => {
  const ui = added('chrome/browser/ui/webui/version/version_ui.cc');
  assert.match(ui, /version = blanc::ReleaseVersion\(\);/);
  assert.match(ui, /if \(version\.empty\(\)\) \{\n\s*version = version_info::GetVersionNumber\(\);/);
  const receipt = read('blanc/browser/ui/trust_receipt.inc');
  assert.match(receipt, /#elif BUILDFLAG\(IS_WIN\) \|\| BUILDFLAG\(IS_LINUX\)\n[\s\S]*?build = base::NumberToString\(version_info::GetVersion\(\)\.components\(\)\.back\(\)\);/);
  assert.match(receipt, /release = blanc::ReleaseVersion\(\); !release\.empty\(\)\) version = release;/);
});

test('the preview\'s "Not released" notice opens only from a preview', () => {
  assert.match(added('chrome/browser/ui/webui/settings/settings_ui.cc'),
    /AddBoolean\("blancPreviewBuild", !blanc_prototype::IsPackagedBuild\(\)\)/);
  assert.match(added('chrome/browser/resources/settings/about_page/about_page.ts'),
    /previewBuild_ = loadTimeData\.getBoolean\('blancPreviewBuild'\)/);
  assert.match(added('chrome/browser/resources/settings/about_page/about_page_action_rows.html.ts'), /\$\{this\.previewBuild_ \? html`/);
});

test('the Linux release is Chromium\'s stable channel, whatever started it', () => {
  const channel = added('chrome/common/channel_info_posix.cc');
  assert.match(channel, /#elif BUILDFLAG\(IS_LINUX\) && BUILDFLAG\(BLANC_RELEASE_CHANNEL\)[\s\S]*return \{version_info::Channel::STABLE, \/\*is_extended_stable=\*\/false\};/);
  // As Chrome does, stable has no name in version text.
  assert.match(channel, /#elif BUILDFLAG\(IS_LINUX\) && BUILDFLAG\(BLANC_RELEASE_CHANNEL\)[\s\S]*return std::string\(\);/);
  // Chromium stops the browser when an unbranded build shows its logo on the
  // stable channel; the Extensions page does.
  const patch = read(NAME), logo = patch.slice(patch.indexOf('+++ b/chrome/browser/ui/webui/current_channel_logo.cc'));
  assert.match(logo, /^-    case version_info::Channel::STABLE:\n       CHECK_IS_TEST\(\);\n       \[\[fallthrough\]\];\n(\+.*\n)*\+    case version_info::Channel::STABLE:\n #endif/m);
});
