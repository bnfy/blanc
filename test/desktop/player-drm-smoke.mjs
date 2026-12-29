// Blanc Player plays protected video when a page is handed to it, the way
// Blanc 2.0's notice hands one over (spec
// docs/superpowers/specs/2026-12-13-blanc-player-first-release-design.md).
// The packaged Player, a fresh profile and the normal production entrypoint:
// the first launch installs ECS's Widevine component, the second opens
// castLabs' VMP lab as a handoff (a URL on the command line, or LaunchServices
// on the Mac), then checks VMP status and unmuted protected playback with the
// same assertions as Blanc's test/desktop/ecs-production-drm-smoke.mjs.
//   BLANC_UPDATE_CHANNEL=ecs-qualification-disabled \
//     BLANC_PACKAGED_EXECUTABLE="dist/mac-arm64/Blanc Player.app/Contents/MacOS/Blanc Player" \
//     node test/desktop/player-drm-smoke.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { launchPackagedOverCdp } from './support/packaged-cdp.mjs';

const require = createRequire(import.meta.url);
const { extractFile } = require('@electron/asar');
const { flavorOf } = require('../../src/main/flavor.js');
const { waitFor } = require('./ecs-drm-playback-smoke.cjs');

const VMP_LAB = 'https://castlabs.github.io/wv-vmp-lab/';
const launcher = process.env.BLANC_PLAYER_LAUNCHER;
if (launcher) {
  assert.equal(process.platform, 'linux');
  assert.equal(launcher, '/opt/Blanc Player/blanc-ecs-launcher');
}
const executable = launcher || process.env.BLANC_PACKAGED_EXECUTABLE;
assert(executable, 'BLANC_PACKAGED_EXECUTABLE names the packaged Blanc Player executable');
assert.equal(process.env.BLANC_UPDATE_CHANNEL, 'ecs-qualification-disabled');

// Refuse to report a pass for Blanc: this check is only meaningful on Player.
// An installed launcher must be checked against its own archive.
const packageRoot = launcher ? path.dirname(launcher) : process.env.BLANC_ECS_PACKAGE_ROOT;
const resources = packageRoot
  ? path.join(packageRoot, process.platform === 'darwin' ? 'Contents/Resources' : 'resources')
  : process.platform === 'darwin'
    ? path.resolve(path.dirname(executable), '../Resources')
    : path.join(path.dirname(executable), 'resources');
const metadata = JSON.parse(extractFile(path.join(resources, 'app.asar'), 'package.json').toString('utf8'));
assert.equal(flavorOf(metadata), 'player', `${executable} is not a Blanc Player package`);
assert.equal(metadata.productName, 'Blanc Player');

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'player-drm-'));
const report = { platform: process.platform, arch: process.arch, flavor: 'player', version: metadata.version,
  passed: false, mediaErrors: [], players: {}, networkFailures: [] };
await fs.writeFile(path.join(root, 'settings.json'), JSON.stringify({ onboardingVersion: 1, lastRunVersion: metadata.version,
  usagePing: false, searchSuggestions: false }));

const launch = (urls = []) => launchPackagedOverCdp({
  executablePath: executable,
  launchViaOpen: process.platform === 'darwin',
  openUrls: process.platform === 'darwin' ? urls : [],
  args: [`--user-data-dir=${root}`, ...(process.platform === 'darwin' ? [] : urls)],
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '' },
  timeoutMs: 30000,
});
function observeNetwork(context) {
  context.on('requestfailed', (request) => {
    let host; try { host = new URL(request.url()).hostname; } catch { return; }
    report.networkFailures.push({ host, error: request.failure()?.errorText, resourceType: request.resourceType() });
  });
}

