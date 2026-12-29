const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const verify = path.join(root, 'scripts/verify-release-manifest.mjs');
const checksums = path.join(root, 'scripts/create-checksums.mjs');
const version = '1.0.0-rc.1';
const macFiles = [
  `Blanc-${version}-arm64-mac.zip`,
  `Blanc-${version}-arm64-mac.zip.blockmap`,
  `Blanc-${version}-arm64.dmg`,
  `Blanc-${version}-arm64.dmg.blockmap`,
  `Blanc-${version}-mac.zip`,
  `Blanc-${version}-mac.zip.blockmap`,
  `Blanc-${version}.dmg`,
  `Blanc-${version}.dmg.blockmap`,
  'latest-mac.yml',
];
const linuxFiles = [`Blanc-${version}.AppImage`, 'latest-linux.yml'];
const windowsInstaller = `Blanc-Setup-${version}.exe`;
const windowsFiles = [
  windowsInstaller,
  `${windowsInstaller}.blockmap`,
  'latest.yml',
  'windows-signature.json',
];
const armMacFiles = macFiles.filter((name) => name === 'latest-mac.yml' || name.includes('arm64'));

function fixture(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-release-manifest-'));
  for (const file of files) fs.writeFileSync(path.join(dir, file), `fixture:${file}`);
  if (files.includes('windows-signature.json')) {
    const digest = require('node:crypto').createHash('sha256')
      .update(fs.readFileSync(path.join(dir, windowsInstaller)))
      .digest('hex');
    fs.writeFileSync(path.join(dir, 'windows-signature.json'), JSON.stringify({
      schemaVersion: 1,
      artifact: windowsInstaller,
      sha256: digest,
      signed: true,
      status: 'Valid',
      publisher: 'CN=Blanc Browser',
      signerThumbprint: '00',
      timestampAuthority: 'CN=Timestamp Authority',
    }));
  }
  return dir;
}

