'use strict';

// Blanc and Blanc Player share a publisher, so a signature can't tell their
// updates apart; their artifact names can. Each app refuses the other's
// update before downloading it (spec 2026-11-29: Player never replaces Blanc,
// and Blanc never becomes Player).
const test = require('node:test');
const assert = require('node:assert/strict');
const { updateBelongsTo } = require('../../src/main/update-flavor');

const info = (...urls) => ({ version: '1.54.0', files: urls.map((url) => ({ url })), path: urls[0] });

test('Blanc Player accepts only Blanc Player\'s artifacts', () => {
  assert.equal(updateBelongsTo(info('Blanc-Player-1.54.0-arm64-mac.zip'), 'player'), true);
  assert.equal(updateBelongsTo(info('Blanc-Player-Setup-1.54.0.exe'), 'player'), true);
  assert.equal(updateBelongsTo(info('Blanc-Player-1.54.0.AppImage'), 'player'), true);
  assert.equal(updateBelongsTo(info('Blanc-1.54.0-arm64-mac.zip'), 'player'), false);
  assert.equal(updateBelongsTo(info('Blanc-Setup-1.54.0.exe'), 'player'), false);
  assert.equal(updateBelongsTo(info('Blanc-Player-1.54.0-arm64-mac.zip', 'Blanc-1.54.0-arm64-mac.zip'), 'player'), false);
  assert.equal(updateBelongsTo({ version: '1.54.0', files: [] }, 'player'), false, 'no files is never Player\'s');
  assert.equal(updateBelongsTo(null, 'player'), false);
});

test('Blanc refuses Blanc Player\'s artifacts and keeps its own', () => {
  assert.equal(updateBelongsTo(info('Blanc-1.54.0-arm64-mac.zip', 'Blanc-1.54.0-mac.zip'), 'blanc'), true);
  assert.equal(updateBelongsTo(info('Blanc-Setup-1.54.0.exe'), 'blanc'), true);
  assert.equal(updateBelongsTo(info('Blanc-1.54.0.AppImage'), 'blanc'), true);
  assert.equal(updateBelongsTo(info('Blanc-Player-1.54.0-arm64-mac.zip'), 'blanc'), false);
  assert.equal(updateBelongsTo({ ...info('Blanc-1.54.0.AppImage'), path: 'Blanc-Player-1.54.0.AppImage' }, 'blanc'), false);
});

test('a URL with a directory is judged by its file name', () => {
  assert.equal(updateBelongsTo(info('https://example.test/feed/Blanc-Player-1.54.0-arm64-mac.zip'), 'player'), true);
  assert.equal(updateBelongsTo(info('https://example.test/Blanc-Player-x/Blanc-1.54.0.zip'), 'player'), false);
});
