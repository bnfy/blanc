'use strict';

// Blanc Player's icon: Split Sun in Dawn (owner's pick, December 22, 2026, from
// a Codex design round, replacing Stillwater Play). assets/player-icon/ holds
// the vector sources and scripts/player-icons.mjs renders build/player-icons/
// and the bare mark from them; SVG rendering differs between machines, so a
// lock pins every file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const ROOT = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(ROOT, file));
const lock = JSON.parse(read('assets/player-icon/lock.json'));
const { ICON_SIZES } = require('../../scripts/build-windows-icons.js');

test('every Player icon file matches its lock', () => {
  const files = Object.values(lock).map((entry) => entry.path).sort();
  assert.deepEqual(files, [
    'assets/player-icon/dawn-16.svg', 'assets/player-icon/dawn.svg', 'assets/player-icon/mark-dark.svg',
    'build/player-icons/Icon.icon/Assets/Sun.svg', 'build/player-icons/Icon.icon/Assets/Water.svg', 'build/player-icons/Icon.icon/icon.json',
    'build/player-icons/icon.ico', 'build/player-icons/icon.png', 'src/renderer/pages/player-mark.png',
  ]);
  for (const entry of Object.values(lock)) {
    assert.equal(createHash('sha256').update(read(entry.path)).digest('hex'), entry.sha256, entry.path);
  }
});

test('the Linux icon is a 1024 px PNG', () => {
  const png = read('build/player-icons/icon.png');
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 1024);
});

test('the Windows icon carries the nine frames Blanc\'s does', () => {
  const ico = read('build/player-icons/icon.ico');
  const count = ico.readUInt16LE(4);
  const sizes = [];
  for (let i = 0; i < count; i++) sizes.push(ico[6 + i * 16] || 256);
  assert.deepEqual(sizes.sort((a, b) => a - b), [...ICON_SIZES].sort((a, b) => a - b));
});

test('Player\'s icon is its own, no longer a copy of Blanc\'s', () => {
  const hash = (file) => createHash('sha256').update(read(file)).digest('hex');
  assert.notEqual(hash('build/player-icons/icon.png'), hash('build/icon.png'));
  assert.notEqual(hash('build/player-icons/icon.ico'), hash('build/windows-icons/icon-sunrise.ico'));
  assert.equal(fs.existsSync(path.join(ROOT, 'build/player-icons/README.md')), false, 'the temporary-icon note is gone');
});

test('the Mac icon draws the same two shapes and switches with the appearance', () => {
  const paths = (file) => [...read(file).toString().matchAll(/ d="([^"]+)"/g)].map((match) => match[1]);
  const master = paths('assets/player-icon/dawn.svg');
  assert.equal(master.length, 2);
  assert.deepEqual([...paths('build/player-icons/Icon.icon/Assets/Sun.svg'), ...paths('build/player-icons/Icon.icon/Assets/Water.svg')], master);
  assert.deepEqual(paths('assets/player-icon/mark-dark.svg'), master);
  const icon = JSON.parse(read('build/player-icons/Icon.icon/icon.json'));
  // A plain "fill" beside the variants makes macOS draw its own black in Dark.
  assert.equal(icon.fill, undefined);
  assert.deepEqual(icon['fill-specializations'].map((entry) => entry.appearance ?? 'light'), ['light', 'dark']);
  for (const layer of icon.groups[0].layers) {
    assert.deepEqual(layer['fill-specializations'].map((entry) => entry.appearance ?? 'light'), ['light', 'dark', 'tinted'], layer.name);
  }
});
