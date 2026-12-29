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
  assert.deepEqual([...LINUX_NIGHT_CHECKS], ['suiteX64', 'suiteArm64', 'install', 'recoveryDialog']);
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

// Task 5: the Linux night, against a simulated Mac Studio, build server and GitHub.
import crypto from 'node:crypto';
import {linuxNight} from './daily/linux-nightly.mjs';
import {runNights} from './daily/desktop-nightly.mjs';
import {CHROME_VERSION} from './policy.mjs';

const PREFIX = CHROME_VERSION.split('.').slice(0, 3).join('.');
const sha = text => crypto.createHash('sha256').update(text).digest('hex');
const NIGHT = 'a'.repeat(40);
const FPR = 'F'.repeat(40);
const LOCKS = ['blanc-linux-x64-candidate.lock', 'blanc-linux-arm64-candidate.lock'];

function linuxWorld({serverReply = null, lastPass = null, windowsLastPass = null, draftAssets = [], reservations = {schema: 1, sequences: {'desktop-158': [{build: 919, sourceCommit: NIGHT, platforms: ['windows'], purpose: 'release'}]}},
                     suiteResult = () => 'pass', rerunResult = () => 'pass', installOk = true, recoveryDialog = () => 'passed', uploadFails = () => null, probe = {status: 0, stdout: 'free\n'}, treeCommit = NIGHT} = {}) {
  const files = new Map(), calls = [], runs = new Map(), draft = new Map();
  for (const [name, body] of draftAssets) draft.set(name, {name, body, apiUrl: `https://api/${name}`});
  files.set('/rec/RUNNING/owner', JSON.stringify({pid: 1, token: 'tok', stamp: '20261202-0400'}));
  files.set('/wt/chromium/release/linux-ledger.json', JSON.stringify({schema: 1, builds: [{build: 917, proofOnly: true}, {build: 918}]}));
  if (lastPass) { files.set('/lrec/LAST-PASS', lastPass.stamp); files.set(`/lrec/${lastPass.stamp}/result.json`, JSON.stringify({status: 'pass', ...lastPass})); }
  if (windowsLastPass) { files.set('/rec/LAST-PASS', windowsLastPass.stamp); files.set(`/rec/${windowsLastPass.stamp}/result.json`, JSON.stringify({status: 'pass', ...windowsLastPass})); }
  let nextRun = 500;
  const keyOf = remote => remote.split('/').pop().replace('.tar.gz', '');
  const record = (key, extra) => ({id: `linux-${key.includes('arm64') ? 'arm64' : 'x64'}-${sha(key).slice(0, 16)}`, tarSha256: sha(key), tar: `/ev/${key}.tar.gz`, ...extra});
  const reply = b => ({status: 'built', phase: 'build',
    prototype: {x64: record('proto-x64'), arm64: record('proto-arm64')},
    beta: {proof: {x64: record(`beta-${b - 1}-x64`, {packages: [{file: 'packages/p.deb', sha256: 'd'.repeat(64)}]}), arm64: record(`beta-${b - 1}-arm64`, {packages: []})},
      release: {x64: record(`beta-${b}-x64`, {packages: []}), arm64: record(`beta-${b}-arm64`, {packages: []})}}});
  const report = (arch, runId, result, subset) => ({...linuxReport({arch, runId: String(runId), result, subset}), candidate: `linux-${arch}-${sha(`proto-${arch}`).slice(0, 16)}`, forkCommit: NIGHT});
  let rerunBody = {};
  const io = {
    read: p => { if (!files.has(p)) throw Object.assign(new Error('ENOENT ' + p), {code: 'ENOENT'}); return files.get(p); },
    write: (p, t) => files.set(p, t), exists: p => files.has(p) || [...files.keys()].some(k => k.startsWith(p + '/')),
    remove: p => { for (const k of [...files.keys()]) if (k === p || k.startsWith(p + '/')) files.delete(k); },
    rename: (a, b) => { files.set(b, files.get(a)); files.delete(a); },
    mkdir: p => { if (files.has(p + '/.dir')) throw Object.assign(new Error('EEXIST'), {code: 'EEXIST'}); files.set(p + '/.dir', ''); },
    sha256: p => sha(files.get(p)), list: dir => [...files.keys()].filter(k => k.startsWith(dir + '/')),
    copyFile: (from, to) => fs.writeFileSync(to, files.get(from) ?? ''),
    exec(command, args, options = {}) {
      calls.push([command, ...args]);
      const joined = args.join(' ');
      if (command === 'git' && args.includes('rev-parse')) return {status: 0, stdout: NIGHT + '\n', stderr: ''};
      if (command === 'git' && args.includes('fetch')) return {status: 0, stdout: '', stderr: ''};
      if (command === 'git' && args.includes('cat-file')) return {status: 0, stdout: '', stderr: ''};
      if (command === 'git' && args.includes('show') && joined.includes('repository.md')) return {status: 0, stdout: `Fingerprint: ${FPR}\n`, stderr: ''};
      if (command === 'git' && args.includes('show')) return {status: 0, stdout: JSON.stringify(reservations), stderr: ''};
      if (command === 'ssh' && options.input) {
        const b = Number(args.at(-1).split(' ')[4]);
        assert.equal(args.at(-1).split(' ').at(-1), 'linux');
        return {status: 0, stdout: JSON.stringify(serverReply ?? reply(b)) + '\n', stderr: ''};
      }
      if (command === 'ssh' && args.some(a => a.includes('pgrep'))) return {stderr: '', ...probe};
      if (command === 'ssh') return {status: 0, stdout: '', stderr: ''};
      if (command === 'scp') { files.set(args.at(-1), keyOf(args.at(-2))); return {status: 0, stdout: '', stderr: ''}; }
      if (command === 'tar') {
        const key = files.get(args[1]), arch = key.includes('arm64') ? 'arm64' : 'x64';
        const beta = /^beta-(\d+)/.exec(key);
        return {status: 0, stdout: JSON.stringify({id: `linux-${arch}-${sha(key).slice(0, 16)}`, arch, treeCommit, channel: beta ? 'beta' : 'preview',
          ...(beta ? {build: Number(beta[1]), version: `${PREFIX}.${beta[1]}`} : {})}), stderr: ''};
      }
      if (command === 'sleep') return {status: 0, stdout: '', stderr: ''};
      if (command !== 'gh') return {status: 1, stdout: '', stderr: 'unexpected ' + command};
      if (args[0] === 'release' && args[1] === 'view') {
        if (args.includes('isDraft')) return {status: 0, stdout: 'true', stderr: ''};
        return {status: 0, stdout: JSON.stringify({assets: [...draft.values()].map(a => ({name: a.name, apiUrl: a.apiUrl}))}), stderr: ''};
      }
      if (args[0] === 'release' && args[1] === 'upload') {
        const name = args[3].split('/').pop();
        if (draft.has(name) && !args.includes('--clobber')) return {status: 1, stdout: '', stderr: 'exists'};
        const failure = uploadFails(name);
        if (failure) return {status: 1, stdout: '', stderr: failure};
        const body = fs.readFileSync(args[3], 'utf8');
        if (name.startsWith('nightly-rerun')) rerunBody[name] = JSON.parse(body);
        draft.set(name, {name, body, apiUrl: `https://api/${name}`});
        return {status: 0, stdout: '', stderr: ''};
      }
      if (args[0] === 'api') {
        const url = args.at(-1), asset = [...draft.values()].find(a => a.apiUrl === url);
        if (args.includes('DELETE')) { if (asset) draft.delete(asset.name); return {status: asset ? 0 : 1, stdout: '', stderr: ''}; }
        return {status: asset ? 0 : 1, stdout: asset?.body ?? '', stderr: ''};
      }
      if (args[0] === 'workflow') {
        const id = nextRun++;
        runs.set(id, Object.fromEntries(args.filter((a, i) => args[i - 1] === '-f').map(kv => [kv.slice(0, kv.indexOf('=')), kv.slice(kv.indexOf('=') + 1)])));
        return {status: 0, stdout: '', stderr: `https://github.com/bnfy/blanc/actions/runs/${id}\n`};
      }
      if (args[0] === 'run' && args[1] === 'watch') return {status: 0, stdout: '', stderr: ''};
      if (args[0] === 'run' && args[1] === 'cancel') return {status: 0, stdout: '', stderr: ''};
      if (args[0] === 'run' && args[1] === 'view') {
        const inputs = runs.get(Number(args[2]));
        return {status: 0, stdout: JSON.stringify({status: 'completed', conclusion: inputs.check === 'beta-install' && !installOk ? 'failure' : 'success'}), stderr: ''};
      }
      if (args[0] === 'run' && args[1] === 'download') {
        const id = Number(args[2]), inputs = runs.get(id), dir = args[args.indexOf('--dir') + 1];
        if (inputs.check === 'candidate' && inputs.native_checks) {
          const status = recoveryDialog(inputs.arch);
          if (status) files.set(`${dir}/chromium-linux-candidate-${id}-1/native/native-recovery-dialog/result.json`, JSON.stringify({status}));
        } else if (inputs.check === 'candidate') {
          const subset = inputs.case_list_asset ? rerunBody[inputs.case_list_asset] : null;
          files.set(`${dir}/chromium-linux-candidate-${id}-1/f0/baseline.json`, JSON.stringify(report(inputs.arch, id, subset ? rerunResult : suiteResult, subset)));
        } else files.set(`${dir}/chromium-linux-install-ubuntu-${inputs.arch}-${id}-1/linux-beta-smoke-deb.json`, '{}');
        return {status: 0, stdout: '', stderr: ''};
      }
      return {status: 1, stdout: '', stderr: 'unexpected gh ' + joined};
    },
  };
  const paths = {records: '/rec', linuxRecords: '/lrec', linuxDraft: 'fork-linux-candidate', worktree: '/wt', bootstrap: '/wt/boot.sh',
    server: 'blanc@server', sshKey: '/k', macMarker: '/mac/RELEASE-IN-PROGRESS', reservationsRef: 'origin/chromium/next',
    linuxKnownFailures: {cases: []}, inventory, checkInstallEvidence: () => { if (!installOk) throw new Error('bad evidence'); }};
  files.set('/wt/boot.sh', '#!/bin/bash');
  return {io, files, calls, runs, draft, paths};
}
function drive(w, shared = {}) {
  const night = linuxNight({io: w.io, paths: w.paths, token: 'tok', night: shared});
  let step = night.next();
  const started = step.done ? null : w.calls.length;
  while (!step.done) step = night.next();
  return {result: step.value, started};
}

