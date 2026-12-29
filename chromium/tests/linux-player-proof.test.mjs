import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import YAML from 'yaml';
import {proofInputs, setupScript} from './linux-player-proof.mjs';

test('Player proof binds the package version, repository, digest, system and install method', () => {
  const args = ['ubuntu', 'packagekit', 'staging', '1.56.0', 'a'.repeat(64)];
  assert.equal(proofInputs(...args).report, 'player-proof-ubuntu-packagekit.json');
  for (const [index, wrong] of [[0, 'arch'], [1, 'other'], [2, 'https://elsewhere'], [3, '1.2.3.4'], [3, '1.2.03'], [4, '']]) {
    assert.throws(() => proofInputs(...args.with(index, wrong)));
  }
  for (const system of ['ubuntu', 'debian', 'fedora']) {
    const {host, path, browser} = proofInputs(system, 'manual', 'production', ...args.slice(3));
    assert.deepEqual([host + path, browser], ['https://pkg.blanc.day', 'blanc-beta']);
  }
});

test('the hosted proof separates the two install paths on all three systems', () => {
  const workflow = YAML.parse(fs.readFileSync(new URL('../../.github/workflows/chromium-linux-candidate.yml', import.meta.url), 'utf8'));
  const job = workflow.jobs['player-proof'];
  assert.ok(workflow.on.workflow_dispatch.inputs.check.options.includes('player-proof'));
  assert.deepEqual(job.strategy.matrix.system, ['ubuntu', 'debian', 'fedora']);
  assert.deepEqual(job.strategy.matrix.method, ['packagekit', 'manual']);
  const script = job.steps.map(s => s.run).join('\n');
  for (const text of ['apparmor_restrict_unprivileged_userns', 'debian:12', 'fedora:45',
    'org.freedesktop.packagekit.package-install', 'linux-player-proof.mjs']) assert.ok(script.includes(text), text);
});

test('the stable proof uses stable Blanc\u2019s own name, files and address', () => {
  const inputs = repository => proofInputs('fedora', 'manual', repository, '1.56.0', 'a'.repeat(64));
  const staging = inputs('stable-staging');
  assert.deepEqual([staging.host + staging.path, staging.browser], ['https://pkg-staging.blanc.day/stable', 'blanc']);
  assert.throws(() => inputs('stable'), /repository/);
  for (const heading of ['Download and verify the key', 'Debian and Ubuntu', 'Fedora']) {
    const script = setupScript(heading, inputs('stable-production'));
    assert.doesNotMatch(script, /blanc-beta|Blanc Beta|blanc\.day\/(?!stable\/)/);
    assert.match(setupScript(heading, inputs('production')), /blanc-beta/);
  }
  assert.match(setupScript('Debian and Ubuntu', inputs('stable-production')), /https:\/\/pkg\.blanc\.day\/stable\/deb stable main/);
  const workflow = YAML.parse(fs.readFileSync(new URL('../../.github/workflows/chromium-linux-candidate.yml', import.meta.url), 'utf8'));
  assert.deepEqual(workflow.on.workflow_dispatch.inputs.repository.options, ['staging', 'production', 'stable-staging', 'stable-production']);
});
