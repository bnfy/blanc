import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as guard from './build.mjs';
const { changedInputs, plannedActions, checkPlan, planSummary, localJobs, maximumActions, selectedSdk, outputName, buildLane,
  requireAndroidHost, competingBuild, processListArgs, WINDOWS_OUTPUTS, requireDesktopHost, windowsToolchainPins, windowsToolchainMounted,
  LINUX_OUTPUTS, checkoutLockPath, acquireCheckoutLock, sysrootHash, linuxEnvironment } = guard;

test('cold plans larger than the former capture limit retain their final count', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-plan-test-'));
  try {
    const file = path.join(dir, 'plan.log');
    fs.writeFileSync(file, '[0/58000] start\n');
    fs.truncateSync(file, 129 * 1024 * 1024);
    fs.appendFileSync(file, '\nBuild Succeeded: 55000 steps\n');
    assert.equal(plannedActions(planSummary(file)), 58000);
    assert.throws(() => checkPlan(planSummary(file)), /Large rebuild stopped/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('streamed plans preserve safety markers crossing chunk boundaries', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-plan-test-'));
  try {
    const file = path.join(dir, 'plan.log');
    fs.writeFileSync(file, ' '.repeat(65530) + '--regeneration gen .\nBuild Succeeded: 4 steps');
    assert.throws(() => checkPlan(planSummary(file), true), /GN regeneration/);
    fs.writeFileSync(file, ' '.repeat(65530) + 'write_buildflag_header.py\nBuild Succeeded: 4 steps');
    assert.throws(() => checkPlan(planSummary(file)), /Generated build flags/);
    fs.writeFileSync(file, 'unfinished plan');
    assert.throws(() => plannedActions(planSummary(file)), /Cannot determine/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('recognizes real Siso dry-run summary without a progress denominator', () => {
  assert.equal(plannedActions('touch one\ntouch two\nnoexec:0 local:0 remote:0\n 0.11s Build Succeeded: 2 steps - 18.33/s'), 2);
});
test('large and shrinking plans retain the conservative maximum', () => {
  assert.equal(plannedActions('[0/58000] start\n[1/56000] finish\nBuild Succeeded: 55000 steps'), 58000);
});
test('no-work plans return zero; missing or changed formats fail closed', () => {
  assert.equal(plannedActions('ninja: no work to do.'), 0);
  assert.equal(plannedActions('Build Succeeded: 0 steps'), 0);
  assert.throws(() => plannedActions('build finished'), /Cannot determine/);
});
test('detects same-path Xcode replacement and changed build arguments', () => {
  const before = { developerDir: '/Applications/Xcode.app/Contents/Developer', xcode: '27A266a', argsSha256: 'old' };
  assert.deepEqual(changedInputs(before, { ...before, xcode: '27A9275', argsSha256: 'new' }), ['xcode', 'argsSha256']);
  assert.deepEqual(changedInputs(before, { ...before }), []);
});
test('added and missing environment inputs require review', () => {
  assert.deepEqual(changedInputs({ sdk: '1' }, { clang: '2' }), ['sdk', 'clang']);
});

test('large builds require an explicit override, small builds proceed', () => {
  assert.equal(checkPlan('Build Succeeded: 1000 steps'), 1000);
  assert.throws(() => checkPlan('Build Succeeded: 1001 steps'), /Large rebuild stopped/);
  assert.equal(checkPlan('Build Succeeded: 1001 steps', true), 1001);
});
test('explicit approved scope caps the preflight even with a large-build override', () => {
  assert.equal(maximumActions(['--max-actions=47578']), 47578);
  assert.equal(maximumActions([]), null);
  for (const value of ['-1', '1.5', '1000000000', '8 -clobber', '']) assert.throws(() => maximumActions(['--max-actions=' + value]));
  assert.throws(() => maximumActions(['--max-actions=1', '--max-actions=2']));
  assert.equal(checkPlan('Build Succeeded: 47578 steps', true, true, 47578), 47578);
  assert.throws(() => checkPlan('Build Succeeded: 47579 steps', true, true, 47578), /exceeds approved maximum/);
  assert.throws(() => checkPlan('write_buildflag_header.py\nBuild Succeeded: 1 steps', true, true, 47578), /Generated build flags/);
});
test('pending manifest regeneration cannot sneak past the size check', () => {
  assert.throws(() => checkPlan('../../buildtools/mac/gn --root=../.. -q --regeneration gen .\nBuild Succeeded: 1 steps', true), /GN regeneration is pending/);
});

// Regression: the icon-name edit produced a five-step dry run, then changed
// APP_INFO_PLIST_FILE_SIZE and invalidated libbase's generated dependents.
test('small plans with generated buildflags cannot conceal dependent compilation', () => {
  const output = '../../build/write_buildflag_header.py --output base/apple/app_plist_size_buildflags.h\nBuild Succeeded: 5 steps';
  assert.throws(() => checkPlan(output), /Generated build flags are pending/);
  assert.equal(checkPlan(output, true), 5);
});

// Worker limits change scheduling only; they must not admit other Siso flags.
test('local worker limit is bounded and cannot inject or duplicate flags', () => {
  assert.deepEqual(localJobs([]), []);
  assert.deepEqual(localJobs(['--build', '--local-jobs=8']), ['-local_jobs', '8']);
  for (const value of ['0', '-1', '1.5', '1000', '8 -clobber', '']) {
    assert.throws(() => localJobs(['--local-jobs=' + value]));
  }
  assert.throws(() => localJobs(['--local-jobs=8', '--local-jobs=4']));
});

test('keep going changes only when Siso stops', () => {
  assert.deepEqual(guard.keepGoing(['--build']), []);
  assert.deepEqual(guard.keepGoing(['--build', '--keep-going']), ['-k', '0']);
});


test('output is the preview candidate or the release channel, nothing else', () => {
  assert.equal(outputName(['--build']), 'BlancPrototype');
  assert.equal(outputName(['--out=BlancRelease']), 'BlancRelease');
  assert.equal(outputName(['--out=BlancBeta']), 'BlancBeta');
  for (const value of ['', 'Default', '../BlancRelease', 'BlancRelease2'])
    assert.throws(() => outputName(['--out=' + value]));
  assert.throws(() => outputName(['--out=BlancRelease', '--out=BlancPrototype']));
});

test('explicit recovered SDK must match the real sysroot and never hides Xcode drift', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-sdk-selection-'));
  try {
    const out = path.join(dir, 'out'), sdk = path.join(dir, 'sdk'), other = path.join(dir, 'other');
    for (const p of [out, sdk, other]) fs.mkdirSync(p);
    for (const p of [sdk, other]) fs.writeFileSync(path.join(p, 'SDKSettings.json'), '{}');
    fs.symlinkSync(sdk, path.join(out, 'selected.sdk'));
    fs.writeFileSync(path.join(out, 'toolchain.ninja'), 'cflags = -isysroot selected.sdk -O2\n');
    assert.equal(selectedSdk([], out), null);
    assert.equal(selectedSdk([`--sdk-root=${sdk}`], out), fs.realpathSync(sdk));
    assert.throws(() => selectedSdk([`--sdk-root=${other}`], out), /does not match/);
    assert.throws(() => selectedSdk(['--sdk-root=relative'], out), /absolute/);
    assert.throws(() => selectedSdk([`--sdk-root=${sdk}`, `--sdk-root=${sdk}`], out), /exactly one/);
    // A link can be replaced after preflight; re-resolution must reject it.
    fs.unlinkSync(path.join(out, 'selected.sdk'));
    fs.symlinkSync(other, path.join(out, 'selected.sdk'));
    assert.throws(() => selectedSdk([`--sdk-root=${sdk}`], out), /does not match/);
    fs.writeFileSync(path.join(out, 'toolchain.ninja'), 'cflags = -O2\n');
    assert.throws(() => selectedSdk([`--sdk-root=${sdk}`], out), /No sysroot/);
    assert.deepEqual(changedInputs({xcode:'old',sdkPath:sdk}, {xcode:'new',sdkPath:sdk}), ['xcode']);
  } finally { fs.rmSync(dir, {recursive:true,force:true}); }
});

test('desktop lane keeps its defaults', () => {
  assert.deepEqual(buildLane(['--build']), { lane: 'desktop', out: 'BlancPrototype', target: 'chrome' });
  assert.deepEqual(buildLane(['--lane=desktop', '--out=BlancRelease']), { lane: 'desktop', out: 'BlancRelease', target: 'chrome' });
});
test('android lane resolves its out dir and target', () => {
  assert.deepEqual(buildLane(['--lane=android']), { lane: 'android', out: 'AndroidDebug', target: 'chrome_public_apk' });
  assert.deepEqual(buildLane(['--lane=android', '--out=AndroidDebugX64']), { lane: 'android', out: 'AndroidDebugX64', target: 'chrome_public_apk', extraTargets: ['blanc/android:blanc_android_junit_tests'] });
});
test('lanes and outputs never mix', () => {
  for (const options of [['--lane=ios'], ['--lane='], ['--lane=android', '--lane=desktop'], ['--lane=desktop', '--out=AndroidDebug'],
    ['--lane=android', '--out=BlancPrototype'], ['--lane=android', '--out=../AndroidDebug'], ['--lane=android', '--sdk-root=/tmp']])
    assert.throws(() => buildLane(options), undefined, options.join(' '));
});
test('android lane refuses anything but x86-64 Linux', () => {
  assert.doesNotThrow(() => requireAndroidHost('linux', 'x64'));
  for (const [platform, arch] of [['darwin', 'arm64'], ['linux', 'arm64'], ['win32', 'x64']])
    assert.throws(() => requireAndroidHost(platform, arch), /only on x86-64 Linux/);
});
test('android lane refuses a competing build', () => {
  const linux = 'bash     -bash\nsiso     /home/build/chromium-android/src/third_party/siso/cipd/siso ninja -offline -C out/AndroidDebug chrome_public_apk\n';
  assert.equal(competingBuild(linux), true);
  assert.equal(competingBuild('/Users/x/src/third_party/siso/cipd/siso /Users/x/src/third_party/siso/cipd/siso ninja -C out/BlancPrototype chrome'), true);
  assert.equal(competingBuild('bash     -bash\nnode     node build.mjs --check\nvim      vim siso-notes.txt\n'), false);
  // With a tree, only a build in that tree competes (the Android server's two source trees, owner
  // decision December 10, 2026); without one, every Siso build does.
  const shared = 'siso /home/b/chromium-android/src/third_party/siso/cipd/siso ninja -offline -C /home/b/chromium-android/src/out/AndroidDebug chrome_public_apk';
  assert.equal(competingBuild(shared, '/home/b/chromium-android/src'), true);
  assert.equal(competingBuild(shared, '/home/b/chromium-android-dev/src'), false);
  assert.equal(competingBuild(shared, '/home/b/chromium-android/src/'), true);
  assert.equal(competingBuild('siso /home/b/src/third_party/siso/cipd/siso ninja -C out/AndroidDebug chrome_public_apk', '/home/b/chromium-android-dev/src'), true, 'a relative -C names no tree, so it competes');
  // Only the Android lane narrows the check; desktop lanes keep one build at a time.
  const read = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
  assert.match(read('./build.mjs'), /competingBuild\(run\('\/bin\/ps', processListArgs\(\)\), lane === 'android' \? src : null\)/);
  assert.match(read('../android/release/record.mjs'), /competingBuild\(run\('ps', processListArgs\(\)\), canonicalSrc\)/);
  assert.match(read('../android/release/nightly.mjs'), /competingBuild\(run\('ps', processListArgs\(\)\), fs\.existsSync\(src\) \? fs\.realpathSync\(src\) : src\)/);
  assert.deepEqual(processListArgs('linux'), ['-eo', 'comm=,args=']);
  assert.deepEqual(processListArgs('darwin'), ['-axo', 'comm=,args=']);
});

// Windows is a second build of the desktop lane, cross-compiled on the
// x86-64 Linux server (owner decision D4, 2026-11-17).
test('desktop lane accepts the Windows output: the browser, and Chromium\'s installer with it', () => {
  // W3 adds the Windows beta beside the preview.
  assert.deepEqual(WINDOWS_OUTPUTS, ['BlancWinPrototype', 'BlancWinBeta', 'BlancWinRelease']);
  assert.equal(outputName(['--out=BlancWinPrototype']), 'BlancWinPrototype');
  assert.deepEqual(buildLane(['--out=BlancWinPrototype']),
    { lane: 'desktop', out: 'BlancWinPrototype', target: 'chrome', extraTargets: ['mini_installer'] });
  // The beta also builds Blanc's updater, its setup program (W3 Task B2) and
  // Chromium's tag tool, which tags the signed setup as the online installer, and
  // the test setup (UpdaterSetup_test.exe, which reads overrides.json) for the
  // release's staging gate (E1).
  for (const out of ['BlancWinBeta', 'BlancWinRelease'])
    assert.deepEqual(buildLane(['--out=' + out]), { lane: 'desktop', out, target: 'chrome',
      extraTargets: ['mini_installer', 'chrome/updater/win/installer:installer', 'chrome/updater/tools:tag',
        'chrome/updater/win/installer:installer_test'] });
  for (const options of [['--lane=android', '--out=BlancWinPrototype'], ['--out=BlancWinPrototype', '--sdk-root=/tmp'],
    ['--out=BlancWinStable'], ['--out=blancwinprototype']])
    assert.throws(() => buildLane(options), undefined, options.join(' '));
});
test('each desktop output builds only on its own kind of machine', () => {
  assert.doesNotThrow(() => requireDesktopHost('BlancWinPrototype', 'linux', 'x64'));
  for (const [platform, arch] of [['darwin', 'arm64'], ['linux', 'arm64'], ['win32', 'x64']])
    assert.throws(() => requireDesktopHost('BlancWinPrototype', platform, arch), /only on x86-64 Linux/);
  for (const out of ['BlancPrototype', 'BlancRelease', 'BlancBeta']) {
    assert.doesNotThrow(() => requireDesktopHost(out, 'darwin', 'arm64'));
    assert.doesNotThrow(() => requireDesktopHost(out, 'darwin', 'x64'));
    assert.throws(() => requireDesktopHost(out, 'linux', 'x64'), /only on macOS/);
  }
});
test('the Windows toolchain pins are read from the tree, and a changed format fails closed', () => {
  const source = "# comment TOOLCHAIN_HASH\nTOOLCHAIN_HASH = '3bfcb536c8'\nSDK_VERSION = '10.0.28000.0'\n";
  assert.deepEqual(windowsToolchainPins(source), { toolchainHash: '3bfcb536c8', sdkVersion: '10.0.28000.0' });
  assert.throws(() => windowsToolchainPins("TOOLCHAIN_HASH = '3bfcb536c8'\n"), /SDK_VERSION/);
  assert.throws(() => windowsToolchainPins("SDK_VERSION = '10.0.28000.0'\n"), /TOOLCHAIN_HASH/);
  assert.throws(() => windowsToolchainPins("TOOLCHAIN_HASH = get_hash()\nSDK_VERSION = '10.0.28000.0'\n"), /TOOLCHAIN_HASH/);
});
test('the Windows build needs its case-insensitive toolchain mount', () => {
  const src = '/home/b/chromium-desktop/src', mount = `${src}/third_party/depot_tools/win_toolchain/vs_files`;
  const mounts = `/dev/md2 / ext4 rw 0 0\nciopfs ${mount} fuse.ciopfs rw,nosuid,nodev,relatime,user_id=1000,group_id=1000 0 0\n`;
  assert.equal(windowsToolchainMounted(mounts, src), true);
  assert.equal(windowsToolchainMounted('/dev/md2 / ext4 rw 0 0\n', src), false);
  assert.equal(windowsToolchainMounted(mounts, '/home/b/other/src'), false);
  assert.equal(windowsToolchainMounted(`/dev/md2 ${mount} ext4 rw 0 0\n`, src), false);
});

const linuxPreviews = ['BlancLinuxPrototype', 'BlancLinuxArm64Prototype'];
const linuxBetas = ['BlancLinuxBeta', 'BlancLinuxArm64Beta'];
const linuxReleases = ['BlancLinuxRelease', 'BlancLinuxArm64Release'];
test('each Linux output builds chrome, chrome_sandbox and its channel’s package group', () => {
  assert.deepEqual([...LINUX_OUTPUTS].sort(), [...linuxPreviews, ...linuxBetas, ...linuxReleases].sort());
  for (const out of [...linuxPreviews, ...linuxBetas, ...linuxReleases]) {
    const options = ['--out=' + out];
    assert.equal(outputName(options), out);
    const channel = linuxBetas.includes(out) ? 'beta' : linuxReleases.includes(out) ? 'stable' : 'prototype';
    assert.deepEqual(buildLane(options, true), { lane: 'desktop', out, target: 'chrome', extraTargets: ['chrome_sandbox', 'chrome/installer/linux:' + channel] });
    if (channel !== 'prototype') assert.deepEqual(buildLane(options, false), buildLane(options, true));
    assert.throws(() => buildLane([...options, '--sdk-root=/tmp']), /macOS option/);
    assert.throws(() => buildLane([...options, '--lane=android']));
  }
});
test('Linux outputs require x86-64 Linux', () => {
  for (const out of LINUX_OUTPUTS) {
    assert.throws(() => requireDesktopHost(out, 'darwin', 'arm64'), /x86-64 Linux/);
    assert.throws(() => requireDesktopHost(out, 'linux', 'arm64'), /x86-64 Linux/);
    assert.doesNotThrow(() => requireDesktopHost(out, 'linux', 'x64'));
  }
  assert.throws(() => requireDesktopHost('BlancPrototype', 'linux', 'x64'), /only on macOS/);
});
test('arm64 preview arguments differ from x64 only in target_cpu', () => {
  const args = cpu => fs.readFileSync(new URL('../linux/args/prototype-' + cpu + '.gn', import.meta.url), 'utf8')
    .split('\n').filter(line => line.trim() && !line.trim().startsWith('#')).join('\n');
  assert.match(args('arm64'), /^target_cpu = "arm64"$/m);
  assert.equal(args('arm64'), args('x64').replace('target_cpu = "x64"', 'target_cpu = "arm64"'));
});
test('setup and builds contend for one checkout lock', () => {
  assert.equal(checkoutLockPath('/h/chromium-desktop/src'), '/h/chromium-desktop/.blanc-checkout.lock');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-checkout-'));
  try {
    const src = path.join(dir, 'src'), lock = checkoutLockPath(src);
    const release = acquireCheckoutLock(src);
    assert.throws(() => acquireCheckoutLock(src), /locked/);
    assert.throws(() => fs.mkdirSync(lock), { code: 'EEXIST' });
    release();
    fs.mkdirSync(lock); // Setup takes the same lock with mkdir.
    assert.throws(() => acquireCheckoutLock(src), /locked/);
    fs.rmdirSync(lock);
    const releaseAgain = acquireCheckoutLock(src);
    releaseAgain();
    assert.equal(fs.existsSync(lock), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('sysroot requires exactly one bare hash marker', () => {
  const hash = 'f851add7'.padEnd(64, '0');
  const sidecars = ['_hash', '_content_names', '_is_first_class_gcs'].map(suffix => '.' + hash + suffix);
  assert.equal(sysrootHash([...sidecars, '.' + hash]), hash);
  assert.throws(() => sysrootHash(sidecars));
  assert.throws(() => sysrootHash(['.' + hash, '.' + '1'.repeat(64)]));
});

test('the arm64 environment requires both the host hash and the pinned installer URL stamp', t => {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-linux-env-'));
  t.after(() => fs.rmSync(src, { recursive: true, force: true }));
  const clang = path.join(src, 'third_party/llvm-build/Release+Asserts');
  const linux = path.join(src, 'build/linux');
  const host = path.join(linux, 'debian_bullseye_amd64-sysroot');
  const arm = path.join(linux, 'debian_bullseye_arm64-sysroot');
  const scripts = path.join(linux, 'sysroot_scripts');
  const x64 = path.join(src, 'out/BlancLinuxPrototype');
  const arm64 = path.join(src, 'out/BlancLinuxArm64Prototype');
  const arm64Beta = path.join(src, 'out/BlancLinuxArm64Beta');
  for (const dir of [path.join(clang, 'bin'), host, scripts, x64, arm64, arm64Beta]) fs.mkdirSync(dir, { recursive: true });
  fs.symlinkSync(process.execPath, path.join(clang, 'bin/clang')); // Supplies --version.
  fs.writeFileSync(path.join(clang, 'cr_build_revision'), 'test');
  for (const out of [x64, arm64, arm64Beta]) fs.writeFileSync(path.join(out, 'args.gn'), '');
  const hostHash = 'a'.repeat(64), armHash = 'b'.repeat(64);
  const hostMarker = path.join(host, '.' + hostHash);
  fs.writeFileSync(hostMarker, '');
  const original = linuxEnvironment(src, x64).inputs;
  assert.equal(original.sysrootHash, hostHash);
  assert.equal(Object.hasOwn(original, 'arm64SysrootHash'), false);

  const prefix = 'https://commondatastorage.googleapis.com/chrome-linux-sysroot';
  const entry = { SysrootDir: path.basename(arm), URL: prefix, Sha256Sum: armHash };
  fs.writeFileSync(path.join(scripts, 'sysroots.json'), JSON.stringify({ bullseye_arm64: entry }));
  fs.mkdirSync(arm);
  fs.writeFileSync(path.join(arm, '.' + armHash), ''); // The standalone installer requires .stamp.
  assert.throws(() => linuxEnvironment(src, arm64), /\.stamp/);
  assert.throws(() => linuxEnvironment(src, arm64Beta), /\.stamp/);
  const stamp = path.join(arm, '.stamp');
  for (const value of [armHash, prefix + '/' + hostHash, 'https://other.invalid/' + armHash]) {
    fs.writeFileSync(stamp, value);
    assert.throws(() => linuxEnvironment(src, arm64), /\.stamp/);
  }
  fs.writeFileSync(stamp, prefix + '/' + armHash);
  const current = linuxEnvironment(src, arm64).inputs;
  assert.equal(current.sysrootHash, hostHash);
  assert.equal(current.arm64SysrootHash, armHash);
  assert.deepEqual(linuxEnvironment(src, arm64Beta).inputs, current);
  assert.deepEqual(linuxEnvironment(src, x64).inputs, original);
  fs.unlinkSync(hostMarker);
  assert.throws(() => linuxEnvironment(src, arm64), /sysroot hash marker/);
});

test('the guard can plan and build the unpackaged Linux browser before the owner key lands', () => {
  for (const mode of ['--check', '--build']) {
    for (const out of linuxPreviews) {
      const options = ['--out=' + out, mode];
      assert.deepEqual(buildLane(options, false).extraTargets, ['chrome_sandbox']);
      assert.deepEqual(buildLane([...options, '--linux-packages'], false).extraTargets,
        ['chrome_sandbox', 'chrome/installer/linux:prototype']);
    }
    assert.throws(() => buildLane([mode, '--linux-packages']), /Linux/);
  }
});
// The Windows nightly (Task 4): one owner holds the checkout from checkout to
// packages, and the guard builds under that owner's lock.
test('a lock owner can run the guard under its own lock, and the lock stays', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-owner-'));
  try {
    const src = path.join(dir, 'src'), lock = checkoutLockPath(src);
    fs.mkdirSync(lock);
    fs.writeFileSync(path.join(lock, 'owner'), 'token-a\n');
    const release = acquireCheckoutLock(src, fs.mkdirSync, 'token-a');
    release();
    assert.equal(fs.existsSync(lock), true, 'an owner\'s lock is not released by the guard');
    assert.throws(() => acquireCheckoutLock(src, fs.mkdirSync, 'token-b'), /locked/);
    assert.throws(() => acquireCheckoutLock(src, fs.mkdirSync, undefined), /locked/);
    fs.rmSync(lock, {recursive: true});
    assert.throws(() => acquireCheckoutLock(src, fs.mkdirSync, 'token-a'), /not held/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('the guard writes an owner into a lock it takes, and removes only its own', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-owner-'));
  try {
    const src = path.join(dir, 'src'), lock = checkoutLockPath(src);
    const release = acquireCheckoutLock(src);
    assert.match(fs.readFileSync(path.join(lock, 'owner'), 'utf8'), /^[0-9a-f]{32}\n$/);
    release();
    assert.equal(fs.existsSync(lock), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('every Windows and Linux mode takes the checkout lock, recording the environment included', () => {
  const source = fs.readFileSync(new URL('./build.mjs', import.meta.url), 'utf8');
  assert.match(source, /const releaseCheckout = \(windows \|\| linux\) \? acquireCheckoutLock\(src, fs\.mkdirSync, process\.env\.BLANC_CHECKOUT_LOCK_OWNER\) : null;/);
});
test('the nightly cap: 1,001 actions pass with an explicit maximum of 3,000, 3,001 refuse, and pending build flags refuse', () => {
  assert.equal(checkPlan('Build Succeeded: 1001 steps', true, true, 3000), 1001);
  assert.throws(() => checkPlan('Build Succeeded: 3001 steps', true, true, 3000), /exceeds approved maximum 3000/);
  assert.throws(() => checkPlan('Build Succeeded: 5 steps\npython3 ../../build/write_buildflag_header.py', true, true, 3000), /Generated build flags/);
});
test('a refusal names the holder\'s token prefix, so a stuck nightly lock is told from a setup lock', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-owner-'));
  try {
    const src = path.join(dir, 'src'), lock = checkoutLockPath(src);
    fs.mkdirSync(lock);
    fs.writeFileSync(path.join(lock, 'owner'), '1a2b3c4d5e6f\n');
    assert.throws(() => acquireCheckoutLock(src), /held by owner 1a2b3c4d\)/);
    assert.throws(() => acquireCheckoutLock(src, fs.mkdirSync, 'zz'), /held by owner 1a2b3c4d\)/);
    fs.rmSync(path.join(lock, 'owner'));
    assert.throws(() => acquireCheckoutLock(src), /another build\)\. No build started/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
