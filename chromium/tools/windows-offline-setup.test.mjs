// The offline setup is made and checked on a hosted Windows runner
// (chromium/tests/windows-offline-setup.mjs). These are the parts that can be
// wrong without Windows noticing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseRegValues} from '../tests/lib/windows-state.mjs';

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');

test('every value the offline manifest needs is one the script fills in', () => {
  const placeholders = text => [...new Set(text.match(/\$\{[A-Z0-9_]+\}/g))].sort();
  const manifest = placeholders(read('../windows/OfflineManifest.gup'));
  assert.deepEqual(manifest, placeholders(read('../windows/offline-setup.ps1')));
  assert.equal(manifest.length, 5);
});

test('the offline setup never opens the browser: the move installer does, once the old Blanc is out of the way', () => {
  assert.match(read('../windows/OfflineManifest.gup'), /event="install" [^>]*arguments="--do-not-launch-chrome /);
});

test('Windows on Arm may install it: it runs the x64 browser, but calls itself arm64', () => {
  assert.match(read('../windows/OfflineManifest.gup'), /<systemrequirements platform="win" arch="x64,arm64" /);
});

test('registry values are read with their names, spaces and empty data', () => {
  const text = '\r\nHKEY_CURRENT_USER\\Software\\A\r\n    (Default)    REG_SZ    "C:\\Program Files\\B.exe" "%1"\r\n    pv    REG_SZ    1.2.3.4\r\n    URL Protocol    REG_SZ    \r\n    Empty    REG_SZ\r\n\r\nHKEY_CURRENT_USER\\Software\\A\\shell\r\n';
  assert.deepEqual(parseRegValues(text), {'(Default)': '"C:\\Program Files\\B.exe" "%1"', pv: '1.2.3.4', 'URL Protocol': '', Empty: ''});
});
