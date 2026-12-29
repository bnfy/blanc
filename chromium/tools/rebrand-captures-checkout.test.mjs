// native-rebrand-captures.mjs assembles two Island folders with each tree's
// own assets.mjs, which hashes files and reads served.txt line by line. On a
// Windows runner Git's default core.autocrlf turns every LF into CRLF, so
// both trees must be checked out without that conversion (run 49228145101:
// 115 files changed, 223 served names unlisted).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const script = fs.readFileSync(new URL('../tests/native-rebrand-captures.mjs', import.meta.url), 'utf8');

test('both Island trees are checked out with LF line endings', () => {
  const adds = [...script.matchAll(/'-c', 'core\.autocrlf=false'[^\n]*'worktree', 'add'/g)];
  assert.equal(adds.length, 2, 'the before and after trees each come from an autocrlf=false worktree');
  assert.doesNotMatch(script, /assemble\(root,/, 'the runner checkout itself may have CRLF files');
});

test('the before sets skip scenes beta.18 has no page for', () => {
  // Blanc Canvas is new in 2.0: beta.18's host refuses openPage('paint')
  // ("Use Chromium's native controls"), which failed both before sets of run
  // 49229863588 though every other capture was taken.
  assert.match(script, /variant === 'before' \? \['-canvas'\] : \[\]/);
  const captures = fs.readFileSync(new URL('../tests/rebrand-captures.mjs', import.meta.url), 'utf8');
  assert.match(captures, /startsWith\('-'\)/, 'rebrand-captures.mjs takes -scene to leave one out');
});
