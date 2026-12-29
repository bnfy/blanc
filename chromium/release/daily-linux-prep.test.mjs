// Starting a Linux release from the last passing night (docs/superpowers/plans/
// 2026-12-01-linux-nightly.md, Task 6).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {prepareLinuxRelease, linuxNightProblem} from './daily/linux-beta-prep.mjs';
import {load, validateLinuxRelease} from './linux-release.mjs';
import {CHROME_VERSION} from './policy.mjs';

const PREFIX = CHROME_VERSION.split('.').slice(0, 3).join('.');
const NIGHT = 'a'.repeat(40);
const cand = (arch, n) => ({id: `linux-${arch}-${String(n).padStart(16, '0')}`, tarSha256: `${n}${arch}`.padEnd(64, 'c').replace(/[^0-9a-f]/g, 'c'), treeCommit: NIGHT,
  version: `${PREFIX}.${n}`, build: n, asset: `blanc-linux-beta-${arch}-${n}-candidate.tar.gz`});
const passingNight = (extra = {}) => ({stamp: '20261202-0400', platform: 'linux', status: 'pass', sourceCommit: NIGHT, proofBuild: 921, build: 922, version: `${PREFIX}.922`,
  candidates: {proof: {x64: cand('x64', 921), arm64: cand('arm64', 921)}, release: {x64: cand('x64', 922), arm64: cand('arm64', 922)}}, ...extra});
const ledger = {schema: 1, builds: [{build: 917, proofOnly: true, sourceCommit: 'e'.repeat(40)}, {build: 918, sourceCommit: 'e'.repeat(40)}]};

function world({night = passingNight(), digests = null, windowsPass = null} = {}) {
  const records = fs.mkdtempSync(path.join(os.tmpdir(), 'linux-prep-'));
  fs.chmodSync(records, 0o700);
  const calls = [], claims = [];
  const assets = digests ?? Object.values(night.candidates ?? {}).flatMap(byArch => Object.values(byArch)).map(c => ({name: c.asset, digest: `sha256:${c.tarSha256}`}));
  const io = {
    exec(command, args) {
      calls.push([command, ...args]);
      const remote = args.at(-1);
      if (command === 'ssh' && remote.includes('nightly/linux')) return {status: 0, stdout: JSON.stringify(night), stderr: ''};
      if (command === 'ssh' && remote.includes('nightly/windows')) return windowsPass ? {status: 0, stdout: JSON.stringify(windowsPass), stderr: ''} : {status: 1, stdout: '', stderr: ''};
      if (command === 'gh') return {status: 0, stdout: JSON.stringify({assets}), stderr: ''};
      if (command === 'git') return {status: 0, stdout: 'abc123 A change\n', stderr: ''};
      return {status: 1, stdout: '', stderr: 'unexpected'};
    },
    claim: entry => { claims.push(entry); return {created: true, commit: 'c'.repeat(40)}; },
  };
  return {io, records, calls, claims};
}

test('a passing night prepares a work folder the release accepts, claiming the proof then the release build', () => {
  const w = world();
  const {work} = prepareLinuxRelease({io: w.io, records: w.records, ledger});
  assert.equal(fs.readFileSync(path.join(w.records, 'CURRENT'), 'utf8').trim(), work);
  assert.equal(path.basename(work), `${PREFIX}.922`);
  const ctx = load(work);
  validateLinuxRelease(ctx.r, ledger);
  assert.equal(ctx.r.previousBuild, 918);
  assert.equal(ctx.r.proofBuild, 921);
  assert.equal(ctx.r.tag, `chromium-beta-linux-${PREFIX}.922`);
  assert.deepEqual(ctx.r.candidates.arm64, {id: cand('arm64', 922).id, tarSha256: cand('arm64', 922).tarSha256});
  assert.deepEqual(w.claims.map(c => [c.build, c.purpose, c.sourceCommit, c.platforms.join()]), [[921, 'proof', NIGHT, 'linux'], [922, 'release', NIGHT, 'linux']]);
  assert.equal(fs.statSync(path.join(work, 'linux-release.json')).mode & 0o777, 0o600);
  assert.match(fs.readFileSync(path.join(work, 'release-notes.md'), 'utf8'), /A change/);
});

test('a rehearsal claims nothing', () => {
  const w = world();
  prepareLinuxRelease({io: w.io, records: w.records, ledger, draft: 'fork-linux-candidate-rehearsal'});
  assert.deepEqual(w.claims, []);
});

test('a draft that doesn\'t hold the night\'s tarballs stops prep before any claim or file', () => {
  const night = passingNight();
  const w = world({night, digests: [{name: night.candidates.release.x64.asset, digest: `sha256:${'0'.repeat(64)}`}]});
  assert.throws(() => prepareLinuxRelease({io: w.io, records: w.records, ledger}), /the draft does not hold the night's beta tarballs/);
  assert.deepEqual(w.claims, []);
  assert.deepEqual(fs.readdirSync(w.records), []);
});

test('a night that is not a clean pass of one commit is refused', () => {
  assert.equal(linuxNightProblem(passingNight()), null);
  assert.match(linuxNightProblem(passingNight({status: 'fail'})), /did not pass/);
  assert.match(linuxNightProblem(passingNight({proofBuild: 920})), /proof build/);
  const other = passingNight();
  other.candidates.release.x64 = {...other.candidates.release.x64, treeCommit: 'b'.repeat(40)};
  assert.match(linuxNightProblem(other), /other source/);
  const wrongVersion = passingNight();
  wrongVersion.candidates.proof.arm64 = {...wrongVersion.candidates.proof.arm64, version: `${PREFIX}.922`};
  assert.match(linuxNightProblem(wrongVersion), /another version/);
});

test('an existing folder for the version stops prep', () => {
  const w = world();
  fs.mkdirSync(path.join(w.records, `${PREFIX}.922`));
  assert.throws(() => prepareLinuxRelease({io: w.io, records: w.records, ledger}), /already exists/);
});

test('releasing Linux before a lower, unclaimed Windows night says so', () => {
  const w = world({windowsPass: {status: 'pass', build: 920, sourceCommit: NIGHT}});
  const lines = [];
  prepareLinuxRelease({io: w.io, records: w.records, ledger, claimed: () => false, log: line => lines.push(line)});
  assert.ok(lines.some(line => /Windows night .*920.* can't be released/.test(line)), lines.join('\n'));
});
