'use strict';

// scripts/release-player.sh (spec
// docs/superpowers/specs/2026-12-13-blanc-player-first-release-design.md):
// releases Blanc Player from origin/main to bnfy/blanc-player, with its own
// version and no Blanc release. These
// checks read the script; the refusals that come before any network or
// credential use are also run.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '../..');
const scriptPath = path.join(root, 'scripts/release-player.sh');
const script = fs.readFileSync(scriptPath, 'utf8');
const at = (text) => {
  const index = script.indexOf(text);
  assert.ok(index >= 0, `release-player.sh must contain: ${text}`);
  return index;
};

test('the script parses, is executable and is the release:player command', () => {
  assert.equal(spawnSync('bash', ['-n', scriptPath]).status, 0);
  if (process.platform !== 'win32') assert.notEqual(fs.statSync(scriptPath).mode & 0o111, 0);
  assert.equal(require('../../package.json').scripts['release:player'], 'scripts/release-player.sh');
});

// Exercise just the input guards in isolation, never the owner command.
const guards = script.slice(0, at("# Player's Mac build is Apple Silicon only"));
const runGuards = (env) => spawnSync('bash', ['-c', guards, scriptPath], {
  cwd: root, encoding: 'utf8', input: '',
  env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env },
});

test('it refuses the retired Blanc source tag before doing anything', { skip: process.platform === 'win32' }, () => {
  const result = runGuards({ BLANC_PLAYER_SOURCE_TAG: 'v1.56.1' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /BLANC_PLAYER_SOURCE_TAG is retired/);
});

test('it refuses a non-interactive operator', { skip: process.platform === 'win32' }, () => {
  // Off the Mac it stops at the platform check, on the Mac at the operator check.
  for (const operator of ['terminal', 'agent', 'robot']) {
    const result = runGuards({ BLANC_RELEASE_OPERATOR: operator });
    assert.equal(result.status, 1, operator);
    assert.match(result.stderr, /owner's Mac|interactive Terminal\.app|interactive PTY|terminal or agent/, operator);
  }
});

test('Player keeps its own tags, repository and Apple Silicon build', () => {
  assert.match(script, /PLAYER_REPO="bnfy\/blanc-player"/);
  assert.match(script, /PLAYER_SOURCE_TAG="player-v\$VERSION"/);
  assert.match(script, /PUBLISH_TAG="v\$VERSION"/);
  assert.match(script, /\[ "\$\(uname -m\)" = "arm64" \]/);
  assert.match(script, /build-ecs-production\.cjs --release --flavor player --mac --arm64/);
  assert.doesNotMatch(script, /--x64/);
  // Every release, draft or upload goes to bnfy/blanc-player; bnfy/blanc only
  // gets the immutable source tag and the workflow dispatch.
  for (const match of script.matchAll(/gh release (create|edit|upload|delete)[^\n]*(?:\n[^\n]*\\$)*\n[^\n]*/g)) {
    assert.match(match[0] + script.slice(match.index, match.index + 400), /--repo "\$PLAYER_REPO"/, match[0]);
  }
  assert.doesNotMatch(script, /gh release (create|edit|upload|delete)[^\n]*\$SOURCE_REPO/);
  assert.match(script, /-f flavor=player/);
  assert.match(script, /-f runtime=ecs/);
  assert.match(script, /-f tag="\$PLAYER_SOURCE_TAG"/);
  assert.match(script, /-f source_sha="\$SOURCE_SHA"/);
});

test("the source is the reviewed main, with its CI passed and Player's own version", () => {
  assert.match(script, /VERSION="\$\(node -p "require\('\.\/build\/player\.config\.cjs'\)\.extraMetadata\.version"\)"/);
  assert.match(script, /HEAD is not origin\/main/);
  assert.match(script, /SOURCE_SHA="\$TOOLING_SHA"/);
  assert.match(script, /git worktree add --detach "\$BUILD_DIR" "\$SOURCE_SHA"/);
  // No Blanc release, record or incident is needed.
  assert.doesNotMatch(script, /release-incidents|gh release view "\$SOURCE_TAG"|refs\/tags\/v/);
  const checks = script.split('\n').find((line) => line.startsWith('CI_CHECKS=('));
  for (const check of ['substrate', 'acceptance-wiring', 'oauth-compatibility', 'javascript', 'unit (macos-15)', 'unit (windows-latest)']) {
    assert.ok(checks.includes(check), check);
  }
  assert.ok(at('HEAD is not origin/main') < at('CI_CHECKS=('));
  assert.ok(at('CI_CHECKS=(') < at('git worktree add'));
});

test("Player's gate passes before any credential or tag", () => {
  const gate = at('node scripts/release-gate.mjs run --flavor player');
  assert.ok(gate < at('op signin'));
  assert.ok(gate < at('git push origin "refs/tags/$PLAYER_SOURCE_TAG"'));
  assert.equal(require('../../package.json').scripts['release:prepare:player'], 'node scripts/release-gate.mjs prepare --flavor player');
});

test('only a version newer than every published Player is released', { skip: process.platform === 'win32' }, () => {
  const program = script.match(/node -e '\n(  const \[version, published\][\s\S]*?)\n' "\$VERSION" "\$LATEST_PLAYER"/)[1];
  const released = (version, published) => spawnSync(process.execPath, ['-e', program, version, published]).status === 0;
  assert.ok(released('1.0.0', ''), 'the first release');
  assert.ok(released('1.0.10', '1.0.9\n1.0.2'));
  assert.ok(released('2.0.0', '1.9.9'));
  assert.ok(!released('1.0.0', '1.0.0'));
  assert.ok(!released('1.0.9', '1.0.10\n1.0.1'));
  assert.ok(at('"$VERSION" "$LATEST_PLAYER"') < at('op signin'));
});

test('immutability and preconditions are checked before any credential, build or tag', () => {
  const firstCredential = at('op signin');
  for (const check of [
    'already has $PUBLISH_TAG. Released versions are immutable.',
    'already exists in $SOURCE_REPO. A Player release is never redone',
    'must exist, be public and not archived',
    'needs one commit (a README)',
    'The side-by-side check needs an installed Blanc',
    'already exists. Move it aside',
    'Checked-in release notes are required',
    'https://pkg.blanc.day/stable/current.json',
  ]) {
    assert.ok(at(check) < firstCredential, check);
  }
  assert.ok(firstCredential < at('op run --env-file=.env.1password'));
});

test('every Mac check passes before the source tag is pushed, and everything is verified before publishing', () => {
  const tagPush = at('git push origin "refs/tags/$PLAYER_SOURCE_TAG"');
  for (const check of [
    'verify-ecs-production-package.cjs --release "$MAC_APP"',
    'verify-player-candidate.mjs --mac "$MAC_APP"',
    'verify-packaged-compliance.js "$MAC_APP/Contents/Resources"',
    'player-side-by-side-smoke.mjs --blanc',
    'node test/desktop/player-drm-smoke.mjs',
  ]) {
    assert.ok(at(check) < tagPush, check);
  }
  assert.ok(tagPush < at('gh workflow run release-windows-linux.yml'));
  // The run's own conclusion decides, not gh run watch's exit status.
  assert.match(script, /\[ "\$CONCLUSION" = success \]/);
  assert.match(script, /gh attestation verify "\$file" --repo "\$SOURCE_REPO"/);
  assert.match(script, /--signer-workflow "\$SOURCE_REPO\/\.github\/workflows\/release-windows-linux\.yml"/);

  const draft = at('gh release create "$PUBLISH_TAG"');
  const publish = at('--draft=false --prerelease=false --latest');
  for (const check of ['verify-release-manifest.mjs --flavor player', 'verify-player-update-metadata.mjs', 'cosign sign-blob', 'cosign verify-blob']) {
    assert.ok(at(check) < draft, check);
  }
  assert.match(script.slice(draft, publish), /--draft\n/);
  // Read back from the draft and verified again before it is published.
  const readBack = script.slice(at('gh release download "$PUBLISH_TAG"'), publish);
  for (const check of ['verify-release-manifest.mjs --flavor player', 'verify-player-update-metadata.mjs', 'shasum -a 256 -c SHA256SUMS', 'cmp "$STAGE_DIR/SHA256SUMS"', 'cosign verify-blob']) {
    assert.ok(readBack.includes(check), `read-back: ${check}`);
  }
  assert.ok(draft < at('gh release download "$PUBLISH_TAG"'));
});

test('the release changes no source file and copies none into the build', () => {
  assert.doesNotMatch(script, /TOOLING_FILES/);
  assert.doesNotMatch(script, /git (commit|merge|rebase|reset|checkout) /);
});

test('the Sigstore manifest is signed with the pinned identity through Safari', () => {
  assert.ok(script.includes('${BLANC_COSIGN_REDIRECT_PORT:-49197}'));
  assert.ok(script.includes('http://127.0.0.1:$COSIGN_REDIRECT_PORT/auth/callback'));
  assert.match(script, /PATH="\$TOOLING_ROOT\/scripts\/release-bin:\$PATH" cosign sign-blob/);
  assert.match(script, /--certificate-identity "\$BLANC_COSIGN_IDENTITY" --certificate-oidc-issuer "\$BLANC_COSIGN_OIDC_ISSUER"/);
  assert.match(script, /runtime-sbom\.cdx\.json" "\$STAGE_DIR\/Blanc-Player-\$VERSION\.cdx\.json"/);
});

test('the release notes exist for the version about to ship, and so does the runbook', () => {
  const version = require('../../build/player.config.cjs').extraMetadata.version;
  const notes = fs.readFileSync(path.join(root, `docs/press/release-notes/player-v${version}.md`), 'utf8');
  assert.ok(notes.startsWith(`# Blanc Player ${version}\n`));
  for (const name of [`player-v${version}`, `Blanc-Player-${version}-arm64.dmg`, `Blanc-Player-Setup-${version}.exe`]) {
    assert.ok(notes.includes(name), name);
  }
  assert.doesNotMatch(notes, /AppImage|\.deb|\.rpm/, 'no Linux files in a Mac and Windows release');
  const runbook = fs.readFileSync(path.join(root, 'docs/blanc-player-release.md'), 'utf8');
  assert.doesNotMatch(runbook, /BLANC_PLAYER_SOURCE_TAG/);
  assert.match(runbook, /release:prepare:player/);
  assert.match(runbook, /BLANC_PLAYER_REPOSITORY_CHECKOUT/);
  assert.match(runbook, /player-install\.json\.sig/);
  assert.match(runbook, /npm run release:player/);
});

test('Linux needs the clean repository checkout before network or signing work', { skip: process.platform === 'win32' }, () => {
  for (const platforms of ['linux', 'mac,windows,linux']) {
    const result = runGuards({ BLANC_PLAYER_PLATFORMS: platforms });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /BLANC_PLAYER_REPOSITORY_CHECKOUT/);
  }
  assert.ok(at('BLANC_PLAYER_REPOSITORY_CHECKOUT') < at('gh auth status'));
  assert.match(script, /origin\/chromium\/next/);
  assert.match(script, /git -C .* status --porcelain/);
});

test('the install file needs a committed key and both downloads before tagging', () => {
  for (const check of ['git cat-file -e HEAD:build/player-install-key.pub',
    '$HAS_WINDOWS ||']) {
    assert.ok(at(check) < at('op signin'));
  }
});

test('the repository signs the attested RPM before checksums and only the verified draft feeds the install file', () => {
  const sign = at('chromium/linux/owner/player-sign-rpm.command "');
  assert.ok(at('gh attestation verify') < sign && sign < at('node scripts/verify-release-manifest.mjs'));
  assert.ok(sign < at('node scripts/create-checksums.mjs'));
  const draft = at('gh release download "$PUBLISH_TAG"');
  const publish = at('--draft=false --prerelease=false --latest');
  const readBack = script.slice(draft, publish);
  const install = readBack.indexOf('op read');
  assert.ok(install > readBack.indexOf('cosign verify-blob') && install > 0);
  assert.match(readBack, /op read 'op:\/\/Dev\/Blanc Player Install Signing\/private key' \| \\\n\s+node scripts\/player-install-file\.mjs --version "\$VERSION" --dir "\$VERIFY_DIR" --out "\$BUILD_DIR\/install"/);
  assert.match(script.slice(publish), /chromium\/linux\/owner\/player-repository\.command/);
});
