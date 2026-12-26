// The Android Favorites page's pure model (favorites-model.js): sorting,
// folder lookup, search, Move targets and the address-bar hash. No DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const source = fs.readFileSync(path.join(root, 'chromium/blanc/android/pages/favorites-model.js'), 'utf8');

function model(prelude = '') {
  const context = {};
  context.globalThis = context;
  vm.runInNewContext(prelude + source, context);
  // Results built inside the vm carry its Array and Object; copy them out so
  // deepStrictEqual compares values, not realms.
  const outside = value => (value && typeof value === 'object' ? structuredClone(value) : value);
  return Object.fromEntries(Object.entries(context.BlancFavoritesModel).map(([name, member]) =>
    [name, typeof member === 'function' ? (...args) => outside(member(...args)) : outside(member)]));
}

const fav = (id, title, addedAt, url = `https://${id}.example/`) => ({id, title, url, favicon: '', addedAt});
const folder = (path, folders = [], favorites = [], fixed = false) =>
  ({path, name: path.split(' › ').pop(), fixed, folders, favorites});

function tree() {
  return {
    path: '', name: '', fixed: false,
    favorites: [fav('gh', 'GitHub', 5, 'https://github.com/')],
    folders: [
      folder('Work', [folder('Work › Clients', [], [fav('acme', 'Acme', 2)])], [fav('mail', 'Mail', 1)]),
      folder('Recipes', [], [fav('soup', 'Soup', 3)]),
      folder('Bookmarks bar', [folder('Bookmarks bar › Old', [], [], true)], [fav('bar', 'Bar item', 4)], true),
    ],
  };
}

test('sortFavorites orders by date or title and leaves its input alone', () => {
  const m = model();
  const items = [fav('b', 'b', 1), fav('A', 'A', 3), fav('c', 'c', 2)];
  const titles = sort => m.sortFavorites(items, sort, 'en').map(f => f.title).join(',');
  assert.equal(titles('newest'), 'A,c,b');
  assert.equal(titles('oldest'), 'b,c,A');
  assert.equal(titles('az'), 'A,b,c');
  assert.equal(titles('za'), 'c,b,A');
  assert.deepEqual(items.map(f => f.title), ['b', 'A', 'c']);
});

test('sortFavorites breaks ties: dates by title, titles by address', () => {
  const m = model();
  const same = [fav('z', 'Zed', 7), fav('a', 'Alpha', 7)];
  assert.deepEqual(m.sortFavorites(same, 'newest', 'en').map(f => f.title), ['Alpha', 'Zed']);
  const twins = [fav('2', 'Doc', 1, 'https://b.example/'), fav('1', 'Doc', 2, 'https://a.example/')];
  assert.deepEqual(m.sortFavorites(twins, 'az', 'en').map(f => f.url), ['https://a.example/', 'https://b.example/']);
});

test('sortFolders is A to Z without regard to case', () => {
  const m = model();
  const names = m.sortFolders([folder('beta'), folder('Alpha'), folder('gamma')], 'en').map(f => f.name);
  assert.deepEqual(names, ['Alpha', 'beta', 'gamma']);
});

// Each folder and favorite carries `at`, its place in Chromium's own order, which Sync keeps as the
// one chosen on a computer. A computer's folder can sit between two favorites; the other sorts put
// folders first.
test('your order mixes folders and favorites as they were arranged; other sorts put folders first', () => {
  const m = model();
  const at = (item, place) => ({...item, at: place});
  const here = folder('Reading', [at(folder('Reading › Zed'), 1), at(folder('Reading › Alpha'), 3)],
    [at(fav('b', 'B', 1), 0), at(fav('c', 'C', 3), 2), at(fav('a', 'A', 2), 4)]);
  const names = (folder, sort) => m.rows(folder, sort, 'en').map(row => (row.folder ?? row.favorite)[row.folder ? 'name' : 'title']);
  assert.deepEqual(names(here, 'yours'), ['B', 'Zed', 'C', 'Alpha', 'A']);
  assert.deepEqual(names(here, 'newest'), ['Alpha', 'Zed', 'C', 'A', 'B']);
  assert.deepEqual(names(here, 'za'), ['Alpha', 'Zed', 'C', 'B', 'A']);
  // Chromium's own folders have no place of their own and always come last among the folders.
  const top = folder('', [folder('Bookmarks bar', [], [], true), at(folder('Work'), 1)], [at(fav('x', 'X', 1), 0)]);
  assert.deepEqual(names(top, 'yours'), ['X', 'Work', 'Bookmarks bar']);
  assert.deepEqual(names(top, 'az'), ['Work', 'Bookmarks bar', 'X']);
});

test('a search in your order lists hits as the folders show them', () => {
  const m = model();
  const at = (item, place) => ({...item, at: place});
  const all = folder('', [at(folder('Work', [], [at(fav('two', 'Item two', 9), 0)]), 1)],
    [at(fav('three', 'Item three', 1), 2), at(fav('one', 'Item one', 5), 0)]);
  assert.deepEqual(m.search(all, 'item', 'yours', 'en').map(hit => hit.favorite.title), ['Item one', 'Item two', 'Item three']);
});

