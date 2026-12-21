'use strict';

// GitHub-hosted runners' default apt mirror, azure.archive.ubuntu.com, failed
// to resolve on November 11, 2026, so every workflow step that installs
// packages points apt elsewhere first: through scripts/ci-apt-mirror.sh where
// the job checks out the workflow commit, inline where it may check out an
// older ref (the release workflow, the hosted published-asset smoke).
// ecs-release-pipeline.test.js also guards the release path.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

test('every apt-get update in parity-guards runs after the mirror switch, in the same step', () => {
  const workflow = read('.github', 'workflows', 'parity-guards.yml');
  const steps = workflow.split(/\n(?=\s+- (?:name|uses|run):)/);
  const apt = steps.filter(step => step.includes('apt-get update'));
  assert.ok(apt.length >= 2, 'shared-spaces and browser-shortcuts install packages');
  for (const step of apt) {
    const mirror = step.indexOf('bash scripts/ci-apt-mirror.sh');
    assert.ok(mirror >= 0 && mirror < step.indexOf('apt-get update'), `mirror first in:\n${step}`);
  }
});

test('the Site workflow switches the mirror before Playwright installs its apt packages', () => {
  const workflow = read('.github', 'workflows', 'site.yml');
  const steps = workflow.split(/\n(?=\s+- (?:name|uses|run):)/);
  const deps = steps.filter(step => step.includes('--with-deps'));
  assert.equal(deps.length, 1, 'one Playwright install with system packages');
  const [step] = deps;
  const mirror = step.indexOf('bash scripts/ci-apt-mirror.sh');
  assert.ok(mirror >= 0 && mirror < step.indexOf('playwright install'), `mirror first in:\n${step}`);
  assert.match(step, /bash scripts\/ci-apt-mirror\.sh && npx playwright install --with-deps chromium/, 'a failed switch stops the step');
});

test('the mirror script leaves azure.archive.ubuntu.com and refuses to run off a CI runner', () => {
  const script = read('scripts', 'ci-apt-mirror.sh');
  assert.match(script, /^set -euo pipefail$/m);
  assert.match(script, /GITHUB_ACTIONS:-\} != true \|\| \$\{RUNNER_OS:-\} != Linux/);
  // The whole line, so kernel.org is ranked first and archive.ubuntu.com is
  // only a fallback: unranked, archive.ubuntu.com was tried first on every
  // index and timed out. The fallback serves files kernel.org's pool lacks
  // (pango's security update, December 17, 2026).
  assert.match(script, /^\s*printf 'http:\/\/mirrors\.edge\.kernel\.org\/ubuntu\/\\tpriority:1\\nhttp:\/\/archive\.ubuntu\.com\/ubuntu\/\\tpriority:2\\n' \| sudo tee \/etc\/apt\/apt-mirrors\.txt >\/dev\/null$/m);
  assert.match(script, /azure\.archive\.ubuntu\.com is still configured/);
  // Only when kernel.org can't deliver an index in 15 seconds and the archive
  // can does archive.ubuntu.com go first (December 20, 2026, kernel.org stalled).
  assert.match(script, /fetch\(\) \{ curl -4 -fsS -o \/dev\/null --max-time 15 "\$1\$index"; \}/);
  assert.match(script, /if ! fetch http:\/\/mirrors\.edge\.kernel\.org\/ubuntu\/ && fetch http:\/\/archive\.ubuntu\.com\/ubuntu\/; then/);
  assert.match(script, /^\s*printf 'http:\/\/archive\.ubuntu\.com\/ubuntu\/\\tpriority:1\\nhttp:\/\/mirrors\.edge\.kernel\.org\/ubuntu\/\\tpriority:2\\n' \| sudo tee \/etc\/apt\/apt-mirrors\.txt >\/dev\/null$/m);
  assert.match(script, /Acquire::ForceIPv4 "true";/, 'runners have no IPv6 route to the mirror');
  assert.doesNotMatch(script, /apt-get/, 'the step itself runs apt, after the script');
});

