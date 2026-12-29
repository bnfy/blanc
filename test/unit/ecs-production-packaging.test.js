'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '../..', name), 'utf8');
test('ECS production packaging is opt-in, unpublished, and keeps the normal application identity', () => {
  const base = require('../../package.json');
  const source = read('scripts/build-ecs-production.cjs');
  assert.equal(base.devDependencies.electron, '^45.5.0');
  assert.equal(base.build.appId, 'me.bnfy.bowser');
  assert.equal(base.build.electronFuses.grantFileProtocolExtraPrivileges, false);
  assert.match(source, /publish: 'never'/);
  assert.match(source, /publication is forbidden/);
  // Blanc's ECS build is package.json's build with the ECS settings on top.
  const { configuration } = require('../../scripts/build-ecs-production.cjs');
  for (const key of ['appId', 'productName', 'protocols', 'mac', 'publish']) assert.deepEqual(configuration({ release: true })[key], base.build[key], key);
  assert.doesNotMatch(source, /main:|appId:|provisioningProfile:|entitlements:/);
  assert.match(source, /blancEcsUblockQualification: true/);
});
test('ECS archives are immutable and each supported target has an independent digest', () => {
  const pin = require('../../build/ecs-runtime.json');
  assert.equal(pin.version, '45.5.0+wvcus');
  assert.match(pin.vendorCommit, /^[a-f0-9]{40}$/);
  assert.deepEqual(Object.keys(pin.archives).sort(), ['darwin-arm64', 'darwin-x64', 'linux-x64', 'win32-x64']);
  for (const digest of Object.values(pin.archives)) assert.match(digest, /^[a-f0-9]{64}$/);
  assert.match(read('scripts/prepare-ecs-runtime.cjs'), /Cached ECS archive checksum mismatch/);
});
test('VMP signing is before Apple signing and after Windows signing', () => {
  const source = read('scripts/ecs-production-packaging.cjs');
  const afterPack = source.slice(source.indexOf('async function afterPack'), source.indexOf('async function afterSign'));
  const afterSign = source.slice(source.indexOf('async function afterSign'));
  assert.match(afterPack, /platform === 'darwin'\) evs\('sign-pkg'/);
  assert.doesNotMatch(afterPack, /platform === 'win32'\) evs\('sign-pkg'/);
  assert.match(afterSign, /electronPlatformName === 'win32'\) evs\('sign-pkg'/);
  assert.match(afterSign, /evs\('verify-pkg'/);
  assert.doesNotMatch(source, /--force/);
});

test('ECS release mode drops internal markers, needs the pipeline and the reviewed uBO record', () => {
  const build = read('scripts/build-ecs-production.cjs');
  const hooks = read('scripts/ecs-production-packaging.cjs');
  const verify = read('scripts/verify-ecs-production-package.cjs');
  const fuses = read('scripts/verify-electron-fuses.mjs');
  assert.match(build, /release \? \{ \.\.\.metadata, blancRuntime: 'ecs', blancEcsRuntime: pin.version \}/);
  assert.deepEqual(require('../../scripts/build-ecs-production.cjs').configuration({ release: true }).extraMetadata, { blancRuntime: 'ecs', blancEcsRuntime: require('../../build/ecs-runtime.json').version });
  assert.match(build, /process.env.BLANC_ECS_RELEASE_PIPELINE !== '1'/);
  assert.match(build, /Internal uBlock validation cannot enter an ECS release build/);
  assert.match(build, /release \? '..\/dist' : '..\/dist-ecs'/);
  assert.match(hooks, /if \(release === internal\) throw Error/);
  assert.match(hooks, /ecsRuntime !== pin.version\) throw Error\('ECS release runtime lacks a reviewed uBO runtime record'\)/);
  assert.match(verify, /assert.equal\(metadata.blancUblockInternalValidation, undefined\)/);
  assert.match(fuses, /\[FuseV1Options.GrantFileProtocolExtraPrivileges, ecs\]/);
  assert.match(fuses, /--ecs requires a package built on the ECS runtime/);
  // VMP signing order and publication refusal are unchanged.
  assert.match(build, /publish: 'never'/);
});

// Blanc Player (owner, 2026-11-29: "Player's own names"): the same packaging,
// named after the product being built. Blanc's names come out unchanged.
test('ECS packaging names the app, its helpers and the launcher after the product being built', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../scripts/ecs-production-packaging.cjs'), 'utf8');
  assert.doesNotMatch(source, /'Blanc\.app/, 'no hard-coded Blanc.app path');
  assert.doesNotMatch(source, /Blanc Helper/, 'no hard-coded helper name');
  assert.match(source, /const name = context\.packager\.appInfo\.productFilename;/);
  assert.match(source, /`\$\{name\} Helper\.app\/Contents\/MacOS\/\$\{name\} Helper`/);
  assert.match(source, /`\$\{name\} Core Helper`/);
  // Only a product other than Blanc compiles the dispatcher with its name.
  assert.match(source, /name === 'Blanc' \? \[\] : \[`-DBLANC_APP_NAME=\$\{JSON\.stringify\(name\)\}`\]/);
  assert.match(source, /buildLauncher\([\s\S]*?name === 'Blanc' \? \{\} : \{ appName: name, executableName: context\.packager\.executableName \}\)/);
  // EVS is told which app it signs.
  assert.match(source, /'--name-hint', nameHint/);
  assert.doesNotMatch(source, /'--name-hint', 'Blanc'/);
});
