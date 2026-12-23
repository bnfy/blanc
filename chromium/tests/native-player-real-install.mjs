// The real thing: Install Blanc Player from the protected-video notice, against
// blanc.day and GitHub, with the pinned key, in a launch without test hooks.
// It installs the public Blanc Player on this computer and removes it again, so
// it refuses to start where Player is already installed. Never part of a suite;
// run it by name on a test machine:
//   node chromium/tests/native-player-real-install.mjs CONFIG OUT
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createEvidenceDirectory} from './lib/evidence-file.mjs';
import {NativeFixture} from './lib/fixture.mjs';
import {waitFor} from './lib/cdp.mjs';

const [file, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(file));
createEvidenceDirectory(out);
const mac = process.platform === 'darwin';
assert.ok(mac || process.platform === 'win32', 'Blanc Player installs from the notice on the Mac and Windows only');
const folder = mac ? '/Applications/Blanc Player.app' : path.join(process.env.LOCALAPPDATA, 'Programs', 'blanc-player');
const program = mac ? path.join(folder, 'Contents/MacOS/Blanc Player') : path.join(folder, 'Blanc Player.exe');
const preferences = path.join(os.homedir(), 'Library/Preferences/me.bnfy.blanc.player.plist');
const data = mac ? path.join(os.homedir(), 'Library/Application Support/Blanc Player')
  : path.join(process.env.APPDATA, 'Blanc Player');
for (const existing of [folder, data, ...(mac ? [preferences] : [])]) assert.equal(fs.existsSync(existing), false, `Refusing to run: ${existing} exists`);
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-real-install-'));
const f = new NativeFixture();
const result = {candidate: config.candidate, checks: []};
const agents = [];
const page = `<title>Watch</title><video></video><script>navigator.requestMediaKeySystemAccess('com.widevine.alpha',
[{initDataTypes:['cenc'],videoCapabilities:[{contentType:'video/mp4; codecs="avc1.42E01E"'}]}]).catch(()=>0)</script>`;
const quitPlayer = () => {
  // Without the leading folder, so a translocated copy is found too.
  if (mac) spawnSync('/usr/bin/pkill', ['-f', 'Blanc Player.app/Contents/MacOS/Blanc Player']);
  else spawnSync('taskkill', ['/IM', 'Blanc Player.exe', '/T', '/F']);
};
try {
  await f.launch(config, path.join(parent, 'fixture'), {testHooks: false, diskAssets: false, direct: []});
  f.server.removeAllListeners('request');
  f.server.on('request', (req, res) => {
    if (req.url.startsWith('/watch')) agents.push(req.headers['user-agent']);
    res.writeHead(200, {'content-type': 'text/html'});
    res.end(page);
  });
  const target = await waitFor(async () => (await f.targets()).find((t) => t.type === 'page' && t.url.startsWith(f.base)), Boolean, 'the first tab', 15000);
  const tab = await f.connectTarget(target);
  await tab.send('Page.navigate', {url: f.base + '/watch?film'});
  const notice = () => f.host.eval('window.BlancPrototypeHost.protectedNoticeState()');
  const before = await waitFor(notice, (n) => n?.visible && n.mode === 'player', 'the Player notice', 15000);
  assert.equal(before.playerInstalled, false);
  assert.equal(before.installOffered, true, JSON.stringify(before));
  assert.equal(fs.existsSync(folder), false, 'nothing is installed before the click');
  result.checks.push('the notice offers Install Blanc Player and installs nothing by itself');

  const started = Date.now();
  await f.host.eval("window.BlancPrototypeHost.protectedNotice('install')");
  let most = 0;
  await waitFor(async () => {
    const n = await notice();
    if (n?.install?.stage === 'failed') throw new Error('the install failed: ' + JSON.stringify(n));
    most = Math.max(most, n?.install?.percent ?? 0);
    return fs.existsSync(program) && agents.length > 1;
  }, Boolean, 'Blanc Player installed and showing the page', 240000);
  result.seconds = Math.round((Date.now() - started) / 1000);
  assert.ok(most > 0, 'expected download progress');
  result.playerVersion = mac
    ? execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', path.join(folder, 'Contents/Info.plist')], {encoding: 'utf8'}).trim()
    : execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${program}').VersionInfo.ProductVersion`], {encoding: 'utf8'}).trim();
  const live = await (await fetch('https://blanc.day/player-install.json')).json();
  assert.ok(result.playerVersion.startsWith(live.version), `${result.playerVersion} is not ${live.version}`);
  result.checks.push(`one click installed Blanc Player ${result.playerVersion}, the version blanc.day offers`);
  assert.notEqual(agents.at(-1), agents[0], 'the page was opened by another browser');
  result.checks.push('the page then opened in Blanc Player');
  if (mac) {
    // A quarantined app runs from a read-only copy and can never update itself.
    const running = execFileSync('/bin/ps', ['-Axo', 'command='], {encoding: 'utf8'}).split('\n')
      .filter((line) => line.includes('Blanc Player.app/Contents/MacOS/Blanc Player'));
    assert.ok(running.length && running.every((line) => line.startsWith(program)), 'Player runs from ' + JSON.stringify(running));
    const marked = execFileSync('/usr/bin/xattr', ['-r', folder], {encoding: 'utf8'}).split('\n').filter((line) => line.endsWith('com.apple.quarantine'));
    assert.deepEqual(marked, [], 'expected no quarantined file');
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', folder]);
    execFileSync('/usr/sbin/spctl', ['--assess', '--type', 'execute', folder]);
    result.checks.push('Player runs from Applications itself, unquarantined, still signed and accepted by Gatekeeper');
  }
  const url = (await f.targets()).find((t) => t.id === target.id)?.url;
  assert.equal(url, f.base + '/watch?film');
  result.checks.push("Blanc's own tab stayed on the page");
  result.result = 'pass';
} catch (error) {
  result.result = 'fail';
  console.error(error.stack || error);
  process.exitCode = 1;
} finally {
  quitPlayer();
  await f.close?.().catch(() => 0);
  await new Promise((resolve) => setTimeout(resolve, 2000));
  // Everything here was made by this run: it refused to start otherwise.
  if (mac) {
    spawnSync('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', ['-u', folder]);
    fs.rmSync(folder, {recursive: true, force: true});
    fs.rmSync(preferences, {force: true});
  } else if (fs.existsSync(path.join(folder, 'Uninstall Blanc Player.exe'))) {
    spawnSync(path.join(folder, 'Uninstall Blanc Player.exe'), ['/S']);
  }
  fs.rmSync(data, {recursive: true, force: true, maxRetries: 5, retryDelay: 500});
  fs.rmSync(parent, {recursive: true, force: true, maxRetries: 5, retryDelay: 500});
  // What the page and blanc.day sent goes to the run's log only: the saved
  // result holds nothing that came over the network.
  console.log(JSON.stringify({agents}));
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
}
