import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {check, equal} from '../../release/policy.mjs';
import {fileInfo, readIfPresent} from './files.mjs';
import {packageInfo} from './paths.mjs';
import {planUpload} from './plan-upload.mjs';

const publicKey = path.resolve(import.meta.dirname, '../keys/blanc-repository.asc');
const records = path.join(os.homedir(), 'Projects/Blanc/records');

// The retention inventory is private. Locate the owner's original by digest,
// then verify the signature and the complete inventory before trusting any path.
export function productionRecord(pointer, root = records) {
  for (const lane of ['linux-release', 'player-linux-release', 'linux-stable-release', 'player-linux-stable-release']) {
    const base = path.join(root, lane);
    const entries = readIfPresent(() => fs.readdirSync(base, {withFileTypes: true}), []);
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const work = path.join(base, entry.name);
      const signedTree = path.join(work, 'signed-tree/signed-tree.json');
      const bytes = readIfPresent(() => fs.readFileSync(signedTree));
      if (!bytes || JSON.parse(bytes).digest !== pointer.digest) continue;
      const directory = lane.startsWith('player-') ? 'approved'
        : JSON.parse(fs.readFileSync(path.join(work, 'signing-receipt.json'))).directory;
      const approved = path.resolve(work, directory);
      check(approved.startsWith(path.resolve(work) + path.sep), 'approval outside the release folder');
      return {work, signedTree, approved};
    }
  }
  check(false, 'restore the signed release records for production generation ' + pointer.generation);
}

export function verifiedJson(file, key = publicKey) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-record-'));
  try {
    const ring = path.join(home, 'public.gpg');
    const bytes = fs.readFileSync(file);
    check(spawnSync('gpg', ['--no-options', '--homedir', home, '--batch', '--dearmor', '--output', ring, key]).status === 0,
      'cannot read repository public key');
    const result = spawnSync('gpgv', ['--homedir', home, '--keyring', ring, file + '.asc', '-'], {input: bytes});
    check(result.status === 0, 'missing or invalid repository record signature');
    return JSON.parse(bytes);
  } finally { fs.rmSync(home, {recursive: true, force: true}); }
}

export async function carriedRows({signedTree, approved, pointer, packageName, dest, key}) {
  const inventory = verifiedJson(signedTree, key);
  equal(inventory.digest, pointer.digest, 'signed inventory differs from production pointer');
  planUpload(inventory, {...pointer, target: 'staging'});
  const selected = inventory.files.filter(row => packageInfo(row.path)?.name === packageName);
  const player = packageName === 'blanc-player';
  if (player && !selected.length) return [];
  const arches = player ? ['amd64', 'x86_64'] : ['aarch64', 'amd64', 'arm64', 'x86_64'];
  equal(selected.map(row => packageInfo(row.path).arch).sort(), arches, 'missing or duplicate production packages');
  check(new Set(selected.map(row => packageInfo(row.path).version)).size === 1, 'mixed production versions');
  if (dest) fs.mkdirSync(dest, {recursive: true, mode: 0o700});
  const dir = dest || fs.mkdtempSync(path.join(os.tmpdir(), 'carry-'));
  const rows = [];
  try {
    for (const row of selected) {
      const file = path.basename(row.path);
      const output = path.join(dir, file);
      fs.copyFileSync(path.join(approved, file), output, fs.constants.COPYFILE_EXCL);
      const {size, sha256} = fileInfo(output);
      // Schema 1 inventories contain only paths and hashes.
      if (row.size !== undefined) equal(size, row.size, 'production package size differs for ' + file);
      equal(sha256, row.sha256, 'production package digest differs for ' + file);
      rows.push({file, sha256, size, path: row.path});
    }
    return rows;
  } finally { if (!dest) fs.rmSync(dir, {recursive: true, force: true}); }
}

export function carryProduction(options) {
  return carriedRows({...productionRecord(options.pointer), ...options});
}
