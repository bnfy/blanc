'use strict';

// Blanc Player's Windows and Linux candidates (spec
// docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md): the
// native workflow builds them only as private, three-day validation artifacts,
// on the ECS runtime, under Player's own names, and never as a release. Blanc's
// own jobs skip a Player run, and a Blanc run never reaches Player's jobs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const yaml = require('js-yaml');

const root = path.join(__dirname, '../..');
const workflow = yaml.load(fs.readFileSync(path.join(root, '.github/workflows/release-windows-linux.yml'), 'utf8'));
const jobs = workflow.jobs;
const names = (job) => job.steps.map((step) => step.name || step.run || step.uses);
const stepNamed = (job, name) => job.steps.find((step) => step.name === name);

test('the workflow takes a flavor, Blanc by default', () => {
  const input = workflow.on.workflow_dispatch.inputs.flavor;
  assert.equal(input.type, 'choice');
  assert.equal(input.default, 'blanc');
  assert.deepEqual(input.options, ['blanc', 'player']);
});

const validate = stepNamed(jobs['validate-inputs'], 'Validate trusted workflow inputs before use');
const run = (env) => spawnSync('bash', ['-e', '-c', validate.run], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
const blancRelease = { RELEASE_MODE: 'release', RELEASE_TAG: 'v1.52.0', RELEASE_PLATFORM: 'all', UBLOCK_CANDIDATE: 'false',
  ECS_CANDIDATE: 'false', ECS_PRODUCTION: 'false', ECS_WINDOWS_LIFECYCLE: 'false', RELEASE_RUNTIME: 'official', SOURCE_SHA: '',
  VALIDATION_REF: 'refs/heads/main', RELEASE_FLAVOR: 'blanc' };
const player = { ...blancRelease, RELEASE_MODE: 'validation', RELEASE_TAG: '', RELEASE_RUNTIME: 'ecs', SOURCE_SHA: 'b'.repeat(40),
  RELEASE_FLAVOR: 'player', VALIDATION_REF: 'refs/heads/claude/blanc-player-identity-spec' };

test('input validation admits Player only as a private ECS validation build', { skip: process.platform === 'win32' }, () => {
  assert.equal(validate.env.RELEASE_FLAVOR, '${{ inputs.flavor }}');
  assert.equal(run(blancRelease).status, 0, 'a Blanc release is unchanged');
  for (const platform of ['all', 'windows', 'linux']) {
    assert.equal(run({ ...player, RELEASE_PLATFORM: platform }).status, 0, `Player validation on ${platform}`);
  }
  for (const [label, env] of [
    ['a Player release', { ...player, RELEASE_MODE: 'release', RELEASE_TAG: 'v1.52.0' }],
    ['Player on official Electron', { ...player, RELEASE_RUNTIME: 'official', SOURCE_SHA: '' }],
    ['Player as a uBO candidate', { ...player, UBLOCK_CANDIDATE: 'true' }],
    ['Player as an ECS qualification build', { ...player, ECS_PRODUCTION: 'true' }],
    ['Player as a native ECS candidate', { ...player, ECS_CANDIDATE: 'true' }],
    ['an unknown flavor', { ...blancRelease, RELEASE_FLAVOR: 'beta' }],
  ]) {
    const result = run(env);
    assert.notEqual(result.status, 0, label);
  }
});

test('Blanc\'s own Windows and Linux jobs skip a Player run', () => {
  for (const name of ['windows', 'linux', 'linux-legacy-launch', 'linux-sandbox']) {
    assert.match(jobs[name].if, /inputs\.flavor != 'player'/, name);
  }
});

const PLAYER_JOBS = { 'player-windows': 'windows', 'player-linux': 'linux' };

test('Player\'s jobs run only for a Player validation run, read-only, on the exact approved source', () => {
  for (const [name, platform] of Object.entries(PLAYER_JOBS)) {
    const job = jobs[name];
    assert.ok(job, name);
    assert.deepEqual(job.needs, 'validate-inputs', name);
    assert.match(job.if, /inputs\.flavor == 'player'/, name);
    assert.match(job.if, /inputs\.mode == 'validation'/, name);
    assert.match(job.if, new RegExp(`inputs\\.platform == 'all' \\|\\| inputs\\.platform == '${platform}'`), name);
    assert.deepEqual(job.permissions, { contents: 'read' }, name);
    assert.equal(job.env.BLANC_UPDATE_CHANNEL, 'ecs-qualification-disabled', name);
    const checkout = job.steps.find((step) => String(step.uses).startsWith('actions/checkout@'));
    assert.equal(checkout.with.ref, '${{ github.ref }}', name);
    const bind = names(job).indexOf('Bind the build to the exact approved source commit');
    assert.ok(bind >= 0 && bind < names(job).indexOf('Build Player'), name);
    const text = JSON.stringify(job);
    assert.doesNotMatch(text, /gh release (upload|create)/, `${name} never touches a release`);
    assert.doesNotMatch(text, /attest-build-provenance/, `${name} attests nothing`);
  }
});

test('Player\'s Windows job signs through the ECS builder and EVS, then checks the publisher', () => {
  const job = jobs['player-windows'];
  assert.equal(job.environment, 'ecs-signing');
  const at = (name) => names(job).indexOf(name);
  const creds = at('Materialize protected EVS credentials without logging their values');
  const build = at('Build Player');
  const clean = at('Remove EVS credentials after signing');
  assert.ok(creds >= 0 && creds < build && build < clean);
  assert.match(job.steps[clean].if, /always\(\)/);
  assert.match(job.steps[build].run, /BLANC_ECS_RELEASE_PIPELINE=1 node scripts\/build-ecs-production\.cjs --release --flavor player --win --x64/);
  for (const key of ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET', 'AZURE_ENDPOINT', 'AZURE_CODE_SIGNING_ACCOUNT',
    'AZURE_CERT_PROFILE', 'AZURE_PUBLISHER_NAME', 'CSC_LINK', 'CSC_KEY_PASSWORD']) {
    assert.ok(job.steps[build].env[key], key);
  }
  const signature = stepNamed(job, 'Verify Authenticode signature');
  assert.ok(at('Verify Authenticode signature') > clean);
  assert.equal(signature.env.EXPECTED_WINDOWS_PUBLISHER, '${{ vars.WINDOWS_EXPECTED_PUBLISHER }}');
  assert.match(signature.run, /\$signature\.SignerCertificate\.Subject -ne \$env:EXPECTED_WINDOWS_PUBLISHER/);
  assert.match(signature.run, /Blanc Player-Setup-|Blanc-Player-Setup-/);
  assert.match(signature.run, /Blanc Player\.exe/);
  assert.match(signature.run, /windows-signature\.json/);
  assert.match(stepNamed(job, 'Verify ECS release identity and archive pin').run, /verify-ecs-production-package\.cjs --release dist\/win-unpacked/);
  const registration = stepNamed(job, 'Verify Player never registers as a browser beside an installed Blanc');
  assert.match(registration.run, /verify-windows-browser-registration\.ps1/);
  assert.match(registration.run, /-Flavor player/);
  assert.match(registration.run, /-BlancInstaller/);
  assert.ok(at('Verify Player never registers as a browser beside an installed Blanc') > at('Verify Authenticode signature'));
});

