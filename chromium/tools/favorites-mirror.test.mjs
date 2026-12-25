// The Favorites layout step both forks run (shims/favorites-mirror.js), against real runners and
// the local Sync Worker. docs/superpowers/specs/2026-12-24-fork-favorites-layout-sync-design.md
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {Fork, Desktop, quietMinute} = require('../tests/android/support/fork-favorites.cjs');
const {createSyncFixture} = require('../../test/desktop/support/sync-fixture.js');
const account = {handle: 'mirror', passphrase: 'correct horse battery staple'};

// A fork and shipping desktop on one account, with `names` in Work, saved in that order.
async function pair(t, names = [], join = true) {
  const worker = await createSyncFixture();
  t.after(() => worker.close());
  const fork = new Fork('Fork', worker), desktop = new Desktop('Desktop', worker);
  for (const name of names) fork.save(name, 'Work');
  if (join) for (const each of [fork, desktop]) assert.equal((await each.device.sync.enable(account)).ok, true);
  const settle = async (rounds = 2) => { for (let i = 0; i < rounds; i++) { await fork.pass(); await desktop.pass(); } };
  if (join) await settle();
  return {worker, fork, desktop, settle};
}
const nothing = {token: null, create: [], remove: [], order: []};

test('a folder nobody ordered is left alone and nothing is published', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  assert.deepEqual([...desktop.names('Work')].sort(), ['a', 'b', 'c']);
  fork.save('d', 'Work');
  await settle();
  assert.deepEqual(fork.names('Work'), ['a', 'b', 'c', 'd']);
  assert.equal(fork.clock(), 0);
  assert.equal(desktop.clock(), 0);
});

test('an order chosen elsewhere is applied here', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'a', 'b');
  await settle();
  assert.deepEqual(fork.names('Work'), ['c', 'a', 'b']);
  assert.equal(fork.clock(), desktop.clock());
  assert.deepEqual(await fork.layout(), nothing, 'settled');
});

test('a reorder here is published and reaches another device', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  fork.arrange('Work', 'b', 'c', 'a');
  await settle();
  assert.deepEqual(desktop.names('Work'), ['b', 'c', 'a']);
  assert.deepEqual(fork.names('Work'), ['b', 'c', 'a']);
  fork.arrange('Work', 'c', 'b', 'a');
  await settle();
  assert.deepEqual(desktop.names('Work'), ['c', 'b', 'a']);
});

test("another device's order wins over a reorder made here at the same time", async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'b', 'a');
  await desktop.pass();
  fork.arrange('Work', 'b', 'a', 'c');
  await settle();
  assert.deepEqual(fork.names('Work'), ['c', 'b', 'a']);
  assert.deepEqual(desktop.names('Work'), ['c', 'b', 'a']);
});

test('a favorite saved here into an ordered folder keeps its place and is published', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'a', 'b');
  await settle();
  fork.save('d', 'Work');
  await settle();
  assert.deepEqual(fork.names('Work'), ['c', 'a', 'b', 'd']);
  assert.deepEqual(desktop.names('Work'), ['c', 'a', 'b', 'd']);
});

test('a favorite that arrives in an ordered folder goes where shipping puts it, and nothing is published', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'a', 'b');
  await settle();
  const clock = desktop.clock();
  desktop.save('d', 'Work');
  await settle();
  assert.deepEqual(desktop.names('Work'), ['d', 'c', 'a', 'b']);
  assert.deepEqual(fork.names('Work'), ['d', 'c', 'a', 'b']);
  assert.equal(desktop.clock(), clock);
  assert.equal(fork.clock(), clock);
});

test("children Sync doesn't carry keep their places", async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  fork.save('mine', 'Work');
  fork.unsent.add('https://example.com/mine');
  fork.arrange('Work', 'a', 'mine', 'b', 'c');
  await settle();
  assert.deepEqual([...desktop.names('Work')].sort(), ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'b', 'a');
  await settle();
  assert.deepEqual(fork.names('Work'), ['c', 'mine', 'b', 'a']);
  assert.deepEqual(await fork.layout(), nothing);
});

