// The Island uses Chromium's unbranded app menu on Windows and Linux.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {catalogs} from './menu-strings.mjs';
import * as shortcuts from './shortcuts.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const ui = read('blanc/browser/ui/blanc_prototype_ui.cc');
const aura = read('blanc/browser/ui/blanc_shortcuts_aura.cc');
const contract = JSON.parse(read('blanc/shortcuts.json')).shortcuts;
const {BlancShortcuts: sheet} = vm.runInNewContext(read('blanc/island/shortcuts-table.js') + '\nwindow', {window: {}});
const common = ['new-window', 'new-tab', 'new-private-tab', 'close-tab', 'reopen-tab',
  'address', 'find', 'copy-link', 'toggle-vertical-tabs', 'toggle-glance',
  'next-tab', 'previous-tab', 'next-tab-in-group', 'previous-tab-in-group',
  'next-group', 'previous-group', 'tab-1'];

function body(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, signature);
  return source.slice(start, source.indexOf('\n}', start));
}

test('Windows and Linux list the sheet’s primary keys and localized modifier names in all six catalogs', () => {
  const header = read('blanc/common/menu_strings.h');
  for (const platform of ['win', 'linux']) {
    const rows = common.map(id => sheet[platform].find(row => row.id === id));
    const keys = ['key.ctrl', 'key.alt', 'key.shift', 'menu.keyboardShortcuts', 'menu.showAllShortcuts',
      ...rows.map(row => row.id === 'find' ? 'menu.findInPage' : row.label)];
    const locales = catalogs(keys.map(key => [null, key]));
    assert.deepEqual(locales.map(l => l.code), ['en', 'de', 'es', 'fr', 'it', 'pt-BR']);
    for (const {code, values: [ctrl, alt, shift, title, show, ...names]} of locales) {
      const words = {ctrl, alt, shift};
      const expected = rows.map(({keys: [{mods, key}]}, i) =>
        names[i] + ' — ' + [...mods.map(m => words[m]), key].join('+'));
      const start = header.indexOf('kLabels_' + code.replace('-', '_') + ' = {');
      assert.notEqual(start, -1, code);
      const block = header.slice(start, header.indexOf('};', start));
      const strings = [...block.matchAll(/u("(?:[^"\\]|\\.)*")/g)].map(m => JSON.parse(m[1]));
      assert.ok(strings.includes(title) && strings.includes(show), code);
      assert.deepEqual(strings.filter(s => s.includes(' — ') && s.includes('+')), expected, platform + ' ' + code);
    }
  }
});

test('the reference list follows platform-specific key changes, exclusions and aliases', () => {
  const changed = structuredClone(contract);
  const win = id => changed.find(s => s.platform === 'win' && s.id === id);
  Object.assign(win('new-window'), {mods: ['ctrl', 'shift'], key: 'k', display: 'K'});
  win('copy-link').answer = 'excluded';
  changed.push({...win('new-window'), kind: 'aliases', key: 'q', display: 'Q'});
  const windows = shortcuts.shortcutMenuRows('win', changed);
  const linux = shortcuts.shortcutMenuRows('linux', changed);
  assert.equal(windows.length, 16);
  assert.deepEqual(windows[0], {label: 'menu.newWindow', mods: ['ctrl', 'shift'], key: 'K'});
  assert.ok(!windows.some(row => row.label === 'tabMenu.copyLink'));
  assert.equal(linux.length, 17);
  assert.deepEqual(linux[0], {label: 'menu.newWindow', mods: ['ctrl'], key: 'N'});
  assert.deepEqual(linux.at(-1), {label: 'menu.tabOrGroupRange', mods: ['ctrl'], key: '1–9'});
});

function patchedMenu() {
  const patch = 'patches/0146-blanc-shortcuts-menu.patch';
  assert.ok(JSON.parse(read('lanes/desktop.json')).patches.includes(patch), patch);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-help-'));
  const file = 'chrome/browser/ui/toolbar/app_menu_model';
  try {
    fs.mkdirSync(path.dirname(path.join(dir, file)), {recursive: true});
    fs.copyFileSync(path.join(root, 'upstream', file + '.cc'), path.join(dir, file + '.cc'));
    execFileSync('git', ['apply', path.join(root, patch)], {cwd: dir});
    return fs.readFileSync(path.join(dir, file + '.cc'), 'utf8');
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

// As in check-hook-gates.py, exercise the actual platform boundaries without
// requiring a Chromium checkout. GOOGLE_CHROME_BRANDING is off for Blanc.
function preprocess(source, platform) {
  const input = '#define BUILDFLAG(flag) flag\n#define IS_' + platform + ' 1\n' +
    source.replace(/^#include .*$/gm, '');
  return execFileSync('c++', ['-E', '-P', '-x', 'c++', '-'], {input, encoding: 'utf8'});
}

test('Windows and Linux Island menus carry Keyboard Shortcuts directly above About, and nothing else moves', () => {
  const cc = patchedMenu();
  for (const platform of ['WIN', 'LINUX']) {
    const model = preprocess(cc, platform);
    const app = body(model, 'void AppMenuModel::Build()');
    assert.match(app, /if \(blanc_prototype::IsIslandWindow\(browser_\)\) \{\s*sub_menus_\.push_back\(blanc_prototype::CreateShortcutsMenu\(browser_\)\);\s*AddSubMenu\(blanc_prototype::kShortcutsMenuCommand,[\s\S]*keyboard_shortcuts\),\s*sub_menus_\.back\(\)\.get\(\)\);\s*\}\s*AddItemWithStringIdAndVectorIcon\(this, IDC_ABOUT/);
    // Chromium's Help submenu (and its Google help-center link) stays off.
    assert.doesNotMatch(app, /HelpMenuModel|IDS_HELP_MENU/);
    assert.equal(body(model, 'void HelpMenuModel::Build('), body(preprocess(read('upstream/chrome/browser/ui/toolbar/app_menu_model.cc'), platform), 'void HelpMenuModel::Build('));
    assert.match(body(model, 'bool AppMenuModel::IsCommandIdEnabled('), /kShortcutsMenuCommand\)\s*return true;/);
  }
});

test('the Mac app menu still preprocesses to the original Chromium source', () => {
  const original = read('upstream/chrome/browser/ui/toolbar/app_menu_model.cc');
  assert.equal(preprocess(patchedMenu(), 'MAC'), preprocess(original, 'MAC'));
});

test('only Show All dispatches, through the menu window’s existing shortcut handler', () => {
  const menu = body(ui, 'class ShortcutsMenu final');
  assert.match(menu, /SimpleMenuModel\(this\)/);
  assert.match(menu, /kShowAll = kShortcutsMenuCommand \+ 1;/);
  assert.match(menu, /int command = kShowAll \+ 1;/);
  assert.match(menu, /static_assert\(kShowAll \+ [^;]+ < IDC_FIRST_UNBOUNDED_MENU\);/);
  assert.match(menu, /browser_\(browser->GetWeakPtr\(\)\)/);
  assert.match(menu, /ForLocale\(g_browser_process->GetApplicationLocale\(\)\)/);
  assert.match(menu, /for \([^)]*labels\.aura_shortcut_rows\)\s*AddItem\(command\+\+, ui::EscapeMenuLabelAmpersands\(std::u16string\(row\)\)\);/);
  assert.match(menu, /AddSeparator\(ui::NORMAL_SEPARATOR\);\s*AddItem\(kShowAll, std::u16string\(labels\.show_all_shortcuts\)\)/);
  assert.doesNotMatch(menu, /IsCommandIdEnabled|SetEnabledAt|chrome::ExecuteCommand|DockFrontWindow|PostShortcutKeyForTesting/);
  assert.match(menu, /command != kShowAll \|\| !browser_ \|\| browser_->IsDeleteScheduled\(\)/);
  assert.match(menu, /window = browser_->GetWindow\(\);[\s\S]*native = window->GetNativeWindow\(\)\)\s*RunBlancShortcut\(native, "show-shortcuts", [^;]*false\);/);
  assert.equal(menu.match(/RunBlancShortcut\(/g)?.length, 1);
  assert.match(body(ui, 'bool RunBlancShortcut('), /id == "show-shortcuts" \? u"window\.BlancPrototypeHost\?\.openSheet\('shortcuts'\)"/);
});

test('Show All alone advertises the live Aura accelerator without installing another key handler', () => {
  for (const platform of ['win', 'linux']) {
    const show = contract.find(s => s.platform === platform && s.id === 'show-shortcuts' && s.kind === 'primary');
    assert.deepEqual([show.answer, ...show.mods, show.key], ['blanc', 'ctrl', '/']);
  }
  const menu = body(ui, 'class ShortcutsMenu final');
  assert.match(menu, /command == kShowAll && blanc::GetShortcutAccelerator\("show-shortcuts", accelerator\)/);
  const accelerator = body(aura, 'bool GetShortcutAccelerator(');
  assert.match(accelerator, /s::Find\(kPlatform, id\)/);
  assert.match(accelerator, /CodeOf\(shortcut->key\)/);
  assert.match(accelerator, /s::kCtrl\) \? ui::EF_CONTROL_DOWN/);
  assert.match(accelerator, /\*accelerator = ui::Accelerator\(code, flags\)/);
  assert.match(aura, /name == "\/"\) return ui::VKEY_OEM_2/);
  assert.equal(aura.match(/AddPreTargetHandler\(/g)?.length, 1);
});