test('Player\'s Linux job builds the ECS AppImage and checks it is not a browser', () => {
  const job = jobs['player-linux'];
  assert.equal(job.environment, undefined, 'Linux needs no signing environment');
  assert.match(stepNamed(job, 'Build Player').run, /BLANC_ECS_RELEASE_PIPELINE=1 node scripts\/build-ecs-production\.cjs --release --flavor player --linux --x64/);
  assert.match(stepNamed(job, 'Verify ECS release identity and archive pin').run, /verify-ecs-production-package\.cjs --release dist\/linux-unpacked/);
  const entry = stepNamed(job, 'Verify the AppImage desktop entry is not a browser');
  assert.match(entry.run, /Blanc-Player-\$VERSION\.AppImage/);
  assert.match(entry.run, /verify-linux-desktop-entry\.js"? --player/);
});

test('Player\'s candidates are three-day Actions artifacts named for Player', () => {
  for (const [name, files] of [
    ['player-windows', ['dist/Blanc-Player-Setup-*.exe', 'dist/windows-signature.json']],
    ['player-linux', ['dist/Blanc-Player-*.AppImage']],
  ]) {
    const upload = stepNamed(jobs[name], 'Upload private Player validation artifact');
    assert.match(upload.uses, /^actions\/upload-artifact@[0-9a-f]{40}$/);
    assert.equal(upload.with['retention-days'], 3);
    assert.equal(upload.with['if-no-files-found'], 'error');
    assert.match(upload.with.name, /^Blanc-Player-/);
    for (const file of files) assert.ok(upload.with.path.split('\n').includes(file), `${name}: ${file}`);
  }
});

test('the packaged ECS verifier finds each flavor\'s executable', () => {
  const { packagedExecutable } = require('../../scripts/verify-ecs-production-package.cjs');
  const blanc = { productName: 'Blanc' };
  const playerMeta = { productName: 'Blanc Player', blancFlavor: 'player' };
  assert.equal(packagedExecutable('/a/Blanc.app', blanc, 'darwin'), path.join('/a/Blanc.app', 'Contents/MacOS/Blanc'));
  assert.equal(packagedExecutable('/a/Blanc Player.app', playerMeta, 'darwin'), path.join('/a/Blanc Player.app', 'Contents/MacOS/Blanc Player'));
  assert.equal(packagedExecutable('/w', blanc, 'win32'), path.join('/w', 'Blanc.exe'));
  assert.equal(packagedExecutable('/w', playerMeta, 'win32'), path.join('/w', 'Blanc Player.exe'));
  assert.equal(packagedExecutable('/l', blanc, 'linux'), path.join('/l', 'blanc'));
  assert.equal(packagedExecutable('/l', playerMeta, 'linux'), path.join('/l', 'blanc-player'));
  assert.throws(() => packagedExecutable('/l', { productName: 'Blanc', blancFlavor: 'player' }, 'linux'), /flavor/);
});

function desktopEntry(lines) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'player-desktop-'));
  const file = path.join(dir, 'blanc-player.desktop');
  fs.writeFileSync(file, ['[Desktop Entry]', ...lines, ''].join('\n'));
  return file;
}

