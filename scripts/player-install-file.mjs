#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

function filenames(version) {
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a stable Player version.');
  return {
    'mac-arm64': `Blanc-Player-${version}-arm64-mac.zip`,
    'windows-x64': `Blanc-Player-Setup-${version}.exe`,
  };
}

function checkSize(size) {
  if (!Number.isSafeInteger(size) || size < 1 || size >= 400_000_000) throw new Error('Expected a nonempty download under 400 MB.');
}

export function buildInstallFile({ version, assets }) {
  const files = {};
  const names = filenames(version);
  if (assets.length !== Object.keys(names).length) throw new Error('Expected two Player downloads.');
  for (const [platform, name] of Object.entries(names)) {
    const asset = assets.find((entry) => entry.platform === platform);
    if (asset?.name !== name) throw new Error(`Expected ${name} for ${platform}.`);
    const { size, sha256 } = asset;
    checkSize(size);
    if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) throw new Error(`Invalid SHA-256 for ${name}.`);
    files[platform] = { url: `https://github.com/bnfy/blanc-player/releases/download/v${version}/${name}`, size, sha256 };
  }
  return Buffer.from(JSON.stringify({ schemaVersion: 1, version, files }, null, 2) + '\n');
}

export function signInstallFile(bytes, privateKeyPem) {
  const key = crypto.createPrivateKey(privateKeyPem);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Expected an Ed25519 signing key.');
  return crypto.sign(null, bytes, key).toString('base64');
}

export function verifyInstallFile({ bytes, signature, publicKeyPem }) {
  const key = crypto.createPublicKey(publicKeyPem);
  const raw = Buffer.from(signature, 'base64');
  if (key.asymmetricKeyType !== 'ed25519' || raw.toString('base64') !== signature.trim() ||
      !crypto.verify(null, bytes, key, raw)) throw new Error('Invalid Player install signature.');
  const file = JSON.parse(bytes);
  // Require exactly the canonical schema, including the two pinned download URLs.
  const assets = Object.entries(file.files).map(([platform, { url, size, sha256 }]) =>
    ({ platform, name: url.split('/').pop(), size, sha256 }));
  if (!bytes.equals(buildInstallFile({ version: file.version, assets }))) throw new Error('Invalid Player install file.');
  return file;
}

function main() {
  const { values: { version, dir, out } } = parseArgs({
    options: { version: { type: 'string' }, dir: { type: 'string' }, out: { type: 'string' } },
  });
  const assets = Object.entries(filenames(version)).map(([platform, name]) => {
    const file = path.join(dir, name);
    checkSize(fs.statSync(file).size);
    const data = fs.readFileSync(file);
    return { platform, name, size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') };
  });
  const bytes = buildInstallFile({ version, assets });
  const publicKeyPem = fs.readFileSync(new URL('../build/player-install-key.pub', import.meta.url), 'utf8');
  const signature = signInstallFile(bytes, fs.readFileSync(0));
  verifyInstallFile({ bytes, signature, publicKeyPem });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'player-install.json'), bytes, { flag: 'wx' });
  fs.writeFileSync(path.join(out, 'player-install.json.sig'), signature + '\n', { flag: 'wx' });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch {
    console.error('Could not sign and verify the Player install file. Check the staged downloads, keys and output folder.');
    process.exitCode = 1;
  }
}
