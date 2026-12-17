#!/usr/bin/env node
// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
// The desktop fork's keyboard shortcuts, generated from shipping's
// (replacement spec §5.3): src/main/browser-shortcuts.js and
// src/main/menu-accelerators.js are the contract. Writes
//   chromium/blanc/shortcuts.json — every shortcut on each platform and who
//     answers it in the fork (a Chromium command or Blanc's key layer);
//   chromium/blanc/browser/ui/blanc_shortcuts_table.h — the keys Blanc's key
//     layer owns (blanc_shortcuts.h), matched by blanc_shortcuts_mac.mm and
//     blanc_shortcuts_aura.cc;
//   chromium/blanc/island/shortcuts-table.js — the Keyboard Shortcuts sheet's
//     rows (shipping's listShortcuts walks its live menu; the fork's menu is
//     Chromium's, so the rows follow shipping's menu order here).
// menu-strings.mjs also reads the primary keys for Help → Keyboard Shortcuts.
// node chromium/tools/shortcuts.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const chromium = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.dirname(chromium);
export const JSON_PATH = path.join(chromium, 'blanc/shortcuts.json');
export const TABLE_PATH = path.join(chromium, 'blanc/browser/ui/blanc_shortcuts_table.h');
export const SHEET_PATH = path.join(chromium, 'blanc/island/shortcuts-table.js');
export const PLATFORMS = {mac: 'darwin', win: 'win32', linux: 'linux'};

// Who answers each shortcut in the fork. `chromium`: Chromium's own key
// reaches the command Blanc answers (baseline hooks, InterceptBrowserActions,
// patches 0031 and 0088). `blanc`: Chromium has no such key, or binds it to
// something else, so Blanc's key layer takes it first. `excluded`: an owner
// decision keeps it out of the fork. A shortcut missing here fails the
// generator, so a new shipping shortcut needs a decision.
const CHROMIUM = 'chromium', BLANC = 'blanc', EXCLUDED = 'excluded';
export const ANSWER = {
  'new-window': CHROMIUM, 'new-tab': CHROMIUM, 'new-private-tab': CHROMIUM, 'close-tab': CHROMIUM,
  'reopen-tab': CHROMIUM, address: CHROMIUM, find: CHROMIUM, reload: CHROMIUM, 'hard-reload': CHROMIUM,
  back: CHROMIUM, forward: CHROMIUM, history: CHROMIUM, 'next-tab': CHROMIUM, 'previous-tab': CHROMIUM,
  'next-tab-in-order': CHROMIUM, 'previous-tab-in-order': CHROMIUM, print: CHROMIUM, 'close-window': CHROMIUM,
  'zoom-in': CHROMIUM, 'zoom-in-alternate': CHROMIUM, 'zoom-out': CHROMIUM, 'zoom-reset': CHROMIUM,
  'toggle-glance': CHROMIUM, 'favorites-add': CHROMIUM, 'favorites-show': CHROMIUM,
  ...Object.fromEntries(Array.from({length: 9}, (_, i) => [`tab-${i + 1}`, CHROMIUM])),
  // Chromium's Ctrl+J; Ctrl+Shift+J is its DevTools console, which shipping
  // gives to Downloads too.
  downloads: {mac: CHROMIUM, win: {primary: CHROMIUM, aliases: BLANC}, linux: {primary: CHROMIUM, aliases: BLANC}},
  // ⌘, is Chromium's Settings on the Mac; Windows and Linux have no key.
  settings: {mac: CHROMIUM, win: BLANC, linux: BLANC},
  'copy-link': BLANC, 'copy-clean-link': BLANC, 'toggle-island-autohide': BLANC,
  'toggle-vertical-tabs': BLANC, 'switch-last-active-tab': BLANC, 'next-tab-in-group': BLANC,
  'previous-tab-in-group': BLANC, 'next-group': BLANC, 'previous-group': BLANC, 'show-shortcuts': BLANC,
  // No 1Password SDK or fill capsule in the fork (owner, 2026-11-02).
  'fill-onepassword': EXCLUDED,
};