// Android files favorites under Mobile bookmarks and describes only that. One left under Bookmarks
// bar by an import still syncs, by its folder's name.
test('a favorite the fork keeps under another top folder holds its place and keeps the folder', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b']);
  fork.aside.add('https://example.com/bar');
  await fork.call('phone.saveFavorite', 'https://example.com/bar', 'bar', 'Work');
  await settle();
  desktop.arrange('Work', 'b', 'bar', 'a');
  await settle();
  assert.deepEqual(fork.names('Work'), ['b', 'a']);
  assert.deepEqual(desktop.names('Work'), ['b', 'bar', 'a']);
  fork.arrange('Work', 'a', 'b');
  await settle();
  assert.deepEqual(desktop.names('Work'), ['a', 'bar', 'b']);
  // The folder goes from this fork; the favorite elsewhere on it still needs the name.
  for (const name of ['a', 'b']) fork.remove(fork.favorite(name));
  fork.remove(fork.folder('Work'));
  await settle(3);
  assert.deepEqual(desktop.names('Work'), ['bar']);
  assert.equal(fork.folder('Work'), null);
});

test('one address spelled two ways is one favorite', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  desktop.bookmarks.saveFavorite('https://plain.example', 'plain');
  desktop.bookmarks.setBookmarkFolder(desktop.item('plain').id, 'Work');
  await settle();
  desktop.arrange('Work', 'a', 'plain');
  await settle();
  assert.deepEqual(fork.names('Work'), ['a', 'plain']);
  fork.arrange('Work', 'plain', 'a');
  await settle();
  assert.deepEqual(desktop.names('Work'), ['plain', 'a']);
});

test('folders named constructor and __proto__ are plain folders', async t => {
  const {fork, desktop, settle} = await pair(t);
  for (const name of ['constructor', '__proto__']) for (const each of ['1', '2']) fork.save(`${name}${each}`, name);
  fork.folder('toString', true);
  await settle();
  fork.arrange('__proto__', '__proto__2', '__proto__1');
  fork.arrange('constructor', 'constructor2', 'constructor1');
  await settle();
  assert.deepEqual(desktop.names('__proto__'), ['__proto__2', '__proto__1']);
  assert.deepEqual(desktop.names('constructor'), ['constructor2', 'constructor1']);
});

test('a repeated path and a path over 100 characters are left alone', async t => {
  const {fork, settle} = await pair(t, ['a', 'b']);
  fork.root.children.push({id: 'twin', name: 'work', children: []}, {id: 'long', name: 'x'.repeat(101), children: []},
    {id: 'deep', name: 'y'.repeat(60), children: [{id: 'deeper', name: 'z'.repeat(60), children: []}]});
  await settle();
  assert.deepEqual(fork.root.children.map(child => child.id).slice(1), ['twin', 'long', 'deep']);
  assert.equal(fork.entry('Work'), undefined);
  assert.equal(Object.keys(fork.device.module('favorites-layout').getLayout().folders).length, 0, 'and none is published as empty');
});

test('with Sync off nothing is compared or written', async t => {
  const {fork} = await pair(t, ['a', 'b'], false);
  fork.folder('Empty', true);
  assert.deepEqual(await fork.layout(), nothing);
  assert.equal(fork.clock(), 0);
  assert.equal(fork.device.stores['favorites-mirror.json'], undefined);
});

test('an order that names a favorite still on its way keeps its place for it', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'a', 'b');
  await settle();
  const layout = desktop.store.getLayout(), late = desktop.device.module('favorites-tree').favoriteChildKey('https://example.com/late');
  const [c, a, b] = desktop.model.layoutEntry(layout, 'Work').order;
  desktop.store.setLayout(desktop.model.setFolderOrder(layout, 'Work', [c, late, a, b], desktop.stamp()));
  await settle();
  fork.arrange('Work', 'c', 'b', 'a');
  await settle();
  desktop.save('late', 'Work');
  await settle();
  assert.deepEqual(desktop.names('Work'), ['c', 'late', 'b', 'a']);
  assert.deepEqual(fork.names('Work'), ['c', 'late', 'b', 'a']);
});

