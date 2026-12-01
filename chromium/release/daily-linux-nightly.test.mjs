// The Linux night in the desktop nightly (docs/superpowers/plans/2026-12-01-linux-nightly.md):
// its pure rules, and (Task 5) the night itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {nextWindowsBuild} from './daily/desktop-nightly-rules.mjs';
import {nextLinuxBuilds, knownFor, judgeLinuxNight, LINUX_NIGHT_CHECKS, nightlyPrototypeAsset, rerunAsset} from './daily/linux-nightly-rules.mjs';
import {linuxForkExclusions} from '../tests/linux-fork-exclusions.mjs';

const file = rel => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const inventory = JSON.parse(fs.readFileSync(file('scenarios/inventory.json'), 'utf8'));
const SOURCE = 'a'.repeat(40);
const PROTO = {x64: 'linux-x64-1111111111111111', arm64: 'linux-arm64-2222222222222222'};
const claimsTo = top => ({schema: 1, sequences: {'desktop-158': [{build: top, sourceCommit: SOURCE, platforms: ['windows'], purpose: 'release'}]}});

export function linuxReport({arch = 'x64', runId = '10', result = () => 'pass', subset = null} = {}) {
  return {
    platform: 'linux', arch, candidate: PROTO[arch], forkCommit: SOURCE, runId,
    ...(subset ? {developmentSubset: {caseList: subset}} : {}),
    scenarios: inventory.scenarios.map(s => ({id: s.id, cases: s.cases.map(c => ({id: c.id,
      result: s.desktopApplicability === 'excluded' || linuxForkExclusions[c.id] ? 'excluded'
        : subset ? (subset.includes(c.id) ? result(c.id) : 'not-run') : result(c.id)}))})),
  };
}
const applicable = linuxReport().scenarios.flatMap(s => s.cases).filter(c => c.result !== 'excluded').map(c => c.id);
const allChecks = Object.fromEntries(LINUX_NIGHT_CHECKS.map(name => [name, true]));
const expect = {sourceCommit: SOURCE, prototypeIds: PROTO, runIds: {x64: {suite: '10'}, arm64: {suite: '20'}}};
const suites = () => ({x64: linuxReport(), arm64: linuxReport({arch: 'arm64', runId: '20'})});
const known = {cases: []};

test('Linux takes the two numbers above everything held, failed nights\' numbers come back', () => {
  const ledger = {builds: [{build: 917, proofOnly: true}, {build: 918}]};
  assert.deepEqual(nextLinuxBuilds({ledger, reservations: claimsTo(919), taken: [920]}), {proofBuild: 921, build: 922});
  assert.deepEqual(nextLinuxBuilds({ledger, reservations: claimsTo(919), taken: [920], lastPassBuilds: [923, 924]}), {proofBuild: 925, build: 926});
  assert.deepEqual(nextLinuxBuilds({ledger, reservations: claimsTo(919)}), {proofBuild: 920, build: 921});
  assert.deepEqual(nextLinuxBuilds({ledger, reservations: null}), {proofBuild: 919, build: 920});
});

test('Windows also numbers above the Linux LAST-PASS night\'s builds', () => {
  assert.equal(nextWindowsBuild({builds: [{build: 916}]}, claimsTo(919), [921, 922]), 923);
  assert.equal(nextWindowsBuild({builds: [{build: 916}]}, claimsTo(919)), 920);
  assert.equal(nextWindowsBuild({builds: [{build: 916}]}, claimsTo(919), [null, undefined]), 920);
});

test('the night\'s asset names are fixed per architecture', () => {
  assert.equal(nightlyPrototypeAsset('x64'), 'blanc-linux-x64-nightly-prototype.tar.gz');
  assert.equal(nightlyPrototypeAsset('arm64'), 'blanc-linux-arm64-nightly-prototype.tar.gz');
  assert.equal(rerunAsset('arm64'), 'nightly-rerun-arm64.json');
  assert.throws(() => nightlyPrototypeAsset('ia32'));
});

test('a full, matching, passing pair of suites passes the night', () => {
  const verdict = judgeLinuxNight({checks: allChecks, suites: suites(), known, inventory, expect});
  assert.equal(verdict.status, 'pass', verdict.reason);
  assert.equal(verdict.arches.x64.status, 'pass');
  assert.equal(verdict.arches.arm64.status, 'pass');
});

