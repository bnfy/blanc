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

test('a folder is a path, checked as desktop checks one, or nothing moves', () => {
  const pages = read('browser/blanc_pages_ui.cc');
  const body = /void SetFolder\(int id, const base::ListValue& args\) \{([\s\S]*?)\n  \}/.exec(pages)?.[1] ?? '';
  assert.match(body, /ValidFolderPath\(args\[1\]\.GetString\(\)\)/);
  assert.match(body, /Reply\(id, false, base::Value\("invalid"\)\)/);
  assert.match(body, /is_none\(\)/, 'null is no folder');
  const header = read('browser/favorite_folder.h');
  assert.match(header, /StoredFolderPath\(folder\)/);
  assert.match(header, /FindOrCreateFolderPath\(model, model->mobile_node\(\), \*path\)/);
});

// Folder manager (December 2026): Sync carries whole paths and leaves alone what it can't match one
// to one, as desktop does.
test('Sync lists each favorite by its whole path and marks the ones it leaves alone', () => {
  const sync = read('browser/sync_bridge.cc');
  const list = /JNI_SyncBridge_FavoritesList\(JNIEnv\* env\) \{([\s\S]*?)\n\}/.exec(sync)[1];
  assert.match(list, /FavoriteFolderPath\(node\)/);
  assert.match(list, /GetNodesByURL\(node->url\(\)\)\.size\(\) > 1/, 'an address saved twice is blocked');
  assert.match(list, /!folder \|\|/, 'a path too long to store is blocked');
  assert.match(list, /RepairFavoritesOnce\(model\)/);
  assert.match(list, /kFavoriteRestoredAtKey/);
  assert.doesNotMatch(list, /GetTitle\(\)\)\s*:\s*base::Value\(\)\)/, 'no flat parent-title folder');
});

test('Sync changes one favorite per address and moves only what really moved', () => {
  const sync = read('browser/sync_bridge.cc');
  const apply = /JNI_SyncBridge_FavoritesApply\([^)]*\) \{([\s\S]*?)\n\}/.exec(sync)[1];
  assert.match(apply, /"remove"[\s\S]*?OnlyFavorite/);
  assert.match(apply, /"retitle"[\s\S]*?OnlyFavorite/);
  const retitle = apply.slice(apply.indexOf('"retitle"'));
  assert.ok(retitle.indexOf('FavoriteIsIn') < retitle.indexOf('FavoriteFolder(model'), 'compared before any folder is made');
  assert.match(apply, /IsBookmarked\(address\)/, 'an add never saves an address twice');
});
