// Android keeps scheduled jobs across app updates, by number. Phones have had Blanc's background
// Sync saved as task 120 since it shipped, so 120 must stay Sync's: Chromium 160 gave 120 to its own
// in-app update restart, which a saved Sync job would then have started after an update.
import test from 'node:test';
import assert from 'node:assert/strict';
import {patchedChromiumFile} from './android-patched-file.mjs';

const ids = () => [...patchedChromiumFile('components/background_task_scheduler/task_ids.h')
  .matchAll(/^\s+(\w+) = (\d+),/gm)].map(([, name, id]) => [name, Number(id)]);

test('Blanc\'s background Sync keeps the task number phones already have saved', () => {
  assert.equal(Object.fromEntries(ids()).BLANC_SYNC_JOB_ID, 120);
});

test('no two background tasks share a number', () => {
  const numbers = ids().map(([, id]) => id);
  assert.ok(numbers.length > 20, 'the list was read');
  assert.deepEqual(numbers.filter((id, i) => numbers.indexOf(id) !== i), []);
});
