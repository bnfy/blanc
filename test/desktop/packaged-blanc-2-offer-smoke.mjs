// A packaged, signed Blanc 1 on a Mac against a rehearsal's own Blanc 2 offer
// (docs/superpowers/specs/2026-12-28-blanc-1-to-blanc-2-upgrade-design.md).
//
//   BLANC_1_APP=dist/one/mac-arm64/Blanc.app npm run test:packaged:blanc-2-offer
//
// With BLANC_2_APP, a build signed the same way with a higher version, the last
// case really replaces a temporary copy of Blanc 1 with it. It doesn't reopen:
// macOS would open it with this account's own Blanc profile.
//
// Nothing here reads the public offer or touches an installed Blanc: the app is
// a copy in a temporary folder, with its own profile and its own home folder.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { launchPackagedOverCdp } from './support/packaged-cdp.mjs';

if (process.platform !== 'darwin') throw new Error('this smoke needs a signed Mac build');
const blanc1 = process.env.BLANC_1_APP;
const blanc2 = process.env.BLANC_2_APP;
if (!blanc1) throw new Error('BLANC_1_APP is required');
// electron-builder leaves this out of a plain `--dir` build, and nothing updates without it.
if (!fs.existsSync(path.join(blanc1, 'Contents', 'Resources', 'app-update.yml'))) throw new Error('BLANC_1_APP has no app-update.yml: use the app from a zip or dmg build');

