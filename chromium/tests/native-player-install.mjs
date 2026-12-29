// Run the real loader, parser and hash checks against a loopback release.
// Only the last platform step is simulated. No persistent signing material.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash, generateKeyPairSync, sign} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createEvidenceDirectory} from './lib/evidence-file.mjs';
import {NativeFixture} from './lib/fixture.mjs';
import {assertNodeRuntime, assertRendering} from './lib/render-guard.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';

assertNodeRuntime();
const [file, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(file));
createEvidenceDirectory(out);
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-install-'));
const f = new NativeFixture();
const w = createWorld(f);
const result = {candidate: config.candidate, checks: []};
const key = generateKeyPairSync('ed25519');
const publicKey = key.publicKey.export({format: 'der', type: 'spki'}).subarray(-32).toString('base64');
const payload = Buffer.alloc(512 * 1024, 0x5a);
const sha256 = createHash('sha256').update(payload).digest('hex');
const platformKey = process.platform === 'win32' ? 'windows-x64' : 'mac-arm64';
const asset = platformKey === 'windows-x64' ? 'Blanc-Player-Setup-1.56.0.exe' : 'Blanc-Player-1.56.0-arm64-mac.zip';
const url = 'https://github.com/bnfy/blanc-player/releases/download/v1.56.0/' + asset;
let releases = 0, packages = 0, release, signature, held;
const requests = [];
const serve = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.url.startsWith('/install/')) requests.push(req.headers);
  if (req.url === '/install/player.json') { releases++; res.end(release); return; }
  if (req.url === '/install/player.json.sig') { res.end(signature); return; }
  if (req.url === '/install/package') {
    packages++;
    res.writeHead(200, {'Content-Type': 'application/octet-stream', 'Content-Length': payload.length});
    res.write(payload.subarray(0, payload.length / 2));
    held = () => res.end(payload.subarray(payload.length / 2));
    return;
  }
  res.writeHead(200, {'Content-Type': 'text/html'});
  res.end(req.url.startsWith('/framed') ? '<title>Framed</title><iframe src="/protected?frame"></iframe>' : req.url.startsWith('/protected') ? `<title>Protected</title><video></video><script>
    navigator.requestMediaKeySystemAccess('com.widevine.alpha', [{initDataTypes:['cenc'],
    videoCapabilities:[{contentType:'video/mp4; codecs="avc1.42E01E"'}]}]).catch(()=>{});
    </script>` : '<title>Plain</title>');
};
const status = () => w.native('playerInstallStatus');
const wait = (predicate, label, timeout = 15000) => w.waitFor(status, predicate, label, timeout);
const halfway = () => wait(s => s.stage === 'working' && s.percent > 0 && s.percent < 100, 'partial package');
const configure = async (fault = '', outcome = 'installs') => {
  held = null;
  const entry = {url, sha256, size: payload.length};
  if (fault === 'address') entry.url = 'https://example.com/player.zip';
  if (fault === 'digest') entry.sha256 = 'a'.repeat(64);
  if (fault === 'size') entry.size--;
  if (fault === 'short') entry.size++;
  if (fault === 'oversize') entry.size = 400 * 1024 * 1024 + 1;
  release = JSON.stringify({schemaVersion: 1, version: '1.56.0', files: {[platformKey]: entry}}) + '\n';
  if (fault === 'large file') release += ' '.repeat(65536);
  signature = sign(null, Buffer.from(release), key.privateKey).toString('base64') + '\n';
  if (fault === 'signature') release += ' ';
  await w.native('setProtectedMediaPlayerInstalled', [false]);
  assert.equal(await w.native('setPlayerInstallTest', [{
    installFileUrl: f.base + '/install/player.json', publicKey, platformKey, outcome
  }]), true);
};
const start = async () => {
  assert.equal(await w.native('startPlayerInstall'), true);
  const s = await status();
  assert.equal(s.initialPercent, 0);
};
const gone = async dir => {
  assert.ok(dir);
  await w.waitFor(async () => !fs.existsSync(dir), Boolean, 'temporary directory removed', 10000);
};

