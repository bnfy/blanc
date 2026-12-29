// The Windows nightly's runner side (docs/superpowers/plans/2026-11-21-windows-nightly.md,
// Task 2): the candidate workflow pins the night's commit and picks an asset,
// run-suite runs a nightly or a case list, and the install check proves the
// installed bytes are this candidate's.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {suiteArguments, nightlySuiteArguments, nightlyRun, nightlyTracker, stampNightly} from '../windows/run-suite.mjs';
import {installedMatches} from '../windows/candidate.mjs';

const file = rel => fileURLToPath(new URL(`../../${rel}`, import.meta.url));
const workflow = fs.readFileSync(file('.github/workflows/chromium-windows-candidate.yml'), 'utf8');
const candidateJob = workflow.slice(workflow.indexOf('  candidate:'), workflow.indexOf('\n  sign:'));
const signJob = workflow.slice(workflow.indexOf('\n  sign:'));
const step = (job, name) => {
  const start = job.indexOf(`- name: ${name}`);
  assert.ok(start >= 0, `step "${name}"`);
  const next = job.indexOf('\n      - ', start + 1);
  return job.slice(start, next < 0 ? undefined : next);
};

test('the workflow takes a source commit, an asset, a nightly flag, a case list, a draft and a hold owner', () => {
  for (const input of ['source_commit', 'asset', 'nightly', 'case_list_asset', 'draft_tag', 'hold_owner_sha256'])
    assert.match(workflow, new RegExp(`\\n      ${input}:\\n`), input);
  assert.match(workflow, /asset:[\s\S]*?options:\s*\n\s*- blanc-windows-candidate\.zip\s*\n\s*- blanc-windows-prototype\.zip/);
  assert.match(workflow, /draft_tag:[\s\S]*?options:\s*\n\s*- fork-windows-candidate\s*\n\s*- fork-windows-candidate-rehearsal/);
  const validate = step(candidateJob, 'Validate inputs');
  assert.match(validate, /SOURCE_COMMIT -and \$env:SOURCE_COMMIT -cnotmatch '\^\[0-9a-f\]\{40\}\$'/);
  assert.match(validate, /\^\[A-Za-z0-9 _\.,:@\/-\]\{0,4000\}\$/, 'only takes real case ids');
  assert.match(validate, /CASE_LIST_ASSET -and \$env:CASE_LIST_ASSET -cne 'nightly-rerun\.json'/);
});

test('a given source commit is checked out only after it is proven on chromium/next, before any repository script', () => {
  const pin = step(candidateJob, 'Pin the source commit');
  assert.match(pin, /if: \$\{\{ inputs\.source_commit != '' \}\}/);
  assert.match(pin, /compare\/\$\(\$env:SOURCE_COMMIT\)\.\.\.chromium\/next[\s\S]*'ahead'[\s\S]*'identical'[\s\S]*throw/);
  assert.match(pin, /git checkout --quiet --detach \$env:SOURCE_COMMIT/);
  assert.ok(pin.indexOf('compare/') < pin.indexOf('git checkout'), 'proven before checkout');
  const pinAt = candidateJob.indexOf('- name: Pin the source commit');
  for (const later of ['Fetch the pinned shipping commits', 'Require the fork', 'Install the harness'])
    assert.ok(candidateJob.indexOf(`- name: ${later}`) > pinAt, `${later} runs after the pin`);
});

