// Exercise the same URL, byte count, digest and version checks as the signed file reader.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

test('only bounded Blanc Player release downloads pass the install rules', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-player-rules-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const harness = path.join(dir, 'main.cc');
  fs.writeFileSync(harness, `#include <iostream>
#include <string>
#include "blanc/browser/ui/player_install_rules.h"
using namespace blanc::player;
int main() {
  std::string line;
  while (std::getline(std::cin, line)) {
    const auto value = line.substr(1);
    switch (line.front()) {
      case 'u': std::cout << InstallUrlAllowed(value); break;
      case 's': std::cout << InstallSizeAllowed(std::stoull(value)); break;
      case 'h': std::cout << InstallSha256Valid(value); break;
      case 'v': std::cout << InstallVersionValid(value); break;
    }
    std::cout << '\\n';
  }
}
`);
  const exe = path.join(dir, 'rules');
  execFileSync('c++', ['-std=c++20', '-Wall', '-Werror', '-I', root, harness,
    path.join(root, 'blanc/browser/ui/player_install_rules.cc'), '-o', exe]);
  const prefix = 'https://github.com/bnfy/blanc-player/releases/download/';
  const mac = prefix + 'v1.56.0/Blanc-Player-1.56.0-arm64-mac.zip';
  const sha = '0123456789abcdef'.repeat(4);
  const limit = 400 * 1024 * 1024;
  const cases = [];
  const check = (kind, ok, bad) => {
    for (const value of ok) cases.push([kind + value, '1']);
    for (const value of bad) cases.push([kind + value, '0']);
  };
  check('u', [mac, prefix + 'v1.56.0/Blanc-Player-Setup-1.56.0.exe'], [
    mac.replace('https:', 'http:'), mac.replace('bnfy', 'other'), mac.replace('-player', ''),
    mac.replace('download', 'latest'), mac.replace('github.com', 'someone@github.com'),
    prefix, prefix + '../evil', prefix + 'v1/%2e%2e', prefix + 'v1/./evil', prefix + 'v1/evil\\file',
    mac + '?foo', mac + '#bar', mac + ' ', mac + '\0'
  ]);
  check('s', [1, limit], [0, limit + 1, '18446744073709551615']);
  check('h', [sha], [sha.toUpperCase(), sha.slice(1), sha + 'a', 'g'.repeat(64)]);
  check('v', ['1.56.0', '10.0.12'], ['1.56', '1.56.0-beta', 'v1.56.0', '', '1..0', '.1.2', '1.2.', '1.2.3.4']);
  const input = cases.map(([line]) => line).join('\n') + '\n';
  const answers = execFileSync(exe, {input, encoding: 'utf8'}).trim().split('\n');
  cases.forEach(([line, expected], i) => assert.equal(answers[i], expected, line));
});