test('an empty folder made here is published; one from elsewhere is created once', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  fork.folder('Ideas', true);
  desktop.makeFolder('Plans \u203a Next');
  await settle();
  assert.deepEqual(desktop.names('Ideas'), []);
  assert.deepEqual(fork.names('Plans'), ['Next']);
  assert.equal(fork.names().filter(name => name === 'Plans').length, 1);
  assert.deepEqual(await fork.layout(), nothing);
});

test('a folder already empty at the first pass is not published', async t => {
  const {fork, desktop, settle} = await pair(t, ['a'], false);
  fork.folder('Leftover', true);
  for (const each of [fork, desktop]) await each.device.sync.enable(account);
  await settle();
  assert.equal(desktop.names('Leftover'), null);
  assert.deepEqual(fork.names('Leftover'), []);
  fork.save('b', 'Leftover');
  await settle();
  assert.deepEqual(desktop.names('Leftover'), ['b'], 'and is a folder like any other once used');
});

test('a folder that holds only what Sync leaves out is not published as empty', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  fork.save('mine', 'Private');
  fork.unsent.add('https://example.com/mine');
  await settle();
  assert.equal(desktop.names('Private'), null);
  assert.deepEqual(fork.names('Private'), ['mine']);
});

test('a folder whose name Sync was never given stays unnamed when its favorites are deleted', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  // Declined at the first upload: these favorites, and the folder around them, stay here.
  for (const name of ['mine', 'yours']) { fork.save(name, 'Private'); fork.unsent.add(`https://example.com/${name}`); }
  await settle();
  for (const name of ['mine', 'yours']) fork.remove(fork.favorite(name));
  await settle(3);
  assert.deepEqual(desktop.paths(), ['Work']);
  assert.deepEqual(fork.names('Private'), [], 'it is still here');
  // Used for something Sync carries, it is a folder like any other, empty again or not.
  fork.save('b', 'Private');
  await settle();
  assert.deepEqual(desktop.names('Private'), ['b']);
  fork.remove(fork.favorite('b'));
  await settle();
  assert.deepEqual(desktop.names('Private'), []);
});

test("an empty folder renamed to a name Sync can't use leaves its old name everywhere", async t => {
  for (const [name, title] of [['Work', 'a name its sibling has'], ['x'.repeat(101), 'a name too long']]) {
    const {fork, desktop, settle} = await pair(t, ['a']);
    await fork.pass();
    fork.folder('Later', true);
    await settle();
    assert.deepEqual(desktop.paths(), ['Later', 'Work'], title);
    fork.folder('Later').name = name;
    await settle(3);
    assert.deepEqual(desktop.paths(), ['Work'], title);
    assert.equal(fork.folder('Later'), null, `${title}: the old name stays gone here`);
    assert.equal(fork.root.children.length, 2, `${title}: the renamed folder is still here`);
  }
});

test('a folder emptied here stays everywhere', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  fork.move('a', null);
  await settle();
  assert.deepEqual(fork.names('Work'), []);
  assert.deepEqual(desktop.names('Work'), []);
});

test('a folder another device emptied and dropped is removed here', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  desktop.bookmarks.setBookmarkFolder(desktop.item('a').id, 'Elsewhere');
  desktop.dropFolder('Work');
  await settle();
  assert.equal(fork.names('Work'), null);
  assert.deepEqual(fork.names('Elsewhere'), ['a']);
  assert.equal(desktop.names('Work'), null);
});

// Right after the pass that made it here, and once it has long been known.
for (const rounds of [2, 4]) test(`an empty folder deleted here goes everywhere (${rounds} passes on)`, async t => {
  const {fork, desktop, settle} = await pair(t);
  desktop.makeFolder('Ideas');
  await settle(rounds);
  fork.remove(fork.folder('Ideas'));
  await settle();
  assert.equal(desktop.names('Ideas'), null);
  assert.equal(fork.names('Ideas'), null);
});

test('a folder removed elsewhere is removed here only when empty', async t => {
  const {fork, desktop, settle} = await pair(t);
  desktop.makeFolder('Ideas');
  desktop.makeFolder('Notes');
  await settle();
  desktop.dropFolder('Ideas');
  desktop.dropFolder('Notes');
  await desktop.pass();
  fork.save('kept', 'Notes');
  await settle();
  assert.equal(fork.names('Ideas'), null);
  assert.deepEqual(fork.names('Notes'), ['kept']);
  assert.deepEqual(desktop.names('Notes'), ['kept']);
});

