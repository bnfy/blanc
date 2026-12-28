'use strict';
// The Python helpers ios.yml runs, checked without a Simulator.
const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const scripts = path.join(__dirname, '../../scripts');
const python = process.platform === 'win32' ? 'python' : 'python3';

/** Loads scripts/<file> as `m` and prints the JSON of `expression`, with `input` as `data`. */
function evaluate(file, expression, input) {
  const code = [
    'import importlib.util, json, sys',
    'sys.dont_write_bytecode = True',
    'spec = importlib.util.spec_from_file_location("m", sys.argv[1])',
    'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'data = json.load(sys.stdin)',
    `print(json.dumps(${expression}))`,
  ].join('\n');
  const run = spawnSync(python, ['-c', code, path.join(scripts, file)], { input: JSON.stringify(input), encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
}

const testCase = (nodeIdentifier, result, tries = []) => ({
  nodeType: 'Test Case', name: nodeIdentifier.split('/')[1], nodeIdentifier, result,
  children: tries.map((r) => ({ nodeType: 'Repetition', name: 'Try', result: r })),
});

test('the flaky-test list names every test with a failed try, and how it ended', () => {
  const report = {
    testNodes: [{
      nodeType: 'Test Plan', children: [{
        nodeType: 'UI test bundle', children: [{
          nodeType: 'Test Suite', children: [
            testCase('A/testSteady()', 'Passed'),
            testCase('A/testSkipped()', 'Skipped'),
            testCase('A/testFlaky()', 'Passed', ['Failed', 'Passed']),
            testCase('B/testBroken()', 'Failed', ['Failed', 'Failed']),
            testCase('B/testFailedOnce()', 'Failed'),
            testCase('C/testKnownIssue()', 'Expected Failure'),
            testCase('C/testKnownIssueOnce()', 'Passed', ['Expected Failure', 'Passed']),
          ],
        }],
      }],
    }],
  };
  assert.deepEqual(evaluate('ci-ios-flaky-tests.py', 'm.failures(data)', report),
    [['A/testFlaky()', true], ['B/testBroken()', false], ['B/testFailedOnce()', false]]);
  assert.deepEqual(evaluate('ci-ios-flaky-tests.py', 'm.known_issues(data)', report), ['C/testKnownIssue()', 'C/testKnownIssueOnce()']);
});

test('a runner clears only the clones of its own Simulator', () => {
  const listing = {
    devices: {
      'iOS-27-2': [
        { udid: 'mine-1', name: 'Clone 1 of Blanc CI blanc-studio-1 iPhone' },
        { udid: 'mine-12', name: 'Clone 12 of Blanc CI blanc-studio-1 iPhone' },
        { udid: 'other-runner', name: 'Clone 1 of Blanc CI blanc-studio-2 iPhone' },
        { udid: 'base', name: 'Blanc CI blanc-studio-1 iPhone' },
        { udid: 'other-family', name: 'Clone 1 of Blanc CI blanc-studio-1 iPhone Duo' },
      ],
    },
  };
  assert.deepEqual(evaluate('ci-own-simulator.py', 'm.clones_of("Blanc CI blanc-studio-1 iPhone", data)', listing), ['mine-1', 'mine-12']);
});

function fakeRunner(t) {
  const fs = require('node:fs');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'blanc-ios-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const stub = (name, script) => fs.writeFileSync(path.join(dir, name), `#!/bin/bash\n${script}\n`, { mode: 0o755 });
  stub('date', 'echo "$TIME_ET"');
  stub('ps', 'echo "$NIGHTLY"');
  stub('lockf', [
    '[[ "$1" == -k && "$2" == "$HOME/.blanc-iphone-suite.lock" ]] || exit 2',
    'shift 2',
    'export LOCKED=yes',
    'if [[ "$START_DURING_WAIT" == yes ]]; then export NIGHTLY=beta-nightly.sh; fi',
    'exec "$@"',
  ].join('\n'));
  stub('xcodebuild', 'echo "locked=$LOCKED $*"\nexit "${STATUS:-0}"');
  fs.copyFileSync(path.join(scripts, 'ci-ios-test.sh'), path.join(dir, 'test.sh'));
  return (family, env = {}, extra = [], status = 0) => {
    const script = 'export HOME="$PWD" RUNNER_TEMP="$PWD" PATH="$PWD:$PATH"; bash test.sh "$@"';
    const result = spawnSync('bash', ['-c', script, '_', family, family === 'iPhone' ? 'device-id' : 'test', ...extra], {
      encoding: 'utf8', cwd: dir, env: {
        ...process.env, TIME_ET: '1200', RUNNER_ENVIRONMENT: 'self-hosted', LOCKED: 'no',
        NIGHTLY: '', START_DURING_WAIT: '', ...env,
      },
    });
    assert.equal(result.status, status, result.stderr + result.stdout);
    return result.stdout.trim().split(/\r?\n/).slice(1);
  };
}

test('only a locked Studio iPhone runs three workers and it checks the nightly after waiting', t => {
  const run = fakeRunner(t);
  assert.match(run('iPhone')[0], /^locked=yes .* -parallel-testing-enabled YES -parallel-testing-worker-count 3 /);
  for (const env of [{ START_DURING_WAIT: 'yes' }, { TIME_ET: '0155' }]) {
    assert.match(run('iPhone', env)[0], /^locked=yes .* -parallel-testing-enabled NO /);
  }
  assert.deepEqual(run('iPad', { NIGHTLY: '/bin/bash beta-nightly.sh' }), ['locked=yes test -parallel-testing-enabled NO']);
  assert.deepEqual(run('iPad'), ['locked=no test -parallel-testing-enabled NO']);
  const hosted = run('iPhone', { RUNNER_ENVIRONMENT: 'github-hosted' });
  assert.equal(hosted.length, 1);
  assert.match(hosted[0], /^locked=no .* -parallel-testing-enabled NO /);
  const units = run('iPhone', {}, ['-only-testing:BlancTests']);
  assert.equal(units.length, 1);
  assert.match(units[0], /-only-testing:BlancTests /);
});

test('the iPhone skips only the wide-screen tests, which the iPad job runs', t => {
  const run = fakeRunner(t);
  const ui = path.join(__dirname, '../../ios/Blanc/BlancUITests');
  const workflow = require('node:fs').readFileSync(path.join(__dirname, '../../.github/workflows/ios.yml'), 'utf8');
  for (const RUNNER_ENVIRONMENT of ['self-hosted', 'github-hosted']) {
    const lines = run('iPhone', { RUNNER_ENVIRONMENT });
    assert.equal(lines.length, 1);
    assert.match(lines[0], / test-without-building .* -destination id=device-id .* -retry-tests-on-failure -test-iterations 2 /);
    assert.doesNotMatch(lines[0], /-only-testing:/);
    const skipped = lines[0].match(/(?<=-skip-testing:)\S+/g);
    assert.equal(skipped.length, 5);
    for (const name of skipped) {
      assert.ok(workflow.includes(`-only-testing:${name} `), `the iPad job runs ${name}`);
      // Xcode accepts a name that matches nothing, so a renamed test would
      // quietly run nowhere.
      const [, suite, method] = name.split('/');
      const source = require('node:fs').readFileSync(path.join(ui, `${suite}.swift`), 'utf8');
      assert.ok(source.includes(method ? `func ${method}()` : `class ${suite}`), name);
    }
  }
  run('iPhone', { STATUS: '65' }, [], 65);
});

test('the unit suites the iPad leaves to the nightly all exist', () => {
  const fs = require('node:fs');
  const workflow = fs.readFileSync(path.join(__dirname, '../../.github/workflows/ios.yml'), 'utf8');
  const suites = workflow.match(/for suite in ([\s\S]*?); do/)[1].split(/[\s\\]+/).filter(Boolean);
  assert.ok(suites.length > 5);
  const dir = path.join(__dirname, '../../ios/Blanc/BlancTests');
  const sources = fs.readdirSync(dir, { recursive: true }).filter((name) => name.endsWith('.swift'))
    .map((name) => fs.readFileSync(path.join(dir, name), 'utf8')).join('\n');
  for (const suite of suites) assert.match(sources, new RegExp(`class ${suite}\\b`), suite);
  assert.match(workflow, /if \[ "\$EVENT" != schedule \]; then/);
});

test('iPhone selection follows installed standard runtimes and leaves older devices alone', () => {
  const runtime = (version, model) => ({
    identifier: 'com.apple.CoreSimulator.SimRuntime.iOS-' + version,
    supportedDeviceTypes: [{ name: 'iPhone ' + model, identifier: 'phone-' + model }],
  });
  const runtimes = [runtime('27-3', '18'), runtime('27-4-iPhone19-4', 'Duo'), runtime('27-2', '17')];
  assert.deepEqual(evaluate('ci-own-simulator.py', 'm.destination("iPhone", data)', runtimes),
    [runtimes[0].identifier, 'phone-18']);
  assert.deepEqual(evaluate('ci-own-simulator.py', 'm.destination("iPhone", data)', [runtimes[2]]),
    [runtimes[2].identifier, 'phone-17']);
  const listing = {
    '27-2': [{ name: 'mine', udid: 'old' }],
    '27-3': [{ name: 'theirs', udid: 'other' }, { name: 'mine', udid: 'new' }],
  };
  assert.deepEqual(evaluate('ci-own-simulator.py', 'm.candidates("mine", "iPhone", "27-3", data)', listing), ['new']);
  assert.deepEqual(evaluate('ci-own-simulator.py', 'm.candidates("mine", "iPhone", "27-4", data)', listing), []);
});
