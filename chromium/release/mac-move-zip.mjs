#!/usr/bin/env node
// The ZIP Blanc 1's updater installs on a Mac. It holds the finished app of a
// 2.x release, the same one the disk image holds, already signed, notarized and
// stapled; nothing here signs. Blanc 1 takes it only as an app with its own
// identity, and electron-updater picks it by the "arm64" in its name.
//
//   node chromium/release/mac-move-zip.mjs Blanc.app Blanc-2.0.0-mac-arm64.zip
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {TEAM} from './policy.mjs';
import * as native from './native.mjs';

const ID = 'me.bnfy.bowser';
const check = (ok, message) => { if (!ok) throw Error(message); };

// What a person's Mac will ask of the app, and what tells two copies apart.
function inspect(app, run) {
  run('/usr/bin/codesign', ['--verify', '--deep', '--strict', app]);
  const description = run('/usr/bin/codesign', ['--display', '--verbose=4', app], undefined, {stream: 'stderr'});
  const field = name => new RegExp(`^${name}=(.+)$`, 'm').exec(description)?.[1];
  check(field('TeamIdentifier') === TEAM, 'the app is signed by another team');
  check(/^Authority=Developer ID Application:/m.test(description), 'the app is not signed with a Developer ID');
  run('/usr/bin/xcrun', ['stapler', 'validate', app]);
  return field('CDHash');
}

/** Writes the ZIP and returns {size, sha512}, as scripts/blanc-2-offer.mjs on main computes them. */
export function packMoveZip({app, output, run = native.run}) {
  const plist = key => run('/usr/bin/plutil', ['-extract', key, 'raw', path.join(app, 'Contents/Info.plist')]).trim();
  check(path.basename(app) === 'Blanc.app', 'the app must be Blanc.app');
  check(plist('CFBundleIdentifier') === ID, `Blanc 1 can only become an app with its own id, ${ID}`);
  const version = plist('CFBundleShortVersionString');
  check(/^\d+\.\d+\.\d+$/.test(version) && Number(version.split('.')[0]) >= 2, 'the app must be Blanc 2.0.0 or later');
  check(path.basename(output) === `Blanc-${version}-mac-arm64.zip`, `the ZIP must be named Blanc-${version}-mac-arm64.zip`);
  check(!fs.existsSync(output), `${path.basename(output)} exists`);
  const hash = inspect(app, run);

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-move-zip-'));
  try {
    const packed = path.join(scratch, 'packed.zip'), unpacked = path.join(scratch, 'unpacked');
    run('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', app, packed]);
    run('/usr/bin/ditto', ['-x', '-k', packed, unpacked]);
    check(inspect(path.join(unpacked, 'Blanc.app'), run) === hash, 'the ZIP does not hold the same app');
    const bytes = fs.readFileSync(packed);
    fs.copyFileSync(packed, output, fs.constants.COPYFILE_EXCL);
    return {size: bytes.length, sha512: createHash('sha512').update(bytes).digest('base64')};
  } finally {
    fs.rmSync(scratch, {recursive: true, force: true});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const [app, output, ...rest] = process.argv.slice(2);
  check(app && output && !rest.length, 'Usage: mac-move-zip.mjs Blanc.app Blanc-<version>-mac-arm64.zip');
  console.log(JSON.stringify(packMoveZip({app: path.resolve(app), output: path.resolve(output)})));
}