test('the Linux desktop-entry check has a Player mode that refuses any browser claim', () => {
  const { verifyPlayerDesktopEntry } = require('../../scripts/verify-linux-desktop-entry.js');
  const good = ['Name=Blanc Player', 'Exec=AppRun --no-sandbox-helper %U', 'Categories=AudioVideo;Network;', 'StartupWMClass=blanc-player'];
  assert.doesNotThrow(() => verifyPlayerDesktopEntry(desktopEntry(good)));
  assert.throws(() => verifyPlayerDesktopEntry(desktopEntry([...good.slice(0, 2), 'Categories=Network;WebBrowser;', good[3]])), /WebBrowser/);
  assert.throws(() => verifyPlayerDesktopEntry(desktopEntry([...good, 'MimeType=x-scheme-handler/http;'])), /MimeType/);
  assert.throws(() => verifyPlayerDesktopEntry(desktopEntry(['Name=Blanc', ...good.slice(1)])), /Blanc Player/);
  assert.throws(() => verifyPlayerDesktopEntry(desktopEntry([...good.slice(0, 1), 'Exec=AppRun --no-sandbox %U', ...good.slice(2)])), /sandbox/);
});

test('the Windows registration check has a Player mode beside a real Blanc install', () => {
  const ps = fs.readFileSync(path.join(root, 'scripts/verify-windows-browser-registration.ps1'), 'utf8');
  assert.match(ps, /\[ValidateSet\('blanc', 'player'\)\]\[string\]\$Flavor = 'blanc'/);
  assert.match(ps, /\[string\]\$BlancInstaller/);
  // Player mode: Blanc installed first, its registration and the user's
  // http/https choice snapshotted, unchanged after Player installs and after
  // Player uninstalls, with no browser key of Player's at any point.
  for (const needle of ['RegisteredApplications', 'StartMenuInternet', 'UserChoice', 'OpenWithProgids',
    'Blanc Player', 'player installed', 'player uninstalled', 'player launched']) {
    assert.ok(ps.includes(needle), needle);
  }
  // Blanc's own files: Player installs into its own folder and leaves Blanc's
  // executable and app.asar byte-identical through install, launch and uninstall.
  assert.match(ps, /function Get-InstallFolder/);
  assert.doesNotMatch(ps, /\$\w+Uninstall\.InstallLocation/, 'the uninstall entry carries no InstallLocation');
  assert.match(ps, /Get-FileHash/);
  assert.match(ps, /resources\\app\.asar/);
  assert.match(ps, /Player installed into Blanc's folder/);
  // Launching Player must not claim Blanc's private tab-handoff scheme.
  assert.match(ps, /Classes\\blanc-import/);
  assert.match(ps, /Start-Process -FilePath \$playerExe/);
  // Registry text compares case-sensitively.
  assert.match(ps, /-cne/);
});
