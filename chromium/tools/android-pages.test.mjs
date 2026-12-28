// Blanc for Android serves shipping's page files unchanged (A1 Task 6):
// tools/android-pages.mjs copies exactly the files listed in
// blanc/android/pages.json from its pinned shipping commit, and the desktop
// fork's Start Page from this tree (A5b), and --check fails on any difference
// or any file that isn't listed. Android-owned local pages have their own list.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {PAGES, PAGES_DIR, START_DIR, pinned} from './android-pages.mjs';

test('the five pages and the iPhone phone layout are listed, and no Mahjong', () => {
  const {files, start, local} = pinned();
  for (const page of ['history.html', 'shortcuts.html', 'error.html', 'ios-pages.css'])
    assert.ok(files.includes(page), page);
  // Favorites is Android's own page since its folder manager (December 2026).
  for (const page of ['bookmarks.html', 'bookmarks.js']) {
    assert.ok(!files.includes(page), `${page} is no longer shipping's copy`);
    assert.ok(local.includes(page), `${page} is Android's own`);
  }
  for (const file of ['favorites-model.js', 'favorites-strings.js', 'favorites-icons.js', 'favorites.css']) assert.ok(local.includes(file), file);
  // Blanc doesn't offer Mahjong on phones yet (owner, November 14 and 24, 2026): none of it ships.
  assert.deepEqual(files.filter(f => f.startsWith('mahjong')), []);
  // The Start Page is the fork's, not shipping's.
  assert.equal(start.from, 'blanc/island/pages');
  for (const file of ['newtab.html', 'newtab.js', 'newtab-adapter.js', 'newtab-prototype.css', 'pages.css', 'strings.js'])
    assert.ok(start.files.includes(file), file);
  for (const file of ['newtab.html', 'newtab.js', 'ios-start-page.css', 'ios-start-page.js', 'ios-start-rules.js'])
    assert.ok(!files.includes(file), `shipping's ${file} is gone`);
  for (const locale of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) assert.ok(files.includes(`strings.${locale}.js`), locale);
  assert.deepEqual(PAGES, ['newtab', 'bookmarks', 'history', 'shortcuts', 'error']);
});

test('the pin is the current public release, v1.47.1', () => {
  assert.equal(pinned().commit, 'cfd3daa03ad50e6d0d77c402599d94e771d937be');
});

test('the pinned lists are flat and sorted, and local paths are sorted', () => {
  const {files, start, local} = pinned();
  for (const list of [files, start.files]) {
    assert.deepEqual([...list].sort(), list);
    for (const f of list) assert.match(f, /^[\w.-]+$/, f);
  }
  assert.deepEqual([...local].sort(), local);
  for (const file of local) assert.match(file, /^[\w.-]+(?:\/[\w.-]+)?$/, file);
});

test('nothing outside the lists sits in the folders', () => {
  const {files, start, local} = pinned();
  assert.deepEqual(fs.readdirSync(PAGES_DIR).sort(), [...new Set([...files, ...local.map(f => f.split('/')[0]), ...start.alongside.map(a => a.file), 'start'])].sort());
  assert.deepEqual(fs.readdirSync(path.join(PAGES_DIR, 'notices')).sort(), local.filter(f => f.startsWith('notices/')).map(f => f.slice(8)).sort());
  const artwork = local.filter(f => f.startsWith('start/')).map(f => f.slice(6));
  assert.deepEqual(artwork, ['start-page-kickturn-night.png', 'start-page-kickturn.png']);
  assert.deepEqual(fs.readdirSync(START_DIR).sort(), [...start.files, ...artwork].sort());
});