test('a folder made again after it was deleted comes back', async t => {
  const {fork, desktop, settle} = await pair(t);
  desktop.makeFolder('Ideas');
  await settle();
  fork.remove(fork.folder('Ideas'));
  await settle();
  fork.folder('Ideas', true);
  await settle();
  assert.deepEqual(desktop.names('Ideas'), []);
  assert.deepEqual(fork.names('Ideas'), []);
});

test("a folder renamed here keeps its order, and its sub-folders' orders", async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b']);
  for (const name of ['x', 'y']) fork.save(name, 'Work \u203a Deep');
  await settle();
  desktop.arrange('Work', 'b', 'Deep', 'a');
  desktop.arrange('Work \u203a Deep', 'y', 'x');
  await settle();
  assert.deepEqual(fork.names('Work'), ['b', 'Deep', 'a']);
  fork.folder('Work').name = 'Jobs';
  await settle();
  for (const each of [fork, desktop]) {
    assert.equal(each.names('Work'), null);
    assert.deepEqual(each.names('Jobs'), ['b', 'Deep', 'a']);
    assert.deepEqual(each.names('Jobs \u203a Deep'), ['y', 'x']);
  }
});

test('a folder renamed and dragged in one go keeps both', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  fork.save('h', 'Home');
  await settle();
  desktop.arrange(null, 'Work', 'Home');
  await settle();
  fork.folder('Work').name = 'Jobs';
  fork.arrange(null, 'Home', 'Jobs');
  await settle();
  assert.deepEqual(fork.names(), ['Home', 'Jobs']);
  assert.deepEqual(desktop.names(), ['Home', 'Jobs']);
});

test('a folder deleted elsewhere while it is reordered here does not come back empty', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b']);
  desktop.arrange('Work', 'b', 'a');
  await settle();
  for (const name of ['a', 'b']) desktop.bookmarks.setBookmarkFolder(desktop.item(name).id, null);
  desktop.dropFolder('Work');
  // The layout reaches the fork before the favorites' moves do.
  const exported = desktop.store.exportForSync();
  fork.device.module('favorites-layout').mergeFromSync(JSON.parse(JSON.stringify(exported)));
  fork.arrange('Work', 'a', 'b');
  await fork.layout();
  await desktop.pass();
  await settle();
  assert.equal(fork.names('Work'), null);
  assert.equal(desktop.names('Work'), null);
});

test('an order lost with an unsaved bookmark file is applied again, not published', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  const before = fork.saved();
  desktop.arrange('Work', 'c', 'b', 'a');
  await settle();
  const clock = fork.clock();
  fork.restart({model: before});
  await settle();
  assert.deepEqual(fork.names('Work'), ['c', 'b', 'a']);
  assert.equal(desktop.clock(), clock);
});

// Chromium saves its bookmarks a couple of seconds after a change, so a folder Sync just took out
// can be back at the next launch.
for (const [passes, when] of [[0, 'at once'], [2, 'after more passes']]) {
  test(`a folder removed elsewhere stays removed when its removal here was lost ${when}`, async t => {
    const {fork, desktop, settle} = await pair(t, ['a']);
    desktop.makeFolder('Later');
    desktop.makeFolder('Trips › Rome');
    await settle(passes ? 3 : 2);
    const before = fork.saved();
    desktop.dropFolder('Later');
    desktop.dropFolder('Trips › Rome');
    desktop.dropFolder('Trips');
    await desktop.pass();
    await fork.pass();
    for (let pass = 0; pass < passes; pass++) await fork.pass();
    assert.deepEqual(fork.names(), ['Work']);
    fork.restart({model: before});
    assert.deepEqual([...fork.names()].sort(), ['Later', 'Trips', 'Work'], 'back, as Chromium last saved them');
    await settle(3);
    assert.deepEqual(fork.names(), ['Work']);
    assert.deepEqual(desktop.names(), ['Work']);
    // And again: the second removal is no safer than the first.
    fork.restart({model: before});
    await settle(3);
    assert.deepEqual([fork.names(), desktop.names()], [['Work'], ['Work']]);
  });
}