// macOS's installer keeps its state here whatever HOME says. It is removed at
// the end only when it says it was ours, or is empty: an installed Blanc may be
// putting its own update there meanwhile.
const shipIt = path.join(os.userInfo().homedir, 'Library', 'Caches', 'me.bnfy.bowser.ShipIt');
function clearShipIt() {
  let target = '';
  try { target = execFileSync('/usr/bin/plutil', ['-extract', 'targetBundleURL', 'raw', path.join(shipIt, 'ShipItState.plist')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { /* no state */ }
  if (target.includes(`/${path.basename(root)}/`)) fs.rmSync(shipIt, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); // it may still be writing
  else try { fs.rmdirSync(shipIt); } catch { /* absent, or someone else's */ }
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-2-offer-smoke-'));
const FILE = 'Blanc-2.0.0-mac-arm64.zip';
const plist = (app, key) => execFileSync('/usr/bin/plutil', ['-extract', key, 'raw', path.join(app, 'Contents', 'Info.plist')], { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(read, message, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await read();
    if (value) return value;
    await sleep(100);
  }
  assert.fail(message);
}

// What is served: Blanc 1's own feed, which has nothing newer, and the offer.
const served = { share: 0, bytes: Buffer.from('not an app'), sha512: null, cut: false, onFile: null, requests: [] };
const server = http.createServer((request, response) => {
  const name = path.posix.basename(new URL(request.url, 'http://localhost').pathname);
  served.requests.push({ name, headers: request.headers });
  if (name === 'staging-mac.yml') {
    const version = plist(blanc1, 'CFBundleShortVersionString');
    response.end(`version: ${version}\nfiles:\n  - url: Blanc-${version}-arm64-mac.zip\n    sha512: ${'A'.repeat(86)}==\n    size: 1\npath: Blanc-${version}-arm64-mac.zip\nsha512: ${'A'.repeat(86)}==\nreleaseDate: '2026-12-28T00:00:00.000Z'\n`);
  } else if (name === 'mac.json') {
    const { bytes, share } = served;
    const sha512 = served.sha512 ?? createHash('sha512').update(bytes).digest('base64');
    response.end(JSON.stringify({ schema: 1, version: '2.0.0', share, signIns: true, passkeys: true, file: { url: `${origin}/${FILE}`, size: bytes.length, sha512 } }));
  } else if (name === FILE) {
    served.onFile?.();
    response.writeHead(200, { 'Content-Length': served.bytes.length });
    if (served.cut) { response.write(served.bytes.subarray(0, served.bytes.length >> 1)); setTimeout(() => response.destroy(), 200); }
    else response.end(served.bytes);
  } else response.writeHead(404).end();
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

let count = 0;
let app = null;
async function start({ place = 0, ...change }) {
  Object.assign(served, { share: 100, bytes: Buffer.from('not an app'), sha512: null, cut: false, onFile: null, requests: [] }, change);
  const home = path.join(root, String(count += 1));
  const copy = path.join(home, 'Blanc.app');
  const profile = path.join(home, 'profile');
  const statusFile = path.join(home, 'status.json');
  fs.mkdirSync(profile, { recursive: true });
  // The checks read English, whatever this Mac speaks.
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ uiLanguage: 'en' }));
  fs.writeFileSync(path.join(profile, 'blanc-2-move.json'), JSON.stringify({ place, declinedAt: 0 }));
  execFileSync('/usr/bin/ditto', [blanc1, copy]);
  app = await launchPackagedOverCdp({
    executablePath: path.join(copy, 'Contents', 'MacOS', plist(copy, 'CFBundleExecutable')),
    // This home has no keychain. macOS would ask about that in a window of its
    // own, which keeps Blanc from closing.
    args: [`--user-data-dir=${profile}`, '--use-mock-keychain'],
    env: {
      ...process.env, HOME: home, BLANC_TEST: '0',
      BLANC_UPDATE_CHANNEL: 'staging', BLANC_UPDATE_STAGING_URL: `${origin}/feed/`, BLANC_UPDATE_STAGING_ALLOW_HTTP: '1',
      BLANC_UPDATE_STAGING_AUTO_INSTALL: '1', BLANC_UPDATE_STAGING_STATUS_FILE: statusFile, BLANC_2_OFFER_URL: `${origin}/mac.json`,
    },
  });
  const run = {
    copy, profile, home,
    asked: (name) => served.requests.filter((request) => request.name === name).length,
    status: () => { try { const { phase, error = '' } = JSON.parse(fs.readFileSync(statusFile, 'utf8')); return `${phase} ${error}`.trim(); } catch { return ''; } },
  };
  await until(() => run.asked('mac.json'), 'Blanc 1 never read the offer', 60_000);
  return run;
}
async function stillBlanc1(run) {
  assert.equal(app.process.exitCode, null, 'Blanc 1 is still running');
  assert.equal(plist(run.copy, 'CFBundleShortVersionString'), plist(blanc1, 'CFBundleShortVersionString'));
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', run.copy]);
}
async function check(name, change, work) {
  const run = await start(change);
  try { await work(run); } finally { await app.close().catch(() => {}); }
  console.log(`ok - ${name}`);
}

try {
  await check('a share of 0 offers nothing', { share: 0 }, async (run) => {
    await sleep(3_000);
    assert.equal(run.asked(FILE), 0);
    assert.match(run.status(), /^not-available/);
    for (const { headers } of served.requests.filter(({ name }) => name === 'mac.json')) {
      assert.equal(headers.cookie, undefined);
      assert.equal(headers['x-user-staging-id'], undefined);
    }
  });
  for (const [name, change] of [['a wrong checksum', { sha512: `${'A'.repeat(86)}==` }], ['a cut-off download', { cut: true, bytes: Buffer.alloc(1 << 20, 7) }]]) {
    await check(`${name} is dropped without a word`, change, async (run) => {
      await until(() => run.asked(FILE), 'the file was never asked for');
      await sleep(3_000);
      assert.match(run.status(), /^not-available/, 'nobody was asked');
      const left = path.join(run.home, 'Library', 'Caches', 'blanc-updater', 'blanc-2', 'pending');
      assert.deepEqual(fs.existsSync(left) ? fs.readdirSync(left).filter((file) => file.endsWith('.zip')) : [], []);
      await stillBlanc1(run);
    });
  }
  await check('Settings offers it before it is your turn, and its button gets it', { share: 1, place: 99 }, async (run) => {
    await sleep(2_000);
    assert.equal(run.asked(FILE), 0, 'it is not this computer\'s turn');
    const strip = await until(() => app.pages().find((page) => page.url().startsWith('blanc-chrome://index')), 'no Blanc window');
    await strip.evaluate(() => window.browserAPI.createTab('blanc://settings/'));
    const settings = await until(() => app.pages().find((page) => page.url().startsWith('blanc://settings')), 'Settings did not open');
    const button = settings.locator('#updateToBlanc2');
    await settings.locator('a[data-group="help"]').click();
    await button.waitFor({ state: 'visible' });
    assert.equal(await button.textContent(), 'Update to Blanc 2');
    if (process.env.BLANC_SMOKE_PICTURES) {
      const picture = async (name) => {
        await button.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await sleep(800); // the group link scrolls smoothly
        await settings.screenshot({ path: path.join(process.env.BLANC_SMOKE_PICTURES, `${name}.png`) });
      };
      await picture('settings');
      await settings.evaluate(() => { document.getElementById('aboutLastIntel').hidden = false; });
      await picture('settings-intel');
    }
    await button.click();
    await until(() => run.asked(FILE), 'the button got nothing');
  });
  await check('a pause after the download installs nothing', { onFile: () => { served.share = 0; } }, async (run) => {
    await until(() => run.status().includes('isn’t available right now'), 'the pause was not noticed');
    assert.equal(run.asked('mac.json'), 2, 'the offer is read again');
    await sleep(2_000);
    await stillBlanc1(run);
  });
  await check('a file macOS refuses leaves Blanc 1 working', {}, async (run) => {
    await until(() => run.status().includes('isn’t available right now'), 'the refusal was not noticed', 60_000);
    await stillBlanc1(run);
  });
  if (blanc2) {
    const zip = path.join(root, FILE);
    execFileSync('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', blanc2, zip]);
    await check('Blanc 2 replaces Blanc 1 in place, and its data stays', { bytes: fs.readFileSync(zip) }, async (run) => {
      await until(() => app.process.exitCode !== null || app.process.signalCode !== null, 'Blanc 1 never closed', 90_000);
      const wanted = plist(blanc2, 'CFBundleShortVersionString');
      await until(() => { try { return plist(run.copy, 'CFBundleShortVersionString') === wanted; } catch { return false; } }, 'the app was not replaced', 90_000);
      execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', run.copy]);
      assert.ok(fs.existsSync(path.join(run.profile, 'blanc-2-move.json')), 'Blanc 1\'s data is still there');
    });
  }
} finally {
  await app?.close().catch(() => {});
  server.closeAllConnections();
  server.close();
  // Copies stay registered with LaunchServices under Blanc's own identity.
  const lsregister = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
  for (let i = 1; i <= count; i += 1) {
    try { execFileSync(lsregister, ['-u', path.join(root, String(i), 'Blanc.app')], { stdio: 'ignore' }); } catch { /* best effort */ }
  }
  clearShipIt();
  fs.rmSync(root, { recursive: true, force: true });
}
console.log('packaged Blanc 2 offer smoke OK');
