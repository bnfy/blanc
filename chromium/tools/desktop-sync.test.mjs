// Standard-library C++ harness, like external-handoff.test.mjs. This does not
// build Chromium, start the runner, or launch a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.dirname(root);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-desktop-sync-'));
const harness = path.join(dir, 'main.cc');
fs.writeFileSync(harness, `
#include <iostream>
#include <optional>
#include <string>
#include "blanc/browser/sync/sync_merge.h"
using namespace blanc::sync_merge;
std::optional<Favorite> favorite(const std::string& s) {
  if (s == "-") return std::nullopt;
  auto p = s.find('/');
  return Favorite{s.substr(0, p), p == std::string::npos ? "" : s.substr(p+1)};
}
int main() {
  std::string mode, a, b, c; bool x, y;
  while (std::cin >> mode) {
    if (mode == "favorite") {
      std::cin >> a >> b >> c >> x >> y;
      std::cout << static_cast<int>(FavoriteDirection(favorite(a), favorite(b), favorite(c), x, y)) << '\\n';
    } else if (mode == "recover") {
      std::cin >> a >> b >> c >> x;
      std::cout << RecoverFavoriteWrite(favorite(a), favorite(b), favorite(c), x) << '\\n';
    } else if (mode == "setting") {
      std::cin >> a >> b >> c >> x >> y;
      std::cout << static_cast<int>(SettingDirection(a, b, c == "-" ? std::nullopt : std::optional<std::string>(c), x, y)) << '\\n';
    } else if (mode == "chosen") {
      double at; std::cin >> at;
      std::cout << RunnerSettingChosen(at) << '\\n';
    } else if (mode == "offer") {
      int offers; std::cin >> offers;
      std::cout << MayOfferSetting(offers) << '\\n';
    } else if (mode == "clock") {
      double local, remote, tomb; std::cin >> local >> remote >> tomb;
      std::cout << LocalItemWins(local, remote, tomb) << '\\n';
    } else if (mode == "mapping") {
      for (const auto& key : kSettings) std::cout << key.key << '=' << key.pref << '\\n';
    }
  }
}
`);
const exe = path.join(dir, 'logic');
execFileSync('c++', ['-std=c++20', '-Wall', '-Wextra', '-Werror', '-I', root,
  harness, path.join(root, 'blanc/browser/sync/sync_merge.cc'), '-o', exe]);
const run = lines => execFileSync(exe, {input: `${lines.join('\n')}\n`, encoding: 'utf8'}).trim().split('\n');
process.on('exit', () => fs.rmSync(dir, {recursive: true, force: true}));
const NONE = 0, APPLY = 1, PUBLISH = 2, ASK = 3;

test('three-way Favorites carries titles, folder moves, and removals in both directions', () => {
  const cases = [
    ['a/work', 'a/work', 'a/work', NONE],
    ['b/work', 'a/work', 'a/work', PUBLISH],
    ['a/home', 'a/work', 'a/work', PUBLISH],
    ['a/work', 'b/work', 'a/work', APPLY],
    ['a/work', 'a/home', 'a/work', APPLY],
    ['b/home', 'c/other', 'a/work', PUBLISH], // shipping arbitrates the proposal
    ['-', 'a/work', 'a/work', PUBLISH],
    ['a/work', '-', 'a/work', APPLY],
    ['b/work', '-', 'a/work', PUBLISH], // edit versus tombstone: shipping decides
    ['-', 'b/work', 'a/work', PUBLISH],
    ['-', '-', 'a/work', NONE],
    ['a/work', 'b/home', '-', APPLY], // existing account wins the initial match
    ['-', 'b/home', '-', APPLY],
    ['a/work', '-', '-', PUBLISH],
  ];
  const actual = run(cases.map(([l,r,s]) => `favorite ${l} ${r} ${s} 0 1`)).map(Number);
  assert.deepEqual(actual, cases.map(c => c[3]));
});

test('first upload requires consent; a declined URL remains local and account downloads continue', () => {
  assert.deepEqual(run([
    'favorite local - - 0 0',
    'favorite local - - 0 1',
    'favorite local - - 1 1',
    'favorite - remote - 0 0',
    'favorite local remote old 1 1',
  ]).map(Number), [ASK, PUBLISH, NONE, APPLY, NONE]);
});

