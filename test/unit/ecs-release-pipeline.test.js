'use strict';
// The public ECS runtime is opt-in, bound to an exact approved source commit,
// buildable as a private validation artifact or a release, and fails closed
// before any tag where its signing access is not yet approved (Windows).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const yaml = require('js-yaml');
const root = path.join(__dirname, '../..');
const workflowText = fs.readFileSync(path.join(root, '.github/workflows/release-windows-linux.yml'), 'utf8');
const workflow = yaml.load(workflowText);
const releaseScript = fs.readFileSync(path.join(root, 'scripts/release.sh'), 'utf8');

test('the native workflow offers official and ECS runtimes, official by default', () => {
  const input = workflow.on.workflow_dispatch.inputs.runtime;
  assert.equal(input.default, 'official');
  assert.deepEqual(input.options, ['official', 'ecs']);
});

const validate = workflow.jobs['validate-inputs'].steps.find(step => step.name === 'Validate trusted workflow inputs before use').run;
const run = env => spawnSync('bash', ['-e', '-c', validate], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
const base = { RELEASE_MODE: 'release', RELEASE_TAG: 'v1.43.0', RELEASE_PLATFORM: 'all', UBLOCK_CANDIDATE: 'false',
  ECS_CANDIDATE: 'false', ECS_PRODUCTION: 'false', ECS_WINDOWS_LIFECYCLE: 'false', RELEASE_RUNTIME: 'official', SOURCE_SHA: '', VALIDATION_REF: 'refs/heads/main' };
const sha = 'a'.repeat(40);
const ecsLinux = { ...base, RELEASE_RUNTIME: 'ecs', RELEASE_PLATFORM: 'linux', SOURCE_SHA: sha };
test('input validation keeps official releases and refuses unapproved ECS combinations', { skip: process.platform === 'win32' }, () => {
  assert.equal(run(base).status, 0, 'official release');
  assert.equal(run(ecsLinux).status, 0, 'ECS Linux release');
  assert.equal(run({ ...ecsLinux, RELEASE_MODE: 'validation', RELEASE_TAG: '' }).status, 0, 'non-publishing ECS Linux validation');
  assert.equal(run({ ...ecsLinux, RELEASE_PLATFORM: 'all' }).status, 0, 'ECS release on every platform');
  assert.equal(run({ ...ecsLinux, RELEASE_PLATFORM: 'windows', RELEASE_MODE: 'validation', RELEASE_TAG: '' }).status, 0, 'non-publishing ECS Windows validation');
  for (const [label, env] of [
    ['ECS without a source commit', { ...ecsLinux, SOURCE_SHA: '' }],
    ['ECS with a short source commit', { ...ecsLinux, SOURCE_SHA: 'abc1234' }],
    ['official with a source commit', { ...base, SOURCE_SHA: sha }],
    ['ECS with internal uBO candidate', { ...ecsLinux, UBLOCK_CANDIDATE: 'true' }],
    ['ECS with qualification build', { ...ecsLinux, ECS_PRODUCTION: 'true' }],
    ['unknown runtime', { ...base, RELEASE_RUNTIME: 'nightly' }],
  ]) assert.notEqual(run(env).status, 0, label);
});

test('the Windows job uses EVS only for ECS, after binding the source and before cleanup, and accepts the exact package; the Linux job builds and verifies ECS', () => {
  const windows = workflow.jobs.windows;
  assert.equal(windows.environment, "${{ inputs.runtime == 'ecs' && 'ecs-signing' || '' }}");
  assert.equal(windows.env.BLANC_UPDATE_CHANNEL, "${{ inputs.runtime == 'ecs' && 'ecs-qualification-disabled' || '' }}");
  const wnames = windows.steps.map(step => step.name || step.run || step.uses);
  const at = name => wnames.indexOf(name);
  const bindW = at('Bind the ECS build to the exact approved source commit');
  const creds = at('Materialize protected EVS credentials without logging their values');
  const build = at('Build Windows installer');
  const clean = at('Remove EVS credentials after signing');
  assert(bindW >= 0 && bindW < creds && creds < build && build < clean, 'bind, then credentials, then build, then cleanup');
  for (const index of [bindW, creds, clean]) assert.match(windows.steps[index].if, /inputs\.runtime == 'ecs'/);
  assert.match(windows.steps[clean].if, /always\(\)/);
  assert(at('Verify Authenticode signature') > clean);
  assert.match(windows.steps[build].run, /elif \[ -n "\$AZURE_TENANT_ID" \]/);
  // Installed uBO, isolation and protected playback on the exact package, before upload.
  const wupload = at('Upload to release');
  assert.match(windows.steps[at('Verify installed blanc-import protocol and candidate uBO acceptance')].run, /\$env:RELEASE_RUNTIME -eq 'ecs'/);
  assert.match(windows.steps[at('Verify installed blanc-import protocol and candidate uBO acceptance')].run, /if \(\$env:RELEASE_RUNTIME -eq 'ecs'\) \{ \$env:BLANC_UPDATE_CHANNEL = 'ecs-qualification-disabled' \}/);
  const wdrm = at('Verify public ECS file isolation and protected playback');
  assert(wdrm > clean && wdrm < wupload);
  assert.equal(windows.steps[wdrm].env.BLANC_UPDATE_CHANNEL, 'ecs-qualification-disabled');
  // The Windows regression expects the pinned ECS version through the job-level package root.
  assert.equal(windows.env.BLANC_ECS_PACKAGE_ROOT, "${{ inputs.runtime == 'ecs' && format('{0}/dist/win-unpacked', github.workspace) || '' }}");
  assert(at('Packaged browser and Settings regressions') < wupload);
  const linux = workflow.jobs.linux;
  const steps = JSON.stringify(linux.steps);
  assert.match(steps, /BLANC_ECS_RELEASE_PIPELINE=1 node scripts\/build-ecs-production.cjs --release --linux --x64/);
  assert.match(steps, /npx electron-builder --linux --publish never/);
  assert.match(steps, /verify-ecs-production-package.cjs --release dist\/linux-unpacked/);
  assert.match(steps, /FUSE_ARGS=\(--ecs\)/);
  assert.equal(linux.env.RELEASE_RUNTIME, "${{ inputs.runtime == 'ecs' && 'ecs' || 'official' }}");
  assert.equal(linux.env.BLANC_UPDATE_CHANNEL, "${{ inputs.runtime == 'ecs' && 'ecs-qualification-disabled' || '' }}");
  assert.doesNotMatch(JSON.stringify(linux), /secrets\.EVS|ecs-signing/);
  // The source binding runs right after checkout, before dependencies or build.
  const names = linux.steps.map(step => step.name || step.run || step.uses);
  const bind = names.indexOf('Bind the ECS build to the exact approved source commit');
  assert.equal(bind, 1);
  assert(bind < names.indexOf('npm ci') && bind < names.indexOf('Build'));
  assert.match(linux.steps[bind].run, /\[ "\$ACTUAL" = "\$SOURCE_SHA" \]/);
  assert.equal(linux.steps[bind].if, "${{ inputs.runtime == 'ecs' }}");
  // A public ECS validation run still requires uBO distribution clearance and
  // never starts the official-only sandbox job.
  assert.equal(linux.steps.find(step => step.name === 'Require uBlock distribution clearance for public release').if, "${{ inputs.mode == 'release' || inputs.runtime == 'ecs' }}");
  assert.match(workflow.jobs['linux-sandbox'].if, /inputs\.runtime != 'ecs'/);
  // The Linux release upload waits for the exact AppImage to launch on
  // Ubuntu 22.04 (linux-legacy-launch); the build job only hands it over.
  // The release build stays on the image every public AppImage was built on,
  // not a moving ubuntu-latest (26.04 broke apt on November 11, 2026).
  assert.equal(linux['runs-on'], 'ubuntu-24.04');
  const legacy = workflow.jobs['linux-legacy-launch'];
  // Both release apt steps leave azure.archive.ubuntu.com before apt runs
  // (it failed to resolve on November 11, 2026). Inline, because release runs
  // check out the tag, which predates any helper script.
  for (const step of [
    linux.steps.find(s => s.name === 'Install AppImage smoke runtime'),
    workflow.jobs['linux-legacy-launch'].steps.find(s => s.name === 'Install AppImage runtime'),
  ]) {
    const update = step.run.indexOf('apt-get update');
    const mirror = step.run.indexOf('mirrors.edge.kernel.org/ubuntu/');
    assert(mirror >= 0 && mirror < update, `${step.name} switches mirrors before apt-get update`);
    // A stalled mirror held apt-get update for six hours on December 17, 2026:
    // a stalled download gives up, each update try is bounded, and so is the step.
    assert.match(step.run, /Acquire::http::Timeout "30";/, `${step.name} times out a stalled download`);
    assert.match(step.run, /for attempt in 1 2 3; do\n\s*sudo timeout 300 apt-get update && break/, `${step.name} bounds and retries apt-get update`);
    assert.doesNotMatch(step.run, /^\s*sudo apt-get update$/m, `${step.name} has no unbounded apt-get update`);
    assert.equal(step['timeout-minutes'], 20, `${step.name} stops after 20 minutes`);
    assert.match(step.run, /azure\.archive\.ubuntu\.com is still configured/);
    // kernel.org ranked first: an unranked fallback was tried first on every
    // index (#1452). archive.ubuntu.com second, for a file kernel.org's pool lacks.
    assert.match(step.run, /^\s*printf 'http:\/\/mirrors\.edge\.kernel\.org\/ubuntu\/\\tpriority:1\\nhttp:\/\/archive\.ubuntu\.com\/ubuntu\/\\tpriority:2\\n' \| sudo tee \/etc\/apt\/apt-mirrors\.txt >\/dev\/null$/m, `${step.name} ranks kernel.org first`);
    assert.doesNotMatch(step.run, /scripts\/ci-apt/);
  }
  assert.deepEqual(legacy.needs, ['validate-inputs', 'linux']);
  assert.equal(legacy['runs-on'], 'ubuntu-22.04');
  assert.equal(legacy.if, linux.if);
  assert.equal(linux.steps.find(step => step.name === 'Upload to release'), undefined, 'the build job never uploads');
  assert.equal(legacy.steps.find(step => step.name === 'Upload to release').if, "${{ inputs.mode == 'release' }}");
  const legacyNames = legacy.steps.map(step => step.name || step.uses);
  const launch = legacyNames.indexOf('Launch the built AppImage on Ubuntu 22.04');
  assert(launch >= 0 && launch < legacyNames.indexOf('Upload to release') && launch < legacyNames.indexOf('Attest Linux release artifacts'));
  assert.equal(legacy.steps[launch].if, undefined, 'the launch check is unconditional');
  assert.match(legacy.steps[launch].run, /smoke-public-appimage\.mjs/);
  const legacyBind = legacyNames.indexOf('Bind the ECS build to the exact approved source commit');
  assert(legacyBind >= 0 && legacyBind < launch);
  // The exact public package's installed uBO, file isolation and protected
  // playback are checked before it is handed over for upload.
  const lnames = linux.steps.map(step => step.name);
  const upload = lnames.indexOf('Hand the AppImage to the Ubuntu 22.04 launch check');
  const ubo = lnames.indexOf('Verify candidate uBO installed AppImage controls and restart');
  const drm = lnames.indexOf('Verify public ECS file isolation and protected playback');
  assert(upload >= 0 && ubo >= 0 && drm >= 0 && ubo < upload && drm < upload);
  assert.match(linux.steps[ubo].if, /inputs\.runtime == 'ecs'/);
  assert.match(linux.steps[ubo].run, /if \[ "\$RELEASE_RUNTIME" = ecs \]; then export BLANC_UPDATE_CHANNEL=ecs-qualification-disabled; fi/);
  assert.equal(linux.steps[drm].env.BLANC_UPDATE_CHANNEL, 'ecs-qualification-disabled');
  assert.match(linux.steps[drm].run, /ecs-production-drm-smoke\.mjs/);
  assert.match(linux.steps[drm].run, /ecs-production-smoke\.mjs/);
});

test('release.sh refuses an ECS release the native workflow cannot build before tagging', () => {
  const tagPush = releaseScript.indexOf('git push origin "refs/tags/$TAG"');
  assert.match(releaseScript, /DISPATCH_RUNTIME_ARGS=\(-f runtime=ecs -f source_sha="\$\(git rev-parse HEAD\)"\)/);
  assert.match(releaseScript, /!inputs\.source_sha\) process\.exit\(1\)/);
  for (const message of ['does not accept runtime=ecs', 'needs the separately approved EVS signing access in the release workflow']) {
    assert(releaseScript.includes(message), message);
    assert(releaseScript.indexOf(message) < tagPush, `${message} precedes the tag`);
  }
});

