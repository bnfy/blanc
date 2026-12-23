'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const script = path.resolve(__dirname, '../../scripts/player-install-file.mjs');
const load = () => import('../../scripts/player-install-file.mjs');
const version = '1.56.0';
const assets = [
  { platform: 'mac-arm64', name: 'Blanc-Player-1.56.0-arm64-mac.zip', size: 3, sha256: 'a'.repeat(64) },
  { platform: 'windows-x64', name: 'Blanc-Player-Setup-1.56.0.exe', size: 4, sha256: 'b'.repeat(64) },
];
function keys() {
  return crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

test('builds the file from the staged Mac zip and Windows installer in stable order', async () => {
  const { buildInstallFile } = await load();
  const bytes = buildInstallFile({ version, assets: [...assets].reverse() });
  const expected = {
    schemaVersion: 1, version,
    files: {
      'mac-arm64': { url: 'https://github.com/bnfy/blanc-player/releases/download/v1.56.0/Blanc-Player-1.56.0-arm64-mac.zip', size: 3, sha256: assets[0].sha256 },
      'windows-x64': { url: 'https://github.com/bnfy/blanc-player/releases/download/v1.56.0/Blanc-Player-Setup-1.56.0.exe', size: 4, sha256: assets[1].sha256 },
    },
  };
  assert.deepEqual(bytes, Buffer.from(JSON.stringify(expected, null, 2) + '\n'));
});

test('refuses other platforms, missing or duplicate files, unsafe names, hashes and sizes', async () => {
  const { buildInstallFile } = await load();
  const build = (list) => buildInstallFile({ version, assets: list });
  for (const change of [
    { platform: 'linux' }, { platform: 'unknown' }, { name: 'Blanc-1.56.0-arm64-mac.zip' },
    { sha256: 'x'.repeat(64) }, { sha256: 'abc' }, { size: 0 }, { size: 1.5 }, { size: 400_000_001 },
  ]) assert.throws(() => build([{ ...assets[0], ...change }, assets[1]]));
  assert.throws(() => build([assets[0]]));
  assert.throws(() => build([...assets, assets[0]]));
  assert.throws(() => buildInstallFile({ version: '../other', assets }));
});

test('checks the exact signed bytes, signer and schema', async () => {
  const { buildInstallFile, signInstallFile, verifyInstallFile } = await load();
  const { privateKey, publicKey } = keys();
  const bytes = buildInstallFile({ version, assets });
  const signature = signInstallFile(bytes, privateKey);
  const input = { bytes, signature, publicKeyPem: publicKey };
  assert.deepEqual(verifyInstallFile(input), JSON.parse(bytes));
  assert.throws(() => verifyInstallFile({ ...input, bytes: Buffer.from(JSON.stringify(JSON.parse(bytes))) }));
  assert.throws(() => verifyInstallFile({ ...input, publicKeyPem: keys().publicKey }));
  assert.throws(() => verifyInstallFile({ ...input, signature: signature + '?' }));
  const bad = Buffer.from(bytes.toString().replace('github.com', 'example.org'));
  assert.throws(() => verifyInstallFile({ ...input, bytes: bad, signature: signInstallFile(bad, privateKey) }));
});

test('the CLI hashes staged files, reads the key from stdin and never prints it', async (t) => {
  const { verifyInstallFile } = await load();
  const { privateKey, publicKey } = keys();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'install-fixture-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // Run an isolated copy with only a throwaway public key.
  const cli = path.join(dir, 'scripts', path.basename(script));
  const out = path.join(dir, 'install');
  fs.mkdirSync(path.dirname(cli));
  fs.copyFileSync(script, cli);
  fs.mkdirSync(path.join(dir, 'build'));
  fs.writeFileSync(path.join(dir, 'build', 'player-install-key.pub'), publicKey);
  for (const { name } of assets) fs.writeFileSync(path.join(dir, name), name);
  const run = (input) => {
    const result = spawnSync(process.execPath, [cli, '--version', version, '--dir', dir, '--out', out], { input, encoding: 'utf8' });
    assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE KEY/);
    return result.status;
  };
  assert.notEqual(run(keys().privateKey), 0);
  assert.equal(fs.existsSync(out), false);
  assert.equal(run(privateKey), 0);
  const file = verifyInstallFile({
    bytes: fs.readFileSync(path.join(out, 'player-install.json')),
    signature: fs.readFileSync(path.join(out, 'player-install.json.sig'), 'utf8'),
    publicKeyPem: publicKey,
  });
  for (const { name, platform } of assets) {
    assert.equal(file.files[platform].size, name.length);
    assert.equal(file.files[platform].sha256, crypto.createHash('sha256').update(name).digest('hex'));
  }
});

test('the one-time command protects the private key and refuses replacement', () => {
  const source = fs.readFileSync(path.join(path.dirname(script), 'make-player-install-key.command'), 'utf8');
  assert.match(source, /trap .*rm .*EXIT/);
  assert.match(source, /op item list --vault Dev/);
  assert.match(source, /-e "\$public"/);
  assert.match(source, /CONCEALED/);
  assert.match(source, /op item create .*--template/);
  // op refuses a category given both in the template and as a flag.
  assert.doesNotMatch(source, /op item create .*--category/);
  assert.doesNotMatch(source, /echo "\$PRIVATE|cat .*private/i);
});
