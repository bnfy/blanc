// The Electron profile importer's plan builder (plan
// docs/superpowers/plans/2026-11-16-electron-profile-importer.md, task 1):
// the bundle the sandboxed runner executes turns an Electron data folder's
// files into one plan, checked here against the fixture's answer key. It runs
// in bare V8 with no host at all: it reads nothing and calls nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {profileImportBundle, hashProfileImport} from './build-profile-import-bundle.mjs';
import {buildFixture} from './importer-fixtures.mjs';

const bundle = profileImportBundle();
const plain = value => JSON.parse(JSON.stringify(value));
// The fixture's files as the browser hands them over: paths under the data folder.
const sourceFiles = (change = files => files, version = '1.49.1') => {
  const {files, expected} = buildFixture(version);
  const relative = Object.fromEntries(Object.entries(files).map(([name, text]) => [name.slice('userData/'.length), text]));
  return {files: change(relative) ?? relative, expected};
};
function plan(files, method = 'profile.plan') {
  const context = vm.createContext({});
  vm.runInContext(bundle, context);
  return new Promise(resolve => context.__call(method, JSON.stringify([files]),
    (ok, text) => resolve(ok ? JSON.parse(text) : {failed: text})));
}

test('the committed bundle is the generated one, with its pinned hash', () => {
  assert.equal(fs.readFileSync(new URL('../blanc/services/sync_runner/generated/profile-import-bundle.js', import.meta.url), 'utf8'), bundle);
  assert.match(fs.readFileSync(new URL('../blanc/services/sync_runner/profile_import_bundle_hash.h', import.meta.url), 'utf8'), new RegExp(hashProfileImport(bundle)));
});

for (const version of ['1.49.1', '1.56.1']) test(`the ${version} fixture becomes the answer key, store for store`, async () => {
  const {files, expected} = sourceFiles(undefined, version);
  const result = await plan(files);
  assert.equal(result.ok, true);
  assert.equal(result.schema, 1);
  assert.equal(result.sourceVersion, version);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(Object.keys(result.profiles).sort(), Object.keys(expected.profiles).sort());
  for (const [id, stores] of Object.entries(expected.profiles)) {
    for (const [name, content] of Object.entries(stores)) assert.deepEqual(result.profiles[id].stores[name], plain(content), `${id}/${name}`);
    assert.deepEqual(Object.keys(result.profiles[id].stores).sort(), Object.keys(stores).sort(), id);
  }
  assert.deepEqual(result.profiles.personal.id, 'default');
  assert.deepEqual(result.profiles.personal.name, 'Personal');
  assert.deepEqual(result.profiles.profile_22222222222242228222222222222222.name, 'Fixture profile');
  assert.deepEqual(result.device, plain(expected.device));
});

test('what is left behind is listed with its reason, and matches the answer key', async () => {
  const {files, expected} = sourceFiles();
  const result = await plan(files);
  assert.deepEqual(result.notImported.map(row => row.source).sort(), expected.notImported.map(row => row.source).sort());
  for (const row of result.notImported) assert.ok(typeof row.reason === 'string' && row.reason.length > 10, row.source);
});

test('a damaged store fails its own profile and no other', async () => {
  for (const [change, reason] of [
    [files => { files['bookmarks.json'] = '{"items": [}'; }, 'invalid-json'],
    [files => { files['history.json'] = JSON.stringify({entries: 'none', siteIcons: []}); }, 'invalid-shape'],
    [files => { files['workspaces.json'] = '[]'; }, 'invalid-shape'],
    [files => { files['bookmarks.json'] = ' '.repeat(33 * 1024 * 1024); }, 'too-large'],
  ]) {
    const {files} = sourceFiles(change);
    const result = await plan(files);
    assert.equal(result.ok, true);
    assert.equal(result.profiles.personal, undefined, reason);
    assert.ok(result.profiles.profile_22222222222242228222222222222222, reason);
    assert.equal(result.errors.length, 1);
    assert.equal(result.errors[0].profile, 'personal');
    assert.equal(result.errors[0].reason, reason);
    assert.ok(result.device, 'the device stores still import');
  }
  const {files} = sourceFiles(f => { f['profiles/profile_22222222222242228222222222222222/archive.json'] = 'not json'; });
  const result = await plan(files);
  assert.ok(result.profiles.personal);
  assert.equal(result.profiles.profile_22222222222242228222222222222222, undefined);
  assert.deepEqual(result.errors, [{profile: 'profile_22222222222242228222222222222222', name: 'Fixture profile', store: 'archive.json', reason: 'invalid-json'}]);
});

