// Windows night 20261204-0400 (local-profiles:27): clicking the Personal card
// closes the profile picker, sometimes before Runtime.evaluate's reply comes
// back, so a bare evaluate fails with "CDP connection closed". Linux already
// tolerated that and waited for the Personal window; every platform does now.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('./fork-steps/profiles.mjs', import.meta.url), 'utf8');

test('the Personal card is clicked only through the path that survives the picker closing', () => {
  assert.equal(source.split('evaluate(pick,clickPersonalCard)').length - 1, 1, 'one click site, inside selectPersonalProfile');
  const step = source.slice(source.indexOf("step('a saved Work profile workspace'"), source.indexOf("step('I relaunch Blanc with local profiles'"));
  assert.match(step, /await selectPersonalProfile\(this,pick,targetInfo\.targetId\);/);
  assert.doesNotMatch(step, /process\.platform/, 'no platform keeps the bare click');
});
