'use strict';
// The optional self-hosted Mac (docs/ci-self-hosted-macos-runner.md) runs pull
// request code from this repository on a machine the owner controls, so every
// job that can land on it must refuse fork pull requests, and the GitHub-hosted
// Intel and release jobs must never move to it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const workflows = path.join(__dirname, '..', '..', '.github', 'workflows');
const read = (name) => fs.readFileSync(path.join(workflows, name), 'utf8');
const FORK_GUARD = "(github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)";

test('every runs-on that can pick the self-hosted Mac also refuses forks', () => {
  let uses = 0;
  for (const name of fs.readdirSync(workflows).filter((f) => f.endsWith('.yml'))) {
    for (const line of read(name).split('\n')) {
      if (!/^\s*runs-on:/.test(line) || !line.includes('MAC_RUNNER_LABELS')) continue;
      uses += 1;
      assert.ok(line.includes(FORK_GUARD), `${name}: ${line.trim()}`);
      assert.ok(line.includes("vars.MAC_RUNNER_LABELS != ''"), `${name}: falls back to the hosted runner when unset`);
    }
  }
  assert.equal(uses, 4, 'two parity-guards desktop jobs and both iOS jobs');
});

test('the browser-shortcuts macOS leg stays GitHub-hosted', () => {
  // Its smoke posts real key events (native-keys-mac.swift), which needs
  // Accessibility. Hosted macOS images grant the runner that already; on the
  // self-hosted Mac it would let every job drive the machine's keyboard and mouse.
  const job = read('parity-guards.yml').split(/\n  (?=[a-z-]+:\n)/).find((block) => block.startsWith('browser-shortcuts:'));
  assert.ok(job, 'browser-shortcuts job');
  assert.match(job, /^\s*runs-on: \$\{\{ matrix\.os \}\}$/m);
  assert.ok(!job.includes('MAC_RUNNER_LABELS'));
});

