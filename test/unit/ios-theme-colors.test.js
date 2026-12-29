'use strict';
// Blanc's own native chrome draws the chosen theme (BrowserStyle), never Apple's
// fixed colors. A line where Apple draws the control carries `// system-drawn: <why>`.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const files = execFileSync('git', ['ls-files', 'ios/Blanc/Blanc'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter((f) => f.endsWith('.swift'));

const BANNED = new RegExp([
  '(?<![A-Za-z])Color\\.(black|white|gray|red|primary|secondary|accentColor)\\b',
  '\\.systemBackground\\b',
  'Color\\(\\.systemGray',
  'Color\\(uiColor: \\.label\\)',
  'UIColor\\.label\\b',
  '\\.foregroundStyle\\(\\.(secondary|primary)\\)',
].join('|'));

// Whole files where Apple draws the list or form, so its colors are the system's.
const APPLE_SHEETS = {
  'SettingsSheet.swift': 'Form-based Settings sheet',
  'SyncSettingsView.swift': 'Form rows in Settings, Sync',
  'PairWithBlancView.swift': 'Form-based pairing sheet',
  'PairScanner.swift': 'pairing sheet: Form rows and the camera preview',
  'SharedSpacesSheet.swift': 'List sheet: its rows and check circles are Apple\'s list controls',
};

test('Blanc chrome uses theme roles, not fixed system colors', () => {
  assert.ok(files.length > 20, 'the Swift file list came back empty');
  const hits = [];
  for (const file of files) {
    if (APPLE_SHEETS[path.basename(file)]) continue;
    fs.readFileSync(path.join(root, file), 'utf8').split('\n').forEach((line, i) => {
      if (BANNED.test(line) && !/\/\/ system-drawn: \S/.test(line)) hits.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(hits, [], `hard-coded colors outside the allowlist:\n${hits.join('\n')}`);
});

test('every system-drawn allowlist comment names a reason', () => {
  for (const file of files) {
    for (const line of fs.readFileSync(path.join(root, file), 'utf8').split('\n')) {
      if (line.includes('system-drawn:')) assert.match(line, /system-drawn: \S{4,}/, `${file}: ${line.trim()}`);
    }
  }
});

test('the app accent color asset stays empty', () => {
  const dir = path.join(root, 'ios/Blanc/Blanc/Assets.xcassets/AccentColor.colorset/Contents.json');
  const json = JSON.parse(fs.readFileSync(dir, 'utf8'));
  assert.ok(!(json.colors || []).some((c) => c.color), 'AccentColor must not carry a color');
});
