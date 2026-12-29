'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { extractFile } = require('@electron/asar');
const { getCurrentFuseWire, FuseV1Options } = require('@electron/fuses');
const base = require('../package.json');
const pin = require('../build/ecs-runtime.json');
const { flavorOf } = require('../src/main/flavor');
// The packaged main executable: Blanc's, or Blanc Player's (its own names on
// every platform, build/player.config.cjs). The flavor comes from the packaged
// package.json, the same value the app reads, so the names can't disagree.
function packagedExecutable(app, metadata, platform = process.platform) {
  const flavor = flavorOf(metadata);
  if (flavor === 'player' && (metadata.blancFlavor !== 'player' || metadata.productName !== 'Blanc Player')) {
    throw Error('Packaged flavor is ambiguous: a non-Blanc package must be Blanc Player with blancFlavor player');
  }
  const name = flavor === 'player' ? 'Blanc Player' : 'Blanc';
  if (platform === 'darwin') return path.join(app, 'Contents/MacOS', name);
  if (platform === 'win32') return path.join(app, `${name}.exe`);
  return path.join(app, flavor === 'player' ? 'blanc-player' : 'blanc');
}
async function verify(app, { release = false } = {}) {
  const mac = process.platform === 'darwin';
  const resources = path.join(app, mac ? 'Contents/Resources' : 'resources');
  const metadata = JSON.parse(extractFile(path.join(resources, 'app.asar'), 'package.json'));
  assert.equal(metadata.blancRuntime, 'ecs');
  assert.equal(metadata.blancEcsRuntime, pin.version);
  if (release) {
    // Public ECS: no internal markers; uBO only under distribution clearance
    // and the reviewed ECS runtime record.
    assert.equal(metadata.blancEcsUblockQualification, undefined);
    assert.equal(metadata.blancUblockInternalValidation, undefined);
    assert.equal(require('../src/main/ublock-platforms.json').ecsRuntime, pin.version);
  } else {
    assert.equal(metadata.blancEcsUblockQualification, true);
    assert.equal(metadata.blancUblockInternalValidation, true);
  }
  assert.equal(metadata.blancUblockBundled, true);
  // Blanc Player has its own npm name (build/player.config.cjs).
  assert.equal(metadata.name, flavorOf(metadata) === 'player' ? 'blanc-player' : base.name);
  assert.equal(metadata.main, base.main);
  assert.equal(pin.archives[metadata.blancEcsTarget], metadata.blancEcsArchiveSha256);
  if (process.platform === 'linux') {
    assert.equal(metadata.blancEcsNativePatch?.experimental, true);
    assert.equal(metadata.blancEcsNativePatch?.patchedSha256, metadata.blancEcsFrameworkSha256);
  }
  const executable = packagedExecutable(app, metadata);
  const wire = await getCurrentFuseWire(executable);
  assert.equal(wire.version, '1');
  for (const [key, expected] of Object.entries({ ...base.build.electronFuses, grantFileProtocolExtraPrivileges: true })) {
    const name = key[0].toUpperCase() + key.slice(1);
    assert.equal(typeof FuseV1Options[name], 'number', `Unknown configured fuse: ${name}`);
    assert.equal(wire[FuseV1Options[name]], expected ? 49 : 48, name);
  }
  require('./verify-packaged-compliance').verifyPackagedCompliance(resources);
  console.log('ECS integration identity, archive pin, uBO payload, runtime SBOM and final fuse wire verified.');
}
if (require.main === module) {
  const args = process.argv.slice(2);
  const release = args[0] === '--release';
  const target = release ? args[1] : args[0];
  if (!target || args.length !== (release ? 2 : 1)) { console.error('usage: verify-ecs-production-package.cjs [--release] <app>'); process.exitCode = 1; }
  else verify(path.resolve(target), { release }).catch(error => { console.error(error); process.exitCode = 1; });
}
module.exports = { verify, packagedExecutable };
