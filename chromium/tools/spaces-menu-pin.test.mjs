// Spaces across profiles (#1642): check the menu's translation pin and
// the fork's handling of a Space in another profile.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const menu = JSON.parse(read('blanc/spaces-menu.json'));
const LANGUAGES = ['en', 'de', 'es', 'fr', 'it', 'pt-BR'];

test('the Spaces pin identifies the menu scripts and their translations', () => {
  // #1763's merge (#1734): the menu's move mode for a mini window.
  assert.equal(menu.commit, '870c400deee96f1a25c2ba8bc0edb5227ae9c583');
  assert.deepEqual(menu.files, ['workspace-ui.js', 'overlay.js']);
  assert.deepEqual(menu.messages, ['ws.row.titleProfile', 'ws.row.titleProfileShown', 'ws.row.openInProfile',
    'ws.profile.unreadable', 'ws.editor.profile', 'ws.editor.profileDisabled', 'ws.editor.helpOtherProfile',
    'ws.switcher.profileLabel', 'ws.error.profileUnavailable',
    'mini.moveToSpace.label', 'mini.moveToSpace.title', 'mini.moveToSpace.menu', 'ws.moveMode.header', 'ws.error.miniUnmovable']);
  execFileSync('git', ['merge-base', '--is-ancestor', menu.commit, 'HEAD'], {cwd: root});
});

test('strings: every message the menu files name resolves in all six languages', () => {
  const keys = new Set();
  for (const file of menu.files)
    for (const match of read(`blanc/island/${file}`).matchAll(/\bt\('([A-Za-z0-9_.]+)'\s*[,)]/g)) keys.add(match[1]);
  // #1734's button beside Open in Blanc names its two in index.html.
  for (const match of read('blanc/island/index.html').matchAll(/data-i18n-(?:tooltip|aria-label)="(mini\.moveToSpace\.[a-z]+)"/g)) keys.add(match[1]);
  for (const key of menu.messages) assert.ok(keys.has(key), `${key} is used by the menu`);
  const source = read('blanc/island/strings.js');
  for (const language of LANGUAGES) {
    const context = {navigator: {languages: [language], language}, __blancUiLanguage: language, Intl};
    context.self = context;
    vm.runInNewContext(source, context);
    const {messages} = context.blancStrings;
    assert.deepEqual([...keys].filter(key => typeof messages[key] !== 'string'), [], language);
  }
});

test('styles: #1642\'s rules are in the Island stylesheet', () => {
  const css = read('blanc/island/styles.css');
  for (const rule of ['.ws-profile-heading', '.ws-select', '.ws-row:not(.ws-row-elsewhere):hover .ws-row-count'])
    assert.ok(css.includes(rule), rule);
  assert.ok(!css.includes('.ws-row:hover .ws-row-count'), 'the old count selector is replaced');
});

// The body of a named function in host.js, by brace matching.
const host = read('blanc/island/host.js');
function body(name) {
  const start = host.search(new RegExp(`(?:async )?function ${name}\\(`));
  assert.ok(start >= 0, `${name} is in host.js`);
  let depth = 0;
  for (let i = host.indexOf('{', host.indexOf(')', start)); i < host.length; i++) {
    if (host[i] === '{') depth++;
    else if (host[i] === '}' && --depth === 0) return host.slice(start, i + 1);
  }
  throw Error(`${name} has no end`);
}

test('host routing: another profile goes to the browser before any switch guard', () => {
  for (const name of ['openSpace', 'createBlankSpace']) {
    const text = body(name);
    const target = text.indexOf('otherProfileTarget(');
    assert.ok(target >= 0, `${name} asks otherProfileTarget`);
    // createBlankSpace reaches the guard through createSpaceHere.
    const guard = [text.indexOf('switchGuard('), text.indexOf('createSpaceHere(')].filter(at => at >= 0);
    assert.ok(guard.length, `${name} reaches switchGuard`);
    assert.ok(target < Math.min(...guard), `${name} routes before switchGuard`);
  }
  // inOtherProfile is request() under a 30-second give-up.
  assert.match(body('inOtherProfile'), /request\(method, args\)/);
  assert.match(body('inOtherProfile'), /30000/);
  assert.match(body('openSpace'), /inOtherProfile\('spaceOpenInProfile', \[target, id\]\)/);
  assert.match(body('createBlankSpace'), /inOtherProfile\('spaceCreateInProfile', \[target, name, color, symbol\]\)/);
  assert.ok(!body('saveSpaceAs').includes('profileId'), 'Save as never reads profileId');
  // The window that came forward stays in front: the menu's own close never
  // hands focus back to this window's page.
  assert.match(body('close'), /focusLeftWindow/);
  assert.match(body('showSurface'), /focusLeftWindow = false/);
  assert.match(body('settleElsewhere'), /focusLeftWindow = true/);
  // Another profile's row has no right-click menu, Chromium's included.
  assert.match(host, /closest\?\.\('\.ws-row-elsewhere'\)\) \{ event\.preventDefault\(\); return; \}/);
  assert.match(body('refreshNow'), /lastWindowActive === false && snapshot\.windowActive === true\) focusLeftWindow = false/);
  // Same-profile Show window settles only when native brought one forward.
  assert.match(body('openSpace'), /const focused = await request\('spaceFocus', \[id\]\)/);
  assert.match(body('openSpace'), /if \(focused === true\) \{\s*const shown = [^;]+;\s*await settleElsewhere\(shown\);\s*return spaceResult\(shown\);\s*\}/);
  // When none came forward, the list is read again and the usual open goes on.
  const afterFocus = body('openSpace').split("request('spaceFocus', [id])")[1];
  assert.match(afterFocus, /list = await spaceList\(\);[\s\S]*switchGuard\(id, options\)/);
  // ...unless another window still holds it after the re-read.
  assert.match(afterFocus, /list = await spaceList\(\);[\s\S]*if \(list\.elsewhere\.has\(id\)\) return \{ ok: false, error: 'activation-failed' \};[\s\S]*switchGuard\(id, options\)/);
  // A create in another profile is answered by its window.
  assert.match(body('openPendingSpace'), /kind === 'create'/);
  assert.match(body('openPendingSpace'), /createSpaceHere\(/);
  assert.match(body('createBlankSpace'), /createSpaceHere\(/);
  assert.match(body('createSpaceHere'), /switchGuard\(/);
  assert.ok(!body('openPendingSpace').includes('switchGuard'), 'the window made for a Space never asks the guard');
});

test('host projection lists other profiles from one native call', () => {
  const text = host.slice(host.indexOf('const spaceProjection'), host.indexOf('const spacesPayload'));
  assert.match(text, /otherProfiles/);
  assert.match(text, /profileName/);
  assert.match(host, /request\('spaceOtherProfiles'\)/);
});
