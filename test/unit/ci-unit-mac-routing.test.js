'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const workflow = fs.readFileSync(path.join(__dirname, '../../.github/workflows/unit-tests.yml'), 'utf8');

// The iPhone suite now takes the Studio slot. Neither desktop unit leg
// should compete with Simulator startup, even on same-repository PRs.
test('both unit jobs run on the hosted OS in the matrix', () => {
  const job = workflow.split('\n  unit:\n')[1].split('\n  website-and-unit-checks:')[0];
  assert.match(job, /^    runs-on: \$\{\{ matrix\.os \}\}$/m);
  assert.doesNotMatch(job, /MAC_(GUI_)?RUNNER_LABELS/);
  assert.match(job, /os: \[windows-latest, macos-15\]/);
  assert.match(job, /run: npm run test:unit/);
});
