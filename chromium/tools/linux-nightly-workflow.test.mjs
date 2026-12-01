// The Linux candidate workflow and suite runner, as a night uses them
// (docs/superpowers/plans/2026-12-01-linux-nightly.md, Task 4).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import {linuxNightlyTracker, withNightlyTracker, nightlyOptions} from '../linux/run-suite.mjs';
import {matchesLinuxCandidate} from '../linux/candidate.mjs';

const chromium = fileURLToPath(new URL('../', import.meta.url));
const text = fs.readFileSync(path.join(chromium, '../.github/workflows/chromium-linux-candidate.yml'), 'utf8');
const workflow = YAML.parse(text);
const inputs = workflow.on.workflow_dispatch.inputs;
const step = (job, name) => workflow.jobs[job].steps.find(s => s.name === name);

test('the workflow takes the night\'s four inputs, and nothing else changes for other dispatches', () => {
  assert.equal(inputs.nightly.type, 'boolean');
  assert.equal(inputs.nightly.default, false);
  assert.equal(inputs.case_list_asset.type, 'string');
  assert.equal(inputs.case_list_asset.default, '');
  assert.deepEqual(inputs.asset.options, ['candidate', 'nightly-prototype']);
  assert.equal(inputs.asset.default, 'candidate');
  assert.deepEqual(inputs.draft_tag.options, ['fork-linux-candidate', 'fork-linux-candidate-rehearsal']);
  assert.equal(inputs.draft_tag.default, 'fork-linux-candidate');
  assert.ok(Object.keys(inputs).length <= 25);
  const env = workflow.jobs.candidate.env;
  assert.equal(env.DRAFT_TAG, "${{ inputs.draft_tag || 'fork-linux-candidate' }}");
  assert.equal(workflow.jobs.install.env.DRAFT_TAG, env.DRAFT_TAG, 'beta-install reads the same draft');
});

// Runs the validate step with the given inputs; returns whether it accepted them.
function validates(overrides) {
  const env = {...process.env, ARCH: 'x64', CANDIDATE_SHA256: 'a'.repeat(64), SUITE: 'f0', ONLY: '', NATIVE_CHECKS: '',
    DRAFT_TAG: 'fork-linux-candidate', ASSET_KIND: 'candidate', NIGHTLY: 'false', CASE_LIST_ASSET: '', SOURCE_COMMIT: '', ...overrides};
  // Only the night's own checks: macOS's bash 3.2 can't compile the existing
  // {0,600} pattern, which the hosted Ubuntu runner's bash can.
  const nightLines = step('candidate', 'Validate inputs').run.split('\n').filter(line => /DRAFT_TAG|ASSET_KIND|SOURCE_COMMIT|CASE_LIST_ASSET/.test(line));
  assert.equal(nightLines.length, 5);
  try { execFileSync('bash', ['-euo', 'pipefail', '-c', nightLines.join('\n')], {env, stdio: 'pipe'}); return true; } catch { return false; }
}
test('the validate step accepts the night\'s inputs and refuses anything else', () => {
  assert.ok(validates({}));
  assert.ok(validates({ASSET_KIND: 'nightly-prototype', NIGHTLY: 'true', SOURCE_COMMIT: 'b'.repeat(40), DRAFT_TAG: 'fork-linux-candidate-rehearsal'}));
  assert.ok(validates({CASE_LIST_ASSET: 'nightly-rerun-x64.json', NIGHTLY: 'true'}));
  assert.ok(!validates({CASE_LIST_ASSET: 'nightly-rerun-arm64.json'}), 'the list must be this architecture\'s');
  assert.ok(!validates({CASE_LIST_ASSET: 'nightly-rerun-x64.json', ONLY: 'glance'}), 'not with only');
  assert.ok(!validates({SOURCE_COMMIT: 'B'.repeat(40)}));
  assert.ok(!validates({DRAFT_TAG: 'fork-windows-candidate'}));
  assert.ok(!validates({ASSET_KIND: 'blanc-linux-x64-candidate.tar.gz'}));
});

test('the candidate job pins the harness to the source commit before any repository script runs', () => {
  const steps = workflow.jobs.candidate.steps;
  const pin = steps.findIndex(s => s.name === 'Pin the source commit');
  assert.ok(pin > 0);
  assert.match(steps[pin].if, /inputs\.sourceCommit != ''/);
  assert.match(steps[pin].run, /compare\/\$\{SOURCE_COMMIT\}\.\.\.chromium\/next/);
  assert.match(steps[pin].run, /\$status == ahead \|\| \$status == identical/);
  const firstNode = steps.findIndex(s => /\bnode\b/.test(s.run ?? ''));
  assert.ok(pin < firstNode, 'pinned before the first node step');
  const checkSource = steps.find(s => s.name === 'Check the candidate\'s source commit');
  assert.match(checkSource.run, /treeCommit/);
  const suite = step('candidate', 'Foundation suite').run;
  assert.match(suite, /--nightly=\$GITHUB_RUN_ID/);
  assert.match(suite, /--case-list=\$CASE_LIST/);
});