test('a passing Linux night uploads six tarballs, dispatches eight runs pinned to its commit, and records the pass', () => {
  const w = linuxWorld();
  const {result} = drive(w, {windowsBuild: 920});
  assert.equal(result.status, 'pass', result.reason);
  assert.deepEqual([result.proofBuild, result.build], [921, 922]);
  assert.equal(result.version, `${PREFIX}.922`);
  const names = [...w.draft.keys()].sort();
  assert.deepEqual(names, ['blanc-linux-arm64-nightly-prototype.tar.gz', 'blanc-linux-beta-arm64-921-candidate.tar.gz', 'blanc-linux-beta-arm64-922-candidate.tar.gz',
    'blanc-linux-beta-x64-921-candidate.tar.gz', 'blanc-linux-beta-x64-922-candidate.tar.gz', 'blanc-linux-x64-nightly-prototype.tar.gz']);
  assert.equal(w.runs.size, 8);
  for (const inputs of w.runs.values()) { assert.equal(inputs.sourceCommit, NIGHT); assert.equal(inputs.draft_tag, 'fork-linux-candidate'); }
  const suites = [...w.runs.values()].filter(i => i.check === 'candidate' && i.suite === 'f0');
  assert.deepEqual(suites.map(i => [i.arch, i.asset, i.nightly, i.suite]), [['x64', 'nightly-prototype', 'true', 'f0'], ['arm64', 'nightly-prototype', 'true', 'f0']]);
  const dialogs = [...w.runs.values()].filter(i => i.native_checks);
  assert.deepEqual(dialogs.map(i => [i.arch, i.check, i.asset, i.suite, i.native_checks, i.sha256]),
    ['x64', 'arm64'].map(arch => [arch, 'candidate', 'nightly-prototype', 'none', 'native-recovery-dialog.mjs', result.prototypes[arch].tarSha256]));
  assert.equal(result.checks.recoveryDialog, true);
  assert.deepEqual([...w.runs.values()].filter(i => i.check === 'beta-install').map(i => i.version).sort(),
    [`${PREFIX}.921`, `${PREFIX}.921`, `${PREFIX}.922`, `${PREFIX}.922`]);
  assert.equal(w.files.get('/lrec/LAST-PASS').trim(), '20261202-0400');
  assert.equal(result.candidates.release.x64.tarSha256, sha('beta-922-x64'));
  assert.ok(!LOCKS.some(name => w.draft.has(name)), 'the hold is let go');
  assert.ok(![...w.files.keys()].some(k => k.endsWith('.tar.gz')), 'no tarball kept on the Mac Studio');
});

