// The night's hold on the Linux candidate draft (docs/superpowers/plans/
// 2026-12-01-linux-nightly.md, Task 2): both per-architecture lock assets.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {LINUX_DRAFTS, LOCK_ASSETS, UPLOAD_ATTEMPTS, readLinuxHold, acquireLinuxHold, releaseLinuxHold, uploadUnderLinuxHold, deleteUnderLinuxHold,
  breakLinuxHold} from '../linux/draft-hold.mjs';
import {READ_PAUSES} from '../windows/draft-hold.mjs';

const DRAFT = 'fork-linux-candidate';
// A fake GitHub draft (as windows-draft-hold.test.mjs): uploads without
// --clobber fail on an existing name.
function fakeDraft({refuse = () => false, failUpload = () => null} = {}) {
  const state = {assets: new Map(), next: 1, calls: []};
  const exec = (command, args) => {
    state.calls.push([command, ...args]);
    if (command !== 'gh') return {status: 1, stdout: '', stderr: 'unexpected'};
    if (args[0] === 'release' && args[1] === 'view') {
      if (args.includes('isDraft')) return {status: 0, stdout: 'true', stderr: ''};
      return {status: 0, stdout: JSON.stringify({assets: [...state.assets.values()].map(a => ({name: a.name, apiUrl: a.apiUrl}))}), stderr: ''};
    }
    if (args[0] === 'release' && args[1] === 'upload') {
      const file = args[3], name = path.basename(file), clobber = args.includes('--clobber');
      if (refuse(name) || (state.assets.has(name) && !clobber)) return {status: 1, stdout: '', stderr: 'already exists'};
      const failure = failUpload(name);
      if (failure) return {status: 1, stdout: '', stderr: failure};
      const apiUrl = `https://api.github.com/repos/bnfy/blanc/releases/assets/${state.next++}`;
      state.assets.set(name, {name, apiUrl, body: fs.readFileSync(file, 'utf8')});
      return {status: 0, stdout: '', stderr: ''};
    }
    if (args[0] === 'api') {
      const url = args.find(a => a.startsWith('https://'));
      const asset = [...state.assets.values()].find(a => a.apiUrl === url);
      if (args.includes('DELETE')) {
        if (!asset) return {status: 1, stdout: '', stderr: 'not found'};
        state.assets.delete(asset.name);
        return {status: 0, stdout: '', stderr: ''};
      }
      return asset ? {status: 0, stdout: asset.body, stderr: ''} : {status: 1, stdout: '', stderr: 'not found'};
    }
    return {status: 1, stdout: '', stderr: 'unexpected gh call'};
  };
  const put = (name, body) => state.assets.set(name, {name, apiUrl: `https://api.github.com/repos/bnfy/blanc/releases/assets/${state.next++}`, body});
  return {state, put, io: {exec, copyFile: fs.copyFileSync}};
}
const scratchFile = (name, body = 'bytes') => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linux-hold-test-'));
  fs.writeFileSync(path.join(dir, name), body);
  return path.join(dir, name);
};

test('the hold is both lock assets, x64 first, and releasing removes both', () => {
  assert.deepEqual([...LINUX_DRAFTS], ['fork-linux-candidate', 'fork-linux-candidate-rehearsal']);
  assert.deepEqual([...LOCK_ASSETS], ['blanc-linux-x64-candidate.lock', 'blanc-linux-arm64-candidate.lock']);
  const {state, io} = fakeDraft();
  const {owner} = acquireLinuxHold(io, 'nightly', 'night 1', DRAFT);
  assert.match(owner, /^[0-9a-f]{32}$/);
  const uploads = state.calls.filter(c => c[2] === 'upload').map(c => path.basename(c[4]));
  assert.deepEqual(uploads, [...LOCK_ASSETS]);
  const hold = readLinuxHold(io, DRAFT);
  assert.equal(hold.foreign, false);
  assert.deepEqual(hold.owners, {x64: owner, arm64: owner});
  assert.equal(releaseLinuxHold(io, 'f'.repeat(32), DRAFT), false);
  assert.equal(releaseLinuxHold(io, owner, DRAFT), true);
  assert.equal(readLinuxHold(io, DRAFT), null);
  assert.equal(state.assets.size, 0);
});

test('when arm64 is already locked the night lets go of its x64 lock and does not take the draft', () => {
  const {state, put, io} = fakeDraft();
  put('blanc-linux-arm64-candidate.lock', 'Writing the arm64 candidate\n');
  assert.throws(() => acquireLinuxHold(io, 'nightly', 'n', DRAFT), /held/);
  assert.deepEqual([...state.assets.keys()], ['blanc-linux-arm64-candidate.lock'], 'only the person\'s lock is left');
});

test('a person\'s plain-text lock is foreign: no take, no break, nothing deleted', () => {
  const {state, put, io} = fakeDraft();
  put('blanc-linux-x64-candidate.lock', 'Writing the x64 candidate\n');
  assert.equal(readLinuxHold(io, DRAFT).foreign, true);
  assert.throws(() => acquireLinuxHold(io, 'nightly', 'n', DRAFT), /held/);
  assert.throws(() => breakLinuxHold(io, {nightAlive: () => false, clearNightLock: () => {}}, DRAFT),
    /A lock a person's command holds stays; it is not the night's\./);
  assert.ok(state.assets.has('blanc-linux-x64-candidate.lock'));
  assert.ok(!state.calls.some(call => call.includes('DELETE')));
});

