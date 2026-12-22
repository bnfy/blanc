// Nothing Blanc 1.x keeps may be forgotten when people move to 2.0 (owner,
// 2026-12-18). This reads the Electron app's source as it is here and fails on
// any store or setting without a decision, so a new one is decided when it is
// added (chromium/profile-import-stores.json, chromium/settings-keys.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const {stores, chromium} = JSON.parse(read('chromium/profile-import-stores.json'));
const keys = JSON.parse(read('chromium/settings-keys.json')).keys;

// Every `new JsonStore(name` under src/main, and any whose name is computed.
export function storesIn(files) {
  const names = new Set(), unnamed = [];
  for (const [file, text] of files) {
    for (const match of text.matchAll(/new JsonStore\(\s*([^,)]+)/g)) {
      const name = match[1].trim().match(/^['"`]([a-z-]+)['"`]$/)?.[1];
      if (name) names.add(name); else unnamed.push(`${file}: ${match[1].trim()}`);
    }
  }
  return {names: [...names].sort(), unnamed};
}
const sources = fs.readdirSync(path.join(root, 'src/main'), {recursive: true}).map(String).filter(file => file.endsWith('.js'))
  .map(file => [`src/main/${file}`, read(`src/main/${file}`)]);

test('every store Blanc 1.x writes has a decision', () => {
  const {names, unnamed} = storesIn(sources);
  assert.deepEqual(unnamed, [], 'a store with a computed name');
  assert.ok(names.length >= 28, 'the source was not read');
  assert.deepEqual(stores.map(row => row.store).sort(), names);
});

test('every setting Blanc 1.x has is in the settings table, and so has a decision', async () => {
  const {check} = await import('./settings-keys.mjs');
  assert.equal(typeof check, 'function');
  const text = read('src/main/settings.js');
  const body = text.slice(text.indexOf('const DEFAULTS = {'), text.indexOf('\n};', text.indexOf('const DEFAULTS = {')));
  const names = [...body.matchAll(/^ {2}([A-Za-z_]+):/gm)].map(match => match[1]);
  assert.ok(names.length > 80, 'the defaults were not read');
  assert.deepEqual(names.filter(name => !keys.some(entry => entry.key === name)), []);
  for (const entry of keys) assert.equal([entry.import, entry.carriedBy, entry.leftBehind].filter(Boolean).length, 1, entry.key);
});

test('a decision to import is one the importer carries out', () => {
  const plan = read('chromium/blanc/services/sync_runner/shims/profile-import.js');
  const native = read('chromium/blanc/browser/ui/profile_import.inc');
  for (const {store, decision, scope, note} of stores) {
    assert.ok(note && ['imported', 'left'].includes(decision) && ['device', 'profile'].includes(scope), store);
    for (const [where, text] of [['plan', plan], ['browser', native]]) {
      // The browser reads the files it is told to and the plan takes them.
      const named = scope === 'profile' ? /PROFILE_STORES = \[([^\]]+)\]|kImportProfileStores\[\] = \{([^}]+)\}/ : /DEVICE_STORES = \[([^\]]+)\]|kImportDeviceStores\[\] = \{([^}]+)\}/;
      const list = text.match(named).slice(1).find(Boolean);
      const listed = new RegExp(`['"]${store}\\.json['"]`).test(list) || (where === 'plan' && store === 'settings' && plan.includes("'settings.json'"));
      assert.equal(listed, decision === 'imported', `${store}: ${where}`);
    }
  }
  const folders = read('chromium/blanc/browser/profile_import/site_data_rules.h').match(/kSiteFolders = \{([^}]+)\}/)[1];
  const moved = [...folders.matchAll(/"([^"]+)"/g)].map(match => match[1]);
  for (const name of moved) assert.ok(chromium.some(row => row.what === name && row.decision === 'imported'), name);
});

test('the check sees a store on the next line and one with a computed name', () => {
  assert.deepEqual(storesIn([['a.js', "new JsonStore(\n  'one', {}); new JsonStore(name, {})"]]), {names: ['one'], unnamed: ['a.js: name']});
});

// An imported sync.json carried 1.x's own last-synced date, so 2.0 skipped the
// wait a fresh join has and could publish the old profile's theme, under a new
// clock, before it had read the account (2026-12-21).
test('an imported Sync reads the account before it publishes anything', () => {
  const read = file => fs.readFileSync(new URL('../blanc/browser/' + file, import.meta.url), 'utf8');
  const importer = read('ui/profile_import.inc');
  const stage = importer.slice(importer.indexOf('void StageImportedSync('), importer.indexOf('// Where the import reads from'));
  const reset = stage.indexOf('sync->Set("lastSyncedAt", 0)');
  assert.ok(reset > 0 && reset < stage.indexOf('std::move(write).Run('), 'every staged sync.json starts with no last sync');
  assert.match(read('sync/desktop_sync_service.cc'), /FindDouble\("lastSyncedAt"\)\.value_or\(0\) <= 0\) \{ Finish\(\); return; \}/);
});
