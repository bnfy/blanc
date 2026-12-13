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
  assert.deepEqual(productionRecord(pointer, root), {work, signedTree, approved: path.join(work, 'approved')});
  fs.writeFileSync(path.join(root, 'linux-release'), 'not a directory');
  assert.throws(() => productionRecord(pointer, root), {code: 'ENOTDIR'});
});

test('a Beta record requires the approval directory from its signing receipt', t => {
  const root = temporary(t), work = path.join(root, 'linux-release', '158.0.8127.905');
  const signedTree = path.join(work, 'signed-tree/signed-tree.json');
  const pointer = {generation: 905, digest: sha256('production')};
  fs.mkdirSync(path.dirname(signedTree), {recursive: true});
  fs.writeFileSync(signedTree, JSON.stringify(pointer));
  const receipt = path.join(work, 'signing-receipt.json');
  assert.throws(() => productionRecord(pointer, root), {code: 'ENOENT'});
  fs.writeFileSync(receipt, JSON.stringify({directory: '../other'}));
  assert.throws(() => productionRecord(pointer, root), /outside/);
  const directory = 'approval-fixture/packages';
  fs.writeFileSync(receipt, JSON.stringify({directory}));
  assert.deepEqual(productionRecord(pointer, root), {work, signedTree, approved: path.join(work, directory)});
});

test('staging downloads use HTTPS curl, check the transfer size and refuse to overwrite files', t => {
  const dir = temporary(t);
  const output = path.join(dir, 'package');
  fs.writeFileSync(path.join(dir, 'curl'), [
    '#!/bin/bash', 'set -eu',
    '[[ "${*:4:10}" == "--fail --silent --show-error --proto =https --max-redirs 0 --max-time 300 -o" ]]',
    'shift 13',
    '[[ "$2" == https://pkg-staging.blanc.day/* ]]',
    'file=${2#https://pkg-staging.blanc.day/}',
    'printf %s "$file" > "$1"',
    'if [[ "$file" == truncated ]]; then echo 99; else printf %s "${#file}"; fi', ''
  ].join('\n'), {mode: 0o700});
  const original = process.env.PATH;
  process.env.PATH = dir + path.delimiter + original;
  const download = file => downloadFile('https://pkg-staging.blanc.day/' + file, output);
  try {
    assert.throws(() => download('truncated'), /size/);
    download(player[0]);
    assert.throws(() => download(player[1]), {code: 'EEXIST'});
    assert.deepEqual(fileInfo(output), {size: player[0].length, sha256: sha256(player[0])});
  } finally { process.env.PATH = original; }
});

test('carriedRows copies approved Player files exclusively and rejects missing or altered bytes and invalid records', async t => {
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
  const approved = path.join(dir, 'approved');
  fs.mkdirSync(approved);
  const args = {signedTree, approved, key, pointer: {generation: 2, digest, previous: []}, packageName: 'blanc-player'};
  const dest = path.join(dir, 'packages');
  const expected = player.map(p => ({path: p, file: path.basename(p), sha256: sha256(p), size: p.length}));
  await assert.rejects(carriedRows(args), {code: 'ENOENT'});
  for (const file of player) fs.writeFileSync(path.join(approved, path.basename(file)), file);
  assert.deepEqual(await carriedRows({...args, dest}), expected);
  await assert.rejects(carriedRows({...args, dest}), {code: 'EEXIST'});
  assert.deepEqual(await carriedRows(args), expected);
  const source = path.join(approved, expected[0].file);
  fs.writeFileSync(source, 'x' + player[0].slice(1));
  await assert.rejects(carriedRows(args), /digest/);
  fs.writeFileSync(source, 'short');
  await assert.rejects(carriedRows(args), /size/);
  for (const file of player) assert.equal(fs.readFileSync(path.join(dest, path.basename(file)), 'utf8'), file);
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