// The same for what a person did to a folder here: Chromium opens with it as it was, while the
// favorites step has already put its favorites where the runner has them.
const sorted = names => names && [...names].sort();
for (const [what, change, after, inside] of [
  ['renamed', fork => { fork.folder('Work').name = 'Jobs'; }, ['Home', 'Jobs'], 'Jobs'],
  ['moved', fork => { const at = fork.folder('Work'); fork.remove(at); fork.folder('Home').children.push(at); }, ['Home'], 'Home › Work'],
  ['deleted', fork => { const at = fork.folder('Work'); fork.remove(at); fork.root.children.push(...at.children); }, ['Empty', 'Home', 'Sub', 'a', 'b', 'c'], null],
]) {
  for (const ordered of [false, true]) {
    test(`${ordered ? 'an ordered' : 'a'} folder ${what} here stays ${what} when Chromium lost it`, async t => {
      const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
      desktop.makeFolder('Home');
      desktop.makeFolder('Work › Empty');
      desktop.save('d', 'Work › Sub');
      await settle(3);
      if (ordered) desktop.arrange('Work', 'c', 'Sub', 'a', 'Empty', 'b');
      await settle();
      const before = fork.saved();
      change(fork);
      await settle(3);
      const names = each => [sorted(each.names()), inside && (ordered ? each.names(inside) : sorted(each.names(inside))), each.names(inside ? `${inside} › Sub` : 'Sub')];
      const want = [after, inside && (ordered ? ['c', 'Sub', 'a', 'Empty', 'b'] : ['Empty', 'Sub', 'a', 'b', 'c']), ['d']];
      assert.deepEqual([names(fork), names(desktop)], [want, want], 'before Blanc ends');
      // Twice: putting it right is no safer from the next kill than the change was.
      for (let launch = 0; launch < 2; launch++) {
        fork.restart({model: before, lost: true});
        await settle(3);
        assert.deepEqual([names(fork), names(desktop)], [want, want]);
      }
      const clock = [fork.clock(), desktop.clock()];
      await settle();
      assert.deepEqual([fork.clock(), desktop.clock()], clock, 'at rest');
    });
  }
}

test('an empty folder renamed or deleted here stays so when Chromium lost it', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  for (const name of ['One', 'Two']) fork.folder(name, true);
  await settle();
  const before = fork.saved();
  fork.folder('One').name = 'First';
  fork.remove(fork.folder('Two'));
  await settle();
  for (let launch = 0; launch < 2; launch++) {
    fork.restart({model: before, lost: true});
    await settle(3);
    assert.deepEqual([sorted(fork.names()), sorted(desktop.names())], [['First', 'Work'], ['First', 'Work']]);
  }
});

test('a folder given its old name again in a later run is a rename', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  fork.folder('Work').name = 'Jobs';
  await settle();
  fork.restart();
  await settle();
  fork.folder('Jobs').name = 'Work';
  await settle();
  assert.deepEqual([fork.names(), desktop.names()], [['Work'], ['Work']]);
  assert.deepEqual([fork.names('Work'), desktop.names('Work')], [['a'], ['a']]);
});

// A browser whose favorites step takes Chromium's word: the whole rename goes back, folder included.
test('a folder whose favorites went back to its old name goes back with them', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b']);
  desktop.arrange('Work', 'b', 'a');
  await settle();
  const before = fork.saved();
  fork.folder('Work').name = 'Jobs';
  await settle();
  fork.restart({model: before});
  await settle(3);
  assert.deepEqual([fork.names(), desktop.names()], [['Work'], ['Work']]);
  assert.deepEqual([fork.names('Work'), desktop.names('Work')], [['b', 'a'], ['b', 'a']]);
});

