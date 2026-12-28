// Blanc 1's updater installs a ZIP, never a disk image, so a 2.x release for
// the Mac carries the finished app both ways.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {run} from './native.mjs';
import {packMoveZip} from './mac-move-zip.mjs';

const mac = {skip: process.platform !== 'darwin' && 'needs macOS tools'};
const codeHash = app => /^CDHash=(.+)$/m.exec(run('/usr/bin/codesign', ['--display', '--verbose=4', app], undefined, {stream: 'stderr'}))[1];

// A small real app, signed without a certificate. |tools| answers what only a
// notarized app could: its team and its ticket.
function make(t, {id = 'me.bnfy.bowser', version = '2.0.0', team = 'XYGUCY4498', authority = 'Developer ID Application: Bananify', stapled = true, after} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-move-zip-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const app = path.join(root, 'Blanc.app');
  fs.mkdirSync(path.join(app, 'Contents/MacOS'), {recursive: true});
  fs.copyFileSync('/usr/bin/true', path.join(app, 'Contents/MacOS/Blanc'));
  fs.writeFileSync(path.join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${id}</string><key>CFBundleExecutable</key><string>Blanc</string>
<key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>`);
  fs.mkdirSync(path.join(app, 'Contents/Resources'));
  fs.writeFileSync(path.join(app, 'Contents/Resources/file'), 'x');
  fs.symlinkSync('file', path.join(app, 'Contents/Resources/link'));
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], {stdio: 'ignore'});
  after?.(app);
  const tools = (command, args, ...rest) => {
    if (command === '/usr/bin/xcrun') { if (!stapled) throw Error('stapler failed'); return ''; }
    const answer = run(command, args, ...rest);
    return args.includes('--verbose=4') ? answer.replace(/^TeamIdentifier=.*$/m, `TeamIdentifier=${team}`) + `\nAuthority=${authority}\n` : answer;
  };
  return {app, root, tools, output: path.join(root, `Blanc-${version}-mac-arm64.zip`)};
}

test('the ZIP holds the same signed app, links included', mac, t => {
  const {app, root, tools, output} = make(t);
  const packed = packMoveZip({app, output, run: tools});
  const bytes = fs.readFileSync(output);
  assert.deepEqual(packed, {size: bytes.length, sha512: createHash('sha512').update(bytes).digest('base64')});
  const out = path.join(root, 'out');
  execFileSync('/usr/bin/ditto', ['-x', '-k', output, out]);
  assert.deepEqual(fs.readdirSync(out), ['Blanc.app']);
  const unpacked = path.join(out, 'Blanc.app');
  run('/usr/bin/codesign', ['--verify', '--deep', '--strict', unpacked]);
  assert.equal(codeHash(unpacked), codeHash(app));
  assert.equal(fs.readlinkSync(path.join(unpacked, 'Contents/Resources/link')), 'file');
});

test('it refuses an app Blanc 1 could not become', mac, t => {
  for (const [change, reason] of [
    [{stapled: false}, /stapler/], [{team: 'ABCDE12345'}, /team/], [{authority: 'Apple Development: someone'}, /Developer ID/],
    [{id: 'me.bnfy.blanc.beta'}, /me\.bnfy\.bowser/], [{version: '1.57.0'}, /2\.0\.0 or later/],
    [{after: app => fs.writeFileSync(path.join(app, 'Contents/Resources/file'), 'changed')}, /./],
  ]) {
    const {app, tools, output} = make(t, change);
    assert.throws(() => packMoveZip({app, output, run: tools}), reason, JSON.stringify(change));
    assert.equal(fs.existsSync(output), false, 'no file is left behind');
  }
});

test('the name is the one Blanc 1 looks for, and nothing is overwritten', mac, t => {
  const {app, root, tools, output} = make(t);
  assert.throws(() => packMoveZip({app, output: path.join(root, 'Blanc-2.0.0-mac.zip'), run: tools}), /Blanc-2\.0\.0-mac-arm64\.zip/);
  fs.writeFileSync(output, 'earlier');
  assert.throws(() => packMoveZip({app, output, run: tools}), /exists/);
  assert.equal(fs.readFileSync(output, 'utf8'), 'earlier');
});