test('the night yields after its dispatches, before waiting on any run', () => {
  const w = linuxWorld();
  const night = linuxNight({io: w.io, paths: w.paths, token: 'tok', night: {}});
  const first = night.next();
  assert.equal(first.done, false);
  assert.equal(w.runs.size, 8);
  assert.ok(!w.calls.some(c => c[0] === 'gh' && c[1] === 'run'), 'no run is watched before the yield');
});

test('numbers skip an unreleased passing night of either platform', () => {
  assert.deepEqual([drive(linuxWorld({lastPass: {stamp: '20261201-0400', sourceCommit: 'b'.repeat(40), proofBuild: 921, build: 922}}), {windowsBuild: 920}).result.build], [924]);
  assert.equal(drive(linuxWorld({windowsLastPass: {stamp: '20261201-0400', build: 923}}), {}).result.proofBuild, 924);
});

test('a tarball an earlier failed night left with the same name is replaced', () => {
  const w = linuxWorld({draftAssets: [['blanc-linux-beta-x64-921-candidate.tar.gz', 'old']]});
  const {result} = drive(w, {windowsBuild: 920});
  assert.equal(result.status, 'pass', result.reason);
  assert.notEqual(w.draft.get('blanc-linux-beta-x64-921-candidate.tar.gz').body, 'old');
});

