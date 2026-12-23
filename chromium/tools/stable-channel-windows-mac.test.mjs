// Owner, 2026-12-21 ("Fix Windows and Mac"): the Windows and Mac releases said
// they were on no known channel, as Linux's did until patch 0152.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const read = rel => fs.readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8');
const NAME = 'patches/0153-blanc-stable-channel-windows-mac.patch';
function section(name) {
  const patch = read(NAME), start = patch.indexOf(`+++ b/${name}\n`);
  assert.ok(start >= 0, `0153 patches ${name}`);
  const end = patch.indexOf('\ndiff --git ', start);
  return patch.slice(start, end < 0 ? undefined : end);
}
const added = name => section(name).split('\n').filter(l => /^\+(?!\+\+)/.test(l)).map(l => l.slice(1)).join('\n');

test('patch 0153 follows 0152 in the desktop lane', () => {
  const {patches} = JSON.parse(read('lanes/desktop.json'));
  assert.equal(patches.indexOf(NAME), patches.indexOf('patches/0152-blanc-stable-about-channel.patch') + 1);
});

test('the Windows release, and only it, is Chromium\'s stable channel', () => {
  assert.match(added('chrome/install_static/install_util.cc'),
    /#if defined\(BLANC_WIN_STABLE_CHANNEL\)[\s\S]*return version_info::Channel::STABLE;\n#else\n/);
  // A plain define on this one target: //blanc:buildflags here could put a new
  // generated flag header in another toolchain, and the nights refuse those.
  const gn = added('chrome/install_static/BUILD.gn');
  assert.match(gn, /if \(blanc_channel == "release"\) \{[\s\S]*defines = \[ "BLANC_WIN_STABLE_CHANNEL" \]\n\s*\}/);
  assert.doesNotMatch(gn, /buildflags/);
});

test('the Mac release, and only it, is Chromium\'s stable channel', () => {
  assert.match(added('chrome/common/channel_info_mac.mm'),
    /#if BUILDFLAG\(BLANC_RELEASE_CHANNEL\)[\s\S]*return version_info::Channel::STABLE;\n#else\n/);
  assert.match(added('chrome/common/BUILD.gn'), /if \(is_linux \|\| is_mac\) \{/);
});

test('stable Blanc takes none of Chrome\'s stable names', () => {
  // Chromium files a stable browser's web apps in "Chrome Apps" on a Mac...
  assert.match(section('chrome/browser/web_applications/os_integration/mac/apps_folder_support.mm'),
    /\+#if !BUILDFLAG\(GOOGLE_CHROME_BRANDING\)\n(\+.*\n)*\+  return base::FilePath\(kChromiumAppDirName\);\n\+#else\n   switch/);
  // ...and on Windows separates each channel's network data by this name.
  const lpac = added('chrome/browser/chrome_content_browser_client.cc');
  assert.match(lpac, /#if BUILDFLAG\(BLANC_RELEASE_CHANNEL\)[\s\S]*L"lpacBlancNetworkSandbox"/);
});