test('a history file from before site icons were kept still imports', async () => {
  const {files} = sourceFiles(f => { const h = JSON.parse(f['history.json']); delete h.siteIcons; f['history.json'] = JSON.stringify(h); });
  const result = await plan(files);
  assert.deepEqual(result.errors, []);
  assert.equal(result.profiles.personal.stores['history.json'].entries.length, 5000);
  assert.ok(!Object.hasOwn(result.profiles.personal.stores['history.json'], 'siteIcons'));
  const bad = sourceFiles(f => { f['history.json'] = JSON.stringify({entries: [], siteIcons: 'none'}); });
  assert.equal((await plan(bad.files)).errors[0].reason, 'invalid-shape');
});

test('a refused profile is named, so the result can say which one was left out', async () => {
  const NAMED_ID = 'profile_22222222222242228222222222222222';
  const {files} = sourceFiles(f => { f[`profiles/${NAMED_ID}/history.json`] = '{'; });
  const result = await plan(files);
  assert.deepEqual(result.errors.map(e => [e.profile, e.name, e.store]), [[NAMED_ID, 'Fixture profile', 'history.json']]);
  assert.ok(result.profiles.personal);
});

test('a store that was never written is simply absent', async () => {
  const {files} = sourceFiles(f => { delete f['archive.json']; delete f['reader-appearance.json']; });
  const result = await plan(files);
  assert.deepEqual(result.errors, []);
  assert.ok(!Object.hasOwn(result.profiles.personal.stores, 'archive.json'));
  assert.ok(Object.hasOwn(result.profiles.personal.stores, 'bookmarks.json'));
});

test('an unsupported or unrecognizable source is refused whole', async () => {
  const older = sourceFiles(f => { f['settings.json'] = JSON.stringify({...JSON.parse(f['settings.json']), lastRunVersion: '1.39.9'}); });
  assert.deepEqual(await plan(older.files), {ok: false, error: 'unsupported-version', sourceVersion: '1.39.9'});
  const unknown = sourceFiles(f => { f['settings.json'] = JSON.stringify({...JSON.parse(f['settings.json']), lastRunVersion: ''}); });
  assert.deepEqual(await plan(unknown.files), {ok: false, error: 'unknown-version', sourceVersion: ''});
  assert.deepEqual(await plan({}), {ok: false, error: 'no-source'});
  assert.deepEqual(await plan({'settings.json': '{'}), {ok: false, error: 'no-source'});
  assert.deepEqual(await plan('not files'), {ok: false, error: 'no-source'});
  for (const version of ['1.40.0', '1.49.1', '2.0.0', '1.100.3']) {
    const fine = sourceFiles(f => { f['settings.json'] = JSON.stringify({...JSON.parse(f['settings.json']), lastRunVersion: version}); });
    assert.equal((await plan(fine.files)).ok, true, version);
  }
});

test('profile folders are read only for profiles the registry still lists', async () => {
  const {files} = sourceFiles(f => {
    f['profiles/profile_33333333333343338333333333333333/bookmarks.json'] = JSON.stringify({items: [{id: 'x', url: 'https://gone.example/'}], tombstones: []});
    f['profiles/../escape/bookmarks.json'] = JSON.stringify({items: [], tombstones: []});
    f['profiles/not_listed/bookmarks.json'] = JSON.stringify({items: [], tombstones: []});
  });
  const result = await plan(files);
  assert.deepEqual(Object.keys(result.profiles).sort(), ['personal', 'profile_22222222222242228222222222222222']);
});

