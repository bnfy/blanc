'use strict';

// How a downloaded update is offered (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md):
// Blanc asks in a dialog; Blanc Player shows Restart to Update under its
// Island. Either way the restart happens only if the update is still ready.
const test = require('node:test');
const assert = require('node:assert/strict');

const { presentUpdateReady } = require('../../src/main/update-ready-prompt');

const t = (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key);

test('player shows a line, Blanc a dialog', async () => {
  const lines = [];
  let restarts = 0;
  await presentUpdateReady({
    info: { version: '1.54.0' }, t, notifyReady: (line) => lines.push(line),
    showDialog: () => { throw new Error('no dialog in Player'); },
    canRestart: () => true, restart: () => { restarts += 1; },
  });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].version, '1.54.0');
  lines[0].restart();
  assert.equal(restarts, 1);

  const dialogs = [];
  await presentUpdateReady({
    info: { version: '1.54.0' }, t, notifyReady: null,
    showDialog: async (options) => { dialogs.push(options); return { response: 0 }; },
    canRestart: () => true, restart: () => { restarts += 1; },
  });
  assert.equal(dialogs.length, 1);
  assert.deepEqual(dialogs[0].buttons, ['update.ready.restart', 'update.ready.later']);
  assert.equal(restarts, 2);
});

test('a restart is refused once the update is no longer ready', async () => {
  let restarts = 0;
  let line = null;
  await presentUpdateReady({
    info: { version: '1.54.0' }, t, notifyReady: (value) => { line = value; },
    showDialog: null, canRestart: () => false, restart: () => { restarts += 1; },
  });
  line.restart();
  assert.equal(restarts, 0);
  await presentUpdateReady({
    info: { version: '1.54.0' }, t, notifyReady: null,
    showDialog: async () => ({ response: 1 }), canRestart: () => true, restart: () => { restarts += 1; },
  });
  assert.equal(restarts, 0, 'Later restarts nothing');
});
