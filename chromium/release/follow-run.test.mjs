import test from 'node:test';
import assert from 'node:assert/strict';
import {followRun} from './follow-run.mjs';

const REPO = 'bnfy/blanc';
const FAST = {readAttempts: 4, readDelayMs: 1, maxWatches: 3, rewatchDelayMs: 1};

// A fake gh: `watches` and `views` are answered in order, the last one repeating.
function fakeGh({watches = [{status: 0}], views}) {
  const calls = [], slept = [];
  let w = 0, v = 0;
  const exec = (command, args, options) => {
    assert.equal(command, 'gh');
    calls.push(args.join(' '));
    if (args[1] === 'watch') {
      assert.deepEqual(options, {interactive: true});
      return watches[Math.min(w++, watches.length - 1)];
    }
    assert.deepEqual(args, ['run', 'view', '42', '--repo', REPO, '--json', 'status,conclusion']);
    const view = views[Math.min(v++, views.length - 1)];
    return typeof view === 'object' && 'status' in view && 'stdout' in view ? view : {status: 0, stdout: JSON.stringify(view)};
  };
  return {exec, sleep: ms => slept.push(ms), calls, slept};
}

test('a passing run is reported as its conclusion', () => {
  const gh = fakeGh({views: [{status: 'completed', conclusion: 'success'}]});
  assert.equal(followRun({...gh, run: 42, repo: REPO, watchArgs: ['--interval', '30'], options: FAST}), 'success');
  assert.deepEqual(gh.calls, ['run watch 42 --repo bnfy/blanc --interval 30', 'run view 42 --repo bnfy/blanc --json status,conclusion']);
});

test('a failed run is a failure even when the watch exits cleanly', () => {
  const gh = fakeGh({views: [{status: 'completed', conclusion: 'failure'}]});
  assert.equal(followRun({...gh, run: 42, repo: REPO, options: FAST}), 'failure');
});

test('a watch stopped by a GitHub API error while the run goes on is watched again (2026-11-29)', () => {
  const gh = fakeGh({
    watches: [{status: 1, stderr: 'failed to get jobs: HTTP 404: Not Found'}, {status: 1, stderr: 'HTTP 500'}, {status: 0}],
    views: [{status: 'in_progress', conclusion: ''}, {status: 'queued', conclusion: ''}, {status: 'completed', conclusion: 'success'}],
  });
  assert.equal(followRun({...gh, run: 42, repo: REPO, options: FAST}), 'success');
  assert.equal(gh.calls.filter(c => c.startsWith('run watch')).length, 3);
  assert.deepEqual(gh.slept, [1, 1]);
});

test('a failed or unreadable view is read again before anything is decided', () => {
  const gh = fakeGh({views: [
    {status: 1, stdout: '', stderr: 'HTTP 502: Bad Gateway'},
    {status: 0, stdout: 'not json'},
    {status: 0, stdout: '{}'},
    {status: 'completed', conclusion: 'success'},
  ]});
  assert.equal(followRun({...gh, run: 42, repo: REPO, options: FAST}), 'success');
  assert.deepEqual(gh.slept, [1, 1, 1]);
});

test('a run GitHub never shows stops the stage, naming the run', () => {
  const gh = fakeGh({watches: [{status: 1}], views: [{status: 1, stdout: '', stderr: 'HTTP 500'}]});
  assert.throws(() => followRun({...gh, run: 42, repo: REPO, options: FAST}), /GitHub did not show run 42/);
  assert.equal(gh.calls.filter(c => c.startsWith('run view')).length, FAST.readAttempts);
});

test('a run still going after every watch stops the stage instead of waiting forever', () => {
  const gh = fakeGh({watches: [{status: 1}], views: [{status: 'in_progress', conclusion: ''}]});
  assert.throws(() => followRun({...gh, run: 42, repo: REPO, options: FAST}), /run 42 was still in_progress/);
  assert.equal(gh.calls.filter(c => c.startsWith('run watch')).length, FAST.maxWatches);
});
