'use strict';
// The iOS workflow runs for changes to its own helpers and Xcode inputs.
// Every input outside ios/ (a project reference or a symlink in ios/Blanc) must
// be in its path filters, and nothing else may be, so desktop-only changes
// never start a macOS simulator run.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '../..');
// Windows checkouts may use CRLF.
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const workflow = read('.github/workflows/ios.yml');
const helpers = ['scripts/ci-ios-test.sh', 'scripts/ci-ios-flaky-tests.py', 'scripts/ci-own-simulator.py'];
const project = read('ios/Blanc/Blanc.xcodeproj/project.pbxproj');

function listed(event) {
  const block = workflow.split(new RegExp(`^  ${event}:\\n`, 'm'))[1];
  const lines = block.split(/^    paths:\n/m)[1].split('\n');
  const out = [];
  for (const line of lines) {
    const m = line.match(/^      - (.+)$/);
    if (!m) break;
    out.push(m[1]);
  }
  return out;
}

function externalInputs() {
  const inputs = new Set();
  // Project references climb out of ios/Blanc with ../../.
  // Xcode quotes a path with characters such as "-".
  for (const m of project.matchAll(/path = "?\.\.\/\.\.\/([^;"]+)"?;/g)) {
    const ref = m[1].replace(/^"|"$/g, '');
    const kind = project.slice(project.lastIndexOf('{', m.index), m.index);
    inputs.add(/lastKnownFileType = folder/.test(kind) ? `${ref}/**` : ref);
  }
  // Symlinked sources in ios/Blanc point at generated files elsewhere. Take
  // each link and its target from git's index (mode 120000, blob = target),
  // not the checkout: Windows without symlink support writes a plain file.
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  for (const line of git('ls-files', '-s', '--', 'ios/Blanc').split('\n')) {
    const m = line.match(/^120000 ([0-9a-f]+) \d+\t(ios\/Blanc\/[^/]+)$/);
    if (!m) continue;
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(m[2]), git('cat-file', '-p', m[1]).trim()));
    if (!target.startsWith('ios/')) inputs.add(target);
  }
  return inputs;
}

test('the iOS workflow runs for its helpers and exactly the inputs the Xcode project builds from', () => {
  const expected = new Set(['.github/workflows/ios.yml', 'ios/**', ...helpers, ...externalInputs()]);
  for (const event of ['push', 'pull_request']) {
    assert.deepEqual(new Set(listed(event)), expected, `${event} paths`);
  }
});

test('desktop-only sources and Android outputs do not start an iOS run', () => {
  for (const event of ['push', 'pull_request']) {
    const paths = listed(event);
    for (const broad of ['settings-schema/**', 'tokens/**', 'copy/generated/**', 'src/**']) {
      assert.ok(!paths.includes(broad), `${event} must not list ${broad}`);
    }
  }
});

test('pull requests run the iOS UI tests for app or CI changes', () => {
  // UI tests take most of the run; shared inputs (pages, blocklist, bridges,
  // generated Swift) get the unit tests on a PR, and main gets everything
  // on every push and nightly.
  assert.match(workflow, /^  schedule:\n    - cron: '[^']+'$/m, 'a nightly full run');
  const step = workflow.split('- name: Choose the tests')[1].split('- name: Build')[0];
  assert.match(step, /if \[ "\$EVENT" = pull_request \]/);
  assert.ok(step.includes('if git diff --quiet "$BASE" HEAD -- ios/ .github/workflows/ios.yml'));
  for (const helper of helpers) assert.ok(step.includes(helper), helper);
  assert.match(step, /only="-only-testing:BlancTests"/);
  assert.match(workflow, /\$\{\{ steps\.scope\.outputs\.only \}\}/);
});