test('a report for the other architecture, another run or another candidate fails that architecture', () => {
  const wrongArch = {...suites(), x64: {...linuxReport(), arch: 'arm64'}};
  assert.equal(judgeLinuxNight({checks: allChecks, suites: wrongArch, known, inventory, expect}).reason, 'x64: the report is not for this architecture');
  const wrongRun = {...suites(), arm64: linuxReport({arch: 'arm64', runId: '21'})};
  assert.equal(judgeLinuxNight({checks: allChecks, suites: wrongRun, known, inventory, expect}).reason, 'arm64: the report is from another run');
  const windows = {...suites(), x64: {...linuxReport(), platform: 'windows'}};
  assert.equal(judgeLinuxNight({checks: allChecks, suites: windows, known, inventory, expect}).reason, 'x64: the report is not for Linux');
  const missing = {x64: linuxReport()};
  assert.equal(judgeLinuxNight({checks: allChecks, suites: missing, known, inventory, expect}).status, 'fail');
});

test('every release-path check must be present and true', () => {
  assert.deepEqual([...LINUX_NIGHT_CHECKS], ['suiteX64', 'suiteArm64', 'install']);
  for (const name of LINUX_NIGHT_CHECKS)
    assert.equal(judgeLinuxNight({checks: {...allChecks, [name]: false}, suites: suites(), known, inventory, expect}).reason, 'a release-path check did not pass');
});

test('a known failure counts only on the architectures it names', () => {
  const failed = applicable[0];
  const failing = {x64: linuxReport({result: id => id === failed ? 'fail' : 'pass'}), arm64: linuxReport({arch: 'arm64', runId: '20', result: id => id === failed ? 'fail' : 'pass'})};
  const armOnly = {cases: [{id: failed, results: ['fail'], arches: ['arm64'], reason: 'r'}]};
  const verdict = judgeLinuxNight({checks: allChecks, suites: failing, known: armOnly, inventory, expect});
  assert.equal(verdict.status, 'fail');
  assert.equal(verdict.arches.arm64.status, 'pass');
  assert.equal(verdict.arches.x64.status, 'fail');
  assert.equal(verdict.reason, 'x64: cases failed that are not known and did not pass a rerun');
  assert.deepEqual(knownFor(armOnly, 'x64').cases, []);
  assert.equal(knownFor({cases: [{id: failed, results: ['fail'], reason: 'r'}]}, 'x64').cases.length, 1, 'no arches means both');
  const both = {cases: [{id: failed, results: ['fail'], reason: 'r'}]};
  assert.equal(judgeLinuxNight({checks: allChecks, suites: failing, known: both, inventory, expect}).status, 'pass');
});

test('a rerun on one architecture is judged with that architecture\'s ids and requested cases', () => {
  const failed = applicable[0];
  const s = {x64: linuxReport({result: id => id === failed ? 'fail' : 'pass'}), arm64: linuxReport({arch: 'arm64', runId: '20'})};
  const rerun = linuxReport({runId: '11', subset: [failed]});
  const withRerun = {...expect, runIds: {x64: {suite: '10', rerun: '11'}, arm64: {suite: '20'}}, rerunCases: {x64: [failed]}};
  assert.equal(judgeLinuxNight({checks: allChecks, suites: s, reruns: {x64: rerun}, known, inventory, expect: withRerun}).status, 'pass');
  assert.equal(judgeLinuxNight({checks: allChecks, suites: s, reruns: {x64: {...rerun, runId: '12'}}, known, inventory, expect: withRerun}).reason,
    'x64: rerun: the report is from another run');
  assert.equal(judgeLinuxNight({checks: allChecks, suites: s, reruns: {x64: linuxReport({runId: '11', subset: [applicable[1]]})}, known, inventory, expect: withRerun}).status, 'fail');
  assert.equal(judgeLinuxNight({checks: allChecks, suites: s, known, inventory, expect}).status, 'fail', 'without a rerun the failure stands');
});

test('Linux failure reasons are fixed text', () => {
  const verdict = judgeLinuxNight({checks: allChecks, suites: {...suites(), x64: {...linuxReport(), candidate: '<evil>'}}, known, inventory, expect});
  assert.doesNotMatch(verdict.reason, /evil/);
});

test('the Linux known failures are inventory cases with reasons, none of them excluded', () => {
  const list = JSON.parse(fs.readFileSync(file('release/daily/linux-known-failures.json'), 'utf8'));
  assert.equal(typeof list.note, 'string');
  const cases = new Map(inventory.scenarios.flatMap(s => s.cases.map(c => [c.id, s.desktopApplicability])));
  for (const entry of list.cases) {
    assert.ok(cases.has(entry.id), entry.id);
    assert.notEqual(cases.get(entry.id), 'excluded', entry.id);
    assert.ok(!Object.hasOwn(linuxForkExclusions, entry.id), entry.id);
    assert.ok(typeof entry.reason === 'string' && entry.reason.length > 10, entry.id);
    assert.ok(Array.isArray(entry.results) && entry.results.every(r => r === 'fail' || r === 'undefined'), entry.id);
    if (entry.arches) assert.ok(entry.arches.length && entry.arches.every(a => a === 'x64' || a === 'arm64'), entry.id);
  }
});