// The sheet's rows in shipping's menu order: [category, label] message keys.
const SHEET = [
  ['new-window', 'menu.file', 'menu.newWindow'], ['new-tab', 'menu.file', 'menu.newTab'],
  ['new-private-tab', 'menu.file', 'menu.newPrivateTab'], ['close-tab', 'menu.file', 'menu.closeTab'],
  ['reopen-tab', 'menu.file', 'menu.reopenClosedTab'], ['print', 'menu.file', 'menu.print'],
  ['downloads', 'menu.file', 'menu.downloads'], ['settings', 'menu.file', 'menu.settings'],
  ['close-window', 'menu.file', 'menu.closeWindow'],
  ['copy-link', 'menu.edit', 'tabMenu.copyLink'], ['copy-clean-link', 'menu.edit', 'menu.copyCleanLink'],
  ['address', 'menu.view', 'menu.searchCommands'], ['find', 'menu.view', 'menu.find'],
  ['back', 'menu.view', 'pill.back'], ['forward', 'menu.view', 'pill.forward'],
  ['reload', 'menu.view', 'menu.reloadTab'], ['hard-reload', 'menu.view', 'menu.hardReloadTab'],
  ['zoom-in', 'menu.view', 'menu.zoomIn'], ['zoom-out', 'menu.view', 'menu.zoomOut'],
  ['zoom-reset', 'menu.view', 'menu.actualSize'], ['toggle-vertical-tabs', 'menu.view', 'menu.toggleVerticalTabs'],
  ['toggle-island-autohide', 'menu.view', 'menu.autoHideIsland'], ['toggle-glance', 'menu.view', 'menu.toggleGlance'],
  ['switch-last-active-tab', 'menu.tabs', 'menu.switchLastTab'], ['next-tab', 'menu.tabs', 'menu.nextTab'],
  ['previous-tab', 'menu.tabs', 'menu.previousTab'], ['next-tab-in-order', 'menu.tabs', 'menu.nextTabInOrder'],
  ['previous-tab-in-order', 'menu.tabs', 'menu.previousTabInOrder'], ['next-tab-in-group', 'menu.tabs', 'menu.nextTabInGroup'],
  ['previous-tab-in-group', 'menu.tabs', 'menu.previousTabInGroup'], ['next-group', 'menu.tabs', 'menu.nextGroup'],
  ['previous-group', 'menu.tabs', 'menu.previousGroup'], ['tab-1', 'menu.tabs', 'menu.tabOrGroupRange'],
  ['favorites-add', 'menu.favorites', 'menu.addFavorite'], ['favorites-show', 'menu.favorites', 'menu.showFavorites'],
  ['history', 'menu.favorites', 'menu.showHistory'], ['show-shortcuts', 'menu.help', 'menu.showAllShortcuts'],
];
// Not rows: ⌘= is Zoom In's hidden alternate, and ⌘2–9 share ⌘1's row.
const NOT_ROWS = new Set(['zoom-in-alternate', ...Array.from({length: 8}, (_, i) => `tab-${i + 2}`)]);

const KEY_NAMES = {plus: '+', '=': '=', '-': '-', '/': '/', ',': ',', '[': '[', ']': ']'};