test('mandatory browser regressions run before any release upload or attestation, on both platforms', () => {
  const windows = workflow.jobs.windows.steps.map(step => step.name || step.uses);
  const wRegression = windows.indexOf('Packaged browser and Settings regressions');
  assert(wRegression >= 0 && wRegression < windows.indexOf('Upload to release'), 'windows: regression precedes upload');
  assert(wRegression < windows.findIndex(name => /^Attest /.test(name || '')), 'windows: regression precedes attestation');
  assert.equal(workflow.jobs.windows.steps[wRegression].if, undefined, 'windows: the regression is unconditional');
  // Linux: the regression runs in the build job, which only hands the
  // AppImage over; upload and attestation are in a job that needs it.
  const linux = workflow.jobs.linux.steps.map(step => step.name || step.uses);
  const lRegression = linux.indexOf('Packaged browser and Settings regressions');
  assert(lRegression >= 0 && lRegression < linux.indexOf('Hand the AppImage to the Ubuntu 22.04 launch check'), 'linux: regression precedes hand-off');
  assert.equal(workflow.jobs.linux.steps[lRegression].if, undefined, 'linux: the regression is unconditional');
  assert.equal(linux.findIndex(name => /^Attest |^Upload to release$/.test(name || '')), -1, 'linux build job neither uploads nor attests');
  assert(workflow.jobs['linux-legacy-launch'].needs.includes('linux'));
});