test('a person\'s lock on the draft skips the night without touching it', () => {
  const w = linuxWorld({draftAssets: [['blanc-linux-x64-candidate.lock', 'Writing the x64 candidate\n']]});
  const {result} = drive(w);
  assert.equal(result.status, 'skipped');
  assert.match(result.reason, /Linux candidate draft is held/);
  assert.equal(w.draft.size, 1);
  assert.ok(!w.calls.some(c => c[0] === 'ssh' && c.some(a => String(a).includes('bash -s'))));
});

test('a package from another commit stops the night before any upload', () => {
  const w = linuxWorld({treeCommit: 'b'.repeat(40)});
  const {result} = drive(w);
  assert.equal(result.status, 'fail');
  assert.equal(result.reason, 'a tarball is not this night\'s build');
  assert.equal(w.draft.size, 0);
});

test('a failed install check fails the night, and a failed night takes its betas off the draft', () => {
  const w = linuxWorld({installOk: false});
  const {result} = drive(w);
  assert.equal(result.status, 'fail');
  assert.equal(result.reason, 'a release-path check did not pass');
  assert.ok(![...w.draft.keys()].some(name => name.startsWith('blanc-linux-beta-')), 'its betas are gone');
  assert.ok(!w.files.has('/lrec/LAST-PASS'));
});

test('a case that fails once is rerun on its architecture only and passes the night', () => {
  const failed = applicable[0];
  const w = linuxWorld({suiteResult: id => id === failed ? 'fail' : 'pass'});
  const {result} = drive(w);
  assert.equal(result.status, 'pass', result.reason);
  const reruns = [...w.runs.values()].filter(i => i.case_list_asset);
  assert.deepEqual(reruns.map(i => [i.arch, i.case_list_asset]), [['x64', 'nightly-rerun-x64.json'], ['arm64', 'nightly-rerun-arm64.json']]);
  assert.ok(!w.draft.has('nightly-rerun-x64.json'), 'the rerun lists are taken off the draft');
});