// "CmdOrCtrl+Shift+C" on a platform → {mods: ['meta'|'ctrl'|'alt'|'shift'…], key}.
export function chord(accelerator, platform) {
  const parts = accelerator.split('+');
  // "CmdOrCtrl+Plus" names the key; "CmdOrCtrl+=" and "CmdOrCtrl+-" are keys.
  const key = parts.pop().toLowerCase();
  const mods = new Set(parts.map(part => {
    const p = part.toLowerCase();
    if (p === 'cmdorctrl' || p === 'commandorcontrol') return platform === 'darwin' ? 'meta' : 'ctrl';
    if (p === 'cmd' || p === 'command') return 'meta';
    if (p === 'ctrl' || p === 'control') return 'ctrl';
    if (p === 'alt' || p === 'option') return 'alt';
    if (p === 'shift') return 'shift';
    throw new Error(`unknown modifier in ${accelerator}`);
  }));
  const display = {plus: '+', left: '←', right: '→', up: '↑', down: '↓'}[key] ?? (key.length === 1 ? key.toUpperCase() : accelerator.split('+').pop());
  return {mods: ['meta', 'ctrl', 'alt', 'shift'].filter(m => mods.has(m)), key: KEY_NAMES[key] ?? key, display};
}

function answerFor(id, platform, kind) {
  const rule = ANSWER[id];
  if (rule === undefined) throw new Error(`shortcuts.mjs: decide who answers shipping's "${id}" in the fork (ANSWER)`);
  const forPlatform = typeof rule === 'string' ? rule : rule[platform];
  return typeof forPlatform === 'string' ? forPlatform : forPlatform[kind];
}

export function build() {
  const load = createRequire(path.join(repo, 'src/main/'));
  const commands = load('./browser-shortcuts.js');
  const menu = load('./menu-accelerators.js');
  const shortcuts = [];
  for (const [name, platform] of Object.entries(PLATFORMS)) {
    for (const id of commands.BROWSER_COMMAND_IDS) {
      const definition = commands.browserCommandDefinition(id, platform);
      shortcuts.push({id, platform: name, kind: 'primary', ...chord(definition.primary, platform),
        answer: answerFor(id, name, 'primary')});
      for (const alias of definition.aliases)
        shortcuts.push({id, platform: name, kind: 'aliases', ...chord(alias, platform), answer: answerFor(id, name, 'aliases')});
    }
    for (const id of menu.MENU_ACCELERATOR_IDS) {
      const accelerator = menu.menuAccelerator(id, platform);
      if (!accelerator) continue;
      shortcuts.push({id, platform: name, kind: 'primary', ...chord(accelerator, platform), answer: answerFor(id, name, 'primary')});
    }
  }
  return shortcuts;
}

function jsonText(shortcuts) {
  return JSON.stringify({
    note: 'Generated by chromium/tools/shortcuts.mjs from src/main/browser-shortcuts.js and src/main/menu-accelerators.js; do not edit.',
    shortcuts,
  }, null, 1) + '\n';
}

const PLATFORM_ENUM = {mac: 'kMac', win: 'kWindows', linux: 'kLinux'};
const MOD_ENUM = {meta: 'kMeta', ctrl: 'kCtrl', alt: 'kAlt', shift: 'kShift'};

function tableText(shortcuts) {
  const rows = shortcuts.filter(s => s.answer === BLANC).map(s =>
    `    {Platform::${PLATFORM_ENUM[s.platform]}, ${s.mods.map(m => MOD_ENUM[m]).join(' | ') || '0'}, ${JSON.stringify(s.key)}, ${JSON.stringify(s.id)}},`);
  return `// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
// Generated by chromium/tools/shortcuts.mjs from shipping's
// src/main/browser-shortcuts.js and src/main/menu-accelerators.js; do not edit.
// The keys Blanc's key layer answers in the desktop fork (blanc_shortcuts.h).
#ifndef BLANC_BROWSER_UI_BLANC_SHORTCUTS_TABLE_H_
#define BLANC_BROWSER_UI_BLANC_SHORTCUTS_TABLE_H_

namespace blanc::shortcuts {

enum class Platform { kMac, kWindows, kLinux };
enum Modifier : unsigned { kMeta = 1, kCtrl = 2, kAlt = 4, kShift = 8 };

struct Shortcut {
  Platform platform;
  unsigned modifiers;
  // A letter or digit in lower case, a punctuation character, or "left",
  // "right", "up" or "down".
  const char* key;
  const char* id;
};

inline constexpr Shortcut kShortcuts[] = {
${rows.join('\n')}
};

}  // namespace blanc::shortcuts

#endif  // BLANC_BROWSER_UI_BLANC_SHORTCUTS_TABLE_H_
`;
}

