const assert = require('node:assert/strict');
const test = require('node:test');
const { resolveUpdaterPolicy } = require('../../src/main/updater-policy');

const resolve = (env = {}, isPackaged = true) => resolveUpdaterPolicy({ isPackaged, env });

test('production stays on the embedded feed and development never updates', () => {
  assert.deepEqual(resolve(), {
    enabled: true, mode: 'production', reason: null, feed: null,
    allowPrerelease: false, autoInstall: false, statusFile: null,
  });
  assert.equal(resolve({ BLANC_UPDATE_CHANNEL: 'staging', BLANC_UPDATE_STAGING_URL: 'https://updates.example/' }, false).enabled, false);
});

test('staging requires exact valid configuration and never falls back', () => {
  assert.equal(resolve({ BLANC_UPDATE_CHANNEL: 'staging' }).enabled, false);
  assert.equal(resolve({ BLANC_UPDATE_CHANNEL: 'beta', BLANC_UPDATE_STAGING_URL: 'https://updates.example/' }).enabled, false);
  const policy = resolve({
    BLANC_UPDATE_CHANNEL: 'staging',
    BLANC_UPDATE_STAGING_URL: 'https://updates.example/blanc',
  });
  assert.deepEqual(policy.feed, {
    provider: 'generic', url: 'https://updates.example/blanc/',
    channel: 'staging', useMultipleRangeRequest: false,
  });
  assert.equal(policy.allowPrerelease, true);
});

test('HTTP is restricted to explicitly enabled loopback', () => {
  const base = { BLANC_UPDATE_CHANNEL: 'staging', BLANC_UPDATE_STAGING_ALLOW_HTTP: '1' };
  assert.equal(resolve({ ...base, BLANC_UPDATE_STAGING_URL: 'http://127.0.0.1:4321/feed' }).enabled, true);
  assert.equal(resolve({ ...base, BLANC_UPDATE_STAGING_URL: 'http://updates.example/feed' }).enabled, false);
  assert.equal(resolve({ BLANC_UPDATE_CHANNEL: 'staging', BLANC_UPDATE_STAGING_URL: 'http://localhost:4321/feed' }).enabled, false);
});

test('staging rejects credentials, query, fragment, and unsafe status configuration', () => {
  for (const url of [
    'https://user:secret@updates.example/feed',
    'https://updates.example/feed?token=secret',
    'https://updates.example/feed#candidate',
  ]) {
    assert.equal(resolve({ BLANC_UPDATE_CHANNEL: 'staging', BLANC_UPDATE_STAGING_URL: url }).enabled, false);
  }
  const auto = {
    BLANC_UPDATE_CHANNEL: 'staging', BLANC_UPDATE_STAGING_URL: 'https://updates.example/feed',
    BLANC_UPDATE_STAGING_AUTO_INSTALL: '1', BLANC_UPDATE_STAGING_STATUS_FILE: '/tmp/status.json',
  };
  assert.equal(resolve(auto).statusFile, '/tmp/status.json');
  assert.equal(resolve({ ...auto, BLANC_UPDATE_STAGING_STATUS_FILE: 'relative.json' }).enabled, false);
  assert.equal(resolve({ ...auto, BLANC_UPDATE_STAGING_AUTO_INSTALL: '0' }).enabled, false);
});

test('the Flatpak channel is honored only inside a Linux Flatpak sandbox', () => {
  const env = { BLANC_UPDATE_CHANNEL: 'flatpak' };
  const at = (platform, isFlatpak) => resolveUpdaterPolicy({
    isPackaged: true, env, platform, isFlatpak: () => isFlatpak,
  });
  assert.deepEqual(at('linux', true), {
    enabled: false, mode: 'flatpak', reason: 'updates for this copy of Blanc come from Flatpak',
    feed: null, allowPrerelease: false, autoInstall: false, statusFile: null,
  });
  for (const policy of [at('linux', false), at('darwin', true), at('win32', true)]) {
    assert.equal(policy.enabled, false);
    assert.equal(policy.mode, 'disabled');
    assert.match(policy.reason, /unsupported BLANC_UPDATE_CHANNEL: flatpak/);
  }
  assert.equal(resolveUpdaterPolicy({
    isPackaged: false, env, platform: 'linux', isFlatpak: () => true,
  }).mode, 'disabled');
});

test("a Linux deb or rpm install takes updates from Blanc's repository", () => {
  const options = { isPackaged: true, env: {}, platform: 'linux' };
  for (const packageType of ['deb', 'rpm']) {
    const policy = resolveUpdaterPolicy({ ...options, packageType });
    assert.equal(policy.enabled, false);
    assert.equal(policy.mode, 'linux-package');
    assert.equal(policy.feed, null);
    assert.equal(resolveUpdaterPolicy({ ...options, packageType, env: { BLANC_UPDATE_CHANNEL: 'staging' } }).mode, 'linux-package');
    assert.equal(resolveUpdaterPolicy({ ...options, packageType, isPackaged: false }).mode, 'disabled');
  }
  assert.equal(resolveUpdaterPolicy({ ...options, packageType: 'deb', platform: 'darwin' }).mode, 'production');
  assert.equal(resolveUpdaterPolicy({ ...options, packageType: null }).mode, 'production');
});

test('reads the package marker from the installed resources when available', (t) => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'player-policy-'));
  const original = process.resourcesPath;
  t.after(() => {
    if (original === undefined) delete process.resourcesPath;
    else process.resourcesPath = original;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  process.resourcesPath = dir;
  const mode = () => resolveUpdaterPolicy({ isPackaged: true, env: {}, platform: 'linux' }).mode;
  assert.equal(mode(), 'production');
  fs.writeFileSync(path.join(dir, 'package-type'), 'rpm\n');
  assert.equal(mode(), 'linux-package');
});

test('a staging copy may read a rehearsal\'s Blanc 2 offer, under the feed\'s own rules', () => {
  const at = (offer, more = {}) => resolveUpdaterPolicy({
    isPackaged: true, platform: 'darwin', packageType: null,
    env: { BLANC_UPDATE_CHANNEL: 'staging', BLANC_UPDATE_STAGING_URL: 'https://updates.example.test/feed', BLANC_2_OFFER_URL: offer, ...more },
  });
  assert.equal(at('https://updates.example.test/mac.json').blanc2OfferUrl, 'https://updates.example.test/mac.json');
  assert.equal(at('').blanc2OfferUrl, null);
  assert.equal(at('http://127.0.0.1:4810/mac.json').enabled, false, 'HTTP needs the loopback switch');
  assert.equal(at('http://127.0.0.1:4810/mac.json', { BLANC_UPDATE_STAGING_ALLOW_HTTP: '1' }).blanc2OfferUrl, 'http://127.0.0.1:4810/mac.json');
  assert.equal(at('http://example.test/mac.json', { BLANC_UPDATE_STAGING_ALLOW_HTTP: '1' }).enabled, false);
  assert.match(at('nonsense').reason, /BLANC_2_OFFER_URL/);
  const production = resolveUpdaterPolicy({ isPackaged: true, platform: 'darwin', packageType: null, env: { BLANC_2_OFFER_URL: 'https://updates.example.test/mac.json' } });
  assert.equal(production.blanc2OfferUrl, undefined);
});