test('break removes a dead night\'s hold and refuses a live one', () => {
  const {io} = fakeDraft();
  acquireLinuxHold(io, 'nightly', 'n', DRAFT);
  assert.throws(() => breakLinuxHold(io, {nightAlive: () => true, clearNightLock: () => {}}, DRAFT), /still running/);
  let cleared = false;
  const broken = breakLinuxHold(io, {nightAlive: () => false, clearNightLock: () => { cleared = true; }}, DRAFT);
  assert.equal(broken.kind, 'nightly');
  assert.ok(cleared);
  assert.equal(readLinuxHold(io, DRAFT), null);
});

test('only the night\'s names are uploaded or deleted under the hold, and only by its owner', () => {
  const {state, io} = fakeDraft();
  const {owner} = acquireLinuxHold(io, 'nightly', 'n', DRAFT);
  assert.throws(() => uploadUnderLinuxHold(io, owner, scratchFile('x'), 'blanc-linux-x64-candidate.tar.gz', DRAFT), /not a name/);
  assert.throws(() => uploadUnderLinuxHold(io, owner, scratchFile('x'), 'blanc-linux-x64-candidate.lock', DRAFT), /not a name/);
  for (const name of ['blanc-linux-beta-x64-921-candidate.tar.gz', 'blanc-linux-arm64-nightly-prototype.tar.gz', 'nightly-rerun-x64.json'])
    uploadUnderLinuxHold(io, owner, scratchFile('x'), name, DRAFT);
  assert.throws(() => uploadUnderLinuxHold(io, 'f'.repeat(32), scratchFile('x'), 'nightly-rerun-arm64.json', DRAFT), /held by another owner/);
  deleteUnderLinuxHold(io, owner, 'nightly-rerun-x64.json', DRAFT);
  assert.ok(!state.assets.has('nightly-rerun-x64.json'));
  assert.throws(() => deleteUnderLinuxHold(io, owner, 'blanc-linux-x64-candidate.tar.gz', DRAFT), /not a name/);
});

test('an unknown draft is refused', () => {
  const {io} = fakeDraft();
  assert.throws(() => acquireLinuxHold(io, 'nightly', 'n', 'fork-windows-candidate'), /Linux candidate draft/);
  assert.throws(() => readLinuxHold(io, 'something-else'), /Linux candidate draft/);
});

const PROTOTYPE = 'blanc-linux-arm64-nightly-prototype.tar.gz';
const uploadsOf = (state, name) => state.calls.filter(c => c[2] === 'upload' && path.basename(c[4]) === name).length;

test('an upload that fails is tried again under the hold', () => {
  let failures = 2;
  const {state, io} = fakeDraft({failUpload: name => name === PROTOTYPE && failures-- > 0 ? 'HTTP 502: Bad Gateway\n' : null});
  const {owner} = acquireLinuxHold(io, 'nightly', 'n', DRAFT);
  uploadUnderLinuxHold(io, owner, scratchFile('p'), PROTOTYPE, DRAFT);
  assert.ok(state.assets.has(PROTOTYPE));
  assert.equal(uploadsOf(state, PROTOTYPE), 3);
  assert.ok(state.calls.some(c => c[0] === 'sleep'), 'it waits before trying again');
});

test('an upload that keeps failing throws with gh\'s own words, cleaned and bounded', () => {
  assert.equal(UPLOAD_ATTEMPTS, 3);
  const words = 'Post "https://uploads.github.com/x": write tcp 10.0.0.2:5555->140.82.1.1:443: write: connection reset by peer\u001b[0m\n';
  const {state, io} = fakeDraft({failUpload: name => name === PROTOTYPE ? words + 'x'.repeat(2000) : null});
  const {owner} = acquireLinuxHold(io, 'nightly', 'n', DRAFT);
  let error = null;
  try { uploadUnderLinuxHold(io, owner, scratchFile('p'), PROTOTYPE, DRAFT); } catch (caught) { error = caught; }
  assert.ok(error, 'it throws');
  assert.match(error.message, /Could not upload/);
  assert.match(error.detail, /connection reset by peer/);
  assert.match(error.detail, new RegExp(PROTOTYPE.replaceAll('.', '\\.')));
  assert.doesNotMatch(error.detail, /[\u0000-\u001f\u007f]/);
  assert.ok(error.detail.length <= 600, `detail is ${error.detail.length} characters`);
  assert.equal(uploadsOf(state, PROTOTYPE), UPLOAD_ATTEMPTS);
});


// December 21, 2026: one failed listing ended the Linux night after its builds.
const failReads = (io, times, stderr = 'HTTP 502: Bad Gateway\n') => {
  const {exec} = io;
  let left = times;
  io.exec = (command, args) => command === 'gh' && args.includes('assets') && left-- > 0
    ? {status: 1, stdout: '', stderr} : exec(command, args);
};
test('a listing that fails is read again, and the upload goes through', () => {
  const {state, io} = fakeDraft();
  const {owner} = acquireLinuxHold(io, 'nightly', 'n', DRAFT);
  failReads(io, READ_PAUSES.length);
  uploadUnderLinuxHold(io, owner, scratchFile('p'), PROTOTYPE, DRAFT);
  assert.ok(state.assets.has(PROTOTYPE));
  assert.deepEqual(state.calls.filter(c => c[0] === 'sleep').map(c => c[1]), [...READ_PAUSES]);
});
test('a listing that keeps failing throws with gh\'s own words and uploads nothing', () => {
  const {state, io} = fakeDraft();
  const {owner} = acquireLinuxHold(io, 'nightly', 'n', DRAFT);
  failReads(io, Infinity);
  assert.throws(() => uploadUnderLinuxHold(io, owner, scratchFile('p'), PROTOTYPE, DRAFT),
    error => /did not list the draft/.test(error.message) && /HTTP 502: Bad Gateway/.test(error.detail));
  assert.ok(!state.assets.has(PROTOTYPE));
});