test('Linux ECS regressions go through the AppImage launcher; official Linux keeps its unpacked binary', () => {
  const step = workflow.jobs.linux.steps.find(s => s.name === 'Packaged browser and Settings regressions');
  assert.match(step.run, /if \[ "\$RELEASE_RUNTIME" = ecs \]; then[\s\S]*BLANC_PACKAGED_EXECUTABLE="\$PWD\/dist\/\$PRODUCT_NAME-\$VERSION\.AppImage"[\s\S]*dbus-run-session -- xvfb-run -a npm run test:packaged:browser-compatibility/);
  assert.match(step.run, /else\n\s+BLANC_PACKAGED_EXECUTABLE="\$PWD\/dist\/linux-unpacked\/blanc" \\\n\s+xvfb-run -a npm run test:packaged:browser-compatibility\n\s*fi/);
});

test('the browser regression smoke keeps the official lock check and expects the pinned ECS version only for a verified ECS package', () => {
  const smoke = fs.readFileSync(path.join(root, 'test/desktop/packaged-browser-compatibility-smoke.mjs'), 'utf8');
  assert.match(smoke, /let expected = runtime\.lockedElectronVersion\(\);/);
  // Both smokes use the strict shared verifier for ECS packages.
  for (const file of ['packaged-browser-compatibility-smoke.mjs', 'packaged-workspace-recovery-smoke.mjs']) {
    assert.match(fs.readFileSync(path.join(root, 'test/desktop', file), 'utf8'), /require\('\.\/support\/ecs-package-version\.cjs'\)\.expectedEcsElectron\(process\.env\.BLANC_ECS_PACKAGE_ROOT\)/, file);
  }
  assert.match(smoke, /assert\.equal\(info\.appInfo\.electronVersion, expected, 'actual packaged runtime matches the lock'\);/);
});