// The old name is in use again, by another folder or a new favorite: the renamed folder still keeps
// what it was given.
test('a renamed folder keeps its order and empty folders when its old name is used again', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  desktop.makeFolder('Work › Empty');
  await settle();
  desktop.arrange('Work', 'c', 'Empty', 'a', 'b');
  await settle();
  const before = fork.saved();
  fork.folder('Work').name = 'Jobs';
  await settle();
  desktop.save('z', 'Work');
  await desktop.pass();
  for (let launch = 0; launch < 2; launch++) {
    fork.restart({model: before, lost: true});
    await settle(3);
    for (const each of [fork, desktop]) assert.deepEqual([each.names('Jobs'), each.names('Work')], [['c', 'Empty', 'a', 'b'], ['z']]);
  }
});

test('an empty folder renamed here stays when a favorite is saved under its old name', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  desktop.makeFolder('Later');
  await settle(3);
  const before = fork.saved();
  fork.folder('Later').name = 'Soon';
  await settle();
  fork.save('z', 'Later');
  await settle();
  fork.restart({model: before, lost: true});
  await settle(3);
  for (const each of [fork, desktop]) assert.deepEqual([sorted(each.names()), each.names('Soon'), each.names('Later')], [['Later', 'Soon', 'Work'], [], ['z']]);
});

for (const [what, from, to] of [['trade names', ['A', 'B'], ['B', 'A']], ['follow each other', ['A', 'B'], ['C', 'A']]]) {
  test(`two ordered folders that ${what} here stay so when Chromium lost it`, async t => {
    const {fork, desktop, settle} = await pair(t);
    for (const name of ['a', 'b', 'c']) fork.save(name, 'A');
    for (const name of ['x', 'y', 'z']) fork.save(name, 'B');
    desktop.makeFolder('B › Empty');
    await settle(3);
    desktop.arrange('A', 'c', 'a', 'b');
    desktop.arrange('B', 'z', 'Empty', 'y', 'x');
    await settle();
    const before = fork.saved(), nodes = from.map(name => fork.folder(name));
    nodes.forEach((node, at) => { node.name = to[at]; });
    await settle(3);
    for (let launch = 0; launch < 2; launch++) {
      fork.restart({model: before, lost: true});
      await settle(3);
      for (const each of [fork, desktop]) assert.deepEqual([sorted(each.names()), each.names(to[0]), each.names(to[1])], [[...to].sort(), ['c', 'a', 'b'], ['z', 'Empty', 'y', 'x']]);
    }
  });
}

test('an old folder name another device uses again is kept', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  const before = fork.saved();
  fork.folder('Work').name = 'Jobs';
  await settle();
  desktop.save('z', 'Work');
  await desktop.pass();
  fork.restart({model: before, lost: true});
  await settle(3);
  assert.deepEqual([sorted(fork.names()), sorted(desktop.names())], [['Jobs', 'Work'], ['Jobs', 'Work']]);
  assert.deepEqual([fork.names('Work'), fork.names('Jobs')], [['z'], ['a']]);
});

test('a removed folder that a person puts back is theirs, in the same run or a later one', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  desktop.makeFolder('Later');
  await settle(3);
  const folder = fork.folder('Later');
  desktop.dropFolder('Later');
  await desktop.pass();
  await fork.pass();
  await fork.pass();
  assert.equal(fork.folder('Later'), null);
  fork.root.children.push(folder); // Undo puts back the same folder
  await settle();
  assert.deepEqual([fork.names('Later'), desktop.names('Later')], [[], []]);
  desktop.dropFolder('Later');
  await desktop.pass();
  await fork.pass();
  fork.restart(); // this time the removal was saved
  await fork.pass();
  fork.root.children.push(folder);
  await settle();
  assert.deepEqual([fork.names('Later'), desktop.names('Later')], [[], []]);
});

test('an answer the browser never applied is given again', async t => {
  const {fork, desktop} = await pair(t, ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'b', 'a');
  await desktop.pass();
  await fork.sync();
  await fork.favorites();
  const first = await fork.layout({apply: false}), second = await fork.layout();
  assert.equal(first.order.length, 1);
  assert.deepEqual(second.order, first.order);
  assert.deepEqual(fork.names('Work'), ['c', 'b', 'a']);
  assert.equal(fork.clock(), desktop.clock());
});

