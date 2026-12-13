import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {carriedRows, productionRecord} from './carry.mjs';
import {downloadFile, fileInfo} from './files.mjs';
import {sha256} from './plan-upload.mjs';

const player = ['deb/pool/main/b/blanc-player/blanc-player_1.56.0_amd64.deb',
  'rpm/stable/x86_64/blanc-player-1.56.0.x86_64.rpm'];
function temporary(t) {
  const dir = fs.mkdtempSync(path.join(process.platform === 'darwin' ? '/private/tmp' : os.tmpdir(), 'carry-'));
  t.after(() => fs.rmSync(dir, {force: true, recursive: true}));
  return dir;
}

test('productionRecord skips missing lanes and inventories but propagates other errors', t => {
  const root = temporary(t);
  const work = path.join(root, 'player-linux-release', '1.56.0');
  const signedTree = path.join(work, 'signed-tree/signed-tree.json');
  const pointer = {generation: 2, digest: sha256('production')};
  fs.mkdirSync(path.dirname(signedTree), {recursive: true});
  assert.throws(() => productionRecord(pointer, root), /restore/);
  fs.writeFileSync(signedTree, JSON.stringify(pointer));
  assert.deepEqual(productionRecord(pointer, root), {work, signedTree});
  fs.writeFileSync(path.join(root, 'linux-release'), 'not a directory');
  assert.throws(() => productionRecord(pointer, root), {code: 'ENOTDIR'});
});

test('repository downloads use HTTPS curl, check the transfer size and refuse to overwrite files', t => {
  const dir = temporary(t);
  const output = path.join(dir, 'package');
  fs.writeFileSync(path.join(dir, 'curl'), [
    '#!/bin/bash', 'set -eu',
    '[[ "${*:4:10}" == "--fail --silent --show-error --proto =https --max-redirs 0 --max-time 300 -o" ]]',
    'shift 13',
    '[[ "$2" == https://pkg.blanc.day/* ]]',
    'file=${2#https://pkg.blanc.day/}',
    'printf %s "$file" > "$1"',
    'if [[ "$file" == truncated ]]; then echo 99; else printf %s "${#file}"; fi', ''
  ].join('\n'), {mode: 0o700});
  const original = process.env.PATH;
  process.env.PATH = dir + path.delimiter + original;
  const download = file => downloadFile('https://pkg.blanc.day/' + file, output);
  try {
    assert.throws(() => download('truncated'), /size/);
    download(player[0]);
    assert.throws(() => download(player[1]), {code: 'EEXIST'});
    assert.deepEqual(fileInfo(output), {size: player[0].length, sha256: sha256(player[0])});
  } finally { process.env.PATH = original; }
});

test('carriedRows verifies the published Player files and refuses a changed byte, wrong pointer or unsigned tree', async t => {
  const dir = temporary(t);
  const gpg = (...args) => execFileSync('gpg', ['--no-options', '--homedir', dir, '--batch', ...args], {stdio: 'pipe'});
  t.after(() => execFileSync('gpgconf', ['--homedir', dir, '--kill', 'all']));
  gpg('--pinentry-mode', 'loopback', '--passphrase', '', '--quick-gen-key', 'Disposable carry fixture', 'rsa2048', 'sign', '1d');
  const key = path.join(dir, 'key.asc'), signedTree = path.join(dir, 'signed-tree.json');
  fs.writeFileSync(key, gpg('--armor', '--export'));
  const files = ['deb/pool/main/b/blanc-beta/blanc-beta_158.0.8127.1-1_amd64.deb', ...player]
    .map(path => ({path, sha256: sha256(path)}));
  files[1].size = player[0].length;
  const digest = sha256(files.map(f => f.sha256 + '  ' + f.path + '\n').join(''));
  fs.writeFileSync(signedTree, JSON.stringify({schema: 1, files, digest}));
  gpg('--armor', '--detach-sign', signedTree);
  const args = {signedTree, key, pointer: {generation: 2, digest, previous: []}, packageName: 'blanc-player'};
  const dest = path.join(dir, 'packages');
  const expected = player.map(p => ({path: p, file: path.basename(p), sha256: sha256(p), size: p.length}));
  assert.deepEqual(await carriedRows({...args, dest, fetchPublic: (file, output) => fs.writeFileSync(output, file)}), expected);
  for (const file of player) assert.equal(fs.readFileSync(path.join(dest, path.basename(file)), 'utf8'), file);
  let scratch;
  const fetchPublic = (file, output) => {
    scratch = path.dirname(output);
    fs.copyFileSync(path.join(dest, path.basename(file)), output);
  };
  assert.deepEqual(await carriedRows({...args, fetchPublic}), expected);
  assert.throws(() => fs.readdirSync(scratch), {code: 'ENOENT'});
  await assert.rejects(carriedRows({...args, fetchPublic(file, output) {
    fetchPublic(file, output);
    fs.writeFileSync(output, 'x' + file.slice(1));
  }}), /digest/);
  assert.throws(() => fs.readdirSync(scratch), {code: 'ENOENT'});
  await assert.rejects(carriedRows({...args, fetchPublic: (file, output) => fs.writeFileSync(output, 'short')}), /size/);
  await assert.rejects(carriedRows({...args, pointer: {...args.pointer, digest: sha256('other')}}), /pointer|generation/);
  fs.appendFileSync(signedTree, ' ');
  await assert.rejects(carriedRows(args), /signature/);
  fs.unlinkSync(signedTree + '.asc');
  await assert.rejects(carriedRows(args), /signature/);
});

test('approve leaves carried RPM bytes alone', t => {
  const dir = temporary(t);
  const beta = [1, 2].flatMap(n => ['amd64', 'arm64'].map(a => 'blanc-beta_158.0.8127.' + n + '-1_' + a + '.deb')
    .concat(['x86_64', 'aarch64'].map(a => 'blanc-beta-158.0.8127.' + n + '-1.' + a + '.rpm')));
  const files = [...beta, ...player.map(p => path.basename(p))];
  for (const folder of ['input', 'carried']) fs.mkdirSync(path.join(dir, folder));
  for (const file of files) {
    fs.writeFileSync(path.join(dir, 'input', file), file);
    if (file.startsWith('blanc-player')) fs.writeFileSync(path.join(dir, 'carried', file), file);
  }
  const sums = files.map(file => sha256(file) + '  ' + file).join('\n');
  execFileSync('bash', ['-ec', `
    work=$1
    linux=$2
    source "$linux/repository/fixtures/signing-env.sh"
    printf '%s\\n' '#!/bin/bash' 'echo signed >> "\${@: -1}"' > "$work/bin/rpmsign"
    printf '%s\\n' '#!/bin/bash' 'echo " Header RSA/SHA256 Signature, key ID 1: OK"' > "$work/bin/rpmkeys"
    chmod +x "$work/bin/rpmkeys" "$work/bin/rpmsign"
    "$work/linux/owner/repository-approve.command" "$work/input" "$work/approved" "$3" "$work/carried"
  `, '_', dir, path.resolve(import.meta.dirname, '..'), sums], {stdio: 'pipe'});
  const approved = JSON.parse(fs.readFileSync(path.join(dir, 'approved/approved-packages.json')));
  for (const row of approved.player.packages) assert.equal(row.sha256, sha256(row.file));
  for (const row of approved.packages.filter(p => p.file.endsWith('.rpm'))) assert.notEqual(row.sha256, sha256(row.file));
});
