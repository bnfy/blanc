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