test('a pass removes the previous pass\'s betas, but never a claimed build\'s or its own', () => {
  const prev = {stamp: '20261201-0400', sourceCommit: 'b'.repeat(40), proofBuild: 914, build: 915};
  const reservations = {schema: 1, sequences: {'desktop-158': [{build: 913, sourceCommit: 'c'.repeat(40), platforms: ['linux'], purpose: 'release'},
    {build: 919, sourceCommit: NIGHT, platforms: ['windows'], purpose: 'release'}]}};
  const w = linuxWorld({lastPass: prev, reservations, draftAssets: [['blanc-linux-beta-x64-913-candidate.tar.gz', 'p'], ['blanc-linux-beta-x64-914-candidate.tar.gz', 'p'],
    ['blanc-linux-beta-x64-915-candidate.tar.gz', 'p'], ['blanc-linux-beta-arm64-915-candidate.tar.gz', 'p']]});
  const {result} = drive(w, {windowsBuild: 920});
  assert.equal(result.status, 'pass', result.reason);
  assert.ok(w.draft.has('blanc-linux-beta-x64-913-candidate.tar.gz'), 'claimed: kept');
  assert.ok(!w.draft.has('blanc-linux-beta-x64-914-candidate.tar.gz'));
  assert.ok(!w.draft.has('blanc-linux-beta-x64-915-candidate.tar.gz'));
  assert.ok(!w.draft.has('blanc-linux-beta-arm64-915-candidate.tar.gz'));
  assert.ok(w.draft.has(`blanc-linux-beta-x64-${result.build}-candidate.tar.gz`), 'its own: kept');
});

test('nothing new since the last Linux pass skips the night', () => {
  const w = linuxWorld({lastPass: {stamp: '20261201-0400', sourceCommit: NIGHT, proofBuild: 921, build: 922}});
  assert.equal(drive(w).result.status, 'skipped');
});

test('a server that stops is a failed night with its reason, and nothing is uploaded', () => {
  const w = linuxWorld({serverReply: {status: 'stopped', phase: 'build', reason: 'the arm64 sysroot is missing'}});
  const {result} = drive(w);
  assert.equal(result.reason, 'server: the arm64 sysroot is missing');
  assert.equal(w.draft.size, 0);
});

test('a rehearsal must name the Linux records and draft too', async () => {
  const {nightPaths} = await import('./daily/desktop-nightly.mjs');
  const base = {home: '/h', worktree: '/wt'};
  assert.throws(() => nightPaths(['--records', '/tmp/r'], base), /--linux-records and --linux-draft/);
  assert.throws(() => nightPaths(['--draft', 'fork-windows-candidate-rehearsal', '--linux-records', '/tmp/l'], base), /--linux-records and --linux-draft/);
  const rehearsal = nightPaths(['--records', '/tmp/r', '--linux-records', '/tmp/l', '--draft', 'fork-windows-candidate-rehearsal', '--linux-draft', 'fork-linux-candidate-rehearsal'], base);
  assert.equal(rehearsal.linuxRecords, '/tmp/l');
  assert.equal(rehearsal.linuxDraft, 'fork-linux-candidate-rehearsal');
  assert.equal(nightPaths(['--records', '/h/Projects/Blanc/records/nightly/windows'], base).linuxDraft, 'fork-linux-candidate', 'the launcher\'s real --records is no rehearsal');
  const real = nightPaths([], base);
  assert.equal(real.linuxRecords, '/h/Projects/Blanc/records/nightly/linux');
  assert.equal(real.linuxDraft, 'fork-linux-candidate');
  assert.throws(() => nightPaths(['--linux-draft', 'fork-windows-candidate'], base), /Linux candidate draft/);
});

