#!/usr/bin/env node
// Writes the file that tells Blanc 1 about Blanc 2 (spec
// docs/superpowers/specs/2026-12-28-blanc-1-to-blanc-2-upgrade-design.md).
//
//   set mac|windows --version 2.0.0 --file PATH --url URL SIGN-INS PASSKEYS
//   set linux --version 2.0.0 --deb COMMAND --rpm COMMAND SIGN-INS PASSKEYS
//   share mac|windows|linux 0-100
//   show
//
// SIGN-INS is --sign-ins or --no-sign-ins, and PASSKEYS is --passkeys or
// --no-passkeys. Blanc 1 tells people so: say they move only where it's proven.
//
// `set` always starts paused: a share of 0 offers Blanc 2 to nobody, not even
// to people who ask. The file is read back with the rules Blanc 1 uses, so one
// it would refuse is never written. Deploy the website to publish it.
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { parseOffer } = createRequire(import.meta.url)('../src/main/blanc-2-offer.js');
const PLATFORMS = { mac: 'darwin', windows: 'win32', linux: 'linux' };
const DEFAULT_DIR = fileURLToPath(new URL('../site/public/updates/blanc-2/', import.meta.url));

function read(dir, name) {
  try {
    return JSON.parse(readFileSync(path.join(dir, `${name}.json`), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

function write(dir, name, offer) {
  const text = `${JSON.stringify(offer, null, 2)}\n`;
  if (!parseOffer(text, { platform: PLATFORMS[name] })) throw new Error(`Blanc 1 would refuse this offer, so it was not written:\n${text}`);
  mkdirSync(dir, { recursive: true });
  const temporary = path.join(dir, `.${name}.${process.pid}.tmp`);
  writeFileSync(temporary, text);
  renameSync(temporary, path.join(dir, `${name}.json`));
}

async function describeFile(file, url) {
  if (!file || !url) throw new Error('set needs --file and --url.');
  // Two different names mean the hash of one file and the address of another.
  if (path.posix.basename(url) !== path.basename(file)) throw new Error('--file and --url name different files.');
  const hash = createHash('sha512');
  let size = 0;
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk);
    size += chunk.length;
  }
  return { url, size, sha512: hash.digest('base64') };
}

async function main() {
  const { positionals: [command, name, share], values } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
      version: { type: 'string' }, file: { type: 'string' }, url: { type: 'string' },
      deb: { type: 'string' }, rpm: { type: 'string' },
      'sign-ins': { type: 'boolean' }, passkeys: { type: 'boolean' },
      dir: { type: 'string', default: DEFAULT_DIR },
    },
  });
  const { dir } = values;
  if (command === 'show') {
    for (const platform of Object.keys(PLATFORMS)) {
      const offer = read(dir, platform);
      console.log(`${platform}: ${offer ? `Blanc ${offer.version}, share ${offer.share}` : 'no offer'}`);
    }
    return;
  }
  if (command !== 'set' && command !== 'share') throw new Error('Use set, share or show.');
  if (!Object.hasOwn(PLATFORMS, name ?? '')) throw new Error('The platform is mac, windows or linux.');
  if (command === 'share') {
    const offer = read(dir, name);
    if (!offer) throw new Error(`${name} has no offer yet.`);
    if (!/^\d{1,3}$/.test(share ?? '')) throw new Error('The share is a whole number from 0 to 100.');
    write(dir, name, { ...offer, share: Number(share) });
  } else {
    if (values['sign-ins'] === undefined || values.passkeys === undefined) {
      throw new Error('Say what moves: --sign-ins or --no-sign-ins, and --passkeys or --no-passkeys.');
    }
    write(dir, name, {
      schema: 1,
      version: values.version,
      share: 0,
      signIns: values['sign-ins'],
      passkeys: values.passkeys,
      ...(name === 'linux'
        ? { commands: { deb: values.deb, rpm: values.rpm } }
        : { file: await describeFile(values.file, values.url) }),
    });
  }
  const offer = read(dir, name);
  console.log(`${name}: Blanc ${offer.version}, share ${offer.share}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
