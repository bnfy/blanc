import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright';
import poll from './support/poll.js';
import testHookCall from './support/test-hook-call.js';
import bookmarkImport from '../../src/main/bookmark-import.js';

// F63: the Favorites manager on the real Favorites page (a tab since
// November 18, 2026). Drag and drop is
// driven with DOM drag events (a real pointer is a hand check), every result
// is read back after a reload so it proves the saved order, not the page's
// own state. Replaces the flat list's folder-picker smoke (#448), whose picker
// the manager no longer shows. No live website or existing profile is used.
const { waitForValue } = poll;
const { callTestHook } = testHookCall;
const { parseNetscapeBookmarks } = bookmarkImport;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-favorites-manager-'));
const userData = path.join(root, 'profile');
const profile = `${userData}-Dev`;
fs.mkdirSync(profile);
// An empty home for browser discovery, so the dialog never reads this
// machine's own browsers.
const browserHome = path.join(root, 'browser-home');
fs.mkdirSync(browserHome);
const seed = [['A', 'Work'], ['B', 'Work'], ['C', 'Work'], ['D', 'Home'], ['E', null], ['P', 'Pets']];
const items = seed.map(([name, folder], i) => ({
  id: `favorite-${name}`,
  url: `https://example.invalid/${name.toLowerCase()}`,
  title: name,
  folder, favicon: null, addedAt: 1_700_000_000_000 + i * 1000, updatedAt: 1_700_000_000_000 + i * 1000,
}));
fs.writeFileSync(path.join(profile, 'bookmarks.json'), JSON.stringify({ items, tombstones: [] }));
fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({
  onboardingVersion: 1, adblockEnabled: false, usagePing: false, searchSuggestions: false,
}));
const { ELECTRON_RUN_AS_NODE: ignored, ...env } = process.env;
void ignored;
let app;
let passed = 0;
const step = (name) => { passed += 1; console.log(`  ok ${name}`); };
try {
  app = await _electron.launch({ chromiumSandbox: true, args: [path.resolve('.'), `--user-data-dir=${userData}`], env: { ...env, BLANC_TEST: '1', BLANC_TEST_BROWSER_HOME: browserHome } });
  // A click waits for the page to draw two frames; a stalled CI runner once drew none for 5 seconds.
  app.context().setDefaultTimeout(15_000);
  await app.firstWindow();
  await waitForValue(() => app.evaluate(() => !!globalThis.__blanc?.startupReady?.()), Boolean, 'startup', 30_000);
  const call = (method, ...args) => callTestHook(app, method, args);
  await call('openFavoritesSheet');
  const sheet = await waitForValue(
    () => Promise.resolve(app.context().pages().find((page) => page.url().startsWith('blanc://bookmarks/'))),
    Boolean, 'Favorites page',
  );
  await sheet.waitForSelector('#manager .fav-tree-row');
  const install = () => sheet.evaluate(() => {
    window.__rows = () => [...document.querySelectorAll('#manager .fav-row')];
    window.__titles = () => window.__rows().map((row) => row.querySelector('.title').textContent);
    window.__row = (title) => window.__rows().find((row) => row.querySelector('.title').textContent === title);
    window.__tree = (folder) => [...document.querySelectorAll('.fav-tree-row')].find((row) => row.dataset.path === (folder ?? ''));
    window.__drag = (from, to, yFraction) => {
      const dataTransfer = new DataTransfer();
      const box = to.getBoundingClientRect();
      const at = { bubbles: true, cancelable: true, dataTransfer, clientX: box.left + 20, clientY: box.top + box.height * yFraction };
      from.dispatchEvent(new DragEvent('dragstart', at));
      to.dispatchEvent(new DragEvent('dragover', at));
      to.dispatchEvent(new DragEvent('drop', at));
      from.dispatchEvent(new DragEvent('dragend', at));
    };
  });
  const settle = () => sheet.waitForTimeout(350);
  const reload = async () => { await sheet.reload(); await sheet.waitForSelector('#manager .fav-tree-row'); await install(); await settle(); };
  const open = async (folder) => { await sheet.evaluate((f) => window.__tree(f).click(), folder); await settle(); };
  const titles = () => sheet.evaluate(() => window.__titles());
  const folders = async () => Object.fromEntries((await call('bookmarkRecords')).map((r) => [r.title, r.folder]));
  await install();

  // The top level reads as it did before: folders A–Z, then favorites newest first.
  assert.deepEqual(await titles(), ['Home', 'Pets', 'Work', 'E']);
  step('the top level lists folders A–Z, then favorites');

  await open('Work');
  assert.deepEqual(await titles(), ['C', 'B', 'A']);
  assert.equal(await sheet.textContent('.fav-heading'), 'Work');
  step('the open folder is the heading');
  await sheet.evaluate(() => window.__drag(window.__row('A'), window.__row('C'), 0.1));
  await reload();
  await open('Work');
  assert.deepEqual(await titles(), ['A', 'C', 'B']);
  step('dragging a favorite above another saves the new order');

  await sheet.evaluate(() => window.__drag(window.__row('C'), window.__tree('Home'), 0.5));
  await settle();
  assert.equal((await folders()).C, 'Home');
  step('dragging a favorite onto a folder in the tree moves it there');

  await sheet.click('.fav-new-folder');
  await sheet.fill('.fav-name-input', 'Clients');
  await sheet.press('.fav-name-input', 'Enter');
  await settle();
  await sheet.evaluate(() => window.__drag(window.__row('B'), window.__row('Clients'), 0.5));
  await settle();
  assert.equal((await folders()).B, 'Work › Clients');
  step('a new folder takes a dragged favorite');

  await sheet.evaluate(() => window.__row('Clients').querySelector('.fav-more').click());
  const items = await sheet.$$eval('.fav-menu .fav-menu-item', (buttons) => buttons.map((b) => b.textContent));
  assert.deepEqual(items, ['Open', 'Rename', 'New folder inside', 'Move to…', 'Move up', 'Move down', 'Delete folder']);
  const inside = await sheet.evaluate(() => {
    const box = document.querySelector('.fav-menu').getBoundingClientRect();
    return box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight;
  });
  assert.ok(inside, 'the menu stays inside the window');
  await sheet.keyboard.press('Escape');
  await settle();
  assert.equal(await sheet.evaluate(() => document.querySelector('.fav-menu')), null);
  assert.ok(await sheet.evaluate(() => document.activeElement?.classList.contains('fav-more')), 'Escape returns focus to ⋮');
  step('a folder menu lists its actions, fits the window, and Escape closes it');

  // From ⋯ the arrow keys still move between rows, and the list is one Tab stop.
  const fromKey = await sheet.evaluate(() => document.activeElement.closest('.fav-row').dataset.key);
  await sheet.keyboard.press('ArrowDown');
  const after = await sheet.evaluate(() => ({
    key: document.activeElement.closest('.fav-row')?.dataset.key,
    onRow: document.activeElement.classList.contains('fav-row'),
    stops: [...document.querySelectorAll('#manager .fav-list :is(a, button, [tabindex])')].filter((n) => n.tabIndex >= 0).length,
  }));
  assert.notEqual(after.key, fromKey);
  assert.deepEqual({ onRow: after.onRow, stops: after.stops }, { onRow: true, stops: 1 });
  step('arrow keys work from a row’s ⋯, and the list is a single Tab stop');

  await sheet.evaluate(() => window.__row('Clients').querySelector('.fav-more').click());
  await sheet.click('.fav-menu .fav-menu-item >> text=Rename');
  await sheet.fill('.fav-name-input', 'Customers');
  await sheet.press('.fav-name-input', 'Enter');
  await settle();
  assert.equal((await folders()).B, 'Work › Customers');
  step('renaming a folder moves what it holds');

  await sheet.evaluate(() => window.__row('A').querySelector('.fav-more').click());
  await sheet.click('.fav-menu .fav-menu-item >> text=Move to…');
  const targets = await sheet.$$eval('.fav-menu .fav-menu-item', (buttons) => buttons.map((b) => `${b.textContent}${b.disabled ? ' (here)' : ''}`));
  assert.deepEqual(targets, ['Top level', 'Home', 'Pets', 'Work (here)', 'Customers']);
  await sheet.click('.fav-menu .fav-menu-item >> text=Home');
  await settle();
  assert.equal((await folders()).A, 'Home');
  step('Move to… lists every folder and moves the favorite');

  await open('Work');
  await sheet.evaluate(() => window.__row('Customers').querySelector('.fav-more').click());
  await sheet.click('.fav-menu .fav-menu-item >> text=Delete folder');
  await settle();
  assert.equal((await folders()).B, 'Work');
  step('deleting a folder moves its favorites up one level');

  await sheet.evaluate(() => window.__row('B').querySelector('.fav-more').click());
  await sheet.click('.fav-menu .fav-menu-item >> text=Remove');
  await reload();
  await open('Work');
  assert.equal(await sheet.textContent('#manager .fav-list .fav-empty'), 'This folder is empty.');
  step('a folder stays after its last favorite is removed');

  await sheet.fill('.fav-search', 'invalid/d');
  await settle();
  const found = await sheet.$$eval('#manager .fav-row', (rows) => rows.map((row) => [row.querySelector('.title').textContent, row.querySelector('.fav-path')?.textContent]));
  assert.deepEqual(found, [['D', 'Home']]);
  await sheet.fill('.fav-search', '');
  step('search finds a favorite in a folder and names the folder');

  // Escape in a rename cancels it and keeps the sheet open.
  await open(null);
  await sheet.evaluate(() => window.__row('Home').querySelector('.fav-more').click());
  await sheet.click('.fav-menu .fav-menu-item >> text=Rename');
  await sheet.fill('.fav-name-input', 'Never saved');
  await sheet.keyboard.press('Escape');
  await settle();
  assert.ok((await titles()).includes('Home'), 'the rename was cancelled');
  assert.equal(await sheet.evaluate(() => document.visibilityState), 'visible');
  assert.ok(await sheet.evaluate(() => location.href.startsWith('blanc://bookmarks/')), 'Escape left the page open');
  step('Escape cancels a rename without saving or leaving the page');

  // Remove works on a search result that lives in another folder.
  await sheet.fill('.fav-search', 'invalid/p');
  await settle();
  await sheet.evaluate(() => window.__row('P').querySelector('.fav-more').click());
  await sheet.click('.fav-menu .fav-menu-item >> text=Remove');
  await settle();
  assert.equal((await folders()).P, undefined);
  await sheet.fill('.fav-search', '');
  await settle();
  step('Remove on a search result removes that favorite');

  // Sibling folders reorder by dragging in the sidebar.
  await sheet.evaluate(() => window.__drag(window.__tree('Work'), window.__tree('Home'), 0.1));
  await settle();
  const sidebar = await sheet.$$eval('.fav-tree-row', (rows) => rows.map((r) => r.dataset.path).filter(Boolean));
  assert.deepEqual(sidebar.slice(0, 3), ['Work', 'Home', 'Pets']);
  step('a sidebar folder dragged above its sibling keeps that order');

  // A menu on a sidebar folder leaves its expanded state alone.
  const expandedBefore = await sheet.evaluate(() => window.__tree('Work').getAttribute('aria-expanded'));
  await sheet.evaluate(() => window.__tree('Work').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
  await sheet.keyboard.press('Escape');
  await settle();
  assert.equal(await sheet.evaluate(() => window.__tree('Work').getAttribute('aria-expanded')), expandedBefore);
  step('closing a sidebar folder’s menu keeps it expanded or collapsed as it was');

  // Move up keeps the keyboard where it was.
  await open('Home');
  const homeOrder = await titles();
  await sheet.evaluate(() => { const rows = window.__rows(); rows.at(-1).focus(); rows.at(-1).querySelector('.fav-more').click(); });
  await sheet.click('.fav-menu .fav-menu-item >> text=Move up');
  await settle();
  assert.deepEqual(await titles(), [...homeOrder.slice(0, -2), homeOrder.at(-1), homeOrder.at(-2)]);
  assert.equal(await sheet.evaluate(() => document.activeElement?.querySelector?.('.title')?.textContent), homeOrder.at(-1));
  step('Move up keeps focus on the row that moved');

  // The open folder follows when its folder is dragged into another.
  await open('Home');
  await sheet.evaluate(() => window.__drag(window.__tree('Home'), window.__tree('Pets'), 0.5));
  await settle();
  assert.deepEqual(await sheet.evaluate(() => ({
    heading: document.querySelector('.fav-heading').textContent,
    crumbs: [...document.querySelectorAll('.fav-crumb')].map((c) => c.textContent),
  })), { heading: 'Home', crumbs: ['All favorites', 'Pets'] });
  step('the open folder stays open when its folder moves');

  // At rest a row shows only its ×; Pin and ⋯ come with the pointer.
  await sheet.mouse.move(1, 1);
  await settle();
  // Every row shows its ⋮ at rest; nothing waits for a hover.
  const more = await sheet.evaluate(() => {
    const style = getComputedStyle(document.querySelector('#manager .fav-row[data-url] .fav-more'));
    return style.visibility === 'visible' && Number(style.opacity) === 1 && style.pointerEvents !== 'none';
  });
  assert.equal(more, true);
  assert.equal(await sheet.evaluate(() => document.querySelectorAll('#manager .fav-remove, #manager .fav-check, #manager .fav-row-pin').length), 0);
  step('every row shows its ⋮ at rest, with no hover-only controls');

  // A click selects; the header turns into the selection bar.
  await sheet.click('#manager .fav-row[data-url] .fav-main .url');
  await settle();
  const picked = await sheet.evaluate(() => ({
    selected: document.querySelectorAll('#manager .fav-row.selected').length,
    bar: !document.querySelector('.fav-selection').hidden,
    header: document.getElementById('favTop').classList.contains('selecting'),
  }));
  assert.deepEqual(picked, { selected: 1, bar: true, header: true });
  // Removing several asks first, with the keyboard on Cancel.
  await sheet.click('#manager .fav-row[data-url]:nth-child(2) .fav-main .url', { modifiers: ['ControlOrMeta'] });
  await settle();
  await sheet.evaluate(() => document.querySelector('#manager .fav-row.selected').focus());
  await sheet.keyboard.press('Delete');
  await settle();
  assert.ok(await sheet.evaluate(() => document.activeElement.classList.contains('fav-confirm-cancel')), 'Cancel has the keyboard');
  await sheet.keyboard.press('Escape');
  await settle();
  await sheet.click('.fav-selection-clear');
  await settle();
  assert.equal(await sheet.evaluate(() => document.getElementById('favTop').classList.contains('selecting')), false);
  step('a click selects and the header becomes the selection bar; removing several asks with Cancel focused');

  // Escape clears a selection; on a touch screen a tap adds a row to it.
  await sheet.click('#manager .fav-row[data-url] .fav-main .url');
  await settle();
  await sheet.evaluate(() => {
    const row = document.querySelectorAll('#manager .fav-row[data-url]')[1];
    row.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
    row.querySelector('.fav-main .url').click();
  });
  await settle();
  assert.equal(await sheet.evaluate(() => document.querySelectorAll('#manager .fav-row.selected').length), 2);
  await sheet.keyboard.press('Escape');
  await settle();
  assert.deepEqual(await sheet.evaluate(() => ({
    selected: document.querySelectorAll('#manager .fav-row.selected').length,
    search: getComputedStyle(document.querySelector('.fav-search-box')).display,
  })), { selected: 0, search: 'flex' });
  step('Escape clears a selection and brings the search back; a tap adds a row on a touch screen');

  // Edit… opens a dialog: a new name and address, saved with Enter.
  const editing = await sheet.evaluate(() => window.__row('E') ? 'E' : document.querySelector('#manager .fav-row[data-url] .title').textContent);
  await sheet.evaluate((title) => window.__row(title).querySelector('.fav-more').click(), editing);
  await sheet.click('.fav-menu .fav-menu-item >> text=Edit…');
  await sheet.waitForSelector('.fav-edit-dialog[open]');
  await sheet.fill('.fav-edit-dialog [data-field="title"]', 'Edited name');
  await sheet.fill('.fav-edit-dialog [data-field="url"]', 'example.invalid/edited');
  await sheet.press('.fav-edit-dialog [data-field="url"]', 'Enter');
  await settle();
  const edited = (await call('bookmarkRecords')).find((r) => r.title === 'Edited name');
  assert.equal(edited?.url, 'https://example.invalid/edited');
  assert.equal(await sheet.evaluate(() => !!document.querySelector('.fav-edit-dialog[open]')), false);
  step('Edit… changes a favorite\'s name and address');

  // Remove in the ⋮ menu removes at once.
  const before = (await call('bookmarkRecords')).length;
  await sheet.evaluate(() => document.querySelector('#manager .fav-row[data-url] .fav-more').click());
  await sheet.click('.fav-menu .fav-menu-item >> text=Remove');
  await settle();
  assert.equal((await call('bookmarkRecords')).length, before - 1);
  step('Remove in the menu removes the favorite');

  // Export Favorites… saves every favorite where the person chose. Only the
  // system's save dialog is replaced; the file is real, and Blanc reads it back.
  const exported = path.join(root, 'exported.html');
  const answerSaveDialog = (answer) => app.evaluate(({ dialog }, result) => {
    dialog.showSaveDialog = async (...args) => { globalThis.__saveDialog = args.at(-1); return result; };
  }, answer);
  const exportStatus = () => sheet.evaluate(() => document.getElementById('importStatus').textContent);
  await answerSaveDialog({ canceled: true, filePath: '' });
  await sheet.click('#exportBtn');
  await waitForValue(() => app.evaluate(() => globalThis.__saveDialog?.defaultPath ?? ''), (name) => /Blanc-Favorites-\d{4}-\d\d-\d\d\.html$/.test(name), 'the save dialog');
  await settle();
  assert.equal(await exportStatus(), '', 'a cancelled export says nothing');
  assert.equal(fs.existsSync(exported), false);
  await answerSaveDialog({ canceled: false, filePath: exported });
  await sheet.click('#exportBtn');
  const saved = await call('bookmarkRecords');
  await waitForValue(exportStatus, (text) => text === `Exported ${saved.length} favorite${saved.length === 1 ? '' : 's'}.`, 'the export result');
  const byTitle = (list) => list.map(({ title, folder }) => [title, folder ?? null]).sort((x, y) => (x[0] < y[0] ? -1 : 1));
  assert.deepEqual(byTitle(parseNetscapeBookmarks(fs.readFileSync(exported, 'utf8'))), byTitle(saved));
  assert.deepEqual(fs.readdirSync(root).filter((name) => name.endsWith('.tmp')), []);
  await answerSaveDialog({ canceled: false, filePath: path.join(root, 'missing', 'exported.html') });
  await sheet.click('#exportBtn');
  await waitForValue(exportStatus, (text) => text === 'Couldn’t save that file.', 'the failed export');
  step('Export Favorites… saves a file Blanc reads back whole, and says when it could not');

  // "Bring my stuff to Blanc" is one dialog. Nothing is read before it opens;
  // opening it looks, and a bookmarks file is always offered.
  assert.equal(await sheet.evaluate(() => document.querySelectorAll('#browserSource option').length), 0);
  await sheet.click('#importMenuBtn');
  const dialog = await waitForValue(() => sheet.evaluate(() => ({
    open: document.getElementById('importDialog').open,
    options: [...document.querySelectorAll('#browserSource option')].map((o) => o.textContent),
    chosen: document.getElementById('browserSource').value,
    what: [...document.querySelectorAll('.import-check')].map((l) => `${l.textContent}:${l.querySelector('input').checked}`),
    go: !document.getElementById('browserImportBtn').disabled,
  })), (value) => value.options.at(-1) === 'Bookmarks file (HTML)…', 'the import dialog to finish looking');
  assert.deepEqual({ ...dialog, options: dialog.options.at(-1) }, {
    open: true, options: 'Bookmarks file (HTML)…', chosen: 'file', what: ['Favorites:true', 'Open tabs:false'], go: true,
  });
  // A click on the card's own padding is not a click outside it.
  const card = await sheet.evaluate(() => { const box = document.getElementById('importDialog').getBoundingClientRect(); return { x: box.left + 6, y: box.top + 6 }; });
  await sheet.mouse.click(card.x, card.y);
  await settle();
  assert.equal(await sheet.evaluate(() => document.getElementById('importDialog').open), true, 'a click on the padding keeps it open');
  await sheet.click('#importWhatFavorites');
  assert.equal(await sheet.evaluate(() => document.getElementById('browserImportBtn').disabled), true, 'Import needs something to bring');
  await sheet.keyboard.press('Escape');
  await settle();
  assert.equal(await sheet.evaluate(() => document.getElementById('importDialog').open), false);
  assert.ok(await sheet.evaluate(() => location.href.startsWith('blanc://bookmarks/')), 'Escape closed only the dialog');
  step('"Bring my stuff to Blanc" opens one dialog that looks on open and closes on Escape');

  await sheet.setViewportSize({ width: 640, height: 720 });
  await settle();
  const narrow = await sheet.evaluate(() => ({
    search: getComputedStyle(document.querySelector('.fav-search')).display,
    tree: getComputedStyle(document.querySelector('.fav-tree-list')).display,
    select: getComputedStyle(document.querySelector('.fav-folder-select')).display,
    sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  }));
  assert.deepEqual(narrow, { search: 'block', tree: 'none', select: 'block', sideways: false });
  step('a narrow window keeps search and swaps the tree for a folder menu, without sideways scrolling');

  console.log(`favorites-manager: ok (${passed} checks)`);
} finally {
  await app?.close().catch(() => {});
  fs.rmSync(root, { recursive: true, force: true });
}