test('Linux runs after Windows in one desktop night and numbers above it', () => {
  const w = linuxWorld();
  const windows = function* ({night}) { night.windowsBuild = 920; yield; return {platform: 'windows', status: 'pass'}; };
  const results = runNights({io: w.io, paths: w.paths, token: 'tok'}, [{name: 'windows', night: windows}, {name: 'linux', night: linuxNight}]);
  assert.equal(results[1].status, 'pass', results[1].reason);
  assert.equal(results[1].proofBuild, 921);
});

// Final review fixes (2026-12-01).
test('a cleanup that fails after a pass leaves the pass recorded', () => {
  const prev = {stamp: '20261201-0400', sourceCommit: 'b'.repeat(40), proofBuild: 914, build: 915};
  const w = linuxWorld({lastPass: prev, draftAssets: [['blanc-linux-beta-x64-915-candidate.tar.gz', 'p']]});
  const exec = w.io.exec;
  let uploadsDone = false;
  w.io.exec = (command, args, options) => {
    if (command === 'gh' && args[0] === 'workflow') uploadsDone = true;
    // After the dispatches, a person's ship command takes the x64 lock: cleanup can't take the hold.
    if (uploadsDone && command === 'gh' && args[1] === 'upload' && args[3].endsWith('blanc-linux-x64-candidate.lock') && !w.draft.has('person')) {
      w.draft.set('person', {name: 'person', body: '', apiUrl: 'https://api/person'});
      w.draft.set('blanc-linux-x64-candidate.lock', {name: 'blanc-linux-x64-candidate.lock', body: 'Writing the x64 candidate\n', apiUrl: 'https://api/x64lock'});
      return {status: 1, stdout: '', stderr: 'exists'};
    }
    return exec(command, args, options);
  };
  const {result} = drive(w, {windowsBuild: 920});
  assert.equal(result.status, 'pass', result.reason);
  const saved = JSON.parse(w.files.get(`/lrec/${result.stamp}/result.json`));
  assert.equal(saved.status, 'pass');
  assert.equal(saved.build, result.build);
  assert.equal(w.files.get('/lrec/LAST-PASS').trim(), result.stamp);
  assert.ok(w.draft.has('blanc-linux-beta-x64-915-candidate.tar.gz'), 'nothing removed without the hold');
});

test('when the claims can\'t be fetched, cleanup removes nothing but the rerun lists', () => {
  const prev = {stamp: '20261201-0400', sourceCommit: 'b'.repeat(40), proofBuild: 914, build: 915};
  const w = linuxWorld({lastPass: prev, draftAssets: [['blanc-linux-beta-x64-915-candidate.tar.gz', 'p']]});
  const exec = w.io.exec;
  w.io.exec = (command, args, options) => command === 'git' && args.includes('fetch') ? {status: 1, stdout: '', stderr: 'offline'} : exec(command, args, options);
  const {result} = drive(w, {windowsBuild: 920});
  assert.equal(result.status, 'pass', result.reason);
  assert.ok(w.draft.has('blanc-linux-beta-x64-915-candidate.tar.gz'));
});

test('a previous pass with either build claimed keeps both its tarballs', () => {
  const prev = {stamp: '20261201-0400', sourceCommit: 'b'.repeat(40), proofBuild: 914, build: 915};
  const reservations = {schema: 1, sequences: {'desktop-158': [{build: 919, sourceCommit: NIGHT, platforms: ['windows'], purpose: 'release'},
    {build: 914, sourceCommit: prev.sourceCommit, platforms: ['linux'], purpose: 'proof'}]}};
  const w = linuxWorld({lastPass: prev, reservations, draftAssets: [['blanc-linux-beta-x64-914-candidate.tar.gz', 'p'], ['blanc-linux-beta-x64-915-candidate.tar.gz', 'p']]});
  assert.equal(drive(w, {windowsBuild: 920}).result.status, 'pass');
  assert.ok(w.draft.has('blanc-linux-beta-x64-915-candidate.tar.gz'), 'a release between its two claims keeps B');
});