test('no workflow step installs apt packages before leaving the default mirror', () => {
  const dir = path.join(ROOT, '.github', 'workflows');
  const files = fs.readdirSync(dir).filter(name => /\.ya?ml$/.test(name));
  let checked = 0;
  for (const name of files) {
    const steps = read('.github', 'workflows', name).split(/\n(?=\s+- (?:name|uses|run|id):)/);
    for (const step of steps) {
      // Only the runner's own apt counts: a `docker run` image keeps its own
      // sources, which a switch on the runner can't reach (the Linux fork's
      // candidate workflow installs inside Ubuntu, Debian and Fedora images).
      const container = step.search(/docker run/);
      const host = container < 0 ? step : step.slice(0, container);
      const apt = host.search(/apt-get (?:update|install)|apt install|--with-deps|ci-apt-install\.sh/);
      if (apt < 0) continue;
      checked += 1;
      const script = step.indexOf('ci-apt-mirror.sh');
      const inline = step.indexOf("printf 'http://mirrors.edge.kernel.org/ubuntu/\\tpriority:1\\nhttp://archive.ubuntu.com/ubuntu/\\tpriority:2\\n' | sudo tee /etc/apt/apt-mirrors.txt");
      const mirror = [script, inline].filter(index => index >= 0);
      assert.ok(mirror.length && Math.min(...mirror) < apt, `${name}: mirror switch must come first in:\n${step}`);
      // An unranked fallback was tried first on every index (#1452): archive.ubuntu.com only ranked after kernel.org.
      assert.doesNotMatch(step, /printf '%s\\n'[^\n]*archive\.ubuntu\.com/, `${name}: archive.ubuntu.com only as a ranked fallback`);
      if (inline >= 0) assert.match(step, /azure\.archive\.ubuntu\.com is still configured/, `${name}: inline switch must refuse a leftover Azure host`);
    }
  }
  assert.ok(checked >= 10, `found only ${checked} apt steps; the step splitter may have broken`);
});

test('the apt install helper retries a failed update or install after a pause', () => {
  const script = read('scripts', 'ci-apt-install.sh');
  assert.match(script, /^set -euo pipefail$/m);
  assert.match(script, /GITHUB_ACTIONS:-\} != true \|\| \$\{RUNNER_OS:-\} != Linux/);
  assert.match(script, /for attempt in 1 2 3; do/);
  assert.match(script, /if sudo timeout [^\n]*apt-get update &&\n\s+sudo timeout [^\n]*apt-get install -y "\$@"; then exit 0; fi/);
  assert.match(script, /sleep 60/);
  assert.doesNotMatch(script, /ci-apt-mirror/, 'the step switches the mirror first, as everywhere else');
});

test('every host apt install in the Linux fork checks is retried', () => {
  // On December 9, 2026 kernel.org refused connections for a few minutes and
  // a single apt-get install stopped the nightly's x64 suite (run 48279289284).
  const steps = read('.github', 'workflows', 'chromium-linux-candidate.yml').split(/\n(?=\s+- (?:name|uses|run|id):)/);
  let checked = 0;
  for (const step of steps) {
    const container = step.search(/docker run/);
    const host = container < 0 ? step : step.slice(0, container);
    if (!/sudo apt-get install|ci-apt-install\.sh/.test(host)) continue;
    checked += 1;
    assert.doesNotMatch(host, /sudo apt-get (?:update|install)/, `install through scripts/ci-apt-install.sh in:\n${step}`);
  }
  assert.ok(checked >= 10, `found only ${checked} host apt steps`);
});

test('the apt install helper gives each apt-get a time limit, so a stalled mirror is retried', () => {
  // On December 18, 2026 two hosted x64 runs sat silent in ci-apt-install.sh's
  // apt-get update for an hour (kernel.org timed out, apt fell back to
  // archive.ubuntu.com, fetched the release files and stalled): a stall never
  // fails, so the helper's three tries never ran.
  const script = read('scripts', 'ci-apt-install.sh');
  assert.match(script, /sudo timeout --kill-after=30 300 apt-get update/, 'each update try stops after five minutes');
  assert.match(script, /sudo timeout --kill-after=30 900 apt-get install -y "\$@"/, 'each install try stops after fifteen minutes');
  assert.match(script, /sudo dpkg --configure -a/, 'an install stopped mid-way is finished before the next try');
  assert.match(script, /for attempt in 1 2 3; do/);
});
