// The move installer is built and tried on a hosted Windows runner
// (chromium/tests/windows-move.mjs). These are the decisions made before NSIS.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {moveNames, parseListing, removalScript} from '../windows/move/build.mjs';

const listing = [
  'Path = resources', 'Attributes = D', '',
  'Path = Blanc.exe', 'Size = 1', 'Attributes = A', '',
  'Path = resources\\app.asar', 'Attributes = A', '',
  'Path = resources\\deep\\$a.node', 'Attributes = A', '', ''].join('\r\n');

test('the move removes exactly what Blanc 1\'s installer put there, folders last and only if empty', () => {
  const entries = parseListing(listing);
  assert.deepEqual(entries.map(entry => [entry.path, entry.folder]),
    [['resources', true], ['Blanc.exe', false], ['resources\\app.asar', false], ['resources\\deep\\$a.node', false]]);
  assert.equal(removalScript(entries), [
    'Delete "$blanc1\\Blanc.exe"',
    'Delete "$blanc1\\resources\\app.asar"',
    'Delete "$blanc1\\resources\\deep\\$$a.node"',
    'RMDir "$blanc1\\resources\\deep"',
    'RMDir "$blanc1\\resources"',
    ''].join('\n'));
});

test('a path that leads outside Blanc 1\'s folder stops the build', () => {
  const exe = {path: 'Blanc.exe', folder: false};
  for (const bad of ['..\\x', 'a\\..\\..\\x', 'C:\\x', '\\x', 'a\\\\b', 'a"b', 'a\nb', '']) {
    assert.throws(() => removalScript([exe, {path: bad, folder: false}]), /removed safely/, JSON.stringify(bad));
  }
  assert.throws(() => removalScript([{path: 'chrome.exe', folder: false}]), /no Blanc\.exe/);
});

test('each channel is moved to under its own names', () => {
  const release = moveNames('release'), beta = moveNames('beta');
  assert.equal(release.folder, 'Blanc Browser');
  assert.equal(release.appName, 'Blanc');
  assert.equal(release.clientKey, 'Software\\Bananify\\Update\\Clients\\{95fdeaa7-2e3d-49d0-ad8b-a7d06b44fdb1}');
  assert.equal(release.tag, 'appguid={95fdeaa7-2e3d-49d0-ad8b-a7d06b44fdb1}&appname=Blanc&needsadmin=false&installdataindex=move');
  assert.equal(release.appId, 'BlancBrowser');
  assert.equal(release.progId, 'BlancHTM');
  assert.equal(beta.progId, 'BlancBetHTM');
  assert.equal(beta.folder, 'Blanc Beta');
  assert.match(beta.tag, /^appguid=\{459fd3cf-[^}]+\}&appname=Blanc%20Beta&needsadmin=false&installdataindex=move$/);
});

test('setup adds no icon or pin of its own: the move hands over the ones Blanc 1 had', () => {
  const manifest = fs.readFileSync(new URL('../windows/OfflineManifest.gup', import.meta.url), 'utf8');
  const {distribution} = JSON.parse(/<data index="move">([^<]+)<\/data>/.exec(manifest)[1]);
  assert.deepEqual(distribution, {do_not_create_desktop_shortcut: true, do_not_create_quick_launch_shortcut: true, do_not_create_taskbar_shortcut: true});
});
