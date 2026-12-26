// The Mac restores the last session once the app has launched, and links the
// system opens meanwhile wait for it (patch 0167, startup_restore.h).
// Source-level: the reconstructed desktop lane; native-mac-startup-link.mjs
// checks it running.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-mac-startup-links-'));
after(() => fs.rmSync(staging, {recursive: true, force: true}));
const lane = JSON.parse(fs.readFileSync(path.join(root, 'chromium/lanes/desktop.json')));
fs.cpSync(path.join(root, 'chromium/upstream'), staging, {recursive: true});
for (const patch of lane.patches) execFileSync('git', ['apply', path.join(root, 'chromium', patch)], {cwd: staging});
const read = file => fs.readFileSync(path.join(staging, file), 'utf8');
const app = read('chrome/browser/app_controller_mac.mm');
const startup = read('chrome/browser/ui/startup/startup_browser_creator_impl.cc');
const body = (source, from) => {
  const start = source.indexOf(from);
  assert.ok(start >= 0, `missing ${from}`);
  return source.slice(start, source.indexOf('\n}\n', start));
};
const before = (source, first, second) => {
  assert.ok(source.includes(first), `missing ${first}`);
  assert.ok(source.includes(second), `missing ${second}`);
  assert.ok(source.indexOf(first) < source.indexOf(second), `${first} comes first`);
};

test('the restore waits for the launch, and says it ended on every way out', () => {
  const launch = body(startup, 'void StartupBrowserCreatorImpl::DetermineURLsAndLaunch(');
  // Chromium runs plain tasks before AppKit launches the app.
  assert.doesNotMatch(launch, /PostNonNestableTask|PostTask\(/);
  const task = launch.slice(launch.indexOf('blanc::RestoreAfterLaunch(base::BindOnce('));
  assert.match(task, /const absl::Cleanup ended = \[\] \{\s*blanc::EndStartupRestore\(!browser_shutdown::IsTryingToQuit\(\)\);\s*\};/);
  before(task, 'absl::Cleanup ended', 'if (!profile ||');
  before(task, 'absl::Cleanup ended', 'RestoreOrCreateBrowser(');
});

test('the app controller starts it once launched, or when quitting before that', () => {
  const launched = body(app, '- (void)applicationDidFinishLaunching:(NSNotification*)notify {');
  assert.match(launched, /if \(_isShuttingDown\) \{\s*blanc::AppLaunched\(\);\s*return;/);
  assert.match(launched, /_startupComplete = YES;[\s\S]*blanc::AppLaunched\(\);\s*\[self openStartupUrls\];/);
});

test('every way the system opens a page waits for a restore that is still to come', () => {
  const pending = 'if (blanc::StartupRestorePending()) {';
  before(body(app, '- (void)openStartupUrls {'), pending, 'ClaimStartupLink(');
  before(body(app, '- (void)openStartupTabsReplacingNTP:(StartupTabs)tabs {'), pending, '\n  OpenStartupTabsInBrowser(');
  before(body(app, '- (void)application:(NSApplication*)sender openURLs:(NSArray<NSURL*>*)urls {'), pending, 'OpenExternalLink(');
});
