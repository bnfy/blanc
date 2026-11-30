// Blanc Player's Windows uninstall key (player_handoff_win.cc) is the one
// electron-builder writes for build/player.config.cjs's app ID: a UUID v5 of
// "me.bnfy.blanc.player" in electron-builder's namespace
// (app-builder-lib NsisTarget.js, ELECTRON_BUILDER_NS_UUID).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function uuidV5(name, namespace) {
  const ns = Buffer.from(namespace.replace(/-/g, ''), 'hex');
  const hash = crypto.createHash('sha1').update(Buffer.concat([ns, Buffer.from(name, 'utf8')])).digest();
  const bytes = hash.subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

test('the Windows lookup reads the uninstall key electron-builder writes for Blanc Player', () => {
  const key = uuidV5('me.bnfy.blanc.player', '50e065bc-3134-11e6-9bab-38c9862bdaf3');
  // Electron Blanc's, computed the same way, as a check on the derivation.
  assert.equal(uuidV5('me.bnfy.bowser', '50e065bc-3134-11e6-9bab-38c9862bdaf3'), 'd1c6144d-fb14-5359-a6e8-f36e613cf0f4');
  const source = fs.readFileSync(path.join(root, 'blanc/browser/ui/player_handoff_win.cc'), 'utf8');
  assert.match(source, new RegExp(`Uninstall\\\\\\\\${key}"`));
  assert.equal(key, '00191a1f-3e00-50bf-8b77-4eb452c0a7ec');
});
