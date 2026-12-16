// The Favorites page's folder manager on the emulator, through the real bridge to Chromium's
// bookmark model (favorites_ops.cc, blanc_pages_ui.cc). A test build seeds Favorites as an older
// build or another browser could leave them (test.favoritesSeed): a folder literally named
// "Work › Old", Work › Clients › Acme beside a top-level Clients, one address saved in two
// folders, a favorite under Bookmarks bar, and a path of 95 characters. Then, from the Favorites
// page itself, each call must answer as desktop's does, Undo must put a deleted folder's contents
// back where they were or refuse once anything else changed, and a page restored at launch, which
// asks for the tree before the model loads, must still draw it. Fails closed.
//
//   node chromium/tests/android/favorites-bridge.mjs --apk <ChromePublic.apk> --evidence <dir>
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {Device, adb, setSwitches, sleep, startFixtures} from './acceptance/support/device.mjs';
import {call} from './support/sync-device.mjs';

const PAGE = 'chrome://blanc/bookmarks.html';
const S = ' › ';
const DEEP = 'x'.repeat(88); // "Deep › " + 88 = 95 characters

export const SEED = {clear: true, items: [
  {folders: [`Work${S}Old`], url: 'https://old.example/', title: 'Old'},
  {folders: ['Work', 'Clients'], url: 'https://acme.example/', title: 'Acme'},
  {folders: ['Clients'], url: 'https://clients.example/', title: 'Clients list'},
  {folders: ['Work'], url: 'https://dup.example/', title: 'Dup in Work'},
  {folders: ['Home'], url: 'https://dup.example/', title: 'Dup in Home'},
  {folders: ['Deep', DEEP], url: 'https://deep.example/', title: 'Deep'},
  {url: 'https://top.example/', title: 'Top'},
  {root: 'bar', url: 'https://bar.example/', title: 'Bar'},
]};

// Where each favorite is in a tree() reply, by title: "path" ("" for the top level). A Map, since
// the titles come from the page.
export function placesOf(tree) {
  const places = new Map();
  (function walk(folder) {
    for (const favorite of folder?.favorites ?? []) places.set(favorite.title, folder.path);
    for (const each of folder?.folders ?? []) walk(each);
  })(tree);
  return places;
}

// What's wrong with one call's answer: every key in `want` must equal the answer's.
export function answerProblems(got, want) {
  if (!got || typeof got !== 'object') return [`answered ${JSON.stringify(got)}`];
  return Object.entries(want).filter(([key, value]) => JSON.stringify(got[key]) !== JSON.stringify(value))
    .map(([key, value]) => `${key} is ${JSON.stringify(got[key])}, not ${JSON.stringify(value)}`);
}

// What's wrong with where favorites are, against `want` (title → path, an object or a placesOf Map).
export function placeProblems(tree, want) {
  const places = placesOf(tree);
  const entries = want instanceof Map ? [...want] : Object.entries(want);
  return entries.filter(([title, folder]) => places.get(title) !== folder)
    .map(([title, folder]) => `${title} is in ${JSON.stringify(places.get(title))}, not ${JSON.stringify(folder)}`);
}