async function noticeChecks() {
  await w.reset();
  const handoffs = () => w.native('protectedMediaHandoffs');
  const read = host => host.eval(`(() => {
    const frame = document.getElementById('protectedNotice'), d = frame.contentDocument;
    if (frame.hidden || d?.readyState !== 'complete') return null;
    const bar = d.querySelector('progress');
    return {title:d.getElementById('protectedTitle')?.textContent,
      buttons:[...d.querySelectorAll('button:not([hidden])')].map(b => b.textContent.trim()),
      percent:bar?.value, text:d.getElementById('protectedBody')?.textContent};
  })()`);
  const shown = (buttons, host = f.host) => w.waitFor(() => read(host),
    n => n && n.buttons.join('|') === buttons.join('|'), buttons.join(', '));
  const press = (id, host = f.host) => host.eval(`(() => {
    document.getElementById('protectedNotice').contentDocument.getElementById('${id}').click();
    return true;
  })()`);
  const offer = ['Not now', 'Install Blanc Player'];
  const working = async (host = f.host) => {
    const n = await w.waitFor(() => read(host), n => n?.percent > 0 && n.percent < 100, 'visible progress');
    assert.equal(n.title, 'Installing Blanc Player…');
    assert.deepEqual(n.buttons, ['Cancel']);
    assert.ok(n.text.includes(n.percent + '%'));
  };
  const site = f.base + '/protected?';
  const before = releases;
  await configure();
  await w.native('setProtectedMediaChannel', ['beta']);
  await w.native('setProtectedMediaBlancInstalled', [false]);
  const tab = await w.call('openTab', site + 'first');
  if (process.platform === 'linux') {
    await shown(['Not now', 'Get released Blanc']);
    assert.equal(await w.hostEval("BlancPrototypeHost.protectedNotice('install')"), false);
    result.checks.push('a Linux beta keeps the released Blanc notice while Player has no Linux version');
  } else {
    await shown(offer);
    result.checks.push('a beta offers Install Blanc Player');
  }
  await w.native('setProtectedMediaChannel', ['release']);
  await shown(offer);
  assert.equal(releases, before);
  result.checks.push('the release notice offers Not now and Install Blanc Player without a download');

  const privateTab = await w.call('openTab', site + 'private', {private: true});
  await shown(['Not now']);
  assert.equal(await w.hostEval("BlancPrototypeHost.protectedNotice('install')"), false);
  assert.equal(releases, before);
  await w.call('closeTab', privateTab);
  await w.call('activateTab', tab);
  await shown(offer);
  result.checks.push('a private tab still offers only Not now');

  await press('protectedOpen');
  await halfway();
  await working();
  result.checks.push('while installing it shows Installing Blanc Player… and Cancel');
  const plain = await w.call('openTab', f.base + '/plain');
  await w.waitFor(() => read(f.host), n => n === null, 'no progress on a plain page');
  await w.call('activateTab', tab);
  await working();
  assert.equal(releases, before + 1);
  result.checks.push('returning to the tab shows the running install');
  await press('protectedLater');
  await shown(offer);
  assert.deepEqual(await handoffs(), []);
  result.checks.push('Cancel restores the offer without dismissing the site');
  if (process.platform !== 'linux') {
    // The player goes while Player installs: the progress stays, and Cancel has nothing left to offer.
    await configure();
    const framed = await w.call('openTab', f.base + '/framed');
    await shown(offer);
    await press('protectedOpen');
    await halfway();
    await working();
    const page = await f.connectTarget((await f.targets()).find(t => t.type === 'page' && t.url === f.base + '/framed'));
    await page.eval("document.querySelector('iframe').remove(); true");
    page.close();
    await new Promise(resolve => setTimeout(resolve, 1000));
    await working();
    await press('protectedLater');
    await w.waitFor(() => read(f.host), n => n === null, 'no offer once the player is gone');
    await w.call('closeTab', framed);
    await w.call('activateTab', tab);
    await shown(offer);
    result.checks.push('cancelling after the player has gone offers nothing');
  }

  await configure('', 'fails');
  await press('protectedOpen');
  await halfway();
  held();
  const failed = await shown(['Not now', 'Try again', 'Get it from blanc.day']);
  assert.equal(failed.title, "Blanc Player couldn't be installed.");
  assert.equal((await status()).attempts, 1);
  await press('protectedAlways');
  await halfway();
  held();
  await shown(['Not now', 'Try again', 'Get it from blanc.day']);
  assert.equal((await status()).attempts, 2);
  await press('protectedOpen');
  await w.waitForState(s => s.tabs.some(t => t.url.startsWith('https://blanc.day/player')));
  await w.native('resetProtectedMedia');
  result.checks.push('after a failure it shows Not now, Try again and Get it from blanc.day');

  await configure();
  await w.call('activateTab', tab);
  await shown(offer);
  await press('protectedOpen');
  await halfway();
  await w.call('activateTab', plain);
  held();
  await w.waitFor(handoffs, h => h.length === 1, 'the original tab handed off');
  assert.deepEqual(await handoffs(), [{url: site + 'first', target: 'player', handedOff: true}]);
  assert.ok((await w.snapshot()).tabs.some(t => String(t.id) === String(tab) && t.url === site + 'first'));
  assert.deepEqual(await w.native('playerSites'), []);
  await w.call('activateTab', tab);
  await w.call('navigateTab', tab, site + 'return');
  await shown(['Not now', 'Always for 127.0.0.1', 'Open in Blanc Player']);
  result.checks.push("a finished install opens the starting tab's page in Player and keeps the tab");

  await w.native('resetProtectedMedia');
  await configure();
  await shown(offer);
  await press('protectedOpen');
  await halfway();
  const other = f.base.replace('127.0.0.1', 'localhost') + '/protected?other';
  await w.call('navigateTab', tab, other);
  await w.waitForState(s => s.tabs.some(t => t.url === other && !t.loading));
  await working();
  held();
  await shown(['Not now', 'Always for localhost', 'Open in Blanc Player']);
  assert.deepEqual(await handoffs(), []);
  result.checks.push('a tab that left the site is not handed off');

  await configure();
  await shown(offer);
  const original = new Set((await f.targets()).map(t => t.id));
  const second = site + 'second';
  const {targetId} = await f.browser.send('Target.createTarget', {url: second, newWindow: true});
  const find = targets => targets.find(t => !original.has(t.id) && t.url.endsWith('/host.html'));
  const host = await f.connectTarget(find(await w.waitFor(f.targets, find, 'second Island')));
  await shown(offer, host);
  const count = packages;
  // Both windows sent the same action before seeing the other's refresh.
  const click = "BlancPrototypeHost.protectedNotice('install')";
  assert.deepEqual(await Promise.all([f.host.eval(click), host.eval(click)]), [true, true]);
  await halfway();
  await Promise.all([working(), working(host)]);
  held();
  await w.waitFor(handoffs, h => h.length === 2, 'one handoff for each window');
  assert.deepEqual((await handoffs()).map(h => h.url).sort(), [other, second].sort());
  assert.equal(packages, count + 1);
  assert.equal((await status()).attempts, 1);
  await f.browser.send('Target.closeTarget', {targetId});
  result.checks.push('two windows share one install and each hands off its own page');
}

