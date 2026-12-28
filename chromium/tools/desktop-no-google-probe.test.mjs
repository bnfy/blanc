// Chromium's "alternate error pages" setting is on by default. With it, a page
// whose address can't be found makes the browser look up google.com, once
// straight at Google's own DNS servers (8.8.8.8),
// and a certificate error makes it ask connectivitycheck.gstatic.com whether a
// Wi-Fi sign-in page is in the way. Blanc turns it off
// (owner, 2026-12-27). Source-level: the reconstructed desktop lane, no build.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const chromium = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = 'chrome/browser/prefs/browser_prefs.cc';
const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-desktop-error-probe-'));
after(() => fs.rmSync(staging, {recursive: true, force: true}));
fs.mkdirSync(path.join(staging, path.dirname(file)), {recursive: true});
fs.copyFileSync(path.join(chromium, 'upstream', file), path.join(staging, file));
for (const patch of JSON.parse(fs.readFileSync(path.join(chromium, 'lanes/desktop.json'), 'utf8')).patches) {
  const text = fs.readFileSync(path.join(chromium, patch), 'utf8');
  if (text.includes(`+++ b/${file}`)) execFileSync('git', ['apply', `--include=${file}`, path.join(chromium, patch)], {cwd: staging});
}
const source = fs.readFileSync(path.join(staging, file), 'utf8');

test('a page that cannot load asks Google nothing', () => {
  const registered = source.indexOf('ProfileNetworkContextService::RegisterProfilePrefs(registry);');
  const off = /registry->SetDefaultPrefValue\(embedder_support::kAlternateErrorPagesEnabled,\s*base::Value\(false\)\);/.exec(source);
  assert.ok(registered > 0, 'Chromium registers the setting there');
  assert.ok(off, 'the setting is off by default');
  assert.ok(off.index > registered, 'a default can only change once the setting is registered');
  assert.match(source, /#include "components\/embedder_support\/pref_names\.h"/);
});
