'use strict';
// ECS build using the ordinary production entrypoint, browser identity,
// profile layout and package hooks. Never calls a publisher: scripts/release.sh
// and the native release workflow stage its artifacts themselves.
//
// Default (qualification) mode writes dist-ecs/ with the internal uBO
// qualification markers. --release (used only by the release pipeline) writes
// dist/ with no internal markers, so uBO ships only under its public
// distribution clearance and the reviewed ECS runtime record.
const path = require('node:path');
const base = require('../package.json');
const pin = require('../build/ecs-runtime.json');
const hooks = require('./ecs-production-packaging.cjs');
const { prepareEcsRuntime } = require('./prepare-ecs-runtime.cjs');
// flavor 'player': Blanc Player's identity (build/player.config.cjs) on every
// ECS setting, the only path with protected video (owner, 2026-11-29).
function configuration({ release = false, flavor = 'blanc' } = {}) {
  const source = flavor === 'player' ? require('../build/player.config.cjs') : base.build;
  const metadata = source.extraMetadata ?? {};
  const config = { ...source, electronVersion: pin.version,
    electronDist: async options => (await prepareEcsRuntime(options.platformName, options.arch)).directory,
    directories: { output: path.join(__dirname, release ? '../dist' : '../dist-ecs') },
    extraMetadata: release ? { ...metadata, blancRuntime: 'ecs', blancEcsRuntime: pin.version }
      : { ...metadata, blancRuntime: 'ecs', blancEcsRuntime: pin.version, blancEcsUblockQualification: true },
    electronFuses: { ...source.electronFuses, grantFileProtocolExtraPrivileges: true },
    beforePack: hooks.beforePack, afterPack: hooks.afterPack, afterSign: hooks.afterSign,
  };
  if (process.platform === 'win32' && AZURE_KEYS.every(key => process.env[key])) config.win = { ...source.win, azureSignOptions: {
    publisherName: process.env.AZURE_PUBLISHER_NAME, endpoint: process.env.AZURE_ENDPOINT,
    certificateProfileName: process.env.AZURE_CERT_PROFILE, codeSigningAccountName: process.env.AZURE_CODE_SIGNING_ACCOUNT,
  } };
  return config;
}
const AZURE_KEYS = ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET', 'AZURE_ENDPOINT',
  'AZURE_CODE_SIGNING_ACCOUNT', 'AZURE_CERT_PROFILE', 'AZURE_PUBLISHER_NAME'];
// A Windows build signs through Azure Trusted Signing or a complete CSC pair,
// never unsigned. Checked when building, so reading the configuration (tests,
// the Player configuration file) needs no credentials.
function requireWindowsSigning(env = process.env) {
  if (AZURE_KEYS.every(key => env[key])) return 'azure';
  if (env.CSC_LINK && env.CSC_KEY_PASSWORD) return 'csc';
  throw Error('A complete Windows signing configuration is required');
}
async function main() {
  const args = process.argv.slice(2);
  const flavorAt = args.indexOf('--flavor');
  const flavor = flavorAt === -1 ? 'blanc' : args[flavorAt + 1];
  if (flavorAt !== -1 && flavor !== 'player') throw Error("Only '--flavor', 'player' is accepted");
  if (flavorAt !== -1) args.splice(flavorAt, 2);
  if (args.some(arg => !['--dir', '--arm64', '--x64', '--mac', '--win', '--linux', '--release'].includes(arg))) throw Error('Only explicit platform/architecture, --dir and --release are accepted; publication is forbidden');
  const release = args.includes('--release');
  const archArgs = args.filter(arg => ['--arm64', '--x64'].includes(arg));
  if (args.filter(arg => ['--mac', '--win', '--linux'].includes(arg)).length > 1) throw Error('Choose exactly one platform');
  // One release build must carry both Mac architectures so electron-builder
  // writes a single latest-mac.yml listing both; qualification builds stay
  // one architecture at a time.
  if (archArgs.length > 1 && !(release && args.includes('--mac'))) throw Error('Choose exactly one architecture');
  if (release && args.includes('--dir')) throw Error('Release builds produce installers, not --dir output');
  if (release && process.env.BLANC_UBLOCK_INTERNAL_BUILD === '1') throw Error('Internal uBlock validation cannot enter an ECS release build');
  if (release && process.env.BLANC_ECS_RELEASE_PIPELINE !== '1') throw Error('ECS release builds run only from the release pipeline');
  const { build, Platform, Arch } = require('electron-builder');
  const platform = args.includes('--win') ? Platform.WINDOWS : args.includes('--linux') ? Platform.LINUX
    : args.includes('--mac') ? Platform.MAC : { darwin: Platform.MAC, win32: Platform.WINDOWS, linux: Platform.LINUX }[process.platform];
  if (!platform) throw Error('Unsupported host platform');
  const arches = archArgs.length ? archArgs.map(arg => Arch[arg.slice(2)]) : [Arch[process.arch]];
  if (flavor === 'player' && platform === Platform.MAC && arches.some(arch => arch !== Arch.arm64)) {
    throw Error('Blanc Player ships for Apple Silicon only; Intel Macs keep Electron Blanc');
  }
  if (process.platform === 'win32') requireWindowsSigning();
  if (release) process.env.BLANC_ECS_RELEASE = '1';
  else process.env.BLANC_UBLOCK_INTERNAL_BUILD = '1';
  // Player passes a file: electron-builder merges an object onto package.json's
  // build (build/player-ecs.config.cjs explains).
  await build({ config: flavor === 'player' ? path.join(__dirname, '../build/player-ecs.config.cjs') : configuration({ release }), publish: 'never',
    targets: platform.createTarget(args.includes('--dir') ? ['dir'] : undefined, ...arches) });
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { configuration, requireWindowsSigning };