// Every file the fork's Start Page names (scripts, stylesheets, images, fonts), in its own folder,
// is served from start/; a file it names that this list leaves out would fail to load.
test('the Start Page list holds every file the fork\'s page names', () => {
  const {start} = pinned();
  const from = path.join(path.dirname(PAGES_DIR), '../..', start.from);
  const named = new Set();
  for (const file of start.files.filter(f => /\.(html|js|css)$/.test(f)))
    for (const [ref] of fs.readFileSync(path.join(START_DIR, file), 'utf8').matchAll(/[\w.-]+\.(png|woff2|webp|svg|jpg|js|css)\b/g))
      if (fs.existsSync(path.join(from, ref))) named.add(ref);
  // Named in comments or by desktop code paths Android never takes
  // (pages.css's Favorites manager rules name the desktop page's scripts).
  for (const unused of ['mahjong.css', 'pages-neutral.css', 'sheet.js', 'favorites-manager.js', 'bookmarks.js']) named.delete(unused);
  // Phones ship their own Kickturn PNGs and omit desktop thumbnails, Extras and the Blancmail promo.
  for (const file of ['start-page-kickturn-thumb.webp', 'start-page-kickturn-night-thumb.webp',
    'start-page-kickturn-carve-thumb.webp', 'start-page-kickturn-carve-night-thumb.webp', 'extras-brush.svg',
    'mahjong-exact-porcelain-dragonRed.png', 'icon-blanc-2-cream.png', 'icon-blanc-2.png', 'icon-ink.png',
    'blancmail-ping-dark.png', 'blancmail-ping-light.png']) named.delete(file);
  assert.deepEqual([...named].filter(f => !start.files.includes(f)), []);
});

test('every file is the pinned shipping bytes', () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./android-pages.mjs', import.meta.url)), '--check'], {encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr);
});

// A labelled div or span needs a role, or screen readers read its label
// inconsistently and Chromium's debug builds stop on it in WebUI (#1748, the
// desktop rule in test/unit/aria-label-roles.test.js). Android's own pages are
// checked here, in their markup and in the elements their scripts build.
test('labelled divs and spans in Android-owned pages carry a role', () => {
  const {local} = pinned();
  const problems = [];
  for (const file of local.filter(f => /\.(html|js)$/.test(f) && !f.startsWith('notices/'))) {
    const text = fs.readFileSync(path.join(PAGES_DIR, file), 'utf8');
    if (file.endsWith('.html')) {
      for (const [tag] of text.matchAll(/<(?:div|span)\b[^>]*>/g)) {
        if (/\saria-label(?:ledby)?=|data-i18n-aria-label=/.test(tag) && !/\srole=/.test(tag)) problems.push(`${file}: ${tag}`);
      }
    } else {
      // A script's element: createElement('div'|'span') whose variable later gets an aria-label and no role.
      for (const [, name, tag] of text.matchAll(/const (\w+) = document\.createElement\('(div|span)'\)/g)) {
        const labelled = new RegExp(`\\b${name}\\.setAttribute\\('aria-label'`).test(text);
        const roled = new RegExp(`\\b${name}\\.setAttribute\\('role'`).test(text);
        if (labelled && !roled) problems.push(`${file}: ${name} (${tag})`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('phone pages share the Start Page Allo file and accept both clock choices', () => {
  const {files, start, local} = pinned();
  assert.ok(local.includes('pages.css'));
  assert.match(fs.readFileSync(path.join(PAGES_DIR, 'pages.css'), 'utf8'), /@import "start\/typography\.css";/);
  assert.deepEqual([...files, ...start.files].filter(f => f.endsWith('.woff2')).sort(), [
    'allo-variable-latin.woff2', 'jetbrains-mono-latin.woff2', 'jetbrains-mono-latin.woff2', 'roboto-flex-clock.woff2',
  ]);
  const source = fs.readFileSync(path.join(PAGES_DIR, '../browser/blanc_pages_ui.cc'), 'utf8');
  assert.match(source, /pick\("newtabClockFont", \{"allo", "flex"\}\)/);
  assert.doesNotMatch(source, /\.Set\("newtabClockFont", "flex"\)/);
});