test('a refused or interrupted native write retries, while a subsequent user edit survives', () => {
  assert.deepEqual(run([
    'recover - - remote 0',        // AddURL refused, or process died before bookmarks saved
    'recover old old remote 0',   // retitle/move was interrupted
    'recover old old - 0',        // remote remove did not reach disk
    'recover remote - remote 0',  // downloaded successfully
    'recover - - remote 1',       // user deliberately removed a new download
    'recover newer old remote 1', // user edited while the async pass was running
  ]).map(Number), [1, 1, 1, 0, 0, 0]);
});

test('settings retain remote-first simultaneous edits and suppress unsupported values', () => {
  assert.deepEqual(run([
    'setting dark light light 1 1',
    'setting light dark light 1 1',
    'setting dark system light 1 1',
    'setting dark system - 1 1',
    'setting dark future dark 0 1',
    'setting dark dark - 1 1',
  ]).map(Number), [PUBLISH, APPLY, APPLY, APPLY, NONE, NONE]);
});

// Turning Sync on: the runner starts with its own defaults, which no device chose. With nothing
// agreed yet, only a value some device set (it carries a clock) may replace this computer's.
test('with nothing agreed, a runner default nobody chose never replaces a local setting', () => {
  assert.deepEqual(run([
    'setting dark system - 1 0',
    'setting dark system - 1 1',
    'setting system system - 1 0',
    'setting dark system - 0 0',
    'setting dark light light 1 0',
    'setting light dark light 1 0',
    'setting dark system light 1 0',
  ]).map(Number), [PUBLISH, APPLY, NONE, NONE, PUBLISH, APPLY, APPLY]);
});

test('a runner setting counts as chosen only when it has a clock', () => {
  assert.deepEqual(run(['chosen 0', 'chosen 1797000000000', 'chosen -5']).map(Number), [0, 1, 0]);
});