// Only a disposable hosted x64 runner may change the system package sources.
// Exercise the fail-closed build too, without touching apt or polkit in it.
async function linuxPackageKit() {
  await w.native('setProtectedMediaChannel', ['release']);
  await w.native('setProtectedMediaPlayerInstalled', [false]);
  assert.equal(await w.native('setPlayerInstallTest', [{packageKit: true}]), true);
  if (!(await status()).originsPinned) {
    assert.equal((await status()).supported, false);
    assert.equal(await w.native('startPlayerInstall'), false);
    result.checks.push('an empty repository list refuses installation');
    result.pending = 'PackageKit origin pins and live staging checks';
    return;
  }
  const run = (cmd, args, opts = {}) => execFileSync(cmd, args, {encoding: 'utf8', ...opts});
  const sudo = (...args) => run('sudo', ['-n', ...args]);
  const user = os.userInfo().username;
  assert.match(user, /^[a-z_][a-z0-9_-]*$/);
  const id = 'blanc-player-check-' + process.pid;
  const list = '/etc/apt/sources.list.d/' + id + '.list';
  const rule = '/etc/polkit-1/rules.d/00-' + id + '.rules';
  const repo = fs.mkdtempSync('/tmp/blanc-pk-');
  fs.chmodSync(repo, 0o755);
  const key = fileURLToPath(new URL('../linux/keys/blanc-repository.asc', import.meta.url));
  const staging = 'deb [arch=amd64 signed-by=' + repo + '/blanc.asc] https://pkg-staging.blanc.day/deb stable main\n';
  const setSources = text => {
    run('sudo', ['-n', 'tee', list], {input: text});
    sudo('apt-get', 'update', '-o', 'APT::Update::Error-Mode=any');
  };
  const allow = answer => {
    const text = `polkit.addRule(function(action, subject) {
      if (subject.user === "${user}" && action.id === "org.freedesktop.packagekit.package-install")
        return polkit.Result.${answer};
    });\n`;
    run('sudo', ['-n', 'tee', rule], {input: text});
  };
  const attempt = async (name, stage) => {
    await w.native('resetProtectedMedia');
    await w.call('openTab', f.base + '/protected?' + name);
    await wait(s => s.supported, 'PackageKit on the system bus', 60000);
    await w.waitFor(() => w.hostEval("BlancPrototypeHost.protectedNoticeState().installOffered"), Boolean,
      'the PackageKit offer', 15000);
    assert.equal(await w.hostEval("BlancPrototypeHost.protectedNotice('install')"), true);
    await wait(s => s.stage === stage, name, 420000);
  };
  try {
    sudo('apt-get', 'install', '-y', 'packagekit', 'packagekit-tools', 'apt-utils');
    assert.equal(await w.native('blancPlayerLocation'), null);
    fs.copyFileSync(key, repo + '/blanc.asc');
    // A harmless, higher-version local package. Even a trusted apt source
    // must be refused if its origin is different or resolution is ambiguous.
    const pkg = repo + '/other';
    fs.mkdirSync(pkg + '/DEBIAN', {recursive: true});
    fs.writeFileSync(pkg + '/DEBIAN/control', `Package: blanc-player
Version: 9999.0.0
Architecture: amd64
Maintainer: Fixture <nobody@example.invalid>
Description: Local origin test
`);
    run('dpkg-deb', ['--build', pkg, repo + '/other.deb']);
    fs.writeFileSync(repo + '/Packages', run('apt-ftparchive', ['packages', '.'], {cwd: repo}));
    fs.writeFileSync(repo + '/Release', run('apt-ftparchive',
      ['-o', 'APT::FTPArchive::Release::Origin=Other', 'release', '.'], {cwd: repo}));
    setSources(staging + 'deb [trusted=yes] file:' + repo + ' ./\n');
    assert.match(run('apt-cache', ['policy', 'blanc-player']), /Candidate: 9999\.0\.0/);
    allow('YES');
    await attempt('foreign', 'failed');
    assert.doesNotMatch(run('apt-cache', ['policy', 'blanc-player']), /Installed: [0-9]/);
    assert.deepEqual(await w.native('protectedMediaHandoffs'), []);
    result.checks.push('a blanc-player from a local test repository is refused');
    setSources(staging);
    const policy = run('apt-cache', ['policy', 'blanc-player']);
    assert.match(policy, /pkg-staging\.blanc\.day/);
    const candidate = policy.match(/Candidate: (\S+)/)?.[1];
    assert.ok(candidate && candidate !== '(none)' && candidate !== '9999.0.0');
    allow('NO');
    await attempt('denied', 'failed');
    assert.deepEqual(await w.native('protectedMediaHandoffs'), []);
    result.checks.push('a refused password prompt leaves Player absent');
    allow('YES');
    await attempt('staging', 'idle');
    assert.equal(run('dpkg-query', ['-W', '-f=${Version}', 'blanc-player']), candidate);
    assert.ok(await w.native('blancPlayerLocation'));
    assert.deepEqual(await w.native('protectedMediaHandoffs'),
      [{url: f.base + '/protected?staging', target: 'player', handedOff: true}]);
    result.checks.push("Install puts blanc-player in from Blanc's repository and hands off");
  } finally {
    sudo('rm', '-f', rule, list);
    fs.rmSync(repo, {recursive: true, force: true});
  }
}

