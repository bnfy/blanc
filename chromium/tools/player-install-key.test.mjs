// The key Blanc trusts for Blanc Player's install file is the one that signs it.
import assert from 'node:assert/strict';
import {createPublicKey, verify} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(root, file));
const header = read('chromium/blanc/browser/ui/player_install_key.h').toString();
const notice = read('chromium/blanc/browser/ui/protected_media.inc').toString();

test('the pinned key is the raw key in build/player-install-key.pub', () => {
  assert.match(header, /kPlayerInstallKeyPinned = true;/);
  const list = header.match(/kPlayerInstallPublicKey\[32\] = \{([^}]*)\}/)[1];
  const pinned = Buffer.from(list.split(',').map((value) => Number(value.trim())));
  const raw = createPublicKey(read('build/player-install-key.pub')).export({format: 'der', type: 'spki'}).subarray(-32);
  assert.equal(pinned.length, 32);
  assert.deepEqual(pinned, raw);
});

test('the published install file is signed by it and offers the platforms Blanc installs on', () => {
  const bytes = read('site/public/player-install.json');
  const signature = Buffer.from(read('site/public/player-install.json.sig').toString().trim(), 'base64');
  assert.ok(verify(null, bytes, createPublicKey(read('build/player-install-key.pub')), signature));
  assert.deepEqual(Object.keys(JSON.parse(bytes).files).sort(), ['mac-arm64', 'windows-x64']);
});

test('Player is public on the Mac and Windows only while it has no Linux version', () => {
  assert.match(notice, /constexpr bool kBlancPlayerPublic = BUILDFLAG\(IS_MAC\) \|\| BUILDFLAG\(IS_WIN\);/);
});
