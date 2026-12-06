import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import { betaNumber, globMatch, standingWaiver, carriedState, loadStanding, validateStanding, partWaiver } from './standing.mjs';
import { validateRelease, waiverAllowed } from './policy.mjs';

const standing = {
  schema: 1,
  anyChange: ['chromium/lanes/desktop.json', 'chromium/upstream/**'],
  archWaiver: 'an owner Intel waiver long enough',
  whatToKnow: ['- **A separate app.**'],
  notes: { 'no-drm-handoff': '- **Protected video**', 'production-sync-real-device': '- **Sync**' },
  waivers: {
    'no-drm-handoff': { since: '2.0.0-beta.5', reason: 'a standing owner reason long enough' },
    'production-sync-real-device': { since: '2.0.0-beta.5', until: '2.0.0-beta.9', reason: 'a retired owner reason long enough' },
  },
  carried: {
    webauthn: { who: 'owner', check: 'Touch ID', paths: ['chromium/blanc/browser/webauthn/**', 'chromium/patches/*passkey*'],
      lastPass: { version: '2.0.0-beta.4', sourceCommit: 'a'.repeat(40), evidence: 'evidence/x.json', sha256: 'b'.repeat(64) } },
  },
};

test('betaNumber reads N from 2.0.0-beta.N only', () => {
  assert.equal(betaNumber('2.0.0-beta.12'), 12);
  assert.equal(betaNumber('2.0.0'), null);
  assert.equal(betaNumber('2.0.0-beta.0'), null);
});

test('a standing waiver applies from since up to, not including, until', () => {
  assert.equal(standingWaiver(standing, '2.0.0-beta.4', 'no-drm-handoff'), null);
  assert.match(standingWaiver(standing, '2.0.0-beta.5', 'no-drm-handoff'), /standing/);
  assert.match(standingWaiver(standing, '2.0.0-beta.40', 'no-drm-handoff'), /standing/);
  assert.match(standingWaiver(standing, '2.0.0-beta.8', 'production-sync-real-device'), /retired/);
  assert.equal(standingWaiver(standing, '2.0.0-beta.9', 'production-sync-real-device'), null);
  assert.equal(standingWaiver(standing, '2.0.0-beta.6', 'gatekeeper'), null);
});

test('globMatch: * stays in one segment, ** crosses segments', () => {
  assert.ok(globMatch('chromium/patches/*passkey*', 'chromium/patches/0054-blanc-private-passkey-secret.patch'));
  assert.ok(!globMatch('chromium/patches/*passkey*', 'chromium/patches/sub/0054-passkey.patch'));
  assert.ok(globMatch('chromium/blanc/browser/webauthn/**', 'chromium/blanc/browser/webauthn/a/b/c.mm'));
  assert.ok(!globMatch('chromium/blanc/browser/webauthn/**', 'chromium/blanc/browser/webauthnx/c.mm'));
  assert.ok(globMatch('chromium/lanes/desktop.json', 'chromium/lanes/desktop.json'));
  assert.ok(!globMatch('chromium/lanes/desktop.json', 'chromium/lanes/desktop.jsonx'));
  assert.ok(globMatch('a/*.mm', 'a/x.y.mm'));
});

test('a carried gate stops counting when its code or anyChange changed', () => {
  assert.deepEqual(carriedState(standing, 'webauthn', ['chromium/blanc/browser/ui/x.cc']), { carried: true, touched: [] });
  assert.deepEqual(carriedState(standing, 'webauthn', ['chromium/patches/0054-blanc-private-passkey-secret.patch']),
    { carried: false, touched: ['chromium/patches/0054-blanc-private-passkey-secret.patch'] });
  assert.deepEqual(carriedState(standing, 'webauthn', ['chromium/upstream/chrome/VERSION']),
    { carried: false, touched: ['chromium/upstream/chrome/VERSION'] });
  assert.throws(() => carriedState(standing, 'gatekeeper', []), /not a carried gate/);
});

test('the committed standing file is valid and names only real gates', () => {
  const s = loadStanding();
  assert.equal(s.schema, 1);
  assert.ok(Object.keys(s.waivers).includes('no-drm-handoff'));
});

test('validateStanding refuses a short reason, a bad range, an unknown gate and a missing notes line', () => {
  validateStanding(standing);
  assert.throws(() => validateStanding({ ...standing, notes: {} }), /release-notes line/);
  assert.throws(() => validateStanding({ ...standing, waivers: { 'no-drm-handoff': { since: '2.0.0-beta.5', reason: 'short' } } }), /reason/);
  assert.throws(() => validateStanding({ ...standing, waivers: { 'no-drm-handoff': { since: '2.0.0-beta.5', until: '2.0.0-beta.5', reason: 'x'.repeat(30) } } }), /until/);
  assert.throws(() => validateStanding({ ...standing, notes: { ...standing.notes, 'made-up': '- x' }, waivers: { 'made-up': { since: '2.0.0-beta.5', reason: 'x'.repeat(30) } } }), /gate/);
  assert.throws(() => validateStanding({ ...standing, carried: { webauthn: { ...standing.carried.webauthn, lastPass: { ...standing.carried.webauthn.lastPass, sha256: 'x' } } } }), /lastPass/);
});

test('policy accepts a standing waiver for a later beta and still accepts the per-version ones', () => {
  assert.ok(waiverAllowed({ version: '2.0.0-beta.5' }, 'no-drm-handoff'));
  assert.ok(waiverAllowed({ version: '2.0.0-beta.4' }, 'production-sync-real-device'));
  assert.ok(!waiverAllowed({ version: '2.0.0-beta.5' }, 'gatekeeper'));
  assert.ok(!waiverAllowed({ version: '2.0.0-beta.1' }, 'no-drm-handoff'));
  assert.equal(typeof validateRelease, 'function');
});

