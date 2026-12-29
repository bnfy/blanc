'use strict';
// Blanc Player is never a browser (spec 2026-11-29): its packaged Info.plist
// claims no URL scheme and no document type, and the after-pack hook checks
// that instead of Blanc's browser role, and skips Blanc's icon catalog.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { verifyNoBrowserRole } = require('../../scripts/verify-packaged-browser-role');

test('a bundle with no schemes and no document types passes', () => {
  assert.doesNotThrow(() => verifyNoBrowserRole({ CFBundleIdentifier: 'me.bnfy.blanc.player' }));
});

test('any URL scheme or document type fails', () => {
  assert.throws(() => verifyNoBrowserRole({ CFBundleURLTypes: [{ CFBundleURLSchemes: ['http', 'https'] }] }), /scheme/);
  assert.throws(() => verifyNoBrowserRole({ CFBundleURLTypes: [{ CFBundleURLSchemes: ['blanc-import'] }] }), /scheme/);
  assert.throws(() => verifyNoBrowserRole({ CFBundleDocumentTypes: [{ LSItemContentTypes: ['public.html'] }] }), /document/);
});

test('the after-pack hook checks Player for no browser role and skips the icon catalog', () => {
  const hook = fs.readFileSync(path.join(__dirname, '../../scripts/after-pack-app-icons.js'), 'utf8');
  assert.match(hook, /context\.packager\.appInfo\.id === 'me\.bnfy\.blanc\.player'/);
  const branch = hook.slice(hook.indexOf("if (player) {"), hook.indexOf('const workDir'));
  assert.match(branch, /verifyPackagedNoBrowserRole\(macAppPath\);\s*return;/);
  assert.match(hook, /verifyPackagedBrowserRole\(macAppPath\)/);
});
