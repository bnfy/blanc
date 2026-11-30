'use strict';

// Blanc Player's packaged checks (spec
// docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md): the
// judging half of scripts/verify-player-candidate.mjs, fed recorded tool
// output, so every rule is proven without a signed app on hand.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../../scripts/verify-player-candidate.mjs');

const ENTITLEMENTS_PLAYER = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>com.apple.security.cs.allow-jit</key><true/>
<key>com.apple.security.device.camera</key><true/>
</dict></plist>`;
const ENTITLEMENTS_BLANC = ENTITLEMENTS_PLAYER.replace('</dict>',
  '<key>keychain-access-groups</key><array><string>XYGUCY4498.me.bnfy.bowser</string></array></dict>');

const goodFacts = () => ({
  gatekeeper: { ok: true, detail: 'accepted source=Notarized Developer ID' },
  codesign: { ok: true, detail: 'valid on disk' },
  leafSha1: '55283A84D3706D5A22386D5F002A0CD4845ECFD4',
  stapled: { ok: true, detail: 'The validate action worked!' },
  archs: 'arm64',
  info: { CFBundleIdentifier: 'me.bnfy.blanc.player', CFBundleDisplayName: 'Blanc Player' },
  entitlements: ENTITLEMENTS_PLAYER,
  hasProfile: false,
  fuses: { ok: true, detail: 'fuses verified' },
  blocker: { ok: true, detail: 'payload verified' },
});

const byCheck = (results) => Object.fromEntries(results.map((r) => [r.check, r]));

test('a correct Player app passes every Mac check, and the Blanc-only ones are not applicable', async () => {
  const { judgeMac } = await load();
  const results = judgeMac(goodFacts());
  for (const r of results) {
    assert.ok(['pass', 'not-applicable'].includes(r.result), `${r.check}: ${r.result} ${r.detail}`);
    assert.equal(typeof r.detail, 'string');
  }
  const checks = byCheck(results);
  for (const name of ['gatekeeper', 'codesign-strict', 'developer-id-leaf', 'stapled-ticket', 'apple-silicon-only', 'bundle-id',
    'no-provisioning-profile', 'no-keychain-entitlement', 'no-url-types', 'no-document-types', 'electron-fuses', 'blocker-payload']) {
    assert.equal(checks[name]?.result, 'pass', name);
  }
  for (const name of ['whats-new-page', 'blanc-changelog', 'update-from-previous-player', 'installed-ublock-acceptance']) {
    assert.equal(checks[name]?.result, 'not-applicable', name);
  }
});

test('each Player identity rule fails on the fact it guards', async () => {
  const { judgeMac } = await load();
  const cases = [
    ['no-keychain-entitlement', { entitlements: ENTITLEMENTS_BLANC }],
    ['no-url-types', { info: { ...goodFacts().info, CFBundleURLTypes: [{ CFBundleURLSchemes: ['http', 'https'] }] } }],
    ['no-document-types', { info: { ...goodFacts().info, CFBundleDocumentTypes: [{ LSItemContentTypes: ['public.html'] }] } }],
    ['bundle-id', { info: { ...goodFacts().info, CFBundleIdentifier: 'me.bnfy.bowser' } }],
    ['no-provisioning-profile', { hasProfile: true }],
    ['apple-silicon-only', { archs: 'x86_64' }],
    ['apple-silicon-only', { archs: 'x86_64 arm64' }],
    ['developer-id-leaf', { leafSha1: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }],
    ['gatekeeper', { gatekeeper: { ok: false, detail: 'rejected' } }],
    ['codesign-strict', { codesign: { ok: false, detail: 'a sealed resource is missing or invalid' } }],
    ['stapled-ticket', { stapled: { ok: false, detail: 'does not have a ticket stapled to it' } }],
    ['electron-fuses', { fuses: { ok: false, detail: 'RunAsNode is on' } }],
    ['blocker-payload', { blocker: { ok: false, detail: 'mismatch' } }],
  ];
  for (const [check, change] of cases) {
    const results = byCheck(judgeMac({ ...goodFacts(), ...change }));
    assert.equal(results[check].result, 'fail', `${check} with ${JSON.stringify(change)}`);
  }
});

test('a check whose tool gave no answer fails instead of passing', async () => {
  const { judgeMac } = await load();
  const results = byCheck(judgeMac({ ...goodFacts(), leafSha1: '', archs: '', entitlements: null, info: null }));
  for (const check of ['developer-id-leaf', 'apple-silicon-only', 'no-keychain-entitlement', 'bundle-id', 'no-url-types']) {
    assert.equal(results[check].result, 'fail', check);
  }
});

test('Windows: the installer\'s publisher must be exactly the expected subject', async () => {
  const { judgeWindows } = await load();
  const expected = 'CN=Bananify Creative, O=Bananify Creative, L=North Chili, S=New York, C=US';
  const ok = byCheck(judgeWindows({ status: 'Valid', subject: expected, timestamped: true }, expected));
  assert.equal(ok['authenticode-publisher'].result, 'pass');
  for (const facts of [
    { status: 'Valid', subject: 'CN=Someone Else', timestamped: true },
    { status: 'NotSigned', subject: '', timestamped: false },
    { status: 'Valid', subject: expected, timestamped: false },
  ]) {
    assert.equal(byCheck(judgeWindows(facts, expected))['authenticode-publisher'].result, 'fail', JSON.stringify(facts));
  }
  assert.equal(byCheck(judgeWindows({ status: 'Valid', subject: expected, timestamped: true }, ''))['authenticode-publisher'].result, 'fail',
    'no expected publisher is a failure, never a pass');
});

test('results print as one JSON line each, and any fail makes the run fail', async () => {
  const { formatResults } = await load();
  const { lines, failed } = formatResults([
    { check: 'a', result: 'pass', detail: 'x' },
    { check: 'b', result: 'not-applicable', detail: 'y' },
  ]);
  assert.equal(failed, false);
  assert.deepEqual(lines.map((line) => JSON.parse(line)), [
    { check: 'a', result: 'pass', detail: 'x' },
    { check: 'b', result: 'not-applicable', detail: 'y' },
  ]);
  assert.equal(formatResults([{ check: 'c', result: 'fail', detail: 'z' }]).failed, true);
});

test('the owner-run Mac candidate script builds Player as a release build would, then checks it', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const script = fs.readFileSync(path.join(__dirname, '../../scripts/player-candidate.sh'), 'utf8');
  assert.match(script, /^set -euo pipefail$/m);
  assert.match(script, /git status --porcelain --untracked-files=no/, 'refuses uncommitted changes');
  for (const name of ['BLANC_EVS_PYTHON', 'EVS_CONFIG_FILE', 'EVS_CACHE_FILE']) assert.ok(script.includes(name), name);
  assert.match(script, /preflight-mac-signing\.mjs --flavor player/);
  assert.match(script, /OP_BIOMETRIC_UNLOCK_ENABLED=true op signin/);
  assert.match(script, /op run --env-file=\.env\.1password --no-masking -- \\\n\s+env BLANC_ECS_RELEASE_PIPELINE=1 node scripts\/build-ecs-production\.cjs --release --flavor player --mac --arm64/);
  const build = script.indexOf('build-ecs-production.cjs');
  assert.ok(script.indexOf('verify-ecs-production-package.cjs --release "dist/mac-arm64/Blanc Player.app"') > build);
  assert.ok(script.indexOf('verify-player-candidate.mjs --mac "dist/mac-arm64/Blanc Player.app"') > build);
  assert.doesNotMatch(script, /gh release|--publish always|notarytool/, 'never publishes, never prints notarization arguments');
});
