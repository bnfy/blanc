// The private-browsing menu labels must be shipping's, in the language
// shipping's resolveLocale would choose for Chromium's application locale.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {catalogs, generate, LABELS} from './menu-strings.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the committed header is the generated one', () => {
  assert.equal(fs.readFileSync(path.join(root, 'blanc/common/menu_strings.h'), 'utf8'), generate());
});

test('each application locale gets its language, else English', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-menu-strings-'));
  fs.writeFileSync(path.join(dir, 'main.cc'), `#include <codecvt>
#include <iostream>
#include <locale>
#include <string>
#include "blanc/common/menu_strings.h"
int main() { std::string v; std::wstring_convert<std::codecvt_utf8_utf16<char16_t>, char16_t> utf8;
  while (std::getline(std::cin, v)) { const auto& l = blanc::menu::ForLocale(v);
    std::cout << utf8.to_bytes(std::u16string(l.new_mini_window)) << "|"
              << utf8.to_bytes(std::u16string(l.new_private_tab)) << "|"
              << utf8.to_bytes(std::u16string(l.new_private_window)) << "|"
              << utf8.to_bytes(std::u16string(l.extensions_attention)) << "\\n"; } }
`);
  execFileSync('c++', ['-std=c++20', '-Wno-deprecated-declarations', '-I', root, path.join(dir, 'main.cc'), '-o', path.join(dir, 'labels')]);
  const asked = ['en-US', 'de', 'de-AT', 'es-419', 'fr_CA', 'it', 'pt-PT', 'pt-BR', 'ja', ''];
  const out = execFileSync(path.join(dir, 'labels'), {input: asked.join('\n') + '\n', encoding: 'utf8'}).trimEnd().split('\n');
  fs.rmSync(dir, {recursive: true, force: true});
  const byCode = Object.fromEntries(catalogs(LABELS.filter(([field]) => field.startsWith('new_'))).map(({code, values}) => [code, values.join('|')]));
  const attention = JSON.parse(fs.readFileSync(path.join(root, 'blanc/fork-strings.json'), 'utf8'))['extensions.buttonAttention'];
  assert.equal(attention.en, 'Some extensions need attention.');
  assert.deepEqual(out, ['en', 'de', 'de', 'es', 'fr', 'it', 'pt-BR', 'pt-BR', 'en', 'en']
    .map(code => byCode[code] + '|' + attention[code]));
  assert.equal(byCode.en, 'New Mini Window|New Private Tab|New Private Window');
});

test('the address menu has shipping\'s English labels', () => {
  const fields = ['undo', 'redo', 'cut', 'copy', 'copy_clean_link', 'paste', 'paste_and_go', 'delete_text', 'select_all'];
  const en = catalogs(fields.map(field => LABELS.find(([name]) => name === field))).find(({code}) => code === 'en').values;
  assert.deepEqual(en, ['Undo', 'Redo', 'Cut', 'Copy', 'Copy Clean Link', 'Paste', 'Paste and Go', 'Delete', 'Select All']);
});

test('the update check and the Dock row have shipping\'s English labels', () => {
  const fields = ['check_for_updates', 'private_tab', 'untitled_tab', 'loading_tab'];
  const en = catalogs(fields.map(field => LABELS.find(([name]) => name === field))).find(({code}) => code === 'en').values;
  assert.deepEqual(en, ['Check for Updates\u2026', 'Private tab', 'New Tab', 'Loading\u2026']);
});

// The beta showed Check for Updates… twice (2.0.0-beta.7 to beta.10): app_menus_mac.mm
// adds the one translated item under About, and Sparkle's setup added its own.
test('the app menu gets Check for Updates… from one place only', () => {
  const updater = fs.readFileSync(path.join(root, 'blanc/browser/mac/beta_updater.mm'), 'utf8');
  assert.doesNotMatch(updater, /NSMenuItem|insertItem|addItem/);
  const menus = fs.readFileSync(path.join(root, 'blanc/browser/ui/app_menus_mac.mm'), 'utf8');
  assert.equal(menus.match(/check_for_updates\)/g)?.length, 1);
});