// A publish can fail (the runner is busy) or be refused. Neither makes the runner's default
// a choice: this computer's setting is offered a few times, then left as it is, never replaced.
test('a default the runner keeps is offered three times, then left alone', () => {
  assert.deepEqual(run(['offer 0', 'offer 2', 'offer 3', 'offer 9']).map(Number), [1, 1, 0, 0]);
  const cc = fs.readFileSync(path.join(root, 'blanc/browser/sync/desktop_sync_service.cc'), 'utf8');
  const plan = cc.slice(cc.indexOf('void DesktopSyncService::PlanSettings('), cc.indexOf('void DesktopSyncService::Commit('));
  assert.match(plan, /if \(!agreed && !chosen && !sync_merge::MayOfferSetting\(offered_settings_\[key\]\)\) continue;/);
  assert.match(plan, /\+\+offered_settings_\[key\];/);
  assert.doesNotMatch(plan, /offered_settings_\.(contains|insert)\(/);
});

// Blanc Beta, December 2026: turning Sync on put the runner's defaults over this computer's
// theme, search engine, blocker switch, allowed sites and custom bangs. The runner's settings
// store also outlives turning Sync off and switching accounts, so what the two last agreed on
// has to outlive them too, or a setting changed while Sync was off is undone at the next turn-on.
test('the Sync service reads the runner\'s clocks and keeps the settings baseline when Sync is off', () => {
  const cc = fs.readFileSync(path.join(root, 'blanc/browser/sync/desktop_sync_service.cc'), 'utf8');
  const plan = cc.slice(cc.indexOf('void DesktopSyncService::PlanSettings('), cc.indexOf('void DesktopSyncService::Commit('));
  assert.match(plan, /snapshot->FindDict\("meta"\)/);
  assert.match(plan, /sync_merge::RunnerSettingChosen\(/);
  assert.match(plan, /sync_merge::SettingDirection\([^;]*chosen\)/);
  const cleared = cc.slice(cc.indexOf('base::DictValue ClearedState('));
  assert.match(cleared.slice(0, cleared.indexOf('\n}')), /cleared\.Set\("settingsSeen", seen->Clone\(\)\)/);
  assert.doesNotMatch(cc, /Commit\(EmptyState\(\)/);
  assert.doesNotMatch(cc, /auto fresh = EmptyState\(\)/);
  assert.equal(cc.match(/ClearedState\(/g).length, 3, 'defined once, used when Sync is off and when the account changes');
  assert.equal(cc.match(/offered_settings_\.clear\(\)/g).length, 2);
});

// "Turn on Sync" starts an account no other device is in. Whatever the runner holds, clocks
// included, is this computer's own from an earlier Sync session, and older than its settings now.
test('in an account this computer just started, its own settings win until the first pass settles', () => {
  const cc = fs.readFileSync(path.join(root, 'blanc/browser/sync/desktop_sync_service.cc'), 'utf8');
  const h = fs.readFileSync(path.join(root, 'blanc/browser/sync/desktop_sync_service.h'), 'utf8');
  assert.match(h, /bool started_account_ = false;/);
  const pump = cc.slice(cc.indexOf('void DesktopSyncService::Pump('), cc.indexOf('void DesktopSyncService::Run('));
  assert.match(pump, /if \(ok && started\) self->started_account_ = true;/);
  assert.match(pump, /const bool started = request\.method == "sync\.startNew";/);
  const plan = cc.slice(cc.indexOf('void DesktopSyncService::PlanSettings('), cc.indexOf('void DesktopSyncService::Commit('));
  assert.match(plan, /started_account_ \? 0 : clocks/);
  assert.match(plan, /if \(apply\.empty\(\) && publish\.empty\(\)\) started_account_ = false;/);
  const status = cc.slice(cc.indexOf('void DesktopSyncService::Status('));
  assert.match(status.slice(0, status.indexOf('ClearedState(state_, "")')), /started_account_ = false;/);
});

test('only the seven requested desktop settings map to the inventory', () => {
  const rows = run(['mapping']).map(row => row.split('='));
  assert.deepEqual(rows.map(([key]) => key).sort(), [
    'theme','adblockEnabled','adblockExceptions','searchEngine','searchEngineTemplate','bangsEnabled','customBangs',
  ].sort());
  const inventory = JSON.parse(fs.readFileSync(path.join(root, 'settings-keys.json'), 'utf8')).keys;
  for (const [key, pref] of rows) {
    const record = inventory.find(row => row.key === key);
    assert.equal(record.status, 'built', key);
    assert.notEqual(record.kind, 'later');
    if (pref) assert.equal(pref, record.pref, key);
    else assert.match(record.store, /TemplateURLService/);
  }
});

const {bundleTag} = JSON.parse(fs.readFileSync(path.join(repo, 'chromium/tracker.json'), 'utf8'));
test('conflict clock matrix matches the bundled shipping mergeFromSync, including legacy clocks', () => {
  const require = createRequire(path.join(repo, 'src/main/bookmarks.js'));
  let store;
  class JsonStore {
    constructor() { store = this; this.data = {items: [], tombstones: []}; }
    update(fn) { fn(this.data); }
  }
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const module = {exports: {}};
    cache.set(file, module);
    const source = execFileSync('git', ['show', `${bundleTag}:${file}`], {cwd: repo, encoding: 'utf8'});
    vm.runInNewContext(source, {module, exports: module.exports, Date, Buffer, URL,
      require: id => id === './store' ? {JsonStore} : id.startsWith('.')
        ? load(path.posix.normalize(path.posix.join(path.posix.dirname(file), `${id}.js`))) : require(id)});
    return module.exports;
  }
  const bookmarks = load('src/main/bookmarks.js');
  bookmarks.listBookmarks();
  const now = Date.now();
  const cases = [];
  const expected = [];
  for (const legacy of [false, true]) {
    for (const l of [-10, 0, 10]) for (const r of [-10, 0, 10]) for (const t of [-20, 0, 20]) {
      const held = {id: 'held', url: 'https://example.com/', title: 'remote', folder: 'Remote', addedAt: now+r};
      if (!legacy) held.updatedAt = now+r;
      store.data = {items: [held], tombstones: [{url: held.url, deletedAt: now+t}]};
      const candidate = {...held, id: 'local', title: 'local', folder: 'Local', updatedAt: now+l};
      bookmarks.mergeFromSync({items: [candidate], tombstones: []});
      expected.push(Number(store.data.items[0]?.id === 'local'));
      cases.push(`clock ${now+l} ${now+r} ${now+t}`);
    }
  }
  assert.deepEqual(run(cases).map(Number), expected);
});

// Beta.3 (2026-11-14): on macOS Chromium unloads a profile when its last window
// closes, though the app keeps running, and loads a new Profile for the next
// window. The service stays bound to the first one, so Settings said "Sync is
// available only in the default profile" until a relaunch, and open tabs were
// no longer published. The service keeps its profile loaded while Blanc runs.
test('the Sync service keeps its profile loaded while Blanc runs', () => {
  const cc = fs.readFileSync(path.join(root, 'blanc/browser/sync/desktop_sync_service.cc'), 'utf8');
  const h = fs.readFileSync(path.join(root, 'blanc/browser/sync/desktop_sync_service.h'), 'utf8');
  const gn = fs.readFileSync(path.join(root, 'blanc/browser/sync/BUILD.gn'), 'utf8');
  assert.match(h, /std::unique_ptr<ScopedProfileKeepAlive> profile_keep_alive_;/);
  const ctor = cc.slice(cc.indexOf('DesktopSyncService::DesktopSyncService(Profile* profile)'), cc.indexOf('DesktopSyncService::~DesktopSyncService()'));
  assert.match(ctor, /profile_keep_alive_ = std::make_unique<ScopedProfileKeepAlive>\(\s*profile, ProfileKeepAliveOrigin::kBackgroundMode\);/);
  const destroyed = cc.slice(cc.indexOf('void DesktopSyncService::OnProfileWillBeDestroyed('));
  assert.match(destroyed.slice(0, destroyed.indexOf('\n}')), /profile_keep_alive_\.reset\(\);/);
  assert.match(gn, /"\/\/chrome\/browser\/profiles\/keep_alive",/);
});

// Favorites went up, and came in, one address per pass: each pass is a dozen runner calls and
// a wait, so a first upload of a few hundred Favorites took as many passes. The service is
// Chromium code and runs only in a build (tests/native-sync-favorites-batch.mjs times it
// there), so these read its shape.
test('a pass publishes and applies every Favorite it can, not the first one it meets', () => {
  const cc = fs.readFileSync(path.join(root, 'blanc/browser/sync/desktop_sync_service.cc'), 'utf8');
  const h = fs.readFileSync(path.join(root, 'blanc/browser/sync/desktop_sync_service.h'), 'utf8');
  const plan = cc.slice(cc.indexOf('void DesktopSyncService::PlanFavorites('), cc.indexOf('void DesktopSyncService::ApplyFavorites('));
  assert.ok(plan.length > 0, 'PlanFavorites is followed by ApplyFavorites');
  const loop = plan.slice(plan.indexOf('  for (const auto& url : urls) {'), plan.indexOf('  if (!applies.empty()) {'));
  assert.ok(loop.length > 0, 'the planning loop ends before the writes start');
  assert.doesNotMatch(loop, /\breturn;/, 'no address ends the loop for the ones after it');
  assert.match(loop, /if \(publish_entries\.size\(\) >= sync_merge::kFavoritesPerPass\) continue;/);
  assert.match(loop, /if \(applies\.size\(\) >= sync_merge::kFavoritesPerPass\) continue;/);
  // Changes from the account are written first; what this computer publishes waits a pass.
  const after = plan.slice(plan.indexOf('  if (!applies.empty()) {'));
  assert.ok(after.indexOf('ApplyFavorites') < after.indexOf('"outgoing"'));
  assert.match(h, /void ApplyFavorites\(std::vector<FavoriteWrite> writes\);/);
  // One the person changed since the plan is skipped, not written over; its journal stays.
  const apply = cc.slice(cc.indexOf('void DesktopSyncService::ApplyFavorites('), cc.indexOf('void DesktopSyncService::ReplayOutgoing('));
  assert.match(apply, /Favorite\(now\.Find\(write\.url\)\) != Favorite\(&write\.before\)\) continue;/);
  assert.match(apply, /Finish\(true\);/);
});

test('the upload journal holds a pass of addresses, and one written before batching still replays', () => {
  const cc = fs.readFileSync(path.join(root, 'blanc/browser/sync/desktop_sync_service.cc'), 'utf8');
  const entries = cc.slice(cc.indexOf('std::optional<base::ListValue> OutgoingEntries('), cc.indexOf('bool ValidOutgoing('));
  assert.match(entries, /journal\.FindList\("entries"\)/);
  assert.match(entries, /journal\.FindString\("url"\)/, 'the one-address journal of earlier builds');
  // Every journaled address is checked against its own row of the payload, whatever the count.
  const valid = cc.slice(cc.indexOf('bool ValidOutgoing('), cc.indexOf('bool ValidStateRecords('));
  assert.match(valid, /items->size\(\) != kept \|\| tombstones->size\(\) != removed/);
  assert.match(valid, /sync_merge::kFavoritesPerPass/);
  const replay = cc.slice(cc.indexOf('void DesktopSyncService::ReplayOutgoing('), cc.indexOf('void DesktopSyncService::Settings('));
  assert.match(replay, /OutgoingEntries\(/);
  assert.doesNotMatch(replay, /journal->FindString\("url"\)/);
  // A pass of one keeps the shape earlier builds read.
  const plan = cc.slice(cc.indexOf('void DesktopSyncService::PlanFavorites('), cc.indexOf('void DesktopSyncService::ApplyFavorites('));
  assert.match(plan, /publish_entries\.size\(\) == 1/);
});

// The order inside a folder and the empty folders. Every rule is the runner's
// (favorites-mirror.test.mjs); the service decides when to ask and what Sync carries, and
// tests/native-sync-favorites-folders.mjs checks it in a build.
test('folders are compared once every Favorite is settled, and never before the first upload is answered', () => {
  const cc = fs.readFileSync(path.join(root, 'blanc/browser/sync/desktop_sync_service.cc'), 'utf8');
  const part = (from, to) => { const at = cc.indexOf(from), end = cc.indexOf(to, at); assert.ok(at >= 0 && end > at, `${from} … ${to}`); return cc.slice(at, end); };
  const plan = part('void DesktopSyncService::PlanFavorites(', 'void DesktopSyncService::ApplyFavorites(');
  assert.match(plan, /\? base::BindOnce\(&DesktopSyncService::ReplayOutgoing[^:]*\n\s*: base::BindOnce\(&DesktopSyncService::Folders,/);
  assert.doesNotMatch(plan, /&DesktopSyncService::Settings/, 'a settled pass goes by way of the folders');
  // A name must not leave this computer before the person agreed to upload.
  const step = part('void DesktopSyncService::Folders(', 'void DesktopSyncService::ApplyFolders(');
  const asked = step.indexOf('"favorites.mirror"'), waits = step.search(/if \(\*state_\.FindString\("consent"\) == "pending"[^\n]*Settings\(\); return; \}/);
  assert.ok(waits >= 0 && asked > waits);
  // What was left out of Sync, declined or blocked, is listed by id alone.
  assert.match(plan, /left_out_ = blocked;\n\s*for \(auto \[url, value\] : \*excluded\) left_out_\.insert\(url\);/);
  assert.match(part('bool DesktopSyncService::Carries(', 'void DesktopSyncService::Folders('), /SchemeIsHTTPOrHTTPS\(\) && !left_out_\.contains\(/);
});

test('an answer about folders is reported only when all of it was carried out, and never holds up settings', () => {
  const cc = fs.readFileSync(path.join(root, 'blanc/browser/sync/desktop_sync_service.cc'), 'utf8');
  const apply = cc.slice(cc.indexOf('void DesktopSyncService::ApplyFolders('), cc.indexOf('void DesktopSyncService::Settings('));
  assert.match(apply, /const bool done = favorites::ApplyMirror\(/);
  const refused = apply.indexOf('if (!done) { Settings(); return; }');
  assert.ok(refused > apply.indexOf('ApplyMirror(') && apply.indexOf('"favorites.mirrored"') > refused);
  // A call that timed out still holds the lane, and another account's answer is not this one's.
  assert.match(apply, /if \(timed_out_ \|\| epoch != account_epoch_\) \{ Finish\(\); return; \}/);
  assert.match(apply, /if \(!answer \|\| !answer->FindInt\("token"\)\) \{ Settings\(\); return; \}/);
  assert.match(apply, /if \(!saved \|\|[^\n]*\{ Settings\(\); return; \}/);
  // Its own folder changes are not watched: each would list every Favorite again.
  assert.ok(apply.indexOf('bookmark_observation_.Reset();') < apply.indexOf('ApplyMirror('));
  assert.ok(apply.indexOf('bookmark_observation_.Observe(bookmarks_);') > apply.indexOf('ApplyMirror('));
});

// A switch goes from one account to another without the service ever seeing Sync off.
test('moving straight to another account drops the old one\'s upload question and start mark', () => {
  const service = fs.readFileSync(new URL('../blanc/browser/sync/desktop_sync_service.cc', import.meta.url), 'utf8');
  const status = service.slice(service.indexOf('void DesktopSyncService::Status('), service.indexOf('base::DictValue DesktopSyncService::LocalFavorites('));
  const moved = status.slice(status.indexOf('if (*account != *self->state_.FindString("account"))'), status.indexOf('} else self->Favorites();'));
  // Joining from off keeps the mark startNew left; leaving a known account ends it.
  assert.match(moved, /if \(!self->state_\.FindString\("account"\)->empty\(\)\) self->started_account_ = false;/);
  // The page shows PendingFirstUploadCount(), so the question is forgotten before it is told.
  const told = moved.indexOf('if (asked) self->Notify("first-upload", "{\\"count\\":0}");');
  assert.ok(told > 0, 'the page is told the old question is gone');
  assert.ok(moved.indexOf('const bool asked = !self->pending_uploads_.empty();') < moved.indexOf('self->pending_uploads_.clear()'));
  assert.ok(told > moved.indexOf('self->pending_uploads_.clear()'), 'after it is forgotten');
});