test('Intel and the release workflows stay on GitHub-hosted runners; only Apple Silicon legs move', () => {
  for (const name of ['release-windows-linux.yml', 'prerelease-smoke.yml', 'nightly-desktop.yml', 'ublock-origin.yml']) {
    assert.ok(!read(name).includes('MAC_RUNNER_LABELS'), name);
  }
  assert.doesNotMatch(read('unit-tests.yml'), /MAC_RUNNER_LABELS/);
  // Both iOS jobs. The iPhone job's nightly run stays hosted, the only one on
  // iOS 26. Each self-hosted runner uses its own Simulator, the iPhone suites
  // take turns, and a cancelled run's clones are cleared.
  const ios = read('ios.yml');
  const iosRunsOn = ios.split('\n').filter((line) => /^\s*runs-on:.*MAC_RUNNER_LABELS/.test(line));
  assert.equal(iosRunsOn.length, 2);
  assert.match(iosRunsOn[0], /github\.event_name != 'schedule'/);
  assert.doesNotMatch(iosRunsOn[1], /schedule/);
  assert.equal((ios.match(/\$\(python3 scripts\/ci-own-simulator\.py/g) || []).length, 2);
  assert.match(ios, /ci-ios-test\.sh iPhone "\$\{\{ steps\.sim\.outputs\.udid \}\}" \$\{\{ steps\.scope\.outputs\.only \}\}/);
  assert.match(ios, /ci-ios-test\.sh iPad test /);
  assert.match(ios, /xcodebuild build-for-testing/);
  assert.match(ios, /python3 scripts\/ci-ios-flaky-tests\.py/);
  assert.match(ios, /if: \$\{\{ always\(\) && runner\.environment == 'self-hosted' \}\}\n\s+run: python3 scripts\/ci-own-simulator\.py --clear-clones "iPhone"/);
  assert.doesNotMatch(ios, /^\s*sudo xcode-select/m);
});

test('the iPhone nightly, forks and unconfigured jobs always use hosted macOS', () => {
  const expression = read('ios.yml').match(/^    runs-on: \$\{\{ (.+) \}\}$/m)[1];
  const route = new Function('vars', 'github', 'fromJSON', `return (${expression});`);
  for (const event of ['schedule', 'pull_request', 'push', 'workflow_dispatch']) {
    for (const repo of ['bnfy/blanc', 'someone/fork']) {
      for (const shared of ['', '["blanc-ci"]']) {
        for (const gui of ['', '["blanc-gui"]']) {
          const github = { event_name: event, repository: 'bnfy/blanc', event: {
            pull_request: { head: { repo: { full_name: repo } } },
          } };
          const hosted = !shared || event === 'schedule' || (event === 'pull_request' && repo !== github.repository);
          const vars = { MAC_RUNNER_LABELS: shared, MAC_GUI_RUNNER_LABELS: gui };
          assert.deepEqual(route(vars, github, JSON.parse), hosted ? 'macos-26' : JSON.parse(shared));
        }
      }
    }
  }
});

test('the VM runners keep the direct runner\'s labels and keep the host credential out of the VMs', () => {
  const scripts = path.join(__dirname, '..', '..', 'scripts');
  const vm = fs.readFileSync(path.join(scripts, 'ci-mac-vm-runners.sh'), 'utf8');
  const direct = fs.readFileSync(path.join(scripts, 'ci-mac-runner-setup.sh'), 'utf8');
  const studio = fs.readFileSync(path.join(scripts, 'ci-studio-runners.sh'), 'utf8');
  const labels = (source) => source.match(/^LABELS_JSON='(.+)'$/m)?.[1];
  assert.equal(labels(vm), labels(direct), 'switching install paths must not change MAC_RUNNER_LABELS');
  assert.equal(labels(studio), labels(direct), 'the Mac Studio runners take the same jobs');
  // The Studio runs pull request code under its own standard account, never the admin's.
  assert.match(studio, /^CI_USER=blanc-ci$/m);
  assert.match(studio, /sudo -u "\$CI_USER"/);
  assert.deepEqual(JSON.parse(labels(vm)), vm.match(/^LABELS=\((.+)\)$/m)[1].split(' '));
  // Each VM gets only its own single-use runner config, through a read-only share.
  assert.match(vm, /generate-jitconfig/);
  assert.match(vm, /--dir="blanc-ci:\$share:ro"/);
  assert.match(vm, /\.\/run\.sh --jitconfig/);
  assert.doesNotMatch(vm, /gh auth token|GH_TOKEN|registration-token/);
  // Apple allows two macOS VMs per Mac.
  assert.match(vm, /SLOTS >= 1 && SLOTS <= 2/);
});

test('the parity macOS legs stay nightly even with the self-hosted Mac', () => {
  // On every pull request they queued three more jobs per PR for the Mac's two
  // VM slots (October 26, 2026).
  const matrices = read('parity-guards.yml').split('\n').filter((line) => /^\s*os: \$\{\{ fromJSON\(/.test(line));
  assert.equal(matrices.length, 3);
  for (const line of matrices) {
    assert.ok(line.includes("github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'"), line.trim());
    assert.ok(!line.includes('MAC_RUNNER_LABELS'), line.trim());
  }
});

test('the jobs that open Blanc windows share one GUI runner on the Mac Studio', () => {
  // The Studio's runners share one login session, so two Electron test apps
  // running at once take focus from each other, and Blanc rightly closes the
  // uBO popup when its window loses focus (December 16, 2026). These jobs go to
  // the runner labelled blanc-gui, one at a time; the variable unset, they
  // fall back to the shared labels.
  const GUI = 'fromJSON(vars.MAC_GUI_RUNNER_LABELS || vars.MAC_RUNNER_LABELS)';
  const jobLine = (file, job) => {
    const block = read(file).split(/\n  (?=[a-z-]+:\n)/).find((b) => b.startsWith(`${job}:`));
    assert.ok(block, `${file} ${job}`);
    return block.split('\n').find((line) => /^\s*runs-on:/.test(line));
  };
  for (const [file, job] of [['parity-guards.yml', 'workspace-regressions'], ['parity-guards.yml', 'favorites-import']]) {
    const line = jobLine(file, job);
    assert.ok(line.includes(GUI), `${file} ${job}: ${line.trim()}`);
    assert.ok(line.includes(FORK_GUARD), `${file} ${job} still refuses forks`);
  }
  // Jobs that open no Blanc window keep every runner. The iPhone job queued
  // behind the iPad job when it was held to this one (December 27, 2026).
  assert.ok(!read('unit-tests.yml').includes('MAC_GUI_RUNNER_LABELS'));
  assert.ok(!read('ios.yml').includes('MAC_GUI_RUNNER_LABELS'));
  const studio = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ci-studio-runners.sh'), 'utf8');
  const gui = JSON.parse(studio.match(/^GUI_LABELS_JSON='(.+)'$/m)[1]);
  const shared = JSON.parse(studio.match(/^LABELS_JSON='(.+)'$/m)[1]);
  assert.deepEqual(gui, shared.map((label) => (label === 'blanc-ci' ? 'blanc-gui' : label)));
  assert.match(studio, /^GUI_LABEL=blanc-gui$/m);
  assert.match(studio, /\[ "\$i" = 1 \] && labels="\$LABEL,\$GUI_LABEL"/);
});
