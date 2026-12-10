// Move on Blanc for Android's Favorites page (a tester's report, December 10, 2026): the browser
// must answer bookmarks.setFolder, and file the favorite exactly as Sync files one arriving from
// another device, so a moved favorite syncs to the folder it shows in.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const android = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../blanc/android');
const read = file => fs.readFileSync(path.join(android, file), 'utf8');

test('the Favorites page may move a favorite to a folder', () => {
  const pages = read('browser/blanc_pages_ui.cc');
  const answered = /kAnswered\[\] = \{([\s\S]*?)\};/.exec(pages)[1];
  assert.match(answered, /\{"bookmarks", "bookmarks\.setFolder"\}/);
  assert.match(pages, /method == "bookmarks\.setFolder"\) return SetFolder\(id, args\)/);
});

test('Move and Sync file a favorite with the same rule', () => {
  const pages = read('browser/blanc_pages_ui.cc');
  const sync = read('browser/sync_bridge.cc');
  for (const source of [pages, sync]) {
    assert.match(source, /#include "blanc\/android\/browser\/favorite_folder\.h"/);
    assert.match(source, /FavoriteFolder\(model, /);
  }
  assert.doesNotMatch(sync, /FolderNamed/, 'Sync keeps no rule of its own');
  const header = read('browser/favorite_folder.h');
  assert.match(header, /mobile_node\(\)/);
  const build = read('BUILD.gn');
  assert.match(/source_set\("sync_bridge"\)[\s\S]*?sources = \[([^\]]*)\]/.exec(build)[1], /"browser\/favorite_folder\.h"/);
});

test('a folder name is trimmed and 1–100 characters, as on desktop, or nothing moves', () => {
  const pages = read('browser/blanc_pages_ui.cc');
  const body = /void SetFolder\(int id, const base::ListValue& args\) \{([\s\S]*?)\n  \}/.exec(pages)?.[1] ?? '';
  assert.match(body, /TrimWhitespace/);
  assert.match(body, /size\(\) > 100/);
  assert.match(body, /Reply\(id, false, base::Value\("invalid"\)\)/);
  assert.match(body, /is_none\(\)/, 'null is no folder');
});