test('the unpacked candidate must name the source commit, when one is given', () => {
  const unpack = step(candidateJob, 'Verify and unpack it');
  assert.match(unpack, /if \(\$env:SOURCE_COMMIT\) \{[\s\S]*\.treeCommit\s*\n\s*if \(\$built -cne \$env:SOURCE_COMMIT\) \{ throw/);
});

test('the download reads the chosen draft and asset', () => {
  assert.match(candidateJob, /DRAFT_TAG: \$\{\{ inputs\.draft_tag \|\| 'fork-windows-candidate' \}\}/);
  assert.match(candidateJob, /ASSET: \$\{\{ inputs\.asset \|\| 'blanc-windows-candidate\.zip' \}\}/);
  const download = step(candidateJob, 'Download the candidate from the draft release');
  assert.match(download, /if \(\$env:CASE_LIST_ASSET\) \{[\s\S]*--pattern \$env:CASE_LIST_ASSET/);
});

test('the suite runs as a nightly, and from a case list, only when asked', () => {
  const suite = step(candidateJob, 'Foundation suite');
  assert.match(suite, /if \(\$env:NIGHTLY -eq 'true'\) \{ \$arguments \+= "--nightly=\$env:GITHUB_RUN_ID" \}/);
  assert.match(suite, /if \(\$env:CASE_LIST_ASSET\) \{ \$arguments \+= "--case-list=\$env:RUNNER_TEMP\\candidate\\\$env:CASE_LIST_ASSET" \}/);
});

test('the signing job re-checks the draft and the hold just before its upload, and uses source_commit only to verify the candidate', () => {
  assert.deepEqual([...signJob.matchAll(/SOURCE_COMMIT/g)].length > 0, true);
  assert.doesNotMatch(signJob, /git checkout[^\n]*SOURCE_COMMIT/);
  const upload = step(signJob, 'Keep the signed installer on the draft release');
  assert.match(upload, /isDraft[\s\S]*draft-hold\.json[\s\S]*gh release upload/);
});

test('run-suite accepts a nightly and a case list beside the slice', () => {
  assert.deepEqual(nightlySuiteArguments(['--slice=f0', '--nightly=123']), []);
  assert.equal(nightlyRun(['--slice=f0', '--nightly=123']), '123');
  assert.deepEqual(nightlySuiteArguments(['--slice=f0', '--nightly=123', '--case-list=C:\\t\\nightly-rerun.json']), ['--case-list=C:\\t\\nightly-rerun.json']);
  assert.deepEqual(nightlySuiteArguments(['--slice=f0']), []);
  assert.equal(nightlyRun(['--slice=f0']), null);
  assert.deepEqual(nightlySuiteArguments(['--slice=f0', '--only=tab-groups']), ['--only=tab-groups']);
  for (const bad of [['--nightly=123'], ['--slice=f0', '--nightly='], ['--slice=f0', '--nightly=12a'], ['--slice=f0', '--case-list='],
                     ['--slice=f0', '--only=x', '--case-list=y']])
    assert.throws(() => nightlySuiteArguments(bad), undefined, bad.join(' '));
  // The shared parser, which Linux's run-suite.mjs also uses, stays strict.
  for (const bad of [['--slice=f0', '--nightly=123'], ['--slice=f0', '--case-list=x']])
    assert.throws(() => suiteArguments(bad), undefined, bad.join(' '));
});

test('a nightly points the tracker at its candidate for the run, and its report carries the run id', () => {
  const tracker = {currentCandidates: {windows: {id: 'windows-x64-0000000000000000'}}};
  const config = {candidate: 'windows-x64-1111111111111111', executableSha256: 'e'.repeat(64), dllSha256: 'd'.repeat(64)};
  const next = nightlyTracker(tracker, config, '123');
  assert.deepEqual(next.currentCandidates.windows, {id: config.candidate, exeSha256: config.executableSha256, dllSha256: config.dllSha256,
    qualification: 'nightly run 123; not a tracker baseline'});
  assert.equal(tracker.currentCandidates.windows.id, 'windows-x64-0000000000000000', 'the input is not changed');
  assert.deepEqual(stampNightly({platform: 'windows', scenarios: []}, '123'), {platform: 'windows', scenarios: [], runId: '123', nightly: '123'});
});

const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
// A minimal PE32+ file with an empty security directory, and its signed copy.
function pe(body) {
  const buffer = Buffer.alloc(0x200);
  buffer.writeUInt16LE(0x5a4d, 0); buffer.writeUInt32LE(0x80, 0x3c); buffer.writeUInt32LE(0x4550, 0x80);
  buffer.writeUInt16LE(0x20b, 0x98); buffer.writeUInt32LE(16, 0x98 + 108);
  buffer.write(body, 0x180);
  return buffer;
}
function sign(unsigned) {
  const signature = Buffer.from('signature');
  const signed = Buffer.concat([unsigned, signature]);
  const directory = 0x98 + 112 + 32;
  signed.writeUInt32LE(unsigned.length, directory); signed.writeUInt32LE(signature.length, directory + 4);
  return signed;
}

test('the installed files must be this candidate\'s, signed copies included', () => {
  const exe = pe('exe'), dll = pe('dll');
  const candidate = {exeSha256: sha256(exe), dllSha256: sha256(dll)};
  const files = {'i/exe': exe, 'i/dll': dll, 'c/exe': exe, 'c/dll': dll, 's/exe': sign(exe), 's/dll': sign(dll), 'o/dll': pe('old')};
  const read = name => files[name];
  const paths = {installedExe: 'i/exe', installedDll: 'i/dll', originalExe: 'c/exe', originalDll: 'c/dll'};
  assert.equal(installedMatches(candidate, paths, {signed: false, read, sha256}).match, true);
  assert.equal(installedMatches(candidate, {...paths, installedDll: 'o/dll'}, {signed: false, read, sha256}).match, false, 'an older payload');
  const signedHashes = new Set([sha256(files['s/exe']), sha256(files['s/dll'])]);
  assert.equal(installedMatches(candidate, {...paths, installedExe: 's/exe', installedDll: 's/dll'}, {signed: true, read, sha256, signedHashes}).match, true);
  assert.equal(installedMatches(candidate, {...paths, installedExe: 's/exe', installedDll: 'o/dll'}, {signed: true, read, sha256, signedHashes}).match, false);
  const result = installedMatches(candidate, paths, {signed: false, read, sha256});
  assert.deepEqual(result.sha256, {exe: candidate.exeSha256, dll: candidate.dllSha256});
});

test('the install check records the installed bytes and requires them to match', () => {
  const install = fs.readFileSync(file('chromium/tests/windows-install.mjs'), 'utf8');
  assert.match(install, /installedMatches\(candidate,/);
  assert.match(install, /record\.details\.installedSha256=/);
  assert.match(install, /const required=\[[^\]]*'installedMatchesCandidate'/);
});

// Codex review of Task 2 (2026-11-21).
import {spawnSync} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

test('the workflow never takes the hold token itself, only its SHA-256', () => {
  assert.doesNotMatch(workflow, /\n      hold_owner:\n/);
  assert.match(workflow, /\n      hold_owner_sha256:\n/);
  assert.doesNotMatch(signJob, /HOLD_OWNER: \$\{\{ inputs\.hold_owner \}\}/);
  const upload = step(signJob, 'Keep the signed installer on the draft release');
  assert.match(upload, /\.owner[\s\S]*Cryptography\.SHA256[\s\S]*-cne \$env:HOLD_OWNER_SHA256/);
});
test('every signing run names a hold and a source commit on chromium/next, checked before Azure signs anything', () => {
  const validate = step(signJob, 'Validate inputs');
  assert.match(validate, /if \(\$env:HOLD_OWNER_SHA256 -cnotmatch '\^\[0-9a-f\]\{64\}\$'\) \{ throw/);
  assert.match(validate, /if \(\$env:SOURCE_COMMIT -cnotmatch '\^\[0-9a-f\]\{40\}\$'\) \{ throw/);
  assert.match(step(signJob, 'Download, verify and unpack the candidate'), /compare\/\$\(\$env:SOURCE_COMMIT\)\.\.\.chromium\/next[\s\S]*'ahead'[\s\S]*'identical'/);
  const before = signJob.indexOf("- name: Check the draft's hold before signing");
  assert.ok(before > 0 && before < signJob.indexOf('- name: Sign the files inside'), 'the hold is checked before signing');
  for (const name of ["Check the draft's hold before signing", 'Keep the signed installer on the draft release']) {
    const body = step(signJob, name);
    assert.match(body, /--json assets --jq '\.assets\[\]\.name'\)\s*\n\s*if \(\$LASTEXITCODE -ne 0\) \{ throw/, `${name}: a failed listing fails`);
    assert.match(body, /-cne \$env:HOLD_OWNER_SHA256/);
    assert.doesNotMatch(body, /this signing run has no hold/);
  }
});
test('no test harness, installer or browser runs with the repository token in its environment', () => {
  for (const job of [candidateJob, signJob]) {
    for (const block of job.split('\n      - name: ').slice(1)) {
      if (!/GH_TOKEN: \$\{\{ github\.token \}\}/.test(block)) continue;
      for (const run of block.matchAll(/node chromium\/tests\//g)) {
        assert.ok(block.lastIndexOf('Remove-Item Env:GH_TOKEN', run.index) > 0, `step "${block.split('\n')[0]}" drops GH_TOKEN before ${block.slice(run.index, run.index + 60)}`);
      }
    }
  }
});
test('signing never runs for a nightly, and checks the source commit too', () => {
  assert.match(workflow, /\n  sign:\n[\s\S]*?if: \$\{\{ inputs\.sign && !inputs\.nightly \}\}/);
  const unpack = step(signJob, 'Download, verify and unpack the candidate');
  assert.match(unpack, /if \(\$env:SOURCE_COMMIT\) \{[\s\S]*treeCommit[\s\S]*-cne \$env:SOURCE_COMMIT/);
});
test('the workflow compares case-sensitively', () => {
  const validate = step(candidateJob, 'Validate inputs');
  assert.match(validate, /SOURCE_COMMIT -cnotmatch/);
  assert.match(validate, /CASE_LIST_ASSET -cne 'nightly-rerun\.json'/);
  assert.match(step(candidateJob, 'Verify and unpack it'), /\$built -cne \$env:SOURCE_COMMIT/);
});
// Since Chromium 160 the renderer is its own chrome_renderer.dll beside chrome.dll;
// a candidate that records it binds the installed renderer too.
test('a candidate with a renderer DLL binds the installed renderer, signed copies included', () => {
  const exe = pe('exe'), dll = pe('dll'), renderer = pe('renderer');
  const candidate = {exeSha256: sha256(exe), dllSha256: sha256(dll), rendererSha256: sha256(renderer)};
  const files = {'i/exe': exe, 'i/dll': dll, 'i/r': renderer, 'c/exe': exe, 'c/dll': dll, 'c/r': renderer,
    's/exe': sign(exe), 's/dll': sign(dll), 's/r': sign(renderer), 'o/r': pe('old')};
  const read = name => files[name];
  const paths = {installedExe: 'i/exe', installedDll: 'i/dll', installedRenderer: 'i/r', originalExe: 'c/exe', originalDll: 'c/dll', originalRenderer: 'c/r'};
  const unsigned = installedMatches(candidate, paths, {signed: false, read, sha256});
  assert.equal(unsigned.match, true);
  assert.deepEqual(unsigned.sha256, {exe: candidate.exeSha256, dll: candidate.dllSha256, renderer: candidate.rendererSha256});
  assert.equal(installedMatches(candidate, {...paths, installedRenderer: 'o/r'}, {signed: false, read, sha256}).match, false, 'an older renderer');
  assert.throws(() => installedMatches(candidate, {...paths, installedRenderer: undefined}, {signed: false, read, sha256}), /renderer/);
  const signedPaths = {...paths, installedExe: 's/exe', installedDll: 's/dll', installedRenderer: 's/r'};
  const all = new Set([sha256(files['s/exe']), sha256(files['s/dll']), sha256(files['s/r'])]);
  assert.equal(installedMatches(candidate, signedPaths, {signed: true, read, sha256, signedHashes: all}).match, true);
  const withoutRenderer = new Set([sha256(files['s/exe']), sha256(files['s/dll'])]);
  assert.equal(installedMatches(candidate, signedPaths, {signed: true, read, sha256, signedHashes: withoutRenderer}).match, false, 'the signing record must list the renderer');
  assert.equal(installedMatches(candidate, {...signedPaths, installedRenderer: 'i/r'}, {signed: true, read, sha256, signedHashes: all}).match, false, 'an unsigned renderer in a signed install');
});
test('the install check binds and names the renderer DLL when the candidate has one', () => {
  const install = fs.readFileSync(file('chromium/tests/windows-install.mjs'), 'utf8');
  assert.match(install, /installedRenderer:/);
  assert.match(install, /chrome_renderer\.dll/);
  const pack = fs.readFileSync(file('chromium/windows/package-candidate.mjs'), 'utf8');
  assert.match(pack, /rendererSha256/);
});
test('a signed install must also match the signing record', () => {
  const exe = pe('exe'), dll = pe('dll');
  const candidate = {exeSha256: sha256(exe), dllSha256: sha256(dll)};
  const badSig = Buffer.from(sign(exe)); badSig[badSig.length - 1] ^= 1;  // same layout, damaged signature bytes
  const files = {'s/exe': sign(exe), 's/dll': sign(dll), 'b/exe': badSig, 'c/exe': exe, 'c/dll': dll};
  const read = name => files[name];
  const paths = {installedExe: 's/exe', installedDll: 's/dll', originalExe: 'c/exe', originalDll: 'c/dll'};
  const signedHashes = new Set([sha256(files['s/exe']), sha256(files['s/dll'])]);
  assert.equal(installedMatches(candidate, paths, {signed: true, read, sha256, signedHashes}).match, true);
  assert.equal(installedMatches(candidate, {...paths, installedExe: 'b/exe'}, {signed: true, read, sha256, signedHashes}).match, false);
  assert.throws(() => installedMatches(candidate, paths, {signed: true, read, sha256}), /signing record/);
  const install = fs.readFileSync(file('chromium/tests/windows-install.mjs'), 'utf8');
  assert.match(install, /--signature-record=/);
  assert.match(step(signJob, 'Install check on the signed installer'), /--signature-record=\$env:SIGNED\\windows-signature\.json/);
});

// run-suite end to end, with a stand-in runner that writes what it was asked.
function runSuite(args, {existingResults = false, runnerExit = 0} = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'run-suite-'));
  const candidateDir = path.join(temp, 'candidate'), results = path.join(temp, 'results');
  fs.mkdirSync(candidateDir);
  const exe = 'e'.repeat(64), dll = 'd'.repeat(64);
  fs.writeFileSync(path.join(candidateDir, 'candidate.json'), JSON.stringify({id: 'windows-x64-dddddddddddddddd', exeSha256: exe, dllSha256: dll}));
  if (existingResults) { fs.mkdirSync(results); fs.writeFileSync(path.join(results, 'baseline.json'), JSON.stringify({runId: '100', scenarios: []})); }
  const runner = path.join(temp, 'runner.mjs');
  fs.writeFileSync(runner, `import fs from 'node:fs';
const [config, out, ...rest] = process.argv.slice(2);
if (fs.existsSync(out)) process.exit(2);
fs.mkdirSync(out, {recursive: true});
const list = rest.find(a => a.startsWith('--case-list='));
fs.writeFileSync(out + '/baseline.json', JSON.stringify({platform: 'windows', scenarios: [], ...(list ? {developmentSubset: {caseList: JSON.parse(fs.readFileSync(list.slice(12)))}} : {})}));
process.exit(${runnerExit});`);
  const tracker = path.join(temp, 'tracker.json');
  fs.writeFileSync(tracker, JSON.stringify({currentCandidates: {windows: {id: 'windows-x64-0000000000000000'}}}));
  const run = spawnSync(process.execPath, [file('chromium/windows/run-suite.mjs'), candidateDir, results, ...args],
    {encoding: 'utf8', env: {...process.env, BLANC_RUN_SUITE_RUNNER: runner, BLANC_RUN_SUITE_TRACKER: tracker}});
  const report = fs.existsSync(path.join(results, 'baseline.json')) ? JSON.parse(fs.readFileSync(path.join(results, 'baseline.json'), 'utf8')) : null;
  const trackerAfter = JSON.parse(fs.readFileSync(tracker, 'utf8'));
  fs.rmSync(temp, {recursive: true});
  return {run, report, trackerAfter};
}
test('a case list reaches the runner and its report', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'case-list-'));
  const list = path.join(temp, 'nightly-rerun.json');
  fs.writeFileSync(list, JSON.stringify(['spec/acceptance/F41-named-workspaces.feature:4:plain']));
  const {run, report} = runSuite(['--slice=f0', '--nightly=200', `--case-list=${list}`]);
  fs.rmSync(temp, {recursive: true});
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(report.developmentSubset.caseList, ['spec/acceptance/F41-named-workspaces.feature:4:plain']);
  assert.equal(report.runId, '200');
});
test('an existing results folder is refused, and an old report is never restamped', () => {
  const {run, report} = runSuite(['--slice=f0', '--nightly=200'], {existingResults: true});
  assert.notEqual(run.status, 0);
  assert.equal(report.runId, '100');
});
test('the tracker is restored after a nightly, even when the runner fails', () => {
  for (const runnerExit of [0, 3]) {
    const {trackerAfter} = runSuite(['--slice=f0', '--nightly=200'], {runnerExit});
    assert.equal(trackerAfter.currentCandidates.windows.id, 'windows-x64-0000000000000000', `runner exit ${runnerExit}`);
  }
});

// Codex final review (2026-11-21): the signing job's exact install-check options parse.
test('the install check accepts the signing job\'s --signature-record option', async () => {
  const {spawnSync} = await import('node:child_process');
  const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-sigrec-'));
  const record = path.join(dir, 'windows-signature.json');
  fs.writeFileSync(record, JSON.stringify({files: [{file: 'Chrome-bin\\chrome.exe', sha256: 'e'.repeat(64)}]}));
  const script = new URL('../tests/windows-install.mjs', import.meta.url);
  const run = spawnSync(process.execPath, [script.pathname.replaceAll('%20', ' '), dir, path.join(dir, 'out'), 'shipping.exe', '--installer=x.exe', '--signed', `--signature-record=${record}`], {encoding: 'utf8'});
  assert.doesNotMatch(run.stderr, /Unknown option/);
  assert.match(run.stderr, /runs on Windows/);
});
