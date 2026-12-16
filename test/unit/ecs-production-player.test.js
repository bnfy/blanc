'use strict';
// Blanc Player builds through the ECS production builder, the only path with
// protected video (owner, 2026-11-29): Player's identity on top of every ECS
// setting. Blanc's ECS configuration does not change.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { configuration } = require('../../scripts/build-ecs-production.cjs');
const player = require('../../build/player.config.cjs');
const pin = require('../../build/ecs-runtime.json');

test('Player\'s ECS release configuration is Player\'s identity on ECS', () => {
  const config = configuration({ release: true, flavor: 'player' });
  const blanc = configuration({ release: true });
  for (const key of ['appId', 'productName', 'publish', 'protocols', 'nsis', 'dmg']) assert.deepEqual(config[key], player[key], key);
  assert.deepEqual(config.extraMetadata, { ...player.extraMetadata, blancRuntime: 'ecs', blancEcsRuntime: pin.version });
  assert.equal(config.mac.provisioningProfile, undefined);
  assert.equal(config.mac.entitlements, player.mac.entitlements);
  assert.equal(config.linux.executableName, 'blanc-player');
  for (const key of ['electronVersion', 'directories', 'electronFuses', 'beforePack', 'afterPack', 'afterSign']) {
    assert.deepEqual(config[key], blanc[key], key);
  }
  // A fresh closure per call; the same runtime source.
  assert.equal(String(config.electronDist), String(blanc.electronDist));
});

test('Blanc\'s ECS configuration keeps Blanc\'s identity', () => {
  const config = configuration({ release: true });
  assert.equal(config.appId, 'me.bnfy.bowser');
  assert.equal(config.productName, 'Blanc');
  assert.deepEqual(config.extraMetadata, { blancRuntime: 'ecs', blancEcsRuntime: pin.version });
});

test('the builder accepts --flavor player and refuses an Intel Player', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../scripts/build-ecs-production.cjs'), 'utf8');
  assert.match(source, /'--flavor', 'player'/);
  assert.match(source, /Blanc Player ships for Apple Silicon only/);
});

// electron-builder deep-merges a configuration *object* onto package.json's
// build, concatenating arrays and keeping keys the object deletes: Player's
// empty protocols and missing provisioning profile would come back as Blanc's
// (caught by the after-pack no-browser-role check, 2026-11-29). A
// configuration *file* is read alone, so Player's build passes one.
test('Player\'s ECS build hands electron-builder a configuration file, never an object', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../scripts/build-ecs-production.cjs'), 'utf8');
  assert.match(source, /config: flavor === 'player' \? path\.join\(__dirname, '\.\.\/build\/player-ecs\.config\.cjs'\) : configuration\(\{ release \}\)/);
  const file = path.join(__dirname, '../../build/player-ecs.config.cjs');
  delete require.cache[file];
  process.env.BLANC_ECS_RELEASE = '1';
  try {
    const config = require(file);
    assert.equal(config.appId, 'me.bnfy.blanc.player');
    assert.deepEqual(config.protocols, []);
    assert.equal(config.mac.provisioningProfile, undefined);
    assert.equal(config.extraMetadata.blancEcsUblockQualification, undefined, 'release mode from BLANC_ECS_RELEASE');
  } finally { delete process.env.BLANC_ECS_RELEASE; delete require.cache[file]; }
});

test('a Windows ECS build still refuses to build unsigned, checked when building', () => {
  const { requireWindowsSigning } = require('../../scripts/build-ecs-production.cjs');
  assert.throws(() => requireWindowsSigning({}), /complete Windows signing configuration/);
  assert.throws(() => requireWindowsSigning({ AZURE_TENANT_ID: 'x', CSC_LINK: 'x' }), /complete Windows signing configuration/);
  assert.equal(requireWindowsSigning({ CSC_LINK: 'x', CSC_KEY_PASSWORD: 'y' }), 'csc');
  const azure = Object.fromEntries(['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET', 'AZURE_ENDPOINT',
    'AZURE_CODE_SIGNING_ACCOUNT', 'AZURE_CERT_PROFILE', 'AZURE_PUBLISHER_NAME'].map((key) => [key, 'x']));
  assert.equal(requireWindowsSigning(azure), 'azure');
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../scripts/build-ecs-production.cjs'), 'utf8');
  assert.ok(source.indexOf("if (process.platform === 'win32') requireWindowsSigning();") < source.indexOf('await build('), 'checked before building');
});