test('a drag made while an answer was on its way is kept and published', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'b', 'a');
  await desktop.pass();
  await fork.sync();
  await fork.layout({apply: false});
  fork.arrange('Work', 'b', 'a', 'c');
  await settle();
  assert.deepEqual(fork.names('Work'), ['b', 'a', 'c']);
  assert.deepEqual(desktop.names('Work'), ['b', 'a', 'c']);
});

test('a sub-folder emptied here while its parent is renamed stays', async t => {
  const {fork, desktop, settle} = await pair(t);
  fork.save('a', 'Work \u203a Clients');
  await settle(3);
  fork.folder('Work').name = 'Jobs';
  fork.move('a', null);
  await settle(3);
  for (const each of [fork, desktop]) assert.deepEqual(each.names('Jobs'), ['Clients']);
});

test('a folder that takes the old name of its renamed sibling keeps its own order', async t => {
  const {fork, desktop, settle} = await pair(t);
  for (const name of ['a', 'b', 'c']) fork.save(name, 'A');
  for (const name of ['x', 'y', 'z']) fork.save(name, 'B');
  await settle(3);
  desktop.arrange('A', 'a', 'c', 'b');
  desktop.arrange('B', 'x', 'z', 'y');
  desktop.arrange(null, 'A', 'B');
  await settle(3);
  const check = (first, second) => {
    for (const each of [fork, desktop]) {
      assert.deepEqual(each.names(), [first, second]);
      assert.deepEqual(each.names(first), ['a', 'c', 'b']);
      assert.deepEqual(each.names(second), ['x', 'z', 'y']);
    }
  };
  fork.folder('B').name = 'C';
  fork.folder('A').name = 'B';
  await settle(3);
  check('B', 'C');
  // And two that trade names.
  const [first, second] = [fork.folder('B'), fork.folder('C')];
  first.name = 'C';
  second.name = 'B';
  await settle(3);
  check('C', 'B');
  assert.ok(!JSON.stringify(desktop.store.getLayout()).includes('\ue000'), 'the name between never leaves');
});

test("a favorite whose address is edited here keeps its place", async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'a', 'b');
  await settle(3);
  fork.favorite('a').url = 'https://example.com/updated';
  await settle(3);
  assert.equal(desktop.item('a').url, 'https://example.com/updated');
  for (const each of [fork, desktop]) assert.deepEqual(each.names('Work'), ['c', 'a', 'b']);
  assert.deepEqual(await fork.layout(), nothing);
});

test('renaming a folder that holds only empty folders does not bring back its old name', async t => {
  const {worker, fork} = await pair(t);
  const other = new Fork('Other', worker);
  quietMinute(worker);
  assert.equal((await other.device.sync.enable(account)).ok, true);
  const settle = async () => { for (let i = 0; i < 3; i++) { await fork.pass(); await other.pass(); } };
  await settle();
  fork.folder('Ideas \u203a Notes', true);
  await settle();
  assert.deepEqual(other.names('Ideas'), ['Notes']);
  fork.folder('Ideas').name = 'Projects';
  await settle();
  for (const each of [fork, other]) {
    assert.deepEqual(each.names(), ['Projects']);
    assert.deepEqual(each.names('Projects'), ['Notes']);
  }
});

test('a folder whose last sub-folder is deleted here stays', async t => {
  const {fork, desktop, settle} = await pair(t);
  desktop.makeFolder('Ideas \u203a Notes');
  await settle(4);
  fork.remove(fork.folder('Ideas \u203a Notes'));
  await settle(3);
  for (const each of [fork, desktop]) assert.deepEqual(each.names('Ideas'), []);
});

test('a reorder does not undo a folder deletion whose favorites are still on their way', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b']);
  desktop.arrange('Work', 'b', 'a');
  await settle(3);
  assert.equal(desktop.bookmarks.removeFolder('Work').ok, true);
  await desktop.pass();
  await fork.device.sync.resetRequestWindowForTest();
  await fork.device.sync.syncNow(['settings']);
  assert.equal(fork.entry('Work').gone, true);
  await fork.favorites();
  await fork.layout();
  fork.arrange('Work', 'a', 'b');
  await fork.favorites();
  await fork.layout();
  await settle(3);
  for (const each of [fork, desktop]) assert.equal(each.names('Work'), null);
});

