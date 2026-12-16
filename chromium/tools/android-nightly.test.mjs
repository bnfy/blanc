import test from 'node:test';
import assert from 'node:assert/strict';
import { skipReason, nightVerdict, nightlyArgs, gateError, gateArgs, uninstallArgs, NIGHTLY_NAME, NIGHTLY_OUT, NIGHTLY_SERIAL } from '../android/release/nightly-rules.mjs';
import { buildLane } from './build.mjs';
import { NAME } from '../android/release/versions.mjs';

// 01:00 US Eastern in late November is 06:00 UTC (EST, UTC−5); in July it is 05:00 UTC (EDT).
const night = '2026-11-24T06:00:00Z';
test('the nightly yields to the desktop lane, a release and the clock', () => {
  assert.match(skipReason({ desktopLock: true, startedAt: night }), /desktop checkout/);
  assert.match(skipReason({ sisoRunning: true, startedAt: night }), /build is running/);
  assert.match(skipReason({ androidLock: true, startedAt: night }), /Android checkout/);
  assert.match(skipReason({ startedAt: '2026-11-24T08:15:00Z' }), /03:15/);
  assert.match(skipReason({ startedAt: '2026-07-14T07:15:00Z' }), /03:15/);
  assert.match(skipReason({ startedAt: '2026-11-24T19:00:00Z' }), /03:15/);
  assert.equal(skipReason({ startedAt: '2026-11-24T08:14:00Z' }), null);
  assert.equal(skipReason({ startedAt: '2026-11-24T05:00:00Z' }), null); // midnight
  assert.match(skipReason({ unchangedSinceLastPass: true, startedAt: night }), /unchanged/);
  assert.match(skipReason({ appliedUnknown: true, startedAt: night }), /last applied/);
  assert.equal(skipReason({ startedAt: night }), null);
});

test('a night passes only with a built APK and bundle and a passing gate for both', () => {
  const night = { buildOk: true, apkSHA256: 'a'.repeat(64), bundleSHA256: 'c'.repeat(64) };
  const gate = { schema: 1, verdict: 'pass', apkSHA256: 'a'.repeat(64), bundleSHA256: 'c'.repeat(64) };
  assert.equal(nightVerdict({ ...night, gate }), 'pass');
  assert.equal(nightVerdict({ ...night, buildOk: false, gate }), 'fail');
  assert.equal(nightVerdict({ ...night, apkSHA256: 'b'.repeat(64), gate }), 'fail');
  assert.equal(nightVerdict({ ...night, bundleSHA256: 'b'.repeat(64), gate }), 'fail');
  assert.equal(nightVerdict({ ...night, gate: { ...gate, bundleSHA256: undefined } }), 'fail');
  assert.equal(nightVerdict({ ...night, gate: { ...gate, verdict: 'fail' } }), 'fail');
  assert.equal(nightVerdict({ ...night, gate: null }), 'fail');
});

test('a gate that leaves no report says why in the night\'s record', () => {
  assert.equal(gateError({ status: 127 }, null), 'the release gate exited 127 without a report');
  assert.equal(gateError({ status: null, signal: 'SIGKILL' }, null), 'the release gate exited SIGKILL without a report');
  assert.equal(gateError({ error: new Error('spawn bash ENOENT') }, null), 'the release gate could not start: spawn bash ENOENT');
  assert.equal(gateError({ status: 1 }, { schema: 1, verdict: 'fail' }), null); // its report says why
  assert.equal(gateError({ status: 0 }, { schema: 1, verdict: 'pass' }), null);
});

test("the nightly service finds the gate's tools without a login shell", async () => {
  const fs = await import('node:fs');
  const script = fs.readFileSync(new URL('../android/server/nightly.sh', import.meta.url), 'utf8');
  const line = script.split('\n').find(l => l.startsWith('export PATH='));
  assert.ok(line, 'nightly.sh exports PATH');
  for (const dir of ['third_party/node/linux/node-linux-x64/bin', 'third_party/android_sdk/public/platform-tools',
    'third_party/android_build_tools/aapt2/cipd', 'depot_tools']) assert.ok(line.includes(dir), `PATH has ${dir}`);
  assert.ok(script.indexOf('export PATH=') < script.indexOf('exec '), 'PATH is set before nightly.mjs runs');
});

test('nightly builds carry a name no release can have', () => {
  assert.equal(NAME.test(NIGHTLY_NAME), false);
  assert.match(nightlyArgs('is_official_build = true\n'), /android_override_version_name = "0\.0\.0-nightly"\n/);
});

test("the build guard takes the nightly's output and builds the APK and its bundle there", () => {
  assert.equal(NIGHTLY_OUT, 'AndroidNightlyX64');
  assert.deepEqual(buildLane(['--lane=android', `--out=${NIGHTLY_OUT}`]), { lane: 'android', out: NIGHTLY_OUT, target: 'chrome_public_apk', extraTargets: ['chrome_public_bundle'] });
});
test('the night gates its bundle too, so a split install is checked every night', () => {
  assert.deepEqual(gateArgs('/c/chromium/tests/android/release-gate.sh', '/n/ChromePublic.apk', '/n/ChromePublic.aab', '/n/gate'),
    ['/c/chromium/tests/android/release-gate.sh', '/n/ChromePublic.apk', '/n/gate', '--bundle', '/n/ChromePublic.aab']);
});

test('the nightly fetches the last applied commit when it was never on main', async () => {
  const { execFileSync } = await import('node:child_process');
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { ensureCommit } = await import('../android/release/nightly.mjs');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-prev-'));
  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim();
  try {
    const origin = path.join(temp, 'origin'), clone = path.join(temp, 'clone');
    fs.mkdirSync(origin); git(origin, 'init', '-q', '-b', 'main'); git(origin, 'commit', '-q', '--allow-empty', '-m', 'main');
    git(origin, 'checkout', '-q', '-b', 'pull'); git(origin, 'commit', '-q', '--allow-empty', '-m', 'squashed away');
    const side = git(origin, 'rev-parse', 'HEAD');
    git(origin, 'checkout', '-q', 'main'); git(origin, 'update-ref', 'refs/pull/1/head', side); git(origin, 'branch', '-q', '-D', 'pull');
    execFileSync('git', ['clone', '-q', '--single-branch', '-b', 'main', `file://${origin}`, clone]);
    assert.throws(() => git(clone, 'cat-file', '-e', `${side}^{commit}`));
    ensureCommit(clone, side);
    assert.equal(git(clone, 'cat-file', '-t', side), 'commit');
    ensureCommit(clone, side); // already there: no fetch, no error
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});

// A night's APK carries version code 1, and Android refuses to install it over a released beta
// (INSTALL_FAILED_VERSION_DOWNGRADE), which failed every night from Nov 29, 2026: the night
// removes Blanc from the gate's emulator first.
test('the night removes the installed Blanc from the gate\'s emulator before the gate', () => {
  assert.deepEqual(uninstallArgs('emulator-5556'), ['-s', 'emulator-5556', 'uninstall', 'me.bnfy.blanc']);
  assert.throws(() => uninstallArgs('emulator-5556; rm -rf ~'), /serial/);
});

// Every release gate ran on emulator-5554 and passed; on emulator-5556 the same night's APK fails
// 16 of 32 acceptance scenarios (Dec 3, 2026), so the night gates where releases do.
test('the night gates on the emulator releases use', () => {
  assert.equal(NIGHTLY_SERIAL, 'emulator-5554');
});
