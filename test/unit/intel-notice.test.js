'use strict';

// Intel Macs are told once that updates are ending (owner, December 23, 2026).
const test = require('node:test');
const assert = require('node:assert/strict');
const { englishT: t } = require('../support/english-t');
const { isIntelMac, shouldShow, showIntelNotice } = require('../../src/main/intel-notice');

const intel = { platform: 'darwin', arch: 'x64', translated: false, flavor: 'blanc', seen: false };

test('only Blanc on an Intel Mac says it, and once', () => {
  assert.equal(shouldShow(intel), true);
  for (const change of [{ platform: 'win32' }, { platform: 'linux' }, { arch: 'arm64' }, { translated: true }, { flavor: 'player' }, { seen: true }]) {
    assert.equal(shouldShow({ ...intel, ...change }), false, JSON.stringify(change));
  }
  assert.equal(isIntelMac({ ...intel, seen: true }), true, 'Settings goes on saying it');
});

test('the approved words, and Export Favorites opens the Favorites page', async () => {
  let opened = 0;
  let dialog;
  const show = (response) => showIntelNotice({ t, showDialog: async (options) => { dialog = options; return { response }; }, openFavorites: () => { opened += 1; } });
  await show(1);
  assert.equal(opened, 0);
  assert.equal(dialog.message, 'Blanc is ending support for Intel Macs');
  assert.equal(dialog.detail, 'This is the last version of Blanc for Intel Macs. It will keep working, but it won’t get any more updates, including security fixes. We recommend moving to a browser that still supports your Mac.\n\nYou can export your Favorites from the Favorites page to take them with you.');
  assert.deepEqual(dialog.buttons, ['Export Favorites…', 'OK']);
  assert.equal(dialog.defaultId, 1);
  // On a Mac, Electron gives a button that is both default and cancel only Esc:
  // Return does nothing, and it isn't blue.
  assert.equal(dialog.cancelId, -1);
  await show(0);
  assert.equal(opened, 1);
});