test('a folder used again after it was removed can be ordered', async t => {
  const {fork, desktop, settle} = await pair(t);
  desktop.makeFolder('Notes');
  await settle(3);
  desktop.dropFolder('Notes');
  await desktop.pass();
  for (const name of ['a', 'b']) fork.save(name, 'Notes');
  await settle(3);
  fork.arrange('Notes', 'b', 'a');
  await settle(3);
  for (const each of [fork, desktop]) assert.deepEqual(each.names('Notes'), ['b', 'a']);
});

test('an order that was never applied is not published when its layout save is lost', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'b', 'a');
  await desktop.pass();
  await fork.sync();
  await fork.favorites();
  assert.equal((await fork.layout({apply: false})).order.length, 1);
  const stores = {...fork.device.stores};
  delete stores['favorites-layout.json'];
  fork.restart({stores});
  await fork.layout();
  await settle(3);
  for (const each of [fork, desktop]) assert.deepEqual(each.names('Work'), ['c', 'b', 'a']);
});

test('an order never seen before is a drag, even in a folder that once held less', async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  for (const name of ['b', 'c']) fork.save(name, 'Work');
  await settle(3);
  desktop.arrange('Work', 'c', 'b', 'a');
  await settle(3);
  fork.arrange('Work', 'b', 'a', 'c');
  fork.restart();
  await settle(3);
  for (const each of [fork, desktop]) assert.deepEqual(each.names('Work'), ['b', 'a', 'c']);
});

test('a drag made just before quitting is published in the next run', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'b', 'a');
  await settle();
  fork.arrange('Work', 'b', 'c', 'a');
  fork.restart();
  await settle();
  assert.deepEqual(fork.names('Work'), ['b', 'c', 'a']);
  assert.deepEqual(desktop.names('Work'), ['b', 'c', 'a']);
});

for (const rounds of [2, 4]) test(`a folder created here and lost in a crash is created again, not deleted elsewhere (${rounds} passes on)`, async t => {
  const {fork, desktop, settle} = await pair(t, ['a']);
  const before = fork.saved();
  desktop.makeFolder('Ideas');
  await settle(rounds);
  assert.deepEqual(fork.names('Ideas'), []);
  fork.restart({model: before});
  await settle();
  assert.deepEqual(fork.names('Ideas'), []);
  assert.deepEqual(desktop.names('Ideas'), []);
});

test('another account starts with nothing agreed', async t => {
  const {worker, fork, desktop, settle} = await pair(t, ['a', 'b']);
  desktop.arrange('Work', 'b', 'a');
  await settle();
  quietMinute(worker);
  await fork.device.sync.disable();
  await fork.device.sync.resetRequestWindowForTest();
  fork.arrange('Work', 'a', 'b');
  assert.equal((await fork.device.sync.enable({...account, handle: 'another'})).ok, true);
  await fork.pass();
  assert.deepEqual(fork.names('Work'), ['b', 'a'], 'the order Sync holds, not one taken for a drag');
  assert.equal(JSON.parse(Buffer.from(fork.device.stores['favorites-mirror.json']).toString()).account, fork.device.sync.sharedContext().accountId);
});

test("losing the mirror's own store publishes nothing", async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'b', 'a');
  fork.folder('Ideas', true);
  await settle();
  const clock = desktop.clock();
  const stores = {...fork.device.stores};
  delete stores['favorites-mirror.json'];
  fork.restart({stores});
  await settle();
  assert.equal(desktop.clock(), clock);
  assert.deepEqual(fork.names('Work'), ['c', 'b', 'a']);
});

test('the layout store losing its last write does not undo a reorder made here', async t => {
  const {fork, desktop, settle} = await pair(t, ['a', 'b', 'c']);
  desktop.arrange('Work', 'c', 'b', 'a');
  await settle();
  const old = fork.device.stores['favorites-layout.json'];
  fork.arrange('Work', 'b', 'a', 'c');
  await fork.layout();
  fork.restart({stores: {...fork.device.stores, 'favorites-layout.json': old}});
  await settle();
  assert.deepEqual(fork.names('Work'), ['b', 'a', 'c']);
  assert.deepEqual(desktop.names('Work'), ['b', 'a', 'c']);
});