test('the ECS package verifier rejects missing, unknown or mismatched metadata instead of comparing undefined', () => {
  const { verifyEcsPackageMetadata } = require('../desktop/support/ecs-package-version.cjs');
  const pin = { version: '44.9.3+wvcus', archives: { 'linux-x64': 'a'.repeat(64), 'darwin-arm64': 'b'.repeat(64) } };
  const good = { blancRuntime: 'ecs', blancEcsRuntime: '44.9.3+wvcus', blancEcsTarget: 'linux-x64', blancEcsArchiveSha256: 'a'.repeat(64) };
  assert.equal(verifyEcsPackageMetadata(good, pin), '44.9.3');
  const { blancEcsTarget: _t, ...noTarget } = good;
  const { blancEcsArchiveSha256: _d, ...noDigest } = good;
  for (const [label, metadata, testPin = pin] of [
    ['missing target and digest', { blancRuntime: 'ecs', blancEcsRuntime: '44.9.3+wvcus' }],
    ['missing target', noTarget],
    ['unknown target with no digest', { ...noDigest, blancEcsTarget: 'win32-arm64' }],
    ['unknown target', { ...good, blancEcsTarget: 'win32-arm64' }],
    ['inherited key as target', { ...good, blancEcsTarget: 'toString' }],
    ['missing digest', noDigest],
    ['malformed digest', { ...good, blancEcsArchiveSha256: 'xyz' }],
    ['digest for another target', { ...good, blancEcsArchiveSha256: 'b'.repeat(64) }],
    ['invalid pinned digest', good, { ...pin, archives: { 'linux-x64': '' } }],
    ['different ECS runtime', { ...good, blancEcsRuntime: '44.9.4+wvcus' }],
    ['not ECS', { ...good, blancRuntime: undefined }],
    ['no metadata', undefined],
  ]) assert.throws(() => verifyEcsPackageMetadata(metadata, testPin), assert.AssertionError, label);
  // The real pin is well formed for every target.
  const real = require('../../build/ecs-runtime.json');
  for (const [target, digest] of Object.entries(real.archives)) assert.match(digest, /^[a-f0-9]{64}$/, target);
});

