// The importer's rules for 1.x's site storage (blanc/browser/profile_import/
// site_data_rules.cc), run with the system compiler.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const chromium = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const row = (address, key) => `_${address}\0\x01${key}`;

test("only websites' storage moves as it is, and Blanc's own pages' moves to their new address", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-site-data-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  // Reads lines of hex (a row) or @name (an IndexedDB entry); answers in kind.
  fs.writeFileSync(path.join(dir, 'main.cc'), `#include "blanc/browser/profile_import/site_data_rules.h"
#include <iostream>
#include <string>
int main() {
  std::string line;
  while (std::getline(std::cin, line)) {
    if (line[0] == '@') { std::cout << (blanc::profile_import::KeepIndexedDbEntry(line.substr(1)) ? "keep" : "drop") << "\\n"; continue; }
    std::string key;
    for (size_t i = 0; i + 1 < line.size(); i += 2) key.push_back(static_cast<char>(std::stoi(line.substr(i, 2), nullptr, 16)));
    const auto moved = blanc::profile_import::OwnPageRow(key);
    if (!moved) { std::cout << "-\\n"; continue; }
    static const char* digits = "0123456789abcdef";
    for (unsigned char c : *moved) std::cout << digits[c >> 4] << digits[c & 15];
    std::cout << "\\n";
  }
}
`);
  const bin = path.join(dir, 'rules');
  execFileSync('c++', ['-std=c++20', '-Wall', '-Werror', '-I', chromium, path.join(dir, 'main.cc'),
    path.join(chromium, 'blanc/browser/profile_import/site_data_rules.cc'), '-o', bin]);
  const ask = lines => execFileSync(bin, {input: lines.join('\n') + '\n', encoding: 'utf8'}).trim().split('\n');
  const hex = text => Buffer.from(text, 'latin1').toString('hex');
  const fork = 'chrome://blanc-prototype';
  const hidden = 'blanc.billboard.hidden-top-sites.v1';
  assert.deepEqual(ask([
    row('blanc://mahjong', 'mahjong.best.v1'), row('blanc://newtab', hidden), row('blanc://newtab', 'billboard.other'),
    row('blanc://bookmarks', 'favorites.manager.open'), row('blanc://bookmarks', 'favorites.manager.opened'),
    row('blanc://mahjong', 'other'), row('blanc://mahjongs', 'mahjong.best.v1'), row('https://example.com', 'mahjong.best.v1'),
    'META:blanc://mahjong',
  ].map(hex)), [hex(row(fork, 'mahjong.best.v1')), hex(row(fork, hidden)), '-', hex(row(fork, 'favorites.manager.open')), '-', '-', '-', '-', '-']);
  assert.deepEqual(ask(['@https_example.com_0.indexeddb.leveldb', '@http_localhost_3000.indexeddb.blob',
    '@chrome-extension_abc_0.indexeddb.leveldb', '@blanc_history_0.indexeddb.leveldb']), ['keep', 'keep', 'drop', 'drop']);
});

test("the two pages keep their names in 1.x and in the fork", () => {
  const root = path.resolve(chromium, '..');
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');
  const rules = read('chromium/blanc/browser/profile_import/site_data_rules.cc');
  for (const file of ['src/renderer/pages/newtab.js', 'chromium/blanc/island/pages/newtab.js']) {
    assert.ok(read(file).includes("'blanc.billboard.hidden-top-sites.v1'"), file);
  }
  assert.ok(rules.includes('blanc.billboard.hidden-top-sites.v1'));
  for (const folder of ['src/renderer/pages', 'chromium/blanc/island/pages']) {
    const keys = [...read(`${folder}/favorites-manager.js`).matchAll(/const STORE_\w+ = '([^']+)'/g)].map(match => match[1]);
    assert.equal(keys.length, 2, folder);
    for (const key of keys) assert.ok(rules.includes(`"${key}"`), `${folder}: ${key}`);
  }
  // Saved games, records, settings and progress: every key Mahjong keeps
  // starts the same way, which is what the rule takes.
  for (const folder of ['src/renderer/pages', 'chromium/blanc/island/pages']) {
    const state = read(`${folder}/mahjong-state.js`);
    const keys = [...state.matchAll(/const [A-Z0-9_]+_(?:KEY|PREFIX) = '([^']+)'/g)].map(match => match[1]);
    assert.ok(keys.length >= 10, folder);
    for (const key of keys) assert.ok(key.startsWith('mahjong.'), `${folder}: ${key}`);
  }
});