test('the downloads list comes across; private downloads and unpromptable permissions never do', async () => {
  const {files} = sourceFiles(f => {
    const downloads = JSON.parse(f['downloads.json']);
    downloads.items.push({...downloads.items[0], id: 'private_one', private: true});
    downloads.items.push({...downloads.items[0], id: 'no_place', savePath: ''});
    downloads.items.push({...downloads.items[0], id: 'script', url: 'javascript:alert(1)'});
    f['downloads.json'] = JSON.stringify(downloads);
    const permissions = JSON.parse(f['site-permissions.json']);
    permissions.decisions['https://personal.example.com|midiSysex'] = 'allow';
    permissions.decisions['https://personal.example.com|media'] = 'allow';
    f['site-permissions.json'] = JSON.stringify(permissions);
  });
  const result = await plan(files);
  assert.deepEqual(result.profiles.personal.stores['downloads.json'].items.map(item => item.id), ['personal_download']);
  const many = sourceFiles(f => { const d = JSON.parse(f['downloads.json']); f['downloads.json'] = JSON.stringify({items: Array.from({length: 250}, (_, i) => ({...d.items[0], id: `d${i}`}))}); });
  assert.equal((await plan(many.files)).profiles.personal.stores['downloads.json'].items.length, 200);
  const kept = Object.keys(result.profiles.personal.stores['site-permissions.json'].decisions);
  assert.ok(!kept.some(key => /midiSysex|clipboard-read/.test(key)));
  assert.ok(kept.includes('https://personal.example.com|media'), 'a legacy broad media decision is kept for the applier to read as shipping does');
});

test('device settings become preferences only when their value is one the fork accepts', async () => {
  const {files} = sourceFiles(f => {
    f['settings.json'] = JSON.stringify({...JSON.parse(f['settings.json']), islandSize: 'large', islandHoverOpen: true,
      tabSleep: '6h', pageZoom: 125, surfaceStyle: 'bogus', islandAutoHide: 'yes', miniWindowShortcut: 'alt-cmd-n',
      tabArchive: '7d', uiLanguage: 'fr', searchSuggestions: false, verticalTabsTextSize: 'huge', tabSwitchOrder: 'list'});
  });
  const {settingsPrefs} = await plan(files);
  assert.deepEqual(Object.fromEntries(['blanc.island.size', 'blanc.island.hover_open', 'blanc.prototype.quiet_delay', 'blanc.page_zoom',
    'blanc.mini_window.shortcut', 'blanc.tabs.archive', 'blanc.ui_language', 'search.suggest_enabled', 'blanc.tabs.switch_order',
    'blanc.telemetry.usage_ping', 'blanc.first_run.completed_at', 'blanc.tabs.reuse_new_tab'].map(name => [name, settingsPrefs.prefs[name]])),
    {'blanc.island.size': 'large', 'blanc.island.hover_open': true, 'blanc.prototype.quiet_delay': '6h', 'blanc.page_zoom': 125,
      'blanc.mini_window.shortcut': 'alt-cmd-n', 'blanc.tabs.archive': '7d', 'blanc.ui_language': 'fr', 'search.suggest_enabled': false,
      'blanc.tabs.switch_order': 'list', 'blanc.telemetry.usage_ping': false, 'blanc.first_run.completed_at': 1794528000000,
      'blanc.tabs.reuse_new_tab': true});
  for (const name of ['blanc.appearance.surface_style', 'blanc.island.auto_hide', 'blanc.vertical_tabs.text_size']) assert.ok(!Object.hasOwn(settingsPrefs.prefs, name), name);
  assert.deepEqual(settingsPrefs.skipped.map(row => row.key).sort(), ['islandAutoHide', 'surfaceStyle', 'verticalTabsTextSize']);
  for (const name of Object.keys(settingsPrefs.prefs)) assert.ok(/^blanc\.[a-z_.]+$/.test(name) || name === 'search.suggest_enabled', name);
  // Every setting 1.x has is decided; one this importer has never heard of is named, never guessed at.
  assert.deepEqual(settingsPrefs.notCarried, []);
  const newer = sourceFiles(f => { f['settings.json'] = JSON.stringify({...JSON.parse(f['settings.json']), somethingNew: 1}); });
  assert.deepEqual((await plan(newer.files)).settingsPrefs.notCarried, ['somethingNew']);
});

test('the Start Page settings are named for the browser and the page; odd values are dropped', async () => {
  const withSettings = values => sourceFiles(f => { f['settings.json'] = JSON.stringify({...JSON.parse(f['settings.json']), ...values}); }).files;
  const plain = (await plan(sourceFiles().files)).startPage;
  assert.deepEqual(JSON.parse(JSON.stringify(plain)), {layout: 'billboard',
    clock: {newtabClockFont: 'instrument', newtabClockStyle: 'solid', newtabClockColor: 'auto', newtabClockWeight: 500, newtabClockTone: 50, newtabClockHeight: 100},
    wallpaper: {dynamic: false, color: false, custom: false, preset: 'sage', fill: 'gradient', wash: 100, style: 'auto'}});
  const odd = (await plan(withSettings({newtabLayout: 'mahjong', newtabClockFont: 7, newtabClockWeight: 'bold', newtabWallpaperWash: 140,
    newtabWallpaperStyle: 'neon', newtabWallpaperColor: '<b>', newtabWallpaperFill: 'plaid', newtabCustomWallpaper: 'yes'}))).startPage;
  assert.equal(odd.layout, undefined);
  assert.deepEqual(Object.keys(odd.clock).sort(), ['newtabClockColor', 'newtabClockHeight', 'newtabClockStyle', 'newtabClockTone']);
  assert.deepEqual(JSON.parse(JSON.stringify(odd.wallpaper)), {dynamic: false, color: false});
});

