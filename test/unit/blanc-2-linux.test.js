'use strict';

// Blanc 2 on Linux is a package: Blanc 1 shows how to install it, and once it
// is there, which older file can go. It runs nothing and deletes nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { englishT: t } = require('../support/english-t');
const { PROGRAMS, isInstalled, openLauncher, packageFamily, installedNoticeDue, showInstructions, showInstalled } = require('../../src/main/blanc-2-linux');
const { ASK_AGAIN_MS } = require('../../src/main/blanc-2-offer');

test('the system says which kind of package it takes', () => {
  for (const [text, family] of [
    ['NAME="Ubuntu"\nID=ubuntu\nID_LIKE=debian\n', 'deb'],
    ['ID=debian\n', 'deb'],
    ['ID="linuxmint"\nID_LIKE="ubuntu debian"\n', 'deb'],
    ["ID='pop'\nID_LIKE='ubuntu debian'\n", 'deb'],
    ['ID=fedora\n', 'rpm'],
    ['ID="rocky"\nID_LIKE="rhel centos fedora"\n', 'rpm'],
    ['ID=arch\n', null],
    ['ID="opensuse-tumbleweed"\nID_LIKE="opensuse suse"\n', null],
    ['PRETTY_NAME="not debian"\nVARIANT_ID=debian\n', null],
    ['', null], [null, null],
  ]) assert.equal(packageFamily(text), family, String(text));
});

test('Blanc 2 is installed only when both its launcher and its browser can run', { skip: process.platform === 'win32' }, (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-2-linux-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const make = (name, mode) => { const file = path.join(root, name); fs.writeFileSync(file, '#!/bin/sh\n', { mode }); return file; };
  const good = make('good', 0o755);
  const folder = path.join(root, 'folder');
  const broken = path.join(root, 'broken');
  fs.mkdirSync(folder);
  fs.symlinkSync(path.join(root, 'gone'), broken);
  assert.equal(isInstalled([good, good]), true);
  for (const bad of [make('plain', 0o644), folder, broken, path.join(root, 'missing')]) {
    assert.equal(isInstalled([good, bad]), false, bad);
    assert.equal(isInstalled([bad, good]), false, bad);
  }
  assert.deepEqual(PROGRAMS, ['/opt/bnfy/blanc/chrome', '/usr/bin/blanc']);
});

test('opening Blanc 2 says at once whether it started', async () => {
  const { spawn } = require('node:child_process');
  assert.equal(openLauncher({ spawn, env: process.env, launcher: '/nowhere/blanc' }), false);
  const calls = [];
  const child = Object.assign(new (require('node:events').EventEmitter)(), { pid: 7, unref() { calls.push('unref'); } });
  assert.equal(openLauncher({ spawn: (...args) => { calls.push(args); return child; }, env: { A: '1' } }), true);
  assert.deepEqual(calls, [['/usr/bin/blanc', [], { detached: true, stdio: 'ignore', env: { A: '1' } }], 'unref']);
  child.emit('error', new Error('late')); // nobody is left to tell
});

function dialogs(response) {
  const seen = { dialog: null, copied: [], downloads: 0, opened: 0 };
  return {
    seen,
    options: {
      t, showDialog: async (options) => { seen.dialog = options; return { response }; },
      copy: (text) => seen.copied.push(text), openDownload: () => { seen.downloads += 1; }, openBlanc2: () => { seen.opened += 1; },
    },
  };
}
const at = 'https://github.com/bnfy/blanc/releases/download/v2.0.0/';
const offer = { packages: { deb: `${at}blanc_161.0.8219.990-1_amd64.deb`, rpm: `${at}blanc-161.0.8219.990-1.x86_64.rpm` } };
const DNF = `sudo dnf install ${offer.packages.rpm}`;
const words = { intro: 'Intro.', notes: ['Note one.', 'Note two.'] };

test('it shows the command for this system, and copying it runs nothing', async () => {
  const { seen, options } = dialogs(0);
  await showInstructions({ ...options, ...words, offer, family: 'rpm' });
  assert.equal(seen.dialog.message, 'Blanc 2 is ready for you');
  assert.equal(seen.dialog.detail, 'Intro.\n\nBlanc 2 comes as a package. Install it with this command, then open it from your apps menu.\n\n'
    + `${DNF}\n\nNote one.\n\nNote two.`);
  assert.deepEqual(seen.dialog.buttons, ['Copy Command', 'Open Download Page', 'Not Now']);
  assert.equal(seen.dialog.cancelId, 2);
  assert.deepEqual(seen.copied, [DNF]);
  const debian = dialogs(0);
  await showInstructions({ ...debian.options, ...words, offer, family: 'deb' });
  assert.deepEqual(debian.seen.copied, [`wget -O blanc.deb ${offer.packages.deb} && sudo apt install ./blanc.deb`]);
  assert.equal(seen.downloads, 0);
});

test('Open Download Page and Not Now do just that', async () => {
  const download = dialogs(1);
  await showInstructions({ ...download.options, ...words, offer, family: 'deb' });
  assert.deepEqual([download.seen.downloads, download.seen.copied], [1, []]);
  const later = dialogs(2);
  await showInstructions({ ...later.options, ...words, offer, family: 'deb' });
  assert.deepEqual([later.seen.downloads, later.seen.copied], [0, []]);
});

test('an unknown system gets no command, only the Download page', async () => {
  const { seen, options } = dialogs(0);
  await showInstructions({ ...options, ...words, offer, family: null });
  assert.equal(seen.dialog.detail, 'Intro.\n\nBlanc 2 comes as a package. Get it from the Download page, then open it from your apps menu.\n\nNote one.\n\nNote two.');
  assert.deepEqual(seen.dialog.buttons, ['Open Download Page', 'Not Now']);
  assert.equal(seen.dialog.cancelId, 1);
  assert.deepEqual([seen.downloads, seen.copied], [1, []]);
});

test('once Blanc 2 is installed it names the older file and can open Blanc 2', async () => {
  const { seen, options } = dialogs(0);
  await showInstalled({ ...options, appImage: '/home/a/Apps/Blanc-1.57.0.AppImage' });
  assert.equal(seen.dialog.message, 'Blanc 2 is installed');
  assert.equal(seen.dialog.detail, 'You can delete this older Blanc file: /home/a/Apps/Blanc-1.57.0.AppImage');
  assert.deepEqual(seen.dialog.buttons, ['Open Blanc 2', 'Not Now']);
  assert.equal(seen.dialog.cancelId, 1);
  assert.equal(seen.opened, 1);
  const later = dialogs(1);
  await showInstalled({ ...later.options, appImage: undefined });
  assert.equal(later.seen.opened, 0);
  assert.equal(later.seen.dialog.detail, undefined, 'no file to name');
});

test('it says so at launch once a week, only for the AppImage', () => {
  const due = { platform: 'linux', appImage: '/a.AppImage', installed: true, askedAt: 0, now: 1e12 };
  assert.equal(installedNoticeDue(due), true);
  for (const change of [{ platform: 'darwin' }, { appImage: undefined }, { installed: false }, { askedAt: 1e12 - ASK_AGAIN_MS + 1 }]) {
    assert.equal(installedNoticeDue({ ...due, ...change }), false, JSON.stringify(change));
  }
  assert.equal(installedNoticeDue({ ...due, askedAt: 1e12 - ASK_AGAIN_MS }), true);
  assert.equal(installedNoticeDue({ ...due, askedAt: 1e12 + 5 }), true, 'a clock set back does not silence it');
});
