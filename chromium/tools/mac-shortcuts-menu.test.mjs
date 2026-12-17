// The Mac Help menu is a subset of the sheet, in Electron's reference order.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {catalogs} from './menu-strings.mjs';
import * as shortcuts from './shortcuts.mjs';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const contract = JSON.parse(read('blanc/shortcuts.json')).shortcuts;
const menus = read('blanc/browser/ui/app_menus_mac.mm');
const ui = read('blanc/browser/ui/blanc_prototype_ui.cc');
const macKeys = read('blanc/browser/ui/blanc_shortcuts_mac.mm');

function body(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, signature);
  const end = source.indexOf('\n}', start);
  assert.ok(end > start, signature);
  return source.slice(start, end);
}

// Run just the list and formatter from the same shipping sources as the
// shortcut generator. Exercise the Mac branches even on Windows and Linux.
function shippingRows() {
  const main = read('../src/main/main.js');
  const list = main.match(/const LAST_ACTIVE_TAB_ACCELERATOR = [\s\S]*?const COMMON_KEYSTROKES = \[[\s\S]*?\n\];/)[0];
  const format = main.match(/function formatAccelerator\(accelerator\) \{[\s\S]*?\n\}/)[0];
  const {menuAccelerator} = createRequire(import.meta.url)('../../src/main/menu-accelerators.js');
  const {common, formatAccelerator} = vm.runInNewContext(list + '\n' + format + '\n({common: COMMON_KEYSTROKES, formatAccelerator})', {
    process: {platform: 'darwin'},
    menuAccelerator: id => menuAccelerator(id, 'darwin'),
    onePasswordAccelerator: () => menuAccelerator('fill-onepassword', 'darwin'),
  });
  const mac = contract.filter(s => s.platform === 'mac' && s.kind === 'primary');
  const rows = [];
  for (const [label, accelerator] of common) {
    const {key, mods} = shortcuts.chord(accelerator, 'darwin');
    const binding = mac.find(s => s.key === key && s.mods.join() === mods.join());
    assert.ok(binding, accelerator);
    if (binding.answer !== 'excluded') rows.push({label, keys: formatAccelerator(accelerator)});
  }
  for (let n = 1; n <= 9; n++) {
    const tab = mac.find(s => s.id === 'tab-' + n);
    assert.notEqual(tab.answer, 'excluded');
    assert.deepEqual([...tab.mods, tab.key], ['meta', String(n)]);
  }
  rows.push({label: 'menu.tabOrGroupRange', keys: formatAccelerator('CmdOrCtrl+1') + '–9'});
  return rows;
}

test('Mac Help follows Electron’s COMMON_KEYSTROKES and formatter for the keys Blanc answers', () => {
  const expected = shippingRows();
  assert.equal(expected.length, 19);
  assert.ok(!expected.some(row => row.label === 'menu.fillOnePassword'));
  assert.deepEqual(shortcuts.macShortcutRows(contract), expected);
});

test('Help follows changes to the Mac primary keys and exclusions without registering aliases', () => {
  const changed = structuredClone(contract);
  const mac = id => changed.find(s => s.platform === 'mac' && s.id === id);
  Object.assign(mac('new-window'), {mods: ['meta', 'shift'], key: 'k', display: 'K'});
  mac('copy-link').answer = 'excluded';
  changed.push({...mac('new-window'), kind: 'aliases', key: 'q', display: 'Q'});
  const expected = shippingRows().filter(row => row.label !== 'tabMenu.copyLink');
  expected[0].keys = '⇧⌘K';
  assert.deepEqual(shortcuts.macShortcutRows(changed), expected);
});