test('the uBO scripting probe expects the pinned ECS version only for a strictly verified ECS package read from the launched app', () => {
  const probe = fs.readFileSync(path.join(root, 'test/desktop/packaged-ublock-noscript.mjs'), 'utf8');
  // The ASAR must still belong to the launched executable, and metadata comes from it.
  assert.match(probe, /assert\.equal\(fs\.realpathSync\(asar\), fs\.realpathSync\(adjacentAsar\), 'ASAR must belong to the launched executable'\);/);
  assert.match(probe, /const metadata = readJson\('package\.json'\);/);
  assert.match(probe, /let expectedElectron = matrix\.electron;/);
  assert.match(probe, /if \(ecsPackage\) \{\n\s+expectedElectron = createRequire\(import\.meta\.url\)\('\.\/support\/ecs-package-version\.cjs'\)\.verifyEcsPackageMetadata\(metadata\);/);
  assert.match(probe, /assert\.equal\(matrix\.ecsRuntime, metadata\.blancEcsRuntime, 'installed uBO record must cover this ECS runtime'\);/);
  // Both runtime assertions use the expected runtime; none hard-codes the official one.
  assert.match(probe, /assert\.equal\(appInfo\.electronVersion, expectedElectron,/);
  assert.match(probe, /assert\.equal\(status\.electron, expectedElectron,/);
  assert.doesNotMatch(probe, /assert\.equal\([^)]*, matrix\.electron\)/);
  // The report distinguishes expected from actual runtime.
  assert.match(probe, /runtime: ecsPackage \? 'ecs' : 'official', expectedElectron,/);
  assert.match(probe, /report\.actualElectron = appInfo\.electronVersion;/);
});
