// The Favorites page by touch on the emulator, the way a person uses it: every tap, long press,
// key and letter goes through adb input at its place on the screen; DevTools only reads the page
// (and, once, changes Favorites from elsewhere). Opening a folder and Android's Back, the sort order
// across a relaunch, ⋮ › Move to… with New folder here typed on the keyboard, a long press that
// selects then Remove and Undo, a selection holding a folder (Move only), Rename… and Delete folder
// with Undo, search closed by Back, and a dialog that keeps what's typed while Favorites change
// elsewhere. Screenshots of every screen, light and dark, go to the evidence folder. Fails closed.
//
//   node chromium/tests/android/favorites-touch.mjs --apk <ChromePublic.apk> --evidence <dir>
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {Device, adb, setSwitches, sleep, startFixtures} from './acceptance/support/device.mjs';
import {call} from './support/sync-device.mjs';

const PAGE = 'chrome://blanc/bookmarks.html';
const S = ' › ';

export const SEED = {clear: true, items: [
  {folders: ['Work'], url: 'https://linear.example/', title: 'Linear'},
  {folders: ['Work'], url: 'https://github.example/', title: 'GitHub'},
  {folders: ['Work', 'Clients'], url: 'https://acme.example/', title: 'Acme'},
  {folders: ['Recipes'], url: 'https://dal.example/', title: 'Dal'},
  {url: 'https://news.example/', title: 'News'},
  {url: 'https://weather.example/', title: 'Weather'},
  {url: 'https://mail.example/', title: 'Mail'},
]};

// The page as a check reads it.
const READ = `(() => {
  const rows = [...document.querySelectorAll('#favList .fav-row')];
  return {
    url: location.href.split('#')[0], hash: decodeURIComponent(location.hash.slice(1)),
    title: document.getElementById('favTitle').textContent,
    rows: rows.map(r => r.querySelector('.fav-name').textContent),
    selected: rows.filter(r => r.classList.contains('selected')).map(r => r.querySelector('.fav-name').textContent),
    selecting: !document.getElementById('favSelectBar').hidden,
    searching: !document.getElementById('favSearchBar').hidden,
    sheet: !document.getElementById('favSheet').hidden, picker: !document.getElementById('favPicker').hidden,
    dialog: document.getElementById('favDialog').open, nameField: document.getElementById('favNameInput').value,
    undo: !document.getElementById('favUndo').hidden ? document.getElementById('favUndoText').textContent : null,
    removeDisabled: document.getElementById('favSelRemove').disabled,
    sort: localStorage.getItem('blanc.favorites.sort'), focus: document.activeElement?.id || null,
  };
})()`;

