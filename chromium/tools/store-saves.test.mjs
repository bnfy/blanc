// Sync's stores reach the disk one save at a time, in the order they were made. One pass saves the
// same store ten times over, and on a slow disk that put the others seconds behind.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, 'blanc', file), 'utf8');

test('saves of one store in a row are one, and no save passes another store\'s', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-store-saves-'));
  try {
    const source = path.join(dir, 'saves.cc'), binary = path.join(dir, 'saves');
    fs.writeFileSync(source, `
#include "blanc/services/sync_runner/store_saves.h"
#undef NDEBUG
#include <cassert>
#include <vector>
using blanc::StoreSaves;
int main() {
  StoreSaves saves;
  std::vector<std::shared_ptr<StoreSaves::Save>> writer;
  const auto add = [&](const char* name, const char* data) { if (auto save = saves.Add(name, data)) writer.push_back(save); };
  // In a row: one save, with the newest bytes.
  add("spaces", "1"); add("spaces", "2"); add("spaces", "3");
  assert(writer.size() == 1);
  // Another store in between: the later save waits behind it.
  add("mirror", "a"); add("spaces", "4");
  assert(writer.size() == 3);
  assert(StoreSaves::Take(*writer[0]) == "3");
  assert(StoreSaves::Take(*writer[1]) == "a");
  // The writer has taken it: newer bytes need a save of their own.
  assert(StoreSaves::Take(*writer[2]) == "4");
  add("spaces", "5");
  assert(writer.size() == 4);
  // Something else was asked of the writer since: the next save goes behind that.
  saves.Seal();
  add("spaces", "6");
  assert(writer.size() == 5);
  assert(StoreSaves::Take(*writer[3]) == "5");
  assert(StoreSaves::Take(*writer[4]) == "6");
}
`);
    const built = spawnSync('c++', ['-std=c++20', '-Wall', '-Werror', '-I', root, source, path.join(root, 'blanc/services/sync_runner/store_saves.cc'), '-o', binary], {encoding: 'utf8'});
    assert.equal(built.status, 0, built.stderr);
    const run = spawnSync(binary, {encoding: 'utf8'});
    assert.equal(run.status, 0, run.stderr);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('everything else asked of the writer keeps its place among the saves', () => {
  const proxy = read('services/sync_runner/sync_runner_proxy.cc');
  for (const method of ['void FlushStores(FlushStoresCallback callback) override', 'void PersistDesktopStore(const std::string& name, const std::vector<uint8_t>& data,', 'void Start()']) {
    const at = proxy.indexOf(method);
    assert.ok(at > 0, method);
    const body = proxy.slice(at, proxy.indexOf('writer_->PostTask', at));
    assert.match(body, /SealSaves\(\);/, method);
  }
});

test('a folder is made or removed for Sync only once Sync has it on disk', () => {
  // Otherwise a browser that ended there would open with a folder Sync knows nothing of, and send
  // it to every device as a new one.
  const service = read('browser/sync/desktop_sync_service.cc');
  const plan = service.slice(service.indexOf('void DesktopSyncService::ApplyFolders('), service.indexOf('void DesktopSyncService::CarryOutFolders('));
  assert.match(plan, /Run\("runner\.flush"/);
  assert.doesNotMatch(plan, /ApplyMirror\(/);
  const carry = service.slice(service.indexOf('void DesktopSyncService::CarryOutFolders('));
  assert.ok(carry.indexOf('if (!saved') > 0 && carry.indexOf('if (!saved') < carry.indexOf('ApplyMirror('));
});