test('the protected Sync key is passed on as it is; a plain key never is', async () => {
  const withKey = sourceFiles(f => { f['sync.json'] = JSON.stringify({...JSON.parse(f['sync.json']), enabled: true, protectedKey: 'djEwQUJDRA==', key: 'cGxhaW4='}); });
  const result = await plan(withKey.files);
  assert.equal(result.syncProtectedKey, 'djEwQUJDRA==');
  assert.ok(!Object.hasOwn(result.device['sync.json'], 'protectedKey') && !Object.hasOwn(result.device['sync.json'], 'key'));
  assert.ok(!JSON.stringify(result).includes('cGxhaW4='), 'a legacy plain key appears nowhere in the plan');
  assert.equal((await plan(sourceFiles().files)).syncProtectedKey, null);
  for (const bad of [42, '', 'not base64!', 'A'.repeat(5000)]) {
    const odd = sourceFiles(f => { f['sync.json'] = JSON.stringify({...JSON.parse(f['sync.json']), protectedKey: bad}); });
    assert.equal((await plan(odd.files)).syncProtectedKey, null, String(bad).slice(0, 20));
  }
});

test('only the plan call exists, and the bundle touches no host', async () => {
  const {files} = sourceFiles();
  assert.deepEqual(await plan(files, 'desktop.import'), {failed: 'forbidden'});
  assert.deepEqual(await plan(files, 'sync.start'), {failed: 'forbidden'});
  assert.ok(!/__host|require\(|fetch\(|XMLHttpRequest|import\(/.test(bundle));
});

test('both old Island indicator choices import without setting a style preference', async () => {
  for (const islandTabIcons of [false, true]) {
    const {files} = sourceFiles();
    files['settings.json'] = JSON.stringify({...JSON.parse(files['settings.json']), islandTabIcons, islandSize: 'large'});
    const result = await plan(files);
    assert.equal(result.ok, true);
    assert.equal(result.settingsPrefs.prefs['blanc.island.size'], 'large');
    assert.equal(Object.hasOwn(result.settingsPrefs.prefs, 'blanc.island.tab_icons'), false);
    assert.ok(result.notImported.some(row => row.source === 'userData/settings.json#/islandTabIcons'));
  }
});

const choicesOf = async (values, version = '1.56.1') => {
  const {files} = sourceFiles(f => { f['settings.json'] = JSON.stringify({...JSON.parse(f['settings.json']), ...values}); }, version);
  const result = await plan(files);
  return {choices: plain(result.choices), skipped: result.settingsPrefs.skipped.map(row => row.key).sort(), result};
};

test('the settings that need converting are named for the browser', async () => {
  const {choices, skipped} = await choicesOf({secureDns: 'custom', secureDnsTemplate: 'https://dns.example/dns-query{?dns}',
    webrtcPolicy: 'strict', mouseGestureMapping: {UL: 'island'}, recentBangs: ['g', '', 7, 'w'], glanceFrame: {x: 0.1, y: 0.2, width: 0.5, height: 0.5, extra: 1},
    syncMigrationCompleted: true, spaceMigrationCompleted: true, whatsNewVersion: '1.56.0', whatsNewSince: 5, patronCalloutDismissedAt: 9});
  assert.deepEqual(skipped, []);
  assert.deepEqual(choices, {verticalTabs: true, verticalTabsWidth: 248, homePage: 'https://example.com/start', askWhereToSave: true,
    downloadFolder: '/synthetic-downloads/chosen', secureDns: {provider: 'custom', template: 'https://dns.example/dns-query{?dns}'},
    webrtcPolicy: 'strict', linkRoutes: [], gestures: {UL: 'island'},
    widgets: {favorites: true, devices: false, shortcutCount: 9, place: {left: ['sent'], right: ['favorites', 'devices']}, sizes: {favorites: 360}},
    recentBangs: ['g', 'w'], glanceFrame: {x: 0.1, y: 0.2, width: 0.5, height: 0.5}, checklist: {sync: true, space: true},
    whatsNew: {lastRunVersion: '1.56.1', whatsNewVersion: '1.56.0', whatsNewSince: 5}, patronCalloutDismissedAt: 9, hardwareVideoDecoding: false});
});

test('a converted setting with a value 1.x would not have kept is skipped and named', async () => {
  const {choices, skipped} = await choicesOf({tabLayout: 'sideways', verticalTabsWidth: 900, homePage: 'javascript:1', askWhereToSave: 'yes',
    downloadFolder: 'relative/folder', secureDns: 'custom', secureDnsTemplate: 'http://plain.example/', webrtcPolicy: 'none', linkRoutes: 'all',
    mouseGestureMapping: {LL: 'back'}, recentBangs: 'g', glanceFrame: {x: 2, y: 0, width: 1, height: 1}, hardwareVideoDecoding: 1, newtabWidgets: null});
  assert.deepEqual(skipped, ['askWhereToSave', 'downloadFolder', 'glanceFrame', 'hardwareVideoDecoding', 'homePage', 'linkRoutes',
    'mouseGestureMapping', 'recentBangs', 'secureDns', 'tabLayout', 'verticalTabsWidth', 'webrtcPolicy']);
  assert.deepEqual(choices, {whatsNew: {lastRunVersion: '1.56.1'}});
  for (const home of ['', 'blanc://newtab/']) {
    const built = await choicesOf({homePage: home, downloadFolder: '', glanceFrame: null});
    assert.deepEqual(built.skipped, []);
    for (const name of ['homePage', 'downloadFolder', 'glanceFrame']) assert.ok(!Object.hasOwn(built.choices, name), name);
  }
  for (const folder of ['C:\\Users\\a\\Files', '\\\\server\\share']) assert.equal((await choicesOf({downloadFolder: folder})).choices.downloadFolder, folder);
});

test('a Patron record moves whole, and an older supporter counts as a founding Patron', async () => {
  const record = {kind: 'subscription', key: 'FIXTURE-KEY', activationId: 'act', benefitId: 'ben', activatedAt: 5, lastValidatedAt: 6, lastStatus: 'granted', extra: 'no'};
  assert.deepEqual((await choicesOf({patron: record})).choices.patron,
    {kind: 'subscription', key: 'FIXTURE-KEY', activationId: 'act', benefitId: 'ben', lastStatus: 'granted', activatedAt: 5, lastValidatedAt: 6, graceMs: 2592000000});
  assert.deepEqual((await choicesOf({supporter: {key: 'OLD', activationId: 'a', activatedAt: 3}})).choices.patron,
    {kind: 'founding', key: 'OLD', activationId: 'a', activatedAt: 3});
  for (const bad of [{kind: 'other', key: 'K'}, {kind: 'founding'}, {kind: 'founding', key: ''}, 'K']) {
    assert.ok(!Object.hasOwn((await choicesOf({patron: bad})).choices, 'patron'), JSON.stringify(bad));
  }
  // The key is in the one place the browser reads it, and nowhere else in the plan.
  const {result} = await choicesOf({patron: record});
  delete result.choices;
  assert.ok(!JSON.stringify(result).includes('FIXTURE-KEY'));
});

test("the names given to synced devices go with Sync's own stores, clocks included", async () => {
  const names = {'55555555-5555-4555-8555-555555555555': {name: 'Desk', at: 4, tie: 't'}};
  const {result} = await choicesOf({deviceNames: names, _syncMeta: {theme: 1, deviceNames: 4}, _syncTieBreakers: {deviceNames: 't'}});
  assert.deepEqual(plain(result.syncSettings), {deviceNames: names, _syncMeta: {deviceNames: 4}, _syncTieBreakers: {deviceNames: 't'}});
  assert.equal((await choicesOf({})).result.syncSettings, null);
});

test('a damaged favorites order or zoom store fails its own profile', async () => {
  for (const [name, text] of [['favorites-layout.json', '{"version":1}'], ['site-zoom.json', '{"sites":[]}'], ['downloads.json', '{"items":{}}']]) {
    const {files} = sourceFiles(f => { f[name] = text; }, '1.56.1');
    const result = await plan(files);
    assert.deepEqual(result.errors.map(row => [row.profile, row.store, row.reason]), [['personal', name, 'invalid-shape']]);
  }
});
