'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..', '..');
const fonts = path.join(root, 'ios/Blanc/Blanc/Fonts');

test('the iPhone clock font is Allo, built from the pinned release', () => {
  const ttf = path.join(fonts, 'AlloVariable.ttf');
  assert.ok(fs.existsSync(ttf), 'AlloVariable.ttf is committed');
  assert.deepEqual([...fs.readFileSync(ttf).subarray(0, 4)], [0, 1, 0, 0], 'a TrueType file');
  assert.ok(fs.existsSync(path.join(fonts, 'allo-OFL.txt')), 'the licence travels with it');
  for (const gone of ['ClockInstrument.ttf', 'ClockInter.ttf']) {
    assert.ok(!fs.existsSync(path.join(fonts, gone)), `${gone} is retired`);
  }
});

test('Fonts is a synchronized group, so the TTF is bundled without a pbxproj entry', () => {
  const project = fs.readFileSync(path.join(root, 'ios/Blanc/Blanc.xcodeproj/project.pbxproj'), 'utf8');
  assert.match(project, /PBXFileSystemSynchronizedRootGroup/);
  assert.doesNotMatch(project, /ClockInstrument|ClockInter/);
});

test('build-allo-fonts --check keeps every committed target current', { timeout: 120000 }, (t) => {
  const python = process.env.ALLO_PYTHON || 'python3';
  const run = spawnSync(python, [path.join(root, 'scripts/build-allo-fonts.py'), '--check'], { encoding: 'utf8' });
  if (run.error || /No module named/.test(run.stderr || '')) return t.skip('fontTools is not installed');
  assert.equal(run.status, 0, run.stderr || run.stdout);
});

test('Instrument Sans is gone from the iPhone app', () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const app = path.join(root, 'ios/Blanc/Blanc');
  assert.deepEqual(walk(app).filter((f) => /InstrumentSans/i.test(f)), [], 'no Instrument Sans file');
  assert.ok(!fs.existsSync(path.join(fonts, 'OFL.txt')), "Instrument's OFL.txt is deleted; allo-OFL.txt stays");
  const style = fs.readFileSync(path.join(app, 'BrowserStyle.swift'), 'utf8');
  assert.doesNotMatch(style, /InstrumentSans/);
  const project = fs.readFileSync(path.join(root, 'ios/Blanc/Blanc.xcodeproj/project.pbxproj'), 'utf8');
  assert.doesNotMatch(project, /InstrumentSans|OFL\.txt/);
});
