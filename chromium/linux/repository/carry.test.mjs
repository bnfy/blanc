import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {sha256} from './plan-upload.mjs';

const player = ['deb/pool/main/b/blanc-player/blanc-player_1.56.0_amd64.deb',
  'rpm/stable/x86_64/blanc-player-1.56.0.x86_64.rpm'];
function temporary(t) {
  const dir = fs.mkdtempSync(path.join(process.platform === 'darwin' ? '/private/tmp' : os.tmpdir(), 'carry-'));
  t.after(() => fs.rmSync(dir, {force: true, recursive: true}));
  return dir;
}

test('carriedRows verifies the published Player files and refuses a changed byte, wrong pointer or unsigned tree', async t => {
  const {carriedRows} = await import('./carry.mjs');
  const dir = temporary(t);
  const gpg = (...args) => execFileSync('gpg', ['--no-options', '--homedir', dir, '--batch', ...args], {stdio: 'pipe'});
  t.after(() => execFileSync('gpgconf', ['--homedir', dir, '--kill', 'all']));
  gpg('--pinentry-mode', 'loopback', '--passphrase', '', '--quick-gen-key', 'Disposable carry fixture', 'rsa2048', 'sign', '1d');
  const key = path.join(dir, 'key.asc'), signedTree = path.join(dir, 'signed-tree.json');
  fs.writeFileSync(key, gpg('--armor', '--export'));
  const files = ['deb/pool/main/b/blanc-beta/blanc-beta_158.0.8127.1-1_amd64.deb', ...player]
    .map(path => ({path, sha256: sha256(path)}));
  const digest = sha256(files.map(f => f.sha256 + '  ' + f.path + '\n').join(''));
  fs.writeFileSync(signedTree, JSON.stringify({schema: 1, files, digest}));
  gpg('--armor', '--detach-sign', signedTree);
  const args = {signedTree, key, pointer: {generation: 2, digest, previous: []}, packageName: 'blanc-player',
    fetchPublic: async file => new Response(file)};
  const dest = path.join(dir, 'packages');
  assert.deepEqual(await carriedRows({...args, dest}), player.map(p =>
    ({path: p, file: path.basename(p), sha256: sha256(p), size: p.length})));
  for (const file of player) assert.equal(fs.readFileSync(path.join(dest, path.basename(file)), 'utf8'), file);
  await assert.rejects(carriedRows({...args, fetchPublic: async () => Buffer.from('changed')}), /digest|SHA-256/);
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