try {
  await f.launch(config, path.join(parent, 'fixture'), {testHooks: true, diskAssets: false});
  await installDriver(f.host);
  await assertRendering(e => f.host.eval(e));
  await w.reset();
  f.server.removeAllListeners('request');
  f.server.on('request', serve);
  await configure();
  assert.equal(releases, 0);
  await start();
  const partial = await halfway();
  assert.ok(fs.existsSync(partial.directory));
  held();
  const complete = await wait(s => s.stage === 'idle' && s.percent === 100, 'finished');
  assert.equal(complete.installed, true);
  assert.equal(complete.attempts, 1);
  await gone(partial.directory);
  assert.ok(requests.length >= 3);
  for (const headers of requests) {
    assert.equal(headers.cookie, undefined);
    assert.equal(headers.authorization, undefined);
    assert.equal(headers.referer, undefined);
  }
  result.checks.push('a good file installs and reports progress from 0 to 100');

  for (const fault of ['signature', 'address', 'large file', 'oversize', 'digest', 'size', 'short']) {
    const before = packages;
    await configure(fault);
    await start();
    const download = ['digest', 'size', 'short'].includes(fault);
    if (download) { await halfway(); held(); }
    const failure = await wait(s => s.stage === 'failed', 'refusal of ' + fault);
    assert.equal(packages - before, Number(download));
    assert.equal(failure.installed, false);
    assert.equal(failure.attempts, 0);
    result.checks.push(fault + ' fails before the installer runs');
  }

  await configure();
  await start();
  const cancelled = await halfway();
  await w.native('cancelPlayerInstall');
  await gone(cancelled.directory);
  assert.equal((await status()).stage, 'idle');
  assert.equal((await status()).installed, false);
  result.checks.push('Cancel stops the download and leaves no temp folder');

  await configure();
  await start();
  const running = await halfway();
  await f.stop();
  assert.equal(fs.existsSync(running.directory), false);
  await f.start(f.base + '/restart');
  await installDriver(f.host);
  const fresh = await status();
  assert.equal(fresh.stage, 'idle');
  assert.equal(fresh.installed, false);
  assert.equal(fresh.directory, '');
  result.checks.push('a cancelled or shut-down install leaves no files');
  await noticeChecks();
  if (process.platform === 'linux' && process.arch === 'x64' &&
      process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_ENVIRONMENT === 'github-hosted') {
    await linuxPackageKit();
  }
  result.result = 'pass';
} catch (error) {
  result.result = error.code === 'BLANC_ENVIRONMENT_STOP' ? 'blocked-environment' : 'fail';
  result.error = String(error.stack);
  process.exitCode = 1;
} finally {
  const exit = await f.close();
  if (exit?.code !== 0) { result.exit = exit; result.result = 'fail'; process.exitCode = 1; }
  const log = path.join(parent, 'fixture/browser.log');
  try {
    fs.copyFileSync(log, path.join(out, 'browser.log'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  fs.rmSync(parent, {recursive: true, force: true});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
}