function run(script, args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function addReleaseMetadata(dir) {
  fs.writeFileSync(path.join(dir, `Blanc-${version}.cdx.json`), JSON.stringify({
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    metadata: { component: { name: 'Blanc', version } },
    components: [{ type: 'library', name: 'fixture', version: '1.0.0' }],
  }));
  fs.writeFileSync(path.join(dir, 'SHA256SUMS.sigstore.json'), '{"mediaType":"application/vnd.dev.sigstore.bundle+json;version=0.3"}');
}

test('verifies the exact selected platform set and generated checksums', () => {
  const dir = fixture([...macFiles, ...linuxFiles]);
  addReleaseMetadata(dir);
  assert.equal(run(checksums, [dir]).status, 0);
  const result = run(verify, [
    '--dir', dir,
    '--version', version,
    '--platforms', 'mac,linux',
  ]);
  assert.equal(result.status, 0, result.stderr);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('fails closed on a missing, stale, or unexpected artifact', () => {
  const missing = fixture(macFiles.slice(1));
  assert.equal(run(verify, [
    '--dir', missing,
    '--version', version,
    '--platforms', 'mac',
  ]).status, 1);

  const unexpected = fixture([...macFiles, 'old-release.dmg']);
  assert.equal(run(verify, [
    '--dir', unexpected,
    '--version', version,
    '--platforms', 'mac',
  ]).status, 1);

  fs.rmSync(missing, { recursive: true, force: true });
  fs.rmSync(unexpected, { recursive: true, force: true });
});

test('an explicit arm64-only release rejects unselected Intel assets', () => {
  const armOnly = fixture(armMacFiles);
  assert.equal(run(verify, [
    '--dir', armOnly,
    '--version', version,
    '--platforms', 'mac',
    '--mac-arches', 'arm64',
  ]).status, 0);

  fs.writeFileSync(path.join(armOnly, `Blanc-${version}.dmg`), 'unexpected Intel');
  assert.equal(run(verify, [
    '--dir', armOnly,
    '--version', version,
    '--platforms', 'mac',
    '--mac-arches', 'arm64',
  ]).status, 1);
  fs.rmSync(armOnly, { recursive: true, force: true });
});

test('detects checksum tampering', () => {
  const dir = fixture(macFiles);
  addReleaseMetadata(dir);
  assert.equal(run(checksums, [dir]).status, 0);
  fs.appendFileSync(path.join(dir, macFiles[0]), 'tampered');
  assert.notEqual(run(verify, [
    '--dir', dir,
    '--version', version,
    '--platforms', 'mac',
  ]).status, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Windows releases fail closed and carry a verified signature attestation', () => {
  const releaseScript = fs.readFileSync(path.join(root, 'scripts/release.sh'), 'utf8');
  const packageConfig = JSON.parse(
    fs.readFileSync(path.join(root, 'package.json'), 'utf8')
  );
  const releaseWorkflow = fs.readFileSync(
    path.join(root, '.github/workflows/release-windows-linux.yml'),
    'utf8'
  );
  const allWorkflows = fs.readdirSync(path.join(root, '.github/workflows'))
    .filter((name) => name.endsWith('.yml'))
    .map((name) => fs.readFileSync(path.join(root, '.github/workflows', name), 'utf8'))
    .join('\n');

  const rootInstall = releaseScript.indexOf('npm ci\n');
  const siteInstall = releaseScript.indexOf('npm ci --prefix site');
  const pressGate = releaseScript.indexOf('npm run release:verify:press');
  assert.ok(rootInstall >= 0, 'release must install locked app dependencies');
  assert.ok(siteInstall > rootInstall, 'release must install locked site dependencies');
  assert.ok(siteInstall < pressGate, 'site dependencies must exist before the press gate');
  assert.ok(releaseScript.indexOf('--draft') < releaseScript.indexOf('--draft=false'));
  const sourceTagPush = releaseScript.indexOf('git push origin "refs/tags/$TAG"');
  const draftCreate = releaseScript.indexOf('gh "${CREATE_ARGS[@]}"');
  const nativeDispatch = releaseScript.indexOf('gh workflow run release-windows-linux.yml');
  assert.ok(sourceTagPush >= 0, 'release must publish the immutable source tag');
  assert.ok(sourceTagPush < draftCreate, 'source tag must exist before the draft is created');
  assert.ok(sourceTagPush < nativeDispatch, 'native builders must be able to fetch the tag');
  assert.match(releaseScript, /verify-release-manifest\.mjs/);
  assert.match(releaseScript, /SHA256SUMS/);
  assert.doesNotMatch(releaseWorkflow, /building an UNSIGNED installer/);
  assert.match(releaseWorkflow, /Public releases never fall back to unsigned artifacts/);
  assert.match(releaseWorkflow, /WINDOWS_EXPECTED_PUBLISHER must contain the exact/);
  assert.match(releaseWorkflow, /Unexpected Windows publisher/);
  assert.match(releaseWorkflow, /has no trusted Authenticode timestamp/);
  assert.match(releaseWorkflow, /windows-signature\.json/);
  assert.match(releaseWorkflow, /Get-AuthenticodeSignature/);
  assert.match(releaseWorkflow, /verify-electron-fuses\.mjs/);
  assert.match(releaseWorkflow, /Verify packaged blocker inputs\s+run: npm run adblock:check/);
  // Blanc's own jobs; Blanc Player's (appended last) have their own test,
  // release-windows-linux-player.test.js.
  const blancJobs = releaseWorkflow.slice(0, releaseWorkflow.indexOf('\n  player-windows:'));
  assert.ok(blancJobs.length < releaseWorkflow.length, 'Player jobs follow Blanc\'s');
  assert.equal(
    (blancJobs.match(/Verify dependency compliance inputs/g) ?? []).length,
    2,
    'Windows and Linux must verify deterministic compliance inputs'
  );
  assert.equal(
    (blancJobs.match(/Verify packaged blocker payload/g) ?? []).length,
    2,
    'Windows and Linux must both inspect the packaged app.asar blocker payload'
  );
  assert.match(releaseScript, /Verifying byte-identical blocker payloads in packaged apps/);
  assert.match(releaseScript, /verify-packaged-adblock\.js/);
  assert.match(releaseScript, /verify-packaged-compliance\.js/);
  assert.equal(
    (blancJobs.match(/Verify packaged compliance payload/g) ?? []).length,
    2,
    'Windows and Linux must verify packaged notices, licenses, and runtime SBOM'
  );
  assert.match(releaseScript, /-f mode=release/);
  assert.match(releaseWorkflow, /default: release/);
  assert.match(releaseWorkflow, /inputs\.mode == 'release' && inputs\.tag \|\| github\.ref/);
  assert.match(releaseWorkflow, /Upload private signed Windows validation artifact/);
  assert.match(releaseWorkflow, /Upload private Linux validation artifact/);
  assert.match(releaseWorkflow, /Blanc-Linux-\$\{\{ github\.run_id \}\}-validation/);
  assert.match(releaseWorkflow, /actions\/upload-artifact@[0-9a-f]{40}/);
  assert.match(releaseWorkflow, /retention-days: 3/);
  assert.equal(
    (releaseWorkflow.match(/Verify 1Password broker loads the pinned SDK/g) ?? []).length,
    2,
    'Windows and Linux native candidates must prove the 1Password broker loads the pinned SDK'
  );
  assert.match(releaseWorkflow, /run: npm run test:onepassword:utility/);
  assert.match(releaseWorkflow, /run: xvfb-run -a npm run test:onepassword:utility/);
  assert.equal(
    (releaseWorkflow.match(/Verify tag matches package version\s+if: \$\{\{ inputs\.mode == 'release' \}\}/g) ?? []).length,
    2,
    'Windows and Linux tag/version checks must be skipped for tagless validation builds'
  );
  assert.match(releaseWorkflow, /if: \$\{\{ inputs\.mode == 'release' \}\}\s+shell: bash\s+env:\s+GH_TOKEN:/);
  assert.match(releaseWorkflow, /if: \$\{\{ inputs\.mode == 'validation' \}\}\s+uses: actions\/upload-artifact/);
  assert.match(releaseWorkflow, /\(inputs\.mode == 'release' \|\| inputs\.mode == 'validation'\) && \(inputs\.platform == 'all' \|\| inputs\.platform == 'linux'\)/);
  assert.match(releaseWorkflow, /ref: \$\{\{ inputs\.mode == 'release' && inputs\.tag \|\| github\.ref \}\}/);
  assert.match(releaseScript, /verify-electron-fuses\.mjs/);
  assert.deepEqual(packageConfig.build.electronFuses, {
    runAsNode: false,
    enableCookieEncryption: true,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    loadBrowserProcessSpecificV8Snapshot: false,
    grantFileProtocolExtraPrivileges: false,
  });
  assert.deepEqual(packageConfig.build.mac.target, ['dmg', 'zip']);
  assert.match(releaseScript, /MAC_BUILD_ARGS=\(\)/);
  assert.match(releaseScript, /MAC_BUILD_ARGS\+=\(--arm64\)/);
  assert.match(releaseScript, /MAC_BUILD_ARGS\+=\(--x64\)/);
  assert.doesNotMatch(allWorkflows, /uses:\s+[^\n]+@[vV]\d+(?:\s|$)/);
  assert.match(allWorkflows, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(allWorkflows, /actions\/setup-node@[0-9a-f]{40}/);
  assert.match(releaseScript, /cp "dist\/\$NATIVE_MAC_DIR\/Blanc\.app\/Contents\/Resources\/runtime-sbom\.cdx\.json" "\$VERIFY_DIR\/Blanc-\$VERSION\.cdx\.json"/);
  assert.doesNotMatch(releaseScript, /npm sbom/);
  assert.match(releaseScript, /cosign sign-blob/);
  assert.match(releaseScript, /cosign verify-blob/);
  assert.match(releaseScript, /SHA256SUMS\.sigstore\.json/);
});

test('published macOS smoke verifies the immutable DMG and pinned signing identity independently', () => {
  const workflow = fs.readFileSync(
    path.join(root, '.github/workflows/prerelease-smoke.yml'),
    'utf8'
  );
  const start = workflow.indexOf('  published-macos-dmg:');
  assert.ok(start >= 0, 'published smoke must include an independent macOS DMG job');
  const job = workflow.slice(start);

  // Apple Silicon is the default Mac build; Intel ships in every release, so
  // each published DMG is verified and launched on its own native runner.
  assert.match(job, /runs-on: \$\{\{ matrix\.runner \}\}/);
  assert.match(job, /arch: arm64\s+runner: macos-15\s+artifact_suffix: '-arm64'\s+binary_arch: arm64/);
  assert.match(job, /arch: x64\s+runner: macos-15-intel\s+artifact_suffix: ''\s+binary_arch: x86_64/);
  assert.match(job, /--pattern "Blanc-\$VERSION\$ARTIFACT_SUFFIX\.dmg"/);
  assert.match(job, /ARTIFACT="Blanc-\$VERSION\$ARTIFACT_SUFFIX\.dmg"/);
  assert.match(job, /lipo -archs "\$EXECUTABLE"/);
  assert.match(job, /\[ "\$ARCHS" = "\$BINARY_ARCH" \]/);
  assert.match(job, /--user-data-dir="\$PROFILE_DIR"/);
  assert.match(job, /--pattern SHA256SUMS/);
  assert.match(job, /ACTUAL=\$\(shasum -a 256/);
  assert.match(job, /\[ "\$ACTUAL" = "\$EXPECTED" \]/);
  assert.match(job, /hdiutil attach .* -readonly -nobrowse/);
  assert.match(job, /codesign --verify --deep --strict --verbose=4/);
  assert.match(job, /Developer ID Application: Anthony Loria \(XYGUCY4498\)/);
  assert.match(job, /TeamIdentifier=XYGUCY4498/);
  assert.match(job, /--extract-certificates="\$CERT_PREFIX"/);
  assert.match(job, /55283A84D3706D5A22386D5F002A0CD4845ECFD4/);
  assert.match(job, /xcrun stapler validate/);
  assert.match(job, /hdiutil detach/);
});

test('every release ships Apple Silicon and Intel Macs unless a reason is recorded', () => {
  const releaseScript = fs.readFileSync(path.join(root, 'scripts/release.sh'), 'utf8');
  const skill = fs.readFileSync(path.join(root, '.claude/skills/releasing-blanc/SKILL.md'), 'utf8');
  const runbook = fs.readFileSync(path.join(root, 'docs/release-verification.md'), 'utf8');

  assert.match(releaseScript, /MAC_ARCH_WAIVER="\$\{BLANC_MAC_ARCH_WAIVER:-\}"/);
  assert.match(
    releaseScript,
    /if ! \{ \$HAS_MAC_ARM64 && \$HAS_MAC_X64; \} && \[ -z "\$MAC_ARCH_WAIVER" \]; then[\s\S]*?exit 1/
  );
  for (const doc of [skill, runbook]) {
    assert.match(doc, /BLANC_MAC_ARCHES=arm64,x64/);
    assert.doesNotMatch(doc, /BLANC_MAC_ARCHES=arm64(?!,x64)/);
    assert.match(doc, /BLANC_MAC_ARCH_WAIVER/);
  }
});

test('release authentication uses an explicit interactive operator, 1Password desktop auth, and Safari', () => {
  const releasePath = path.join(root, 'scripts/release.sh');
  const releaseScript = fs.readFileSync(releasePath, 'utf8');
  const safariOpenerPath = path.join(root, 'scripts/release-bin/open');
  const safariOpener = fs.readFileSync(safariOpenerPath, 'utf8');
  const agentInstructions = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  const claudeInstructions = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8');
  const releaseRunbook = fs.readFileSync(path.join(root, 'docs/release-verification.md'), 'utf8');

  assert.equal(spawnSync('bash', ['-n', releasePath]).status, 0);
  assert.match(releaseScript, /TERM_PROGRAM:-.*Apple_Terminal/);
  assert.match(releaseScript, /BLANC_RELEASE_OPERATOR:-terminal/);
  assert.match(releaseScript, /BLANC_RELEASE_OPERATOR must be terminal or agent/);
  assert.match(releaseScript, /Agent mode requires an interactive PTY/);
  assert.match(releaseScript, /interactive unsandboxed PTY/);
  const opSignin = releaseScript.indexOf('OP_BIOMETRIC_UNLOCK_ENABLED=true op signin');
  const opRun = releaseScript.indexOf('op run --env-file=.env.1password');
  assert.ok(opSignin >= 0, 'release must authenticate through the 1Password desktop app');
  assert.ok(opSignin < opRun, '1Password desktop authentication must precede secret injection');
  assert.doesNotMatch(releaseScript, /Run: gh auth login/);
  assert.match(releaseScript, /complete release is running outside the agent sandbox/);
  assert.match(
    releaseScript,
    /OP_BIOMETRIC_UNLOCK_ENABLED=true\s+\\\s*\n\s*op run --env-file=\.env\.1password/
  );
  for (const instructions of [agentInstructions, claudeInstructions, releaseRunbook]) {
    assert.match(instructions, /OP_BIOMETRIC_UNLOCK_ENABLED=true op signin/);
    assert.match(instructions, /BLANC_RELEASE_OPERATOR=agent/);
    assert.match(instructions, /outside (?:the|its) (?:agent )?sandbox/);
    assert.match(instructions, /gh auth status/);
    assert.match(instructions, /before asking the user to reauthenticate|Do not ask the user to run `gh auth login`/);
  }
  assert.ok(releaseScript.includes('${BLANC_MIGRATION_BASE_VERSION:-1.56.1}'));
  assert.ok(releaseScript.includes('${BLANC_COSIGN_REDIRECT_PORT:-49197}'));
  assert.ok(releaseScript.includes('http://127.0.0.1:$COSIGN_REDIRECT_PORT/auth/callback'));
  assert.match(releaseScript, /Sigstore callback port \$COSIGN_REDIRECT_PORT is already in use/);
  assert.match(releaseScript, /scripts\/release-bin:\$PATH.*cosign sign-blob/);
  assert.match(safariOpener, /exec \/usr\/bin\/open -a Safari "\$@"/);
  if (process.platform !== 'win32') assert.notEqual(fs.statSync(safariOpenerPath).mode & 0o111, 0);
});

test('Windows manifest requires a valid signed-artifact attestation', () => {
  const dir = fixture([...macFiles, ...windowsFiles]);
  addReleaseMetadata(dir);
  assert.equal(run(checksums, [dir]).status, 0);
  assert.equal(run(verify, [
    '--dir', dir,
    '--version', version,
    '--platforms', 'mac,windows',
  ]).status, 0);

  const attestationPath = path.join(dir, 'windows-signature.json');
  const attestation = JSON.parse(fs.readFileSync(attestationPath, 'utf8'));
  attestation.signed = false;
  fs.writeFileSync(attestationPath, JSON.stringify(attestation));
  assert.notEqual(run(verify, [
    '--dir', dir,
    '--version', version,
    '--platforms', 'mac,windows',
  ]).status, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('release resume reuses only a stamped, unchanged build and never skips preflight or publication', () => {
  const releaseScript = fs.readFileSync(path.join(root, 'scripts/release.sh'), 'utf8');
  const at = (text) => {
    const index = releaseScript.indexOf(text);
    assert.ok(index >= 0, `release.sh must contain: ${text}`);
    return index;
  };
  const headCheck = at('HEAD is not origin/main');
  const resumeBranch = at('if [ -n "$RESUME_FROM" ]; then');
  const fullBranch = at('npm run release:verify:press');
  const tagPush = at('git push origin "refs/tags/$TAG"');
  // Preflight (clean sources, HEAD == origin/main, no existing tag) precedes the
  // resume decision, so a resume can never skip it.
  assert.ok(headCheck < resumeBranch && resumeBranch < fullBranch);
  // A resume needs a reason, a stamp for this exact commit/version/arch set,
  // and unchanged stamped bytes.
  assert.match(releaseScript, /BLANC_RELEASE_RESUME_REASON/);
  assert.match(releaseScript, /BUILD_STAMP_HEADER="commit=\$LOCAL_HEAD version=\$VERSION mac=\$MAC_ARCH_CSV runtime=\$RELEASE_RUNTIME"/);
  assert.match(releaseScript, /shasum -a 256 -c --quiet -/);
  assert.match(releaseScript, /Contents\/MacOS\/Blanc" "\$app\/Contents\/Resources\/app\.asar"/);
  // Only the packaged checks between the build and the tag push are resumable,
  // each behind should_run, and nothing from the tag push onward is gated.
  const steps = releaseScript.match(/^RESUME_STEPS=\(([^)]*)\)/m)[1].split(/\s+/);
  assert.deepEqual(steps, ['fuses', 'blocker-payloads', 'compliance', 'first-run', 'regressions', 'workspaces', 'favicons-primary', 'favicons-additional', 'migration', 'ecs-acceptance']);
  let previous = fullBranch;
  for (const step of steps) {
    const gate = at(`if should_run ${step}; then`);
    assert.ok(gate > previous && gate < tagPush, `${step} must sit, in order, between the build and the tag push`);
    previous = gate;
  }
  assert.doesNotMatch(releaseScript.slice(tagPush), /should_run|RESUME_FROM/);
});

test('the release runtime is chosen explicitly, ECS needs the EVS account and the reviewed uBO record, and verifies its own package', () => {
  const releaseScript = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../scripts/release.sh'), 'utf8');
  // No default: an unset runtime once built 1.44.0 on official Electron after
  // 1.43.x had shipped ECS (Widevine), which would have dropped DRM on update.
  assert.match(releaseScript, /RELEASE_RUNTIME="\$\{BLANC_RELEASE_RUNTIME:-\}"/);
  assert.doesNotMatch(releaseScript, /BLANC_RELEASE_RUNTIME:-official/);
  assert.match(releaseScript, /BLANC_RELEASE_RUNTIME must be explicitly set to ecs or official\./);
  assert.match(releaseScript, /for var in BLANC_EVS_PYTHON EVS_CONFIG_FILE EVS_CACHE_FILE/);
  assert.match(releaseScript, /matrix\.ecsRuntime !== pin\.version/);
  assert.match(releaseScript, /\/\^PENDING\/\.test\(evidence\) \|\| !evidence\.includes\(pin\.version\)/);
  assert.match(releaseScript, /BLANC_ECS_RELEASE_PIPELINE=1 node scripts\/build-ecs-production\.cjs --release --mac/);
  assert.match(releaseScript, /verify-ecs-production-package\.cjs --release "dist\/mac-arm64\/Blanc\.app"/);
  assert.match(releaseScript, /verify-ecs-production-package\.cjs --release "dist\/mac\/Blanc\.app"/);
  // Official releases send no runtime input; only ECS does, and only after
  // a pre-tag check that the native workflow accepts it.
  assert.doesNotMatch(releaseScript, /-f runtime="\$RELEASE_RUNTIME"/);
  assert.match(releaseScript, /\[ "\$RELEASE_RUNTIME" = ecs \] && DISPATCH_RUNTIME_ARGS=\(-f runtime=ecs -f source_sha=/);
  assert.match(releaseScript, /\$\{DISPATCH_RUNTIME_ARGS\[@\]\+"\$\{DISPATCH_RUNTIME_ARGS\[@\]\}"\}/);
  assert.match(releaseScript, /does not accept runtime=ecs/);
  assert(releaseScript.indexOf('does not accept runtime=ecs') < releaseScript.indexOf('git push origin "refs/tags/$TAG"'));
  // macOS bash 3.2 aborts on an empty "${A[@]}" under set -u.
  assert.doesNotMatch(releaseScript, /[^+]"\$\{(?:ECS_FUSE_ARGS|WORKSPACE_ENV)\[@\]\}"\}?(?!\})/);
  assert.match(releaseScript, /\$\{ECS_FUSE_ARGS\[@\]\+"\$\{ECS_FUSE_ARGS\[@\]\}"\}/);
  // The internal uBO qualification build can never enter the pipeline.
  assert.match(releaseScript, /Internal uBlock validation packages cannot enter the release pipeline/);
});

test('an ECS release checks installed uBO, file isolation and protected playback on the signed Mac app before tagging', () => {
  const releaseScript = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../scripts/release.sh'), 'utf8');
  const block = releaseScript.slice(releaseScript.indexOf('if should_run ecs-acceptance; then'), releaseScript.indexOf('git push origin "refs/tags/$TAG"'));
  assert.match(block, /if \[ "\$RELEASE_RUNTIME" = ecs \]; then/);
  for (const check of ['support/installed-mac-native-quit.mjs', 'ecs-production-smoke.mjs', 'ecs-local-html-smoke.cjs', 'ecs-production-drm-smoke.mjs']) assert.match(block, new RegExp(check.replace('.', '\\.')));
  // The uBO suite waits for a native Quit; only its wrapper sends one.
  assert.doesNotMatch(block, /node test\/desktop\/packaged-ublock-acceptance\.mjs/);
  // Resuming keeps earlier reports and never reuses the exclusive uBO path.
  assert.match(block, /ECS_ARCHIVE="\$\(mktemp -d "output\/ecs-production-before-\$ECS_ATTEMPT\.XXXXXX"\)"/);
  assert.match(block, /mv output\/ecs-production "\$ECS_ARCHIVE\/"/);
  assert.match(block, /ublock-installed-mac-\$ECS_ATTEMPT\.json/);
  assert.match(block, /local-html-mac-\$ECS_ATTEMPT\.json/);
  assert.doesNotMatch(block, /ublock-installed-mac\.json/);
  assert.equal((block.match(/BLANC_UPDATE_CHANNEL=ecs-qualification-disabled/g) || []).length, 3);
});

test('every packaged check in an ECS release launches with updates disabled, also after a resume', () => {
  const releaseScript = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../scripts/release.sh'), 'utf8');
  const exportAt = releaseScript.indexOf('if [ "$RELEASE_RUNTIME" = ecs ]; then export BLANC_UPDATE_CHANNEL=ecs-qualification-disabled; fi');
  assert(exportAt > releaseScript.indexOf('> "$BUILD_STAMP"'), 'after the build branch, so resumes set it too');
  assert(exportAt < releaseScript.indexOf('if should_run fuses; then'));
});

// Blanc Player (spec docs/superpowers/specs/2026-12-13-blanc-player-first-release-design.md):
// the same checks under Player's own artifact names, Apple Silicon only.
const playerVersion = '1.56.0';
const playerFiles = [
  'latest-mac.yml',
  `Blanc-Player-${playerVersion}-arm64-mac.zip`,
  `Blanc-Player-${playerVersion}-arm64-mac.zip.blockmap`,
  `Blanc-Player-${playerVersion}-arm64.dmg`,
  `Blanc-Player-${playerVersion}-arm64.dmg.blockmap`,
  `Blanc-Player-Setup-${playerVersion}.exe`,
  `Blanc-Player-Setup-${playerVersion}.exe.blockmap`,
  'latest.yml',
  'windows-signature.json',
  `blanc-player_${playerVersion}_amd64.deb`,
  `blanc-player-${playerVersion}.x86_64.rpm`,
];

function playerFixture(files = playerFiles) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-player-manifest-'));
  for (const file of files) fs.writeFileSync(path.join(dir, file), `fixture:${file}`);
  const installer = `Blanc-Player-Setup-${playerVersion}.exe`;
  if (files.includes('windows-signature.json') && files.includes(installer)) {
    fs.writeFileSync(path.join(dir, 'windows-signature.json'), JSON.stringify({
      schemaVersion: 1, artifact: installer, signed: true, status: 'Valid',
      sha256: require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(dir, installer))).digest('hex'),
      publisher: 'CN=Bananify Creative', signerThumbprint: '00', timestampAuthority: 'CN=Timestamp Authority',
    }));
  }
  return dir;
}
const playerArgs = (dir, extra = []) => ['--flavor', 'player', '--dir', dir, '--version', playerVersion,
  '--platforms', 'mac,windows,linux', '--mac-arches', 'arm64', ...extra];

test('a Blanc Player release verifies under Player\'s names, with its SBOM, checksums and Sigstore bundle', () => {
  const dir = playerFixture();
  assert.equal(run(verify, playerArgs(dir)).status, 0, 'staged set before the manifest');
  fs.writeFileSync(path.join(dir, `Blanc-Player-${playerVersion}.cdx.json`), JSON.stringify({
    bomFormat: 'CycloneDX', specVersion: '1.6', metadata: { component: { name: 'Blanc Player', version: playerVersion } },
    components: [{ type: 'library', name: 'fixture', version: '1.0.0' }],
  }));
  fs.writeFileSync(path.join(dir, 'SHA256SUMS.sigstore.json'), '{}');
  assert.equal(run(checksums, [dir]).status, 0);
  const result = run(verify, playerArgs(dir));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Blanc Player release manifest OK/);
  fs.appendFileSync(path.join(dir, `blanc-player-${playerVersion}.x86_64.rpm`), 'tampered');
  assert.notEqual(run(verify, playerArgs(dir)).status, 0, 'tampering fails');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a Blanc Player release refuses Blanc\'s files, Intel Macs and an unknown flavor', () => {
  const blancNamed = playerFixture(playerFiles.map((name) => name.replace('Blanc-Player-', 'Blanc-')));
  assert.notEqual(run(verify, playerArgs(blancNamed)).status, 0, 'Blanc\'s artifact names');
  fs.rmSync(blancNamed, { recursive: true, force: true });

  const withBlanc = playerFixture([...playerFiles, `Blanc-${playerVersion}-arm64.dmg`]);
  assert.notEqual(run(verify, playerArgs(withBlanc)).status, 0, 'a Blanc file mixed in');
  fs.rmSync(withBlanc, { recursive: true, force: true });

  const dir = playerFixture();
  for (const arches of ['arm64,x64', 'x64']) {
    const result = run(verify, ['--flavor', 'player', '--dir', dir, '--version', playerVersion, '--platforms', 'mac', '--mac-arches', arches]);
    assert.notEqual(result.status, 0, arches);
  }
  assert.notEqual(run(verify, [...playerArgs(dir)].map((arg) => (arg === 'player' ? 'beta' : arg))).status, 0, 'unknown flavor');
  // The Windows signature record must name Player's installer.
  const record = JSON.parse(fs.readFileSync(path.join(dir, 'windows-signature.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'windows-signature.json'), JSON.stringify({ ...record, artifact: `Blanc-Setup-${playerVersion}.exe` }));
  assert.notEqual(run(verify, playerArgs(dir)).status, 0, 'signature record for Blanc\'s installer');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a Linux Player release requires both packages and refuses legacy Linux assets', () => {
  for (const name of playerFiles.slice(-2)) {
    const dir = playerFixture(playerFiles.filter(file => file !== name));
    const result = run(verify, playerArgs(dir));
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes(name));
    fs.rmSync(dir, { recursive: true, force: true });
  }
  for (const name of [`Blanc-Player-${playerVersion}.AppImage`, 'latest-linux.yml']) {
    const dir = playerFixture([...playerFiles, name]);
    const result = run(verify, playerArgs(dir));
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unexpected artifacts/);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// The release check and the SBOM a build really packages must agree: 1.0.0
// stopped after its Sigstore signature because only the fixture above matched.
test("Player's release set accepts the SBOM its build packages, and refuses Blanc's", () => {
  const { createComplianceArtifacts } = require('../../scripts/compliance-model');
  const player = require('../../build/player.config.cjs').extraMetadata;
  const files = [`Blanc-Player-${player.version}-arm64-mac.zip`, `Blanc-Player-${player.version}-arm64-mac.zip.blockmap`,
    `Blanc-Player-${player.version}-arm64.dmg`, `Blanc-Player-${player.version}-arm64.dmg.blockmap`, 'latest-mac.yml'];
  for (const [application, accepted] of [[player, true], [undefined, false]]) {
    const dir = fixture(files);
    const sbom = createComplianceArtifacts({ application }).files['compliance/runtime-sbom.cdx.json'];
    fs.writeFileSync(path.join(dir, `Blanc-Player-${player.version}.cdx.json`), sbom);
    fs.writeFileSync(path.join(dir, 'SHA256SUMS.sigstore.json'), '{}');
    assert.equal(run(checksums, [dir]).status, 0);
    const result = run(verify, ['--flavor', 'player', '--dir', dir, '--version', player.version, '--platforms', 'mac', '--mac-arches', 'arm64']);
    assert.equal(result.status === 0, accepted, result.stderr);
    if (!accepted) assert.match(result.stderr, /invalid CycloneDX SBOM/);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
