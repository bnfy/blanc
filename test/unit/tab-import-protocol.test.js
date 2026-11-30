'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  TAB_IMPORT_SCHEME,
  registerWindowsTabImportProtocol,
} = require('../../src/main/tab-import-protocol');

test('packaged Windows registers the private tab-import scheme', () => {
  const calls = [];
  const result = registerWindowsTabImportProtocol({
    isPackaged: true,
    setAsDefaultProtocolClient(protocol) {
      calls.push(protocol);
      return true;
    },
  }, { platform: 'win32' });
  assert.deepEqual(result, { attempted: true, registered: true });
  assert.deepEqual(calls, [TAB_IMPORT_SCHEME]);
  assert.equal(TAB_IMPORT_SCHEME, 'blanc-import');
});

test('development and non-Windows builds do not mutate protocol ownership', () => {
  const app = {
    isPackaged: false,
    setAsDefaultProtocolClient() {
      assert.fail('development must not register a packaged protocol');
    },
  };
  assert.deepEqual(
    registerWindowsTabImportProtocol(app, { platform: 'win32' }),
    { attempted: false, registered: false },
  );
  app.isPackaged = true;
  for (const platform of ['darwin', 'linux']) {
    assert.deepEqual(
      registerWindowsTabImportProtocol(app, { platform }),
      { attempted: false, registered: false },
    );
  }
});

test('Windows registration failures are contained and reported', () => {
  assert.deepEqual(
    registerWindowsTabImportProtocol({
      isPackaged: true,
      setAsDefaultProtocolClient() { throw new Error('registry denied'); },
    }, { platform: 'win32' }),
    { attempted: true, registered: false },
  );
});

test('Blanc Player never claims blanc-import, so tab handoff stays with Blanc', () => {
  let calls = 0;
  const app = { isPackaged: true, setAsDefaultProtocolClient: () => { calls += 1; return true; } };
  assert.deepEqual(registerWindowsTabImportProtocol(app, { platform: 'win32', flavor: 'player' }), { attempted: false, registered: false });
  assert.equal(calls, 0);
  assert.equal(registerWindowsTabImportProtocol(app, { platform: 'win32', flavor: 'blanc' }).registered, true);
});

test('Blanc Player takes no tab handoff from its command line', () => {
  const main = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../src/main/main.js'), 'utf8');
  for (const call of main.match(/tabImportUrlsFromArgv\([^)]*\)/g) ?? []) {
    const at = main.indexOf(call);
    assert.match(main.slice(Math.max(0, at - 160), at), /isPlayer\(\)/, `${call} is guarded for Player`);
  }
});