test('an unexpected failure is recorded with the night\'s commit and numbers', () => {
  const w = linuxWorld();
  const exec = w.io.exec;
  w.io.exec = (command, args, options) => { if (command === 'gh' && args[0] === 'run' && args[1] === 'download') throw new Error('disk full'); return exec(command, args, options); };
  assert.throws(() => drive(w, {windowsBuild: 920}), /disk full/);
  const saved = JSON.parse(w.files.get('/lrec/20261202-0400/result.json'));
  assert.equal(saved.status, 'fail');
  assert.equal(saved.sourceCommit, NIGHT);
  assert.equal(saved.build, 922);
});

test('the launcher\'s physical records path is the real night, and a flag without a value is refused', async () => {
  const {nightPaths} = await import('./daily/desktop-nightly.mjs');
  const realpath = p => p.startsWith('/h/') ? '/private' + p : p;
  const base = {home: '/h', worktree: '/wt', realpath};
  assert.equal(nightPaths(['--records', '/private/h/Projects/Blanc/records/nightly/windows', '--linux-records', '/private/h/Projects/Blanc/records/nightly/linux'], base).linuxDraft,
    'fork-linux-candidate');
  assert.throws(() => nightPaths(['--records', '/tmp/r', '--linux-records', '/tmp/l', '--linux-draft'], base), /needs a value/);
  assert.throws(() => nightPaths(['--records', '/tmp/r', '--linux-records', '--linux-draft', 'fork-linux-candidate-rehearsal'], base), /needs a value/);
});

// Fixes after the December 8, 2026 nights, which failed on passing errors: a
// dropped SSH connection lost the server's result, and a failed results
// download counted a passing suite as failed.
const failingDownloads = (w, times, which = inputs => inputs.check === 'candidate' && inputs.suite === 'f0' && inputs.arch === 'arm64') => {
  const exec = w.io.exec, tries = new Map();
  w.io.exec = (command, args, options) => {
    if (command === 'gh' && args[0] === 'run' && args[1] === 'download' && which(w.runs.get(Number(args[2])))) {
      const n = (tries.get(args[2]) ?? 0) + 1;
      tries.set(args[2], n);
      if (n <= times) {
        // A failed download can leave part of the artifact behind.
        w.files.set(`${args[args.indexOf('--dir') + 1]}/partial/f0/baseline.json`, '{');
        return {status: 1, stdout: '', stderr: 'error downloading artifact'};
      }
    }
    return exec(command, args, options);
  };
  return tries;
};

test('a results download that fails is tried again, and the night passes', () => {
  const w = linuxWorld();
  const tries = failingDownloads(w, 2);
  const {result} = drive(w, {windowsBuild: 920});
  assert.equal(result.status, 'pass', result.reason);
  assert.deepEqual([...tries.values()], [3]);
});

test('results that never download fail the night saying so', () => {
  const w = linuxWorld();
  failingDownloads(w, Infinity);
  const {result} = drive(w, {windowsBuild: 920});
  assert.equal(result.status, 'fail');
  assert.equal(result.reason, 'the results of a check run could not be downloaded');
  assert.ok(!w.files.has('/lrec/LAST-PASS'));
});

// December 9, 2026: the x64 suite run stopped installing its apt packages, so
// it had no results to download, and the night blamed the download.
test('a check run that failed before saving results is named as the cause', () => {
  const w = linuxWorld();
  const x64 = inputs => inputs.check === 'candidate' && inputs.suite === 'f0' && inputs.arch === 'x64';
  failingDownloads(w, Infinity, x64);
  const exec = w.io.exec;
  w.io.exec = (command, args, options) => command === 'gh' && args[0] === 'run' && args[1] === 'view' && x64(w.runs.get(Number(args[2])))
    ? {status: 0, stdout: JSON.stringify({status: 'completed', conclusion: 'failure'}), stderr: ''}
    : exec(command, args, options);
  const {result} = drive(w, {windowsBuild: 920});
  assert.equal(result.status, 'fail');
  assert.equal(result.reason, 'a check run failed before it saved its results');
});