function sheetRows(shortcuts, platform) {
  const answered = shortcuts.filter(s => s.platform === platform && s.answer !== EXCLUDED && !NOT_ROWS.has(s.id));
  for (const s of answered)
    if (!SHEET.some(([id]) => id === s.id)) throw new Error(`shortcuts.mjs: place "${s.id}" on the shortcuts sheet (SHEET)`);
  return SHEET.flatMap(([id, category, label]) => {
    const keys = answered.filter(s => s.id === id)
      .map(s => ({mods: s.mods, key: id === 'tab-1' ? `${s.display}–9` : s.display}));
    return keys.length ? [{id, category, label, keys}] : [];
  });
}

// Electron's COMMON_KEYSTROKES order, then the sheet's single tab range.
// Help spells out "Find in Page" and shows only the primary accelerator.
const HELP = [
  'new-window', 'new-tab', 'new-private-tab', 'close-tab', 'reopen-tab',
  'address', 'find', 'copy-link', 'copy-clean-link', 'fill-onepassword',
  'toggle-vertical-tabs', 'toggle-glance', 'switch-last-active-tab',
  'next-tab', 'previous-tab', 'next-tab-in-group', 'previous-tab-in-group',
  'next-group', 'previous-group', 'tab-1',
];
export function shortcutMenuRows(platform, shortcuts = build()) {
  const rows = sheetRows(shortcuts.filter(s => s.kind === 'primary'), platform);
  return HELP.flatMap(id => {
    const row = rows.find(r => r.id === id);
    if (!row) return [];
    return [{label: id === 'find' ? 'menu.findInPage' : row.label, ...row.keys[0]}];
  });
}

export function macShortcutRows(shortcuts = build()) {
  const glyphs = {ctrl: '⌃', alt: '⌥', shift: '⇧', meta: '⌘'};
  return shortcutMenuRows('mac', shortcuts).map(({label, mods, key}) => {
    const prefix = Object.keys(glyphs).filter(m => mods.includes(m)).map(m => glyphs[m]).join('');
    return {label, keys: prefix + key};
  });
}

function sheetText(shortcuts) {
  const rows = Object.fromEntries(Object.keys(PLATFORMS).map(platform => [platform, sheetRows(shortcuts, platform)]));
  return `'use strict';
// Generated by chromium/tools/shortcuts.mjs from shipping's
// src/main/browser-shortcuts.js and src/main/menu-accelerators.js; do not edit.
// The Keyboard Shortcuts sheet's rows (host.js sheetBridge), per platform, in
// shipping's menu order; category and label are message keys.
window.BlancShortcuts = Object.freeze({
${Object.entries(rows).map(([platform, list]) =>
  ` ${platform}: [\n${list.map(row => `  ${JSON.stringify(row)},`).join('\n')}\n ],`).join('\n')}
});
`;
}

export function outputs() {
  const shortcuts = build();
  return {[JSON_PATH]: jsonText(shortcuts), [TABLE_PATH]: tableText(shortcuts), [SHEET_PATH]: sheetText(shortcuts)};
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const check = process.argv.includes('--check');
  let stale = [];
  for (const [file, text] of Object.entries(outputs())) {
    let current = null;
    try { current = fs.readFileSync(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (current === text) continue;
    if (check) stale.push(path.relative(repo, file));
    else fs.writeFileSync(file, text);
  }
  if (stale.length) {
    console.error(`Out of date: ${stale.join(', ')}. Run node chromium/tools/shortcuts.mjs`);
    process.exit(1);
  }
  console.log(check ? 'Shortcuts are current' : 'Shortcuts written');
}
