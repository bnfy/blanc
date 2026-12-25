// The Sync runner's browser side is one Mojo interface, SyncHost, and four classes implement it:
// Sync itself and three desktop runners that borrow the sandboxed process. A method added to the
// interface is pure virtual in every one of them, and the desktop three aren't in the Android
// build, so a missing override would first show as a failed desktop build after a merge.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const blanc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../blanc');
const read = file => fs.readFileSync(path.join(blanc, file), 'utf8');

const methods = () => {
  const body = /interface SyncHost \{([\s\S]*?)\n\};/.exec(read('services/sync_runner/sync_runner.mojom'))[1];
  return [...body.matchAll(/^\s*(?:\[[^\]]*\]\s*)?([A-Z]\w*)\(/gm)].map(match => match[1]);
};

const implementers = () => fs.readdirSync(blanc, {recursive: true})
  .filter(file => /\.(cc|h|inc|mm)$/.test(file) && !/(^|[\\/])(generated|third_party)[\\/]/.test(file))
  .filter(file => /public (?:blanc::)?mojom::SyncHost\b/.test(read(file)));

test('every class that implements SyncHost overrides every one of its methods', () => {
  const names = methods();
  assert.ok(names.includes('WriteStore') && names.includes('FlushStores'), names.join());
  const files = implementers();
  assert.ok(files.length >= 4, files.join());
  for (const file of files) {
    const text = read(file);
    for (const name of names) assert.match(text, new RegExp(`\\bvoid\\s+(?:\\w+::)?${name}\\(`), `${file} has no ${name}`);
  }
});

test('the runner can ask for every store to be on disk, and only Sync\'s own host says yes', () => {
  assert.match(read('services/sync_runner/sync_runner_service.cc'), /add\("flushStores", blanc::FlushStores\);/);
  const proxy = read('services/sync_runner/sync_runner_proxy.cc');
  // A write that failed is kept and tried again, and a refused store is never called saved.
  assert.match(proxy, /unsaved_\[path\] = std::move\(data\);/);
  assert.match(proxy, /return unsaved_\.empty\(\) && !refused_;/);
  // The desktop's own write of a store retires an older copy still waiting, or a later flush would put the older one back.
  assert.match(proxy, /bool PersistOnWriter\(base::FilePath path, std::string data\) \{\s*if \(!WriteFile\(path, data\)\) return false;\s*unsaved_\.erase\(path\);/);
  for (const file of implementers().filter(file => !file.endsWith('sync_runner_proxy.cc')))
    assert.match(read(file), /FlushStores\(FlushStoresCallback reply\) ?\{ ?std::move\(reply\)\.Run\(false\); ?\}/, file);
});