let app;
try {
  if (launcher) {
    report.launcher = launcher;
    report.restrictUnprivilegedUserns = (await fs.readFile('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'utf8')).trim();
    assert.equal(report.restrictUnprivilegedUserns, '1');
  }
  report.stage = 'component-installation';
  app = await launch();
  report.installedVersion = await waitFor(async () => {
    const versions = await fs.readdir(path.join(root, 'WidevineCdm')).catch(() => []);
    for (const version of versions.filter((v) => /^\d+(?:\.\d+){3}$/.test(v))) {
      const manifest = await fs.readFile(path.join(root, 'WidevineCdm', version, 'manifest.json'), 'utf8').then(JSON.parse, () => null);
      if (manifest?.version === version) return version;
    }
    return null;
  }, 'actual Widevine component installation', 90000);
  await app.close(); app = null;

  report.stage = 'handoff';
  app = await launch([VMP_LAB]);
  observeNetwork(app.context);
  const page = await waitFor(() => {
    for (const candidate of app.pages()) {
      let url; try { url = new URL(candidate.url()); } catch { continue; }
      if (url.protocol === 'blanc:' && url.hostname === 'error' && url.searchParams.get('url') === VMP_LAB) {
        throw Error(`VMP navigation failed: ${url.searchParams.get('desc')} (${url.searchParams.get('code')})`);
      }
    }
    return app.pages().find((candidate) => candidate.url().startsWith(VMP_LAB));
  }, 'the handed-over VMP Lab page', 60000);
  // Player opens a handed-over page in its site window, with Player's Island
  // (blanc-chrome://index/ in Player's flavor), never Blanc's address bar.
  report.windows = app.pages().map((candidate) => { try { const url = new URL(candidate.url()); return `${url.protocol}//${url.hostname}`; } catch { return 'unknown'; } });

  const media = await app.context.newCDPSession(page);
  media.on('Media.playerErrorsRaised', (event) => {
    for (const error of event.errors) report.mediaErrors.push({ code: error.code, type: error.errorType });
  });
  media.on('Media.playerPropertiesChanged', (event) => {
    const player = report.players[event.playerId] ||= {};
    for (const property of event.properties) {
      if (/audio|video|decrypt|codec|key/i.test(property.name) && !/url|origin/i.test(property.name)) player[property.name] = property.value;
    }
  });
  await media.send('Media.enable');

  report.stage = 'vmp-initialization';
  await page.waitForFunction(() => typeof document.querySelector('#loadContentBtn')?.onclick === 'function', undefined, { timeout: 60000 });
  await page.evaluate(() => {
    const backend = document.querySelector('#backendSelect'); backend.value = 'https://proxy.widevine.com/proxy';
    backend.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#loadContentBtn').click();
  });
  const statuses = await waitFor(async () => {
    const text = await page.locator('body').innerText();
    if (text.includes('DRM.FAILED_TO_CREATE_CDM')) throw Error('Production Widevine CDM could not start');
    return /PLATFORM_[A-Z_]+/.test(text) && [...new Set(text.match(/PLATFORM_[A-Z_]+/g))];
  }, 'production VMP verification', 60000);
  report.statuses = statuses;
  assert(!statuses.includes('PLATFORM_TAMPERED'));
  if (process.platform !== 'linux') assert(statuses.includes('PLATFORM_SOFTWARE_VERIFIED'), 'production VMP must verify');

  report.stage = 'protected-playback';
  await page.locator('video').evaluate((video) => video.play());
  const sample = () => page.locator('video').evaluate((video) => ({ time: video.currentTime, paused: video.paused,
    error: video.error?.code ?? null, mediaKeys: !!video.mediaKeys, seeking: video.seeking, muted: video.muted,
    volume: video.volume, readyState: video.readyState,
    bufferedAhead: video.buffered.length ? video.buffered.end(video.buffered.length - 1) - video.currentTime : 0 }));
  await waitFor(async () => {
    const state = await sample();
    if (state.error) throw Error(`Media error during buffering: ${state.error}`);
    return state.readyState >= 3 && state.bufferedAhead >= 6;
  }, 'six seconds of protected playback buffered', 60000);
  report.first = await sample();
  await new Promise((resolve) => setTimeout(resolve, 5000));
  report.second = await sample();
  assert.equal(report.second.muted, false);
  assert(report.second.volume > 0);
  assert.equal(report.second.paused, false);
  assert.equal(report.second.error, null);
  assert.equal(report.second.mediaKeys, true);
  assert(report.second.time - report.first.time > 2, 'protected video advanced');
  assert.equal(report.mediaErrors.length, 0);
  assert(Object.values(report.players).some((p) => /"encryption scheme":"(?:CENC|CBCS)"/.test(p.kVideoTracks || '')), 'encrypted tracks played');
  await media.detach();
  report.passed = true;
  report.stage = 'complete';
} catch (error) {
  report.failure = { name: error.name, message: String(error.message).slice(0, 300) };
  throw error;
} finally {
  try { if (app) await app.close(); } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    await fs.mkdir('output/ecs-production', { recursive: true });
    await fs.writeFile(`output/ecs-production/player-drm-${process.platform}-${process.arch}.json`, JSON.stringify(report, null, 2));
  }
}
console.log(JSON.stringify(report));