// The middle of an element in the page, and where the page starts on the screen, in device pixels,
// scrolled into view first; null when it isn't there. The page runs to the screen's bottom while the
// keyboard is down; with it up only the visible part shrinks (and may scroll, hence visualViewport),
// so press() keeps the start it measured with the keyboard down.
const centerOf = selector => `(() => {
  const element = ${selector};
  if (!element) return null;
  element.scrollIntoView({block: 'nearest'});
  const r = element.getBoundingClientRect(), view = visualViewport;
  return {x: Math.round((r.left + r.width / 2 - view.offsetLeft) * devicePixelRatio),
    y: Math.round((r.top + r.height / 2 - view.offsetTop) * devicePixelRatio),
    top: Math.round((screen.height - innerHeight) * devicePixelRatio)};
})()`;
const rowNamed = name => `[...document.querySelectorAll('#favList .fav-row')].find(r => r.querySelector('.fav-name').textContent === ${JSON.stringify(name)})`;
const moreOf = name => `${rowNamed(name)}?.querySelector('.fav-row-more')`;
const sheetItem = label => `[...document.querySelectorAll('.fav-sheet-item')].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
const target = name => `[...document.querySelectorAll('.fav-target')].find(b => b.querySelector('.fav-target-name').textContent === ${JSON.stringify(name)})`;
const byId = id => `document.getElementById(${JSON.stringify(id)})`;

// What's wrong with one read, against what it should show: every key in `want` must equal the read's.
export function touchProblems(report, want) {
  if (!report) return ['the page could not be read'];
  return Object.entries(want).filter(([key, value]) => JSON.stringify(report[key]) !== JSON.stringify(value))
    .map(([key, value]) => `${key} is ${JSON.stringify(report[key])}, not ${JSON.stringify(value)}`);
}

// The soft keyboard is up (it must be, for adb's letters to reach a field as a person's do).
export const keyboardShown = dumpsys => /mInputShown=true/.test(dumpsys);

async function main(argv) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const apk = option('--apk'), evidence = option('--evidence');
  if (!apk || !evidence) throw Error('Usage: favorites-touch.mjs --apk <path> --evidence <dir>');
  fs.mkdirSync(evidence, {recursive: true});
  const d = new Device();
  const results = [];
  let theme = 'light';
  const screenshot = name => fs.writeFileSync(path.join(evidence, `${theme}-${name}.png`),
    execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 64 * 1024 * 1024}));
  const read = () => d.page(READ);
  let pageTop = null;
  const press = async (selector, ms) => {
    const at = await d.page(centerOf(selector));
    if (!at) throw Error(`nothing on screen for ${selector}`);
    if (pageTop === null || !keyboardShown(adb('shell', 'dumpsys', 'input_method'))) pageTop = at.top;
    at.y += pageTop;
    sleep(0.5);
    // Two seconds for a long press: on the emulator a shorter adb press sometimes lands as a tap.
    adb('shell', 'input', ...(ms ? ['swipe', at.x, at.y, at.x, at.y, ms] : ['tap', at.x, at.y]).map(String));
    sleep(1.2);
  };
  const tap = selector => press(selector);
  // Back as a person presses it after typing: Android's first Back only puts the keyboard away.
  const backPastKeyboard = () => {
    if (keyboardShown(adb('shell', 'dumpsys', 'input_method'))) d.back();
    d.back();
  };
  const longPress = selector => press(selector, 2000);
  // Taps a field as a person does, so the keyboard comes up, clears it, and types.
  const fill = async (selector, text) => {
    await tap(selector);
    await d.waitFor(() => keyboardShown(adb('shell', 'dumpsys', 'input_method')), 'the keyboard to come up', 5);
    adb('shell', 'input', 'keycombination', 'KEYCODE_CTRL_LEFT', 'KEYCODE_A');
    adb('shell', 'input', 'keyevent', 'KEYCODE_DEL');
    d.type(text);
  };
  // Reads until the page shows `want` (or 10 s), then records the last read and a screenshot.
  const expect = async (name, want) => {
    let report = null;
    await d.waitFor(async () => !touchProblems(report = await read(), want).length, name, 10).catch(() => {});
    screenshot(name.replace(/[^a-z0-9]+/gi, '-').toLowerCase());
    results.push({case: `${theme}: ${name}`, report, problems: touchProblems(report, want)});
  };

  adb('install', '-r', apk);
  // startFixtures sets the folder setSwitches writes the command line from.
  const stopFixtures = startFixtures();
  setSwitches('--blanc-sync-test');
  try {
    for (theme of ['light', 'dark']) {
      adb('shell', 'cmd', 'uimode', 'night', theme === 'dark' ? 'yes' : 'no');
      await d.reset();
      // A brand-new profile keeps no localStorage written in its first seconds if the app is stopped
      // then (on the emulator, a first session of 20 s is enough), so the checks run in a second
      // session after a full first one, as a person's would.
      sleep(20);
      await d.relaunch();
      if (!(await call('test.favoritesSeed', SEED)).ok) throw Error('the seed failed (is this a build with test hooks?)');
      await d.page(`location.assign(${JSON.stringify(PAGE)})`);
      await d.waitForUrl(PAGE);
      sleep(2);
      await expect('the top level', {title: 'Favorites', rows: ['Recipes', 'Work', 'Mail', 'Weather', 'News']});

      await tap(rowNamed('Work'));
      await expect('a tap opens Work', {title: 'Work', hash: 'Work', rows: ['Clients', 'GitHub', 'Linear']});
      d.back();
      await expect('Back returns to the top level', {title: 'Favorites', hash: ''});

      await tap(byId('favSort'));
      await expect('the sort menu', {sheet: true});
      await tap(sheetItem('A to Z'));
      await expect('A to Z sorts', {sort: 'az', sheet: false});
      // Chromium writes localStorage in batches a few seconds apart, and relaunch() force-stops the
      // app, which a person leaving it doesn't: give the write time to reach disk first.
      sleep(6);
      await d.relaunch();
      await d.waitForUrl(PAGE);
      await expect('A to Z survives a relaunch', {sort: 'az', rows: ['Recipes', 'Work', 'Mail', 'News', 'Weather']});

      await tap(byId('favSort'));
      await tap(sheetItem('Your order'));
      await expect('Your order is the order inside the folder', {sort: 'yours', sheet: false, rows: ['Work', 'Recipes', 'News', 'Weather', 'Mail']});
      await tap(byId('favSort'));
      await tap(sheetItem('A to Z'));
      await expect('back to A to Z', {sort: 'az', rows: ['Recipes', 'Work', 'Mail', 'News', 'Weather']});

      await tap(moreOf('News'));
      await expect('a favorite\'s menu', {sheet: true});
      await tap(sheetItem('Move to…'));
      await expect('the Move picker', {picker: true});
      await tap(target('Work'));
      await tap(byId('favPickerNew'));
      await expect('New folder here', {dialog: true, focus: 'favNameInput'});
      await fill(byId('favNameInput'), 'Reading');
      await tap(byId('favDialogOk'));
      await expect('the new folder is picked', {dialog: false, picker: true});
      await tap(byId('favPickerMove'));
      await expect('Move closes the picker', {picker: false, rows: ['Recipes', 'Work', 'Mail', 'Weather']});
      await tap(rowNamed('Work'));
      await expect('Work holds the new folder', {hash: 'Work', rows: ['Clients', 'Reading', 'GitHub', 'Linear']});
      await tap(rowNamed('Reading'));
      await expect('News moved into a new folder', {hash: `Work${S}Reading`, rows: ['News'], picker: false});
      d.back();
      d.back();

      await longPress(rowNamed('Mail'));
      await tap(rowNamed('Weather'));
      await expect('a long press selects, a tap adds', {selecting: true, selected: ['Mail', 'Weather'], removeDisabled: false});
      await tap(byId('favSelRemove'));
      await expect('Remove offers Undo', {selecting: false, rows: ['Recipes', 'Work'], undo: 'Removed 2 favorites'});
      await tap(byId('favUndoBtn'));
      await expect('Undo brings them back', {rows: ['Recipes', 'Work', 'Mail', 'Weather']});

      await longPress(rowNamed('Recipes'));
      await tap(rowNamed('Mail'));
      await expect('a selection with a folder can only move', {selected: ['Recipes', 'Mail'], removeDisabled: true});
      await tap(byId('favSelMove'));
      await tap(target('Work'));
      await tap(byId('favPickerMove'));
      await expect('both moved into Work', {selecting: false, rows: ['Work', 'Weather']});

      await tap(rowNamed('Work'));
      await tap(moreOf('Clients'));
      await tap(sheetItem('Rename'));
      await expect('Rename… shows the name', {dialog: true, nameField: 'Clients'});
      await fill(byId('favNameInput'), 'Accounts');
      await tap(byId('favDialogOk'));
      await expect('the folder renames', {rows: ['Accounts', 'Reading', 'Recipes', 'GitHub', 'Linear', 'Mail']});

      await tap(moreOf('Recipes'));
      await tap(sheetItem('Delete folder'));
      await expect('Delete folder offers Undo', {undo: 'Deleted Recipes. What was inside moved up a level.'});
      await tap(byId('favUndoBtn'));
      await expect('Undo puts the folder back', {rows: ['Accounts', 'Reading', 'Recipes', 'GitHub', 'Linear', 'Mail']});

      await tap(byId('favSearch'));
      await fill(byId('favSearchInput'), 'hub');
      await expect('search finds by name', {searching: true, rows: ['GitHub']});
      backPastKeyboard();
      await expect('Back closes search', {searching: false, title: 'Work'});

      await tap(moreOf('Accounts'));
      await tap(sheetItem('Rename'));
      await fill(byId('favNameInput'), 'Partners');
      await call('test.favoritesSeed', {items: [{folders: ['Work'], url: 'https://later.example/', title: 'Later'}]});
      sleep(2);
      await expect('a change from elsewhere keeps the dialog and its text', {dialog: true, nameField: 'Partners'});
      backPastKeyboard();
      await expect('Back closes the dialog', {dialog: false});

      // Closing a menu inside a folder leaves the history as it was: the back arrow returns to the
      // top level, and Android's Back then leaves Favorites.
      await tap(byId('favSort'));
      d.back();
      await expect('Back closes the sort menu inside Work', {sheet: false, title: 'Work'});
      await tap(byId('favBack'));
      await expect('the back arrow returns to the top level', {title: 'Favorites', hash: ''});
      d.back();
      const left = await d.page('location.href');
      results.push({case: `${theme}: Back then leaves Favorites`, report: {left},
        problems: String(left).startsWith(PAGE) ? [`still on ${left}`] : []});
      // Back to Favorites once the page Back reached has settled (an address sent while it still
      // loads is lost).
      sleep(3);
      for (let tries = 0; ; tries++) {
        await d.page(`location.assign(${JSON.stringify(PAGE)})`);
        try { await d.waitForUrl(PAGE); break; } catch (error) { if (tries === 2) throw error; }
      }

      // The page asks where the Island sits rather than trusting what a Start Page last saw.
      if (theme === 'light') {
        await d.page(`localStorage.setItem('blanc.android.island', 'bottom')`);
        // setPref force-stops the app, and a tab stopped as its page opens comes back as the page
        // before it (nearly every time when measured, and never after 6 s): let it be saved first.
        sleep(6);
        await d.setPref('<string name="blanc.island_position">top</string>', 'blanc.island_position');
        await d.waitForUrl(PAGE);
        let island = null;
        await d.waitFor(async () => (island = await d.page('document.documentElement.dataset.island')) === 'top', 'the Island at the top', 10).catch(() => {});
        screenshot('island-at-the-top');
        results.push({case: `${theme}: Favorites makes room for an Island at the top`, report: {island},
          problems: island === 'top' ? [] : [`data-island is ${island}`]});
        await d.setPref('<string name="blanc.island_position">bottom</string>', 'blanc.island_position');
        await d.waitForUrl(PAGE);
      }
    }
  } catch (error) {
    results.push({case: `${theme}: the run`, problems: [error.message]});
  } finally {
    adb('shell', 'cmd', 'uimode', 'night', 'no');
    setSwitches();
    stopFixtures();
  }
  fs.writeFileSync(path.join(evidence, 'favorites-touch.json'), JSON.stringify({results, checkedAt: new Date().toISOString()}, null, 2) + '\n');
  for (const r of results) console.log(`${r.problems.length ? 'FAIL' : 'pass'} ${r.case}${r.problems.length ? ': ' + r.problems.join('; ') : ''}`);
  if (!results.length || results.some(r => r.problems.length)) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => { console.error(`Favorites by touch: ${error.message}`); process.exitCode = 1; });
}