const dropConnection = (w, polls) => {
  const exec = w.io.exec, seen = [];
  w.io.exec = (command, args, options) => {
    if (command === 'ssh' && options?.input) {
      exec(command, args, options);
      return {status: 255, stdout: '', stderr: 'Timeout, server blanc@server not responding.\n'};
    }
    if (command === 'ssh' && args.at(-1).includes('server-result.json')) {
      seen.push(args.at(-1));
      const answer = polls[Math.min(seen.length, polls.length) - 1];
      return typeof answer === 'function' ? answer() : answer;
    }
    return exec(command, args, options);
  };
  return seen;
};
const builtReply = b => {
  const w = linuxWorld();
  let reply;
  const exec = w.io.exec;
  w.io.exec = (command, args, options) => { const out = exec(command, args, options); if (command === 'ssh' && options?.input) reply = out.stdout; return out; };
  drive(w, {windowsBuild: b - 2});
  return reply.trim();
};

test('when the connection drops, the night waits for the server and reads its own record of the build', () => {
  const w = linuxWorld();
  const reply = builtReply(922);
  const seen = dropConnection(w, [{status: 0, stdout: 'running\n', stderr: ''}, {status: 255, stdout: '', stderr: 'no route'},
    {status: 0, stdout: `${reply}\n`, stderr: ''}]);
  const {result} = drive(w, {windowsBuild: 920});
  assert.equal(result.status, 'pass', result.reason);
  assert.equal(seen.length, 3);
  assert.match(seen[0], /blanc-evidence\/linux\/nightly-20261202-0400\/server-result\.json/);
  assert.equal(w.calls.filter(c => c[0] === 'sleep').length, 2);
});

test('a dropped connection with no record left on the server fails the night with the SSH exit', () => {
  const w = linuxWorld();
  dropConnection(w, [{status: 0, stdout: '', stderr: ''}]);
  const {result} = drive(w, {windowsBuild: 920});
  assert.equal(result.status, 'fail');
  assert.equal(result.reason, 'the build server gave no result');
  assert.equal(result.serverExit, 255);
  assert.equal(w.draft.size, 0);
});

test('the night stops waiting for a server that never finishes', () => {
  const w = linuxWorld();
  const seen = dropConnection(w, [{status: 0, stdout: 'running\n', stderr: ''}]);
  const {result} = drive(w, {windowsBuild: 920});
  assert.equal(result.reason, 'the build server gave no result');
  assert.equal(seen.length, 240);
});

test('a tarball that will not upload fails the night with fixed text, and keeps gh\'s words apart', () => {
  const asset = 'blanc-linux-arm64-nightly-prototype.tar.gz';
  const w = linuxWorld({uploadFails: name => name === asset ? 'HTTP 502: Bad Gateway <evil>\n' : null});
  const {result} = drive(w);
  assert.equal(result.status, 'fail');
  assert.equal(result.reason, 'the tarballs could not be uploaded to the Linux draft');
  assert.match(result.detail, /HTTP 502: Bad Gateway/);
  assert.equal(w.calls.filter(c => c[0] === 'gh' && c[2] === 'upload' && String(c[4]).endsWith(asset)).length, 3);
  assert.equal(JSON.parse(w.files.get('/lrec/20261202-0400/result.json')).detail, result.detail);
});


// December 17, 2026: the blocker-recovery dialog sent Mutter a maximum below
// its minimum and GNOME disconnected Blanc; only Mutter shows it.
test('a recovery-dialog check that fails, or saves no result, fails the night without a suite rerun', () => {
  for (const recoveryDialog of [arch => arch === 'arm64' ? 'failed' : 'passed', arch => arch === 'x64' ? null : 'passed']) {
    const w = linuxWorld({recoveryDialog, suiteResult: id => id === applicable[0] ? 'fail' : 'pass'});
    const {result} = drive(w);
    assert.equal(result.status, 'fail');
    assert.equal(result.reason, 'a release-path check did not pass');
    assert.equal(result.checks.recoveryDialog, false);
    assert.ok(![...w.runs.values()].some(i => i.case_list_asset), 'no rerun');
    assert.ok(!w.files.has('/lrec/LAST-PASS'));
  }
});