// Runs the asset selection step for the given arch and kind.
function selected(arch, kind) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'linux-asset-'));
  const envFile = path.join(temp, 'env');
  fs.writeFileSync(envFile, '');
  execFileSync('bash', ['-euo', 'pipefail', '-c', step('candidate', 'Select candidate assets').run],
    {cwd: path.join(chromium, '..'), env: {...process.env, ARCH: arch, ASSET_KIND: kind, GITHUB_ENV: envFile}, stdio: 'pipe'});
  return /^ASSET=(.*)$/m.exec(fs.readFileSync(envFile, 'utf8'))[1];
}
test('the nightly prototype has its own asset name; hand candidates keep theirs', () => {
  assert.equal(selected('x64', 'candidate'), 'blanc-linux-x64-candidate.tar.gz');
  assert.equal(selected('arm64', 'nightly-prototype'), 'blanc-linux-arm64-nightly-prototype.tar.gz');
});

const config = {candidate: 'linux-arm64-3333333333333333', executableSha256: 'e'.repeat(64)};
test('a nightly names its candidate in the tracker for that architecture only', () => {
  const tracker = {currentCandidates: {linux: {x64: {id: 'linux-x64-1', arch: 'x64', exeSha256: 'x'}, arm64: {id: 'linux-arm64-old', arch: 'arm64', exeSha256: 'y'}}, windows: {id: 'w'}}};
  const next = linuxNightlyTracker(tracker, config, 'arm64', '7');
  assert.deepEqual(next.currentCandidates.linux.x64, tracker.currentCandidates.linux.x64);
  assert.equal(next.currentCandidates.linux.arm64.qualification, 'nightly run 7; not a tracker baseline');
  assert.ok(matchesLinuxCandidate(next.currentCandidates.linux, 'arm64', config));
  assert.equal(next.currentCandidates.windows.id, 'w');
  assert.equal(tracker.currentCandidates.linux.arm64.id, 'linux-arm64-old', 'the input is not changed');
  // A legacy single-entry tracker becomes per-architecture.
  const legacy = linuxNightlyTracker({currentCandidates: {linux: {id: 'linux-x64-1', arch: 'x64', exeSha256: 'x'}}}, config, 'arm64', '7');
  assert.equal(legacy.currentCandidates.linux.x64.id, 'linux-x64-1');
});

test('the tracker goes back after the run, even when the run throws, and the baseline is stamped', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linux-tracker-'));
  const trackerFile = path.join(dir, 'tracker.json');
  const original = JSON.stringify({currentCandidates: {linux: {}}});
  fs.writeFileSync(trackerFile, original);
  assert.throws(() => withNightlyTracker({trackerFile, config, arch: 'arm64', runId: '7'}, () => {
    assert.ok(matchesLinuxCandidate(JSON.parse(fs.readFileSync(trackerFile, 'utf8')).currentCandidates.linux, 'arm64', config));
    throw new Error('runner crashed');
  }), /runner crashed/);
  assert.equal(fs.readFileSync(trackerFile, 'utf8'), original);
  const results = path.join(dir, 'results');
  fs.mkdirSync(results);
  fs.writeFileSync(path.join(results, 'baseline.json'), JSON.stringify({platform: 'linux', arch: 'arm64'}));
  withNightlyTracker({trackerFile, config, arch: 'arm64', runId: '7', results}, () => {});
  assert.equal(JSON.parse(fs.readFileSync(path.join(results, 'baseline.json'), 'utf8')).runId, '7');
  assert.equal(fs.readFileSync(trackerFile, 'utf8'), original);
});

test('the runner\'s options: a nightly takes a case list, never with only', () => {
  assert.deepEqual(nightlyOptions(['--slice=f0', '--nightly=7', '--case-list=/tmp/l.json']), {runId: '7', extra: ['--case-list=/tmp/l.json'], only: null});
  assert.deepEqual(nightlyOptions(['--slice=f0', '--only=glance']), {runId: null, extra: ['--only=glance'], only: 'glance'});
  assert.throws(() => nightlyOptions(['--slice=f0', '--only=glance', '--case-list=/tmp/l.json']));
});
