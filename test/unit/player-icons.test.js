'use strict';

// Blanc Player's icon: Stillwater Play (owner's pick, November 30, 2026, from
// a Codex design round, replacing Picture Reel). assets/player-icon/ holds the
// vector sources and scripts/player-icons.mjs renders build/player-icons/ from
// them; SVG rendering differs between machines, so a lock pins every file.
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
    'assets/player-icon/stillwater-play-16.svg', 'assets/player-icon/stillwater-play-32.svg', 'assets/player-icon/stillwater-play.svg',
    'build/player-icons/icon.ico', 'build/player-icons/icon.png',
  ]);
  for (const entry of Object.values(lock)) {
    assert.equal(createHash('sha256').update(read(entry.path)).digest('hex'), entry.sha256, entry.path);
  }
});

test('the Mac and Linux icon is a 1024 px PNG', () => {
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
