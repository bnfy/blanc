// The fork's keyboard shortcuts against shipping's (replacement spec §5.3):
// the generated contract, key table and sheet rows are current, every
// shipping shortcut has a decision, and the native matcher (compiled with the
// system compiler) answers the keys the table holds and no others.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ANSWER, build, outputs} from './shortcuts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the generated shortcut files match shipping', () => {
  for (const [file, text] of Object.entries(outputs()))
    assert.equal(fs.readFileSync(file, 'utf8'), text, `${path.relative(root, file)} is stale: run node chromium/tools/shortcuts.mjs`);
});

test('every shipping shortcut is answered in the fork or excluded by a recorded decision', () => {
  const shortcuts = build();
  assert.ok(shortcuts.length > 100);
  assert.deepEqual([...new Set(shortcuts.filter(s => s.answer === 'excluded').map(s => s.id))], ['fill-onepassword']);
  for (const s of shortcuts) assert.ok(['chromium', 'blanc', 'excluded'].includes(s.answer), `${s.id} on ${s.platform}`);
  for (const id of Object.keys(ANSWER)) assert.ok(shortcuts.some(s => s.id === id), `ANSWER names ${id}, which shipping no longer has`);
});

test('the keys the audit found missing are Blanc\'s, on the keys shipping uses (November 23, 2026)', () => {
  const key = (id, platform) => build().filter(s => s.id === id && s.platform === platform && s.answer === 'blanc')
    .map(s => [...s.mods, s.key].join('+'));
  assert.deepEqual(key('toggle-island-autohide', 'mac'), ['meta+shift+b']);
  assert.deepEqual(key('toggle-island-autohide', 'win'), ['ctrl+alt+b']);
  assert.deepEqual(key('copy-link', 'linux'), ['ctrl+shift+c']);
  assert.deepEqual(key('toggle-vertical-tabs', 'win'), ['ctrl+alt+v']);
  assert.deepEqual(key('copy-clean-link', 'mac'), ['meta+alt+shift+c']);
  assert.deepEqual(key('copy-clean-link', 'win'), []);
  assert.deepEqual(key('switch-last-active-tab', 'mac'), ['meta+alt+z']);
  assert.deepEqual(key('next-group', 'linux'), ['ctrl+alt+down']);
  assert.deepEqual(key('show-shortcuts', 'mac'), ['meta+/']);
  assert.deepEqual(key('settings', 'win'), ['ctrl+,']);
  assert.deepEqual(key('settings', 'mac'), []);
  assert.deepEqual(key('downloads', 'linux'), ['ctrl+shift+j']);
  // Favorites keeps ⌥⌘B through Chromium's command; Blanc never takes it.
  assert.deepEqual(key('favorites-show', 'mac'), []);
});

test('the native matcher answers exactly the table', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-shortcuts-'));
  try {
    const harness = path.join(dir, 'main.cc');
    fs.writeFileSync(harness, `#include <iostream>
#include <string>
#include "blanc/browser/ui/blanc_shortcuts_match.h"
using namespace blanc::shortcuts;
int main() {
  int platform; unsigned mods; std::string key;
  while (std::cin >> platform >> mods >> key) {
    const char* id = Match(static_cast<Platform>(platform), mods, key);
    std::cout << (id ? id : "-") << '\\n';
  }
  const Shortcut* s = Find(Platform::kWindows, "downloads");
  std::cout << (s ? s->key : "-") << ' ' << (s ? s->modifiers : 0) << '\\n';
}
`);
    const exe = path.join(dir, 'match');
    execFileSync('c++', ['-std=c++20', '-Wall', '-Werror', '-I', root, harness, '-o', exe]);
    const MAC = 0, WIN = 1, LINUX = 2, META = 1, CTRL = 2, ALT = 4, SHIFT = 8;
    const cases = [
      [MAC, META | SHIFT, 'c', 'copy-link'],
      [MAC, META | ALT | SHIFT, 'c', 'copy-clean-link'],
      [MAC, META | SHIFT, 'b', 'toggle-island-autohide'],
      [MAC, META | ALT, 'left', 'previous-tab-in-group'],
      [MAC, META, '/', 'show-shortcuts'],
      [WIN, CTRL | ALT, 'v', 'toggle-vertical-tabs'],
      [LINUX, CTRL | ALT, 'up', 'previous-group'],
      [LINUX, CTRL, ',', 'settings'],
      // Chromium's keys stay Chromium's.
      [MAC, META, 't', '-'],
      [MAC, META | ALT, 'b', '-'],
      [WIN, CTRL, 'j', '-'],
      // Exact modifiers only: an extra Shift is another key.
      [WIN, CTRL | ALT | SHIFT, 'v', '-'],
      [MAC, CTRL | SHIFT, 'c', '-'],
      // Mac-only shortcuts stay off Windows and Linux (Ctrl+Alt is AltGr there).
      [WIN, CTRL | ALT, 'z', '-'],
      [LINUX, CTRL | ALT | SHIFT, 'c', '-'],
    ];
    const out = execFileSync(exe, {input: cases.map(([p, m, k]) => `${p} ${m} ${k}`).join('\n') + '\n', encoding: 'utf8'})
      .trim().split('\n');
    assert.deepEqual(out.slice(0, -1), cases.map(c => c[3]));
    assert.equal(out.at(-1), `j ${CTRL | SHIFT}`);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('the fork builds the key layer on each desktop platform and installs it with the Island', () => {
  const gni = fs.readFileSync(path.join(root, 'blanc/ui.gni'), 'utf8');
  for (const file of ['blanc_shortcuts.h', 'blanc_shortcuts_mac.mm', 'blanc_shortcuts_aura.cc', 'blanc_shortcuts_match.h', 'blanc_shortcuts_table.h'])
    assert.ok(gni.includes(`//blanc/browser/ui/${file}`), file);
  const ui = fs.readFileSync(path.join(root, 'blanc/browser/ui/blanc_prototype_ui.cc'), 'utf8');
  assert.match(ui, /blanc::WatchShortcutKeys\(base::BindRepeating\(&RunBlancShortcut\)\)/);
  const host = fs.readFileSync(path.join(root, 'blanc/island/host.js'), 'utf8');
  assert.match(host, /const SHEET_PAGES = \[[^\]]*'shortcuts'/);
  assert.match(fs.readFileSync(path.join(root, 'blanc/island/host.html'), 'utf8'), /<script src="shortcuts-table\.js" defer><\/script>/);
});