test('findFolder matches each part without regard to case', () => {
  const m = model();
  assert.equal(m.findFolder(tree(), 'work › CLIENTS').path, 'Work › Clients');
  assert.equal(m.findFolder(tree(), '').path, '');
  assert.equal(m.findFolder(tree(), 'Work › Gone'), null);
});

test('nearestFolder falls back to the deepest folder that still exists', () => {
  const m = model();
  assert.equal(m.nearestFolder(tree(), 'Work › Gone › Deeper').path, 'Work');
  assert.equal(m.nearestFolder(tree(), 'Nowhere').path, '');
});

test('crumbs lists the top level, then each folder on the way', () => {
  const m = model();
  assert.deepEqual(m.crumbs('Work › Clients'),
    [{name: '', path: ''}, {name: 'Work', path: 'Work'}, {name: 'Clients', path: 'Work › Clients'}]);
  assert.deepEqual(m.crumbs(''), [{name: '', path: ''}]);
});

test('search finds by title or address, trimmed and without case, with each path', () => {
  const m = model();
  const hits = m.search(tree(), ' HUB ', 'newest', 'en');
  assert.deepEqual(hits.map(h => [h.favorite.title, h.path]), [['GitHub', '']]);
  assert.deepEqual(m.search(tree(), 'acme.example', 'newest', 'en').map(h => h.path), ['Work › Clients']);
  assert.deepEqual(m.search(tree(), '', 'newest', 'en'), []);
  assert.deepEqual(m.search(tree(), '   ', 'newest', 'en'), []);
});

test('moveTargets refuses a moving folder, its insides and fixed folders', () => {
  const m = model();
  const targets = m.moveTargets(tree(), {folders: ['Work'], favorites: []});
  const disabled = Object.fromEntries(targets.map(t => [t.path, t.disabled]));
  assert.equal(disabled[''], false);
  assert.equal(disabled.Work, true);
  assert.equal(disabled['Work › Clients'], true);
  assert.equal(disabled.Recipes, false);
  assert.equal(disabled['Bookmarks bar'], true);
  assert.equal(disabled['Bookmarks bar › Old'], true);
  // Chromium's own folders come after the person's, at every level.
  assert.deepEqual(JSON.parse(JSON.stringify(targets.map(t => [t.path, t.depth]))),
    [['', 0], ['Recipes', 1], ['Work', 1], ['Work › Clients', 2], ['Bookmarks bar', 1], ['Bookmarks bar › Old', 2]]);
});

test('the address-bar hash round-trips a path', () => {
  const m = model();
  assert.equal(m.pathFromHash(m.hashFor('Work › A&B #1')), 'Work › A&B #1');
  assert.equal(m.pathFromHash('#'), '');
  assert.equal(m.pathFromHash(''), '');
  assert.equal(m.hashFor(''), '', 'the top level drops the fragment');
  assert.equal(m.pathFromHash('#%E0%A4%A'), '');
});

test('the sort choice is read and written, and a bad value reads as newest', () => {
  const m = model();
  const store = new Map();
  const storage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v)};
  assert.equal(m.readSort(storage), 'newest');
  m.writeSort(storage, 'za');
  assert.equal(store.get('blanc.favorites.sort'), 'za');
  assert.equal(m.readSort(storage), 'za');
  store.set('blanc.favorites.sort', 'bogus');
  assert.equal(m.readSort(storage), 'newest');
  assert.equal(m.readSort({getItem() { throw new Error('denied'); }}), 'newest');
  assert.deepEqual([...m.SORTS], ['newest', 'oldest', 'az', 'za', 'yours']);
});

test('folders match by name as desktop and Chromium do, whatever the device language', () => {
  // A Turkish device lowercases I to dotless ı; desktop and Chromium's folder key don't.
  const m = model(`String.prototype.toLocaleLowerCase = function () { return String(this).replace(/I/g, 'ı').toLowerCase(); };`);
  const turkish = {path: '', name: '', fixed: false, favorites: [],
    folders: [folder('I', [], [fav('x', 'X', 1)]), folder('ı', [], [fav('y', 'Y', 2)])]};
  assert.equal(m.findFolder(turkish, 'ı').name, 'ı');
  assert.equal(m.findFolder(turkish, 'I').name, 'I');
  const targets = Object.fromEntries(m.moveTargets(turkish, {folders: ['I'], favorites: []}).map(t => [t.path, t.disabled]));
  assert.equal(targets['ı'], false);
  assert.equal(targets.I, true);
});

test('movedPathsFit refuses a selection whose folders would pass 100 units anywhere inside', () => {
  const m = model();
  const deep = 'X'.repeat(50);
  const t = {path: '', name: '', fixed: false, favorites: [], folders: [
    folder('Deep', [folder(`Deep › ${deep}`)]),
    folder('T'.repeat(48)),
    folder('Short'),
  ]};
  // 48 + 3 + "Deep" 4 + 3 + 50 = 108.
  assert.equal(m.movedPathsFit(t, ['Deep'], 'T'.repeat(48)), false);
  assert.equal(m.movedPathsFit(t, ['Deep'], 'Short'), true);
  assert.equal(m.movedPathsFit(t, ['Deep'], ''), true);
  assert.equal(m.movedPathsFit(t, [], 'T'.repeat(48)), true);
});
