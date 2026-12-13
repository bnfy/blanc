// Run the real loader, parser and hash checks against a loopback release.
// Only the last platform step is simulated. No persistent signing material.
import assert from 'node:assert/strict';
import {createHash, generateKeyPairSync, sign} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {NativeFixture} from './lib/fixture.mjs';
import {assertNodeRuntime, assertRendering} from './lib/render-guard.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';

assertNodeRuntime();
const [file, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(file));
assert.equal(fs.existsSync(out), false);
fs.mkdirSync(out, {recursive: true});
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
  res.end('<title>Plain</title>');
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
  result.result = 'pass';
} catch (error) {
  result.result = error.code === 'BLANC_ENVIRONMENT_STOP' ? 'blocked-environment' : 'fail';
  result.error = String(error.stack);
  process.exitCode = 1;
} finally {
  const exit = await f.close();
  if (exit?.code !== 0) { result.exit = exit; result.result = 'fail'; process.exitCode = 1; }
  const log = path.join(parent, 'fixture/browser.log');
  if (fs.existsSync(log)) fs.copyFileSync(log, path.join(out, 'browser.log'));
  fs.rmSync(parent, {recursive: true, force: true});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
}
