const assert = require('node:assert/strict');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

// Blanc Beta's launch ping (owner, December 23, 2026): counted apart from Blanc
// under a `beta:` key prefix, with no shared key at all, never Google
// Analytics, first-day signals or product events.
const WORKER_PATH = path.join(__dirname, '../../cloudflare/ping-worker/src/index.js');
let worker;
test.before(async () => {
  worker = (await import(pathToFileURL(WORKER_PATH))).default;
});

function fakeKV() {
  const map = new Map();
  return {
    map,
    async get(key) { return map.has(key) ? map.get(key) : null; },
    async put(key, value) { map.set(key, String(value)); },
    async delete(key) { map.delete(key); },
    async list({ prefix = '', cursor } = {}) {
      const keys = [...map.keys()].filter((k) => k.startsWith(prefix)).sort();
      return { keys: keys.map((name) => ({ name })), list_complete: true, cursor };
    },
  };
}

const env = () => ({ PINGS: fakeKV(), INSTALL_HASH_SECRET: 'test-secret', STATS_TOKEN: 'tok' });
const INSTALL = '01234567-89ab-4cde-8f01-23456789abcd';
let session = 1;
const beta = (over = {}) => ({
  installId: INSTALL, sessionId: session++, version: '2.0.0-beta.29', platform: 'darwin', arch: 'arm64',
  osVersion: '26', channel: 'beta', ...over,
});
const { channel: _channel, ...plain } = beta();
const mac = (over = {}) => ({ ...plain, sessionId: session++, version: '1.56.1', ...over });

async function send(e, body, pathname = '/ping') {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { calls.push(String(url)); return new Response(null, { status: 204 }); };
  const waited = [];
  try {
    const res = await worker.fetch(new Request(`https://ping.test${pathname}`, {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '203.0.113.10', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }), e, { waitUntil: (p) => waited.push(p) });
    await Promise.all(waited);
    return { status: res.status, calls };
  } finally {
    globalThis.fetch = originalFetch;
  }
}
const countKeys = (e) => [...e.PINGS.map.keys()].filter((k) => !k.startsWith('ingest:'));
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const readStats = async (e) => (await worker.fetch(
  new Request('https://ping.test/stats', { headers: { Authorization: 'Bearer tok' } }), e, {},
)).json();

test('a beta launch is counted only under beta:', async () => {
  const e = env();
  assert.equal((await send(e, beta())).status, 204);
  assert.equal(await e.PINGS.get('beta:total'), '1');
  assert.equal(await e.PINGS.get('beta:version:2.0.0-beta.29'), '1');
  assert.equal(await e.PINGS.get('beta:platform:darwin'), '1');
  assert.equal(await e.PINGS.get(`beta:active:day:${day(0)}`), '1');
  assert.equal(await e.PINGS.get(`beta:new:day:${day(0)}`), '1');
  assert.deepEqual(countKeys(e).filter((k) => !k.startsWith('beta:')), [], 'nothing Blanc reads moves');
});

test('Windows and Linux betas send four-part versions; Blanc itself still cannot', async () => {
  const e = env();
  assert.equal((await send(e, beta({ platform: 'win32', arch: 'x64', version: '161.0.8219.970' }))).status, 204);
  assert.equal(await e.PINGS.get('beta:version:161.0.8219.970'), '1');
  assert.equal((await send(e, mac({ version: '161.0.8219.970' }))).status, 400);
  assert.equal((await send(e, beta({ version: '161.0.8219.970.1' }))).status, 400);
});

test('an unknown channel, or a phone that says beta, is refused rather than miscounted', async () => {
  const e = env();
  for (const body of [beta({ channel: 'nightly' }), beta({ channel: '' }), beta({ channel: null }), beta({ platform: 'ios' })]) {
    assert.equal((await send(e, body)).status, 400);
  }
  assert.deepEqual(countKeys(e), []);
});

test('one install ID in both apps, as an import leaves it, counts once in each', async () => {
  const e = env();
  await send(e, mac());
  const before = countKeys(e).sort();
  await send(e, beta());
  await send(e, beta());
  assert.deepEqual(countKeys(e).filter((k) => !k.startsWith('beta:')).sort(), before);
  const stats = await readStats(e);
  assert.equal(stats.activeUsers.daily[day(0)], 1);
  assert.equal(stats.beta.activeUsers.daily[day(0)], 1);
  assert.equal(stats.beta.launches.total, 2);
});

test('the beta never reaches Google Analytics, product events or the first-day groups', async () => {
  const e = { ...env(), GA_API_SECRET: 'ga' };
  assert.deepEqual((await send(e, beta())).calls, []);
  assert.equal((await send(e, mac())).calls.length, 1, 'control: Blanc is mirrored');
  for (const event of [{ event: 'mahjong_play' }, { event: 'newtab_layout', layout: 'billboard' }, { event: 'day1_browsed' }]) {
    assert.equal((await send(e, { ...beta(), ...event }, '/event')).status, 400);
    assert.equal((await send(e, { ...mac(), ...event }, '/event')).status, 204, `control: ${event.event}`);
  }
  assert.deepEqual(countKeys(e).filter((k) => k.startsWith('beta:') && /d1sig|d1had|usage:/.test(k)), []);
});

test('a next-day return is counted in the beta alone', async () => {
  const e = env();
  await send(e, beta());
  const first = [...e.PINGS.map.keys()].find((k) => k.startsWith('beta:first:'));
  await e.PINGS.put(first, day(-1));
  await send(e, beta());
  assert.equal(await e.PINGS.get(`beta:return:d1:${day(-1)}`), '1');
  assert.equal(await e.PINGS.get(`return:d1:${day(-1)}`), null);
});

test('/stats reports the beta in its own block, by platform and version', async () => {
  const e = env();
  await send(e, mac());
  await send(e, beta());
  await send(e, beta({ installId: '22222222-3333-4444-8555-666666666666', platform: 'linux', arch: 'x64', version: '161.0.8219.976' }));
  const stats = await readStats(e);
  assert.equal(stats.launches.total, 1);
  assert.deepEqual(stats.launches.byPlatform, { darwin: 1 });
  assert.equal(stats.beta.launches.total, 2);
  assert.deepEqual(stats.beta.launches.byPlatform, { darwin: 1, linux: 1 });
  assert.deepEqual(stats.beta.launches.byVersion, { '161.0.8219.976': 1, '2.0.0-beta.29': 1 });
  assert.equal(stats.beta.newInstalls.byDay[day(0)], 2);
  assert.equal('byDevice' in stats.beta.launches, false);
});