async function main(argv) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const apk = option('--apk'), evidence = option('--evidence');
  if (!apk || !evidence) throw Error('Usage: favorites-bridge.mjs --apk <path> --evidence <dir>');
  fs.mkdirSync(evidence, {recursive: true});
  const screenshot = name => fs.writeFileSync(path.join(evidence, `${name}.png`),
    execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 64 * 1024 * 1024}));
  const d = new Device();
  const results = [];
  const check = (name, problems, report) => results.push({case: name, report, problems});
  const bridge = (method, ...args) => d.page(`window.bowserPages.bookmarks.${method}(...${JSON.stringify(args)})`);
  const tree = () => bridge('tree');
  const idOf = async (title, folder) => {
    let found = null;
    (function walk(each) {
      for (const favorite of each.favorites) if (favorite.title === title && (folder === undefined || each.path === folder)) found = favorite.id;
      for (const inner of each.folders) walk(inner);
    })(await tree());
    if (!found) throw Error(`no favorite ${title}`);
    return found;
  };
  adb('install', '-r', apk);
  // startFixtures sets the folder setSwitches writes the command line from.
  const stopFixtures = startFixtures();
  setSwitches('--blanc-sync-test');
  try {
    await d.reset();
    const seeded = await call('test.favoritesSeed', SEED);
    if (!seeded.ok) throw Error('the seed failed (is this a build with test hooks?)');
    await d.page(`location.assign(${JSON.stringify(PAGE)})`);
    await d.waitForUrl(PAGE);
    sleep(2);

    const first = await tree();
    const work = first?.folders?.find(f => f.name === 'Work');
    check('a folder named "Work › Old" reads as Old inside Work',
      [...placeProblems(first, {Old: `Work${S}Old`, Acme: `Work${S}Clients`, 'Clients list': 'Clients', Top: '', Bar: 'Bookmarks bar'}),
        ...(work?.folders?.some(f => f.name === 'Old') ? [] : ['Work has no Old'])], first);
    const bar = first?.folders?.find(f => f.path === 'Bookmarks bar');
    check('Bookmarks bar is a fixed folder, after the person\'s', [
      ...(bar?.fixed === true ? [] : ['not fixed']),
      ...(first?.folders?.at(-1)?.path === 'Bookmarks bar' ? [] : ['not last'])], bar);
    screenshot('seeded');

    check('a new folder with an existing name is that folder',
      answerProblems(await bridge('createFolder', '', 'work'), {ok: true, path: 'Work', existed: true}));
    check('a folder can\'t move into itself',
      answerProblems(await bridge('moveFolder', 'Work', `Work${S}Clients`), {ok: false, error: 'cycle'}));
    check('a rename that makes a path too long is refused',
      answerProblems(await bridge('renameFolder', 'Deep', 'Deep folder renamed'), {ok: false, error: 'too-long'}));
    check('nothing is made in Bookmarks bar',
      answerProblems(await bridge('createFolder', 'Bookmarks bar', 'X'), {ok: false, error: 'fixed'}));
    check('nothing moves into Bookmarks bar',
      answerProblems(await bridge('move', [await idOf('Top')], 'Bookmarks bar'), {ok: false, error: 'fixed'}));
    check('a favorite moves out of Bookmarks bar',
      answerProblems(await bridge('move', [await idOf('Bar')], ''), {ok: true, moved: 1}));
    check('a folder renames', answerProblems(await bridge('renameFolder', `Work${S}Old`, 'Archive'), {ok: true, path: `Work${S}Archive`}));

    const dupWork = await idOf('Dup in Work');
    await bridge('move', [dupWork], 'Home');
    check('moving one of two favorites with one address moves only that one',
      placeProblems(await tree(), {'Dup in Work': 'Home', 'Dup in Home': 'Home'}));
    await bridge('move', [dupWork], 'Work');

    const top = await idOf('Top');
    check('an address another favorite holds is refused',
      answerProblems(await bridge('edit', top, {title: 'Top', url: 'https://acme.example/'}), {ok: false, error: 'exists'}));
    check('a non-web address is refused',
      answerProblems(await bridge('edit', top, {title: 'Top', url: 'javascript:alert(1)'}), {ok: false, error: 'invalid-url'}));
    check('an edit saves', answerProblems(await bridge('edit', top, {title: 'Top page', url: 'top.example/home'}),
      {ok: true, url: 'https://top.example/home'}));

    const before = placesOf(await tree());
    check('deleting Work merges its Clients into the top-level Clients',
      [...answerProblems(await bridge('removeFolder', 'Work'), {ok: true}),
        ...placeProblems(await tree(), {Acme: 'Clients', 'Clients list': 'Clients', Old: 'Archive', 'Dup in Work': ''})]);
    screenshot('work deleted');
    check('Undo puts every favorite back where it was',
      [...answerProblems(await bridge('undo'), {ok: true}), ...placeProblems(await tree(), before)]);

    // One of two favorites with one address: Undo brings it back beside the other, which was there all along.
    await bridge('removeMany', [await idOf('Dup in Work')]);
    check('Undo restores one of two favorites with one address',
      [...answerProblems(await bridge('undo'), {ok: true}), ...placeProblems(await tree(), {'Dup in Work': 'Work', 'Dup in Home': 'Home'})]);

    // Deleting the outer of Nest › Nest moves the inner one up in its place; Undo puts it back inside.
    await call('test.favoritesSeed', {items: [{folders: ['Nest', 'Nest'], url: 'https://inner.example/', title: 'Inner'}]});
    sleep(1);
    await bridge('removeFolder', 'Nest');
    check('Undo of a folder holding one of its own name',
      [...answerProblems(await bridge('undo'), {ok: true}), ...placeProblems(await tree(), {Inner: `Nest${S}Nest`})]);

    // Box holds Shelf, and an empty Shelf sits at the top level after it: deleting Box merges the two, and
    // Undo must leave the empty Shelf where it was.
    await call('test.favoritesSeed', {items: [{folders: ['Box', 'Shelf'], url: 'https://boxed.example/', title: 'Boxed'}, {folders: ['Shelf']}]});
    sleep(1);
    await bridge('removeFolder', 'Box');
    const unboxed = [...answerProblems(await bridge('undo'), {ok: true})];
    const shelved = await tree();
    check('Undo keeps an empty folder its own merged into', [...unboxed, ...placeProblems(shelved, {Boxed: `Box${S}Shelf`}),
      ...(shelved.folders.some(f => f.path === 'Shelf') ? [] : ['the top-level Shelf is gone'])]);

    check('a remove answers', answerProblems(await bridge('removeMany', [await idOf('Top page')]), {ok: true, removed: 1}));
    await call('test.favoritesSeed', {items: [{url: 'https://elsewhere.example/', title: 'Elsewhere'}]});
    sleep(1);
    check('after a change from elsewhere, Undo refuses', answerProblems(await bridge('undo'), {ok: false, error: 'stale'}));

    // Restored at launch, the page asks for the tree before Chromium has loaded Favorites.
    await d.relaunch();
    await d.waitForUrl(PAGE);
    sleep(2);
    const rows = await d.page(`document.querySelectorAll('.fav-row').length`);
    screenshot('restored');
    check('a page restored at launch draws the tree', rows > 0 ? [] : [`${rows} rows`], {rows});
  } catch (error) {
    results.push({case: 'the run', problems: [error.message]});
  } finally {
    setSwitches();
    stopFixtures();
  }
  fs.writeFileSync(path.join(evidence, 'favorites-bridge.json'), JSON.stringify({results, checkedAt: new Date().toISOString()}, null, 2) + '\n');
  for (const r of results) console.log(`${r.problems.length ? 'FAIL' : 'pass'} ${r.case}${r.problems.length ? ': ' + r.problems.join('; ') : ''}`);
  if (!results.length || results.some(r => r.problems.length)) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => { console.error(`Favorites bridge: ${error.message}`); process.exitCode = 1; });
}