test('KNOWN_GATES is manifest.mjs GATES', async () => {
  const { GATES } = await import('./manifest.mjs');
  const { KNOWN_GATES } = await import('./standing.mjs');
  assert.deepEqual(KNOWN_GATES, GATES);
});

test('a kept limitation needs a known gate with a release-notes line, and is listed once its waiver ends', async () => {
  const { listedLimits } = await import('./standing.mjs');
  assert.throws(() => validateStanding({ ...standing, keptLimits: ['webauthn'] }), /kept limitation/);
  assert.throws(() => validateStanding({ ...standing, keptLimits: ['not-a-gate'] }), /kept limitation/);
  const kept = validateStanding({ ...standing, keptLimits: ['no-drm-handoff'] });
  assert.deepEqual(listedLimits(kept, {}), ['no-drm-handoff']);
  assert.deepEqual(listedLimits(kept, { 'production-sync-real-device': 'x' }), ['no-drm-handoff', 'production-sync-real-device']);
  assert.deepEqual(listedLimits(standing, { 'no-drm-handoff': 'x' }), ['no-drm-handoff']);
  assert.deepEqual(listedLimits(standing, {}), []);
});

test('the Chromium version, not the files pinned for a patch, makes a carried check due', async () => {
  const { chromiumVersionAt } = await import('./standing.mjs');
  const s = validateStanding({ ...standing, anyChange: [], chromiumVersion: { file: 'chromium/lanes/desktop.json', fields: ['version', 'upstream'] } });
  // A pristine file pinned for a new patch: the passkey check still carries.
  assert.deepEqual(carriedState(s, 'webauthn', ['chromium/upstream/chrome/browser/x.cc', 'chromium/upstream/manifest.json', 'chromium/lanes/desktop.json']), { carried: true, touched: [] });
  // A new Chromium: every carried check comes due...
  assert.deepEqual(carriedState(s, 'webauthn', [], true), { carried: false, touched: ['Chromium version (chromium/lanes/desktop.json)'] });
  // ...except one with chromiumVersion: false, which comes due on its own paths only.
  const optOut = validateStanding({ ...s, carried: { webauthn: { ...s.carried.webauthn, chromiumVersion: false } } });
  assert.deepEqual(carriedState(optOut, 'webauthn', [], true), { carried: true, touched: [] });
  assert.equal(carriedState(optOut, 'webauthn', ['chromium/patches/0054-blanc-private-passkey-secret.patch'], true).carried, false);
  assert.throws(() => validateStanding({ ...s, carried: { webauthn: { ...s.carried.webauthn, chromiumVersion: true } } }), /chromiumVersion may only be false/);
  // The owner's decision (2026-11-24): the shipped passkey check doesn't come due on a Chromium update.
  const shipped = JSON.parse(fs.readFileSync(new URL('./standing.json', import.meta.url), 'utf8'));
  assert.equal(validateStanding(shipped).carried.webauthn.chromiumVersion, false);
  // Its own code still makes it due.
  assert.equal(carriedState(s, 'webauthn', ['chromium/patches/0054-blanc-private-passkey-secret.patch']).carried, false);
  assert.throws(() => validateStanding({ ...standing, chromiumVersion: { file: 'x' } }), /chromiumVersion/);
  // Read from the repository's own history: the same version at two commits of this lane.
  const repo = fileURLToPath(new URL('../..', import.meta.url));
  const sha = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const head = chromiumVersionAt(s, sha, repo);
  assert.match(head, /^\["\d+\.\d+\.\d+\.\d+","[a-f0-9]{40}"\]$/);
});

test('a part waiver covers its window alone, and needs a known part, a window and a reason', () => {
  const s = loadStanding();
  const key = 'outbound-isolation/browser-controls';
  // Owner, 2026-12-06: beta.16's two outbound waivers were removed once the
  // stalls turned out to be a stale blanc-test session (session-check.mjs).
  assert.equal(partWaiver(s, '2.0.0-beta.16', key), null);
  assert.equal(partWaiver(s, '2.0.0-beta.16', 'outbound-isolation/pf-run'), null);
  const sample = {...s, partWaivers: {[key]: {since: '2.0.0-beta.16', until: '2.0.0-beta.17', reason: 'Owner, sample: waive the browser controls.'}}};
  validateStanding(sample);
  assert.equal(partWaiver(sample, '2.0.0-beta.15', key), null);
  assert.match(partWaiver(sample, '2.0.0-beta.16', key), /waive the browser controls/);
  assert.equal(partWaiver(sample, '2.0.0-beta.17', key), null);
  assert.equal(partWaiver(sample, '2.0.0-beta.16', 'outbound-isolation/beta-scenarios'), null);
  const base = JSON.parse(JSON.stringify(s));
  const reason = 'A reason that is long enough to count.';
  for (const partWaivers of [
    {'outbound-isolation/everything': {since: '2.0.0-beta.16', until: '2.0.0-beta.17', reason}},
    {[key]: {since: '2.0.0-beta.16', reason}},
    {[key]: {since: '2.0.0-beta.16', until: '2.0.0-beta.16', reason}},
    {[key]: {since: '2.0.0-beta.16', until: '2.0.0-beta.17', reason: 'short'}},
  ]) assert.throws(() => validateStanding({...base, partWaivers}), /part waiver/);
});