test('the native header contains the complete Help submenu in each selectable shipping language', () => {
  const rows = shippingRows();
  const labels = ['menu.keyboardShortcuts', 'menu.showAllShortcuts', ...rows.map(row => row.label)];
  const locales = catalogs(labels.map(key => [null, key]));
  assert.deepEqual(locales.map(l => l.code), ['en', 'de', 'es', 'fr', 'it', 'pt-BR']);
  const header = read('blanc/common/menu_strings.h');
  for (const {code, values: [title, action, ...names]} of locales) {
    const start = header.indexOf('kLabels_' + code.replace('-', '_') + ' = {');
    assert.notEqual(start, -1, code);
    const block = header.slice(start, header.indexOf('};', start));
    const strings = [...block.matchAll(/u("(?:[^"\\]|\\.)*")/g)].map(m => JSON.parse(m[1]));
    assert.ok(strings.includes(title) && strings.includes(action), code);
    assert.deepEqual(strings.slice(-rows.length), names.map((name, i) => name + ' — ' + rows[i].keys), code);
  }
});

test('Mac Help installs one tagged submenu before Chromium Help, including on a rebuilt menu bar', () => {
  assert.match(body(ui, 'explicit Owner(BrowserWindowInterface* value)'), /blanc::InstallAppMenus\(\);/);
  assert.match(menus, /static BlancAppMenuTarget\* target =/);
  assert.match(menus, /NSMenuDidBeginTrackingNotification/);
  const tracking = body(menus, '- (void)menuDidBeginTracking:(NSNotification*)notification {');
  assert.match(tracking, /NSApp\.mainMenu.*NSApp\.helpMenu/);
  assert.match(tracking, /blanc::InstallAppMenus\(\);/);
  assert.match(menus, /void InstallAppMenus\(\) \{[^}]*InstallKeyboardShortcutsMenu\(\);/);
  const install = body(menus, 'void InstallKeyboardShortcutsMenu()');
  assert.match(install, /NSMenu\* help = NSApp.helpMenu;/);
  assert.match(install, /if \(!help \|\| \[help itemWithTag:kKeyboardShortcutsTag\]\) return;/);
  assert.match(install, /indexOfItemWithTag:IDC_HELP_PAGE_VIA_MENU/);
  assert.match(install, /labels\.keyboard_shortcuts/);
  assert.match(install, /item\.tag = kKeyboardShortcutsTag;/);
  assert.match(install, /item\.submenu = submenu;/);
  assert.equal(install.match(/\[help insertItem:item atIndex:at\]/g)?.length, 1);
  assert.match(install, /\[help insertItem:\[NSMenuItem separatorItem\] atIndex:at \+ 1\]/);
});

test('reference rows stay enabled and inert, and only Show All Shortcuts opens the sheet', () => {
  const install = body(menus, 'void InstallKeyboardShortcutsMenu()');
  assert.match(install, /submenu\.autoenablesItems = NO;/);
  const references = install.match(/for \([^)]*labels\.shortcut_rows\) \{([^}]*)\}/)?.[1] ?? '';
  assert.match(references, /addItemWithTitle:base::SysUTF16ToNSString\(row\)\s+action:nil\s+keyEquivalent:@""/);
  assert.match(references, /reference\.enabled = YES;/);
  assert.match(install, /\[submenu addItem:\[NSMenuItem separatorItem\]\];[\s\S]*labels\.show_all_shortcuts\)\s+action:@selector\(showAllShortcuts:\)/);
  assert.match(install, /SetShortcutKeyEquivalent\(show, "show-shortcuts"\);/);
  assert.match(install, /show\.target = MenuTarget\(\);\s*\[submenu addItem:show\];/);
  const equivalent = body(macKeys, 'void SetShortcutKeyEquivalent(');
  assert.match(equivalent, /s::Find\(s::Platform::kMac, id\)/);
  assert.match(equivalent, /item\.keyEquivalent = \[NSString stringWithUTF8String:shortcut->key\];/);
  assert.match(equivalent, /item\.keyEquivalentModifierMask = ModifierFlags\(shortcut->modifiers\);/);
  assert.match(macKeys, /modifiers & s::kMeta\) \? NSEventModifierFlagCommand/);

  const action = body(menus, '- (void)showAllShortcuts:(id)sender {');
  assert.match(action, /\[NSApp activateIgnoringOtherApps:YES\];\s*blanc_prototype::ShowShortcutsFromMenu\(\);/);
  const open = body(ui, 'void ShowShortcutsFromMenu()');
  assert.match(open, /FocusDockActiveWindow\(\);\s*if \(auto\* browser = DockFrontWindow\(\)\)/);
  assert.match(open, /RunBlancShortcut\(browser->GetWindow\(\)->GetNativeWindow\(\), "show-shortcuts", [^)]*false\);/);
  const run = body(ui, 'bool RunBlancShortcut(');
  assert.match(run, /id == "show-shortcuts" \? u"window\.BlancPrototypeHost\?\.openSheet\('shortcuts'\)"/);
  // A handled key never reaches the AppKit key equivalent. No second monitor.
  assert.match(run, /if \(repeat\) return true;/);
  assert.match(macKeys, /runner\.Run\(gfx::NativeWindow\(window\), id, event\.ARepeat\) \? nil : event/);
  assert.doesNotMatch(menus, /addLocalMonitor|postEvent:/);
});
