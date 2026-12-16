#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i];
    if (!value.startsWith('--')) throw new Error(`unexpected argument: ${value}`);
    const key = value.slice(2);
    args[key] = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const directory = path.resolve(args.dir ?? '');
const version = args.version;
const platforms = new Set((args.platforms ?? 'mac,windows,linux').split(',').filter(Boolean));
const macArches = new Set((args['mac-arches'] ?? 'arm64,x64').split(',').filter(Boolean));
const allowedPlatforms = new Set(['mac', 'windows', 'linux']);
const allowedMacArches = new Set(['arm64', 'x64']);
// Blanc Player (spec docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md)
// is the same source under its own names (build/player.config.cjs). Its
// Linux packages use lowercase names and its Mac build is Apple Silicon only.
const flavor = args.flavor ?? 'blanc';
if (flavor !== 'blanc' && flavor !== 'player') throw new Error(`unknown flavor: ${flavor}`);
const prefix = flavor === 'player' ? 'Blanc-Player' : 'Blanc';

if (!version || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error('a valid --version is required');
}
if (!fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
  throw new Error(`artifact directory not found: ${directory}`);
}
for (const platform of platforms) {
  if (!allowedPlatforms.has(platform)) throw new Error(`unknown platform: ${platform}`);
}
if (!platforms.has('mac')) throw new Error('the local release path requires mac');
if (!macArches.size) throw new Error('at least one mac architecture is required');
for (const arch of macArches) {
  if (!allowedMacArches.has(arch)) throw new Error(`unknown mac architecture: ${arch}`);
}
if (flavor === 'player' && (macArches.size !== 1 || !macArches.has('arm64'))) {
  throw new Error('Blanc Player ships Apple Silicon only: --mac-arches must be arm64');
}

const expected = new Set(['latest-mac.yml']);
if (macArches.has('arm64')) {
  expected.add(`${prefix}-${version}-arm64-mac.zip`);
  expected.add(`${prefix}-${version}-arm64-mac.zip.blockmap`);
  expected.add(`${prefix}-${version}-arm64.dmg`);
  expected.add(`${prefix}-${version}-arm64.dmg.blockmap`);
}
if (macArches.has('x64')) {
  expected.add(`Blanc-${version}-mac.zip`);
  expected.add(`Blanc-${version}-mac.zip.blockmap`);
  expected.add(`Blanc-${version}.dmg`);
  expected.add(`Blanc-${version}.dmg.blockmap`);
}
if (platforms.has('windows')) {
  expected.add(`${prefix}-Setup-${version}.exe`);
  expected.add(`${prefix}-Setup-${version}.exe.blockmap`);
  expected.add('windows-signature.json');
  expected.add('latest.yml');
}
if (platforms.has('linux')) {
  if (flavor === 'player') {
    expected.add(`blanc-player_${version}_amd64.deb`);
    expected.add(`blanc-player-${version}.x86_64.rpm`);
  } else {
    expected.add(`${prefix}-${version}.AppImage`);
    expected.add('latest-linux.yml');
  }
}

const sumsFile = path.join(directory, 'SHA256SUMS');
const hasReleaseManifest = fs.existsSync(sumsFile);
const sbomName = `${prefix}-${version}.cdx.json`;
const signatureName = 'SHA256SUMS.sigstore.json';
if (hasReleaseManifest) {
  expected.add(sbomName);
  expected.add(signatureName);
}

const actual = fs.readdirSync(directory, { withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => entry.name);
const allowed = new Set([...expected, 'SHA256SUMS', sbomName, signatureName]);
const missing = [...expected].filter((name) => !actual.includes(name));
const unexpected = actual.filter((name) => !allowed.has(name));
if (missing.length || unexpected.length) {
  if (missing.length) console.error(`missing artifacts:\n  ${missing.join('\n  ')}`);
  if (unexpected.length) console.error(`unexpected artifacts:\n  ${unexpected.join('\n  ')}`);
  process.exit(1);
}

for (const name of expected) {
  const size = fs.statSync(path.join(directory, name)).size;
  if (size <= 0) throw new Error(`empty artifact: ${name}`);
}

if (platforms.has('windows')) {
  const attestation = JSON.parse(
    fs.readFileSync(path.join(directory, 'windows-signature.json'), 'utf8')
  );
  const installerName = `${prefix}-Setup-${version}.exe`;
  const installerDigest = crypto.createHash('sha256')
    .update(fs.readFileSync(path.join(directory, installerName)))
    .digest('hex');
  if (
    attestation.schemaVersion !== 1
    || attestation.artifact !== installerName
    || attestation.signed !== true
    || attestation.status !== 'Valid'
    || typeof attestation.publisher !== 'string'
    || !attestation.publisher
    || !/^[a-f0-9]{64}$/.test(attestation.sha256 ?? '')
    || attestation.sha256 !== installerDigest
    || typeof attestation.timestampAuthority !== 'string'
    || !attestation.timestampAuthority
  ) throw new Error('invalid Windows signature attestation');
}

if (fs.existsSync(sumsFile)) {
  const sbom = JSON.parse(fs.readFileSync(path.join(directory, sbomName), 'utf8'));
  // Player packages the same runtime SBOM as Blanc (one source tree), so its
  // inventory names the application Blanc too.
  if (
    sbom.bomFormat !== 'CycloneDX'
    || sbom.specVersion !== '1.6'
    || sbom.metadata?.component?.name !== 'Blanc'
    || sbom.metadata?.component?.version !== version
    || !Array.isArray(sbom.components)
    || sbom.components.length === 0
  ) {
    throw new Error('invalid CycloneDX SBOM');
  }
  const sums = new Map(
    fs.readFileSync(sumsFile, 'utf8').trim().split('\n').filter(Boolean).map((line) => {
      const match = line.match(/^([0-9a-f]{64})  (.+)$/);
      if (!match) throw new Error(`malformed SHA256SUMS line: ${line}`);
      return [match[2], match[1]];
    })
  );
  const checksummed = new Set([...expected].filter((name) => name !== signatureName));
  for (const name of checksummed) {
    const bytes = fs.readFileSync(path.join(directory, name));
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sums.get(name) !== digest) throw new Error(`checksum mismatch: ${name}`);
  }
  const extraSums = [...sums.keys()].filter((name) => !checksummed.has(name));
  if (extraSums.length) throw new Error(`checksums include unexpected files: ${extraSums.join(', ')}`);
}

console.log(
  `${flavor === 'player' ? 'Blanc Player ' : ''}release manifest OK — ${expected.size} artifacts for ${[...platforms].join(', ')} (mac: ${[...macArches].join(', ')})`
);
