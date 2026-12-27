// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// What every emulator check starts from (tests/android/support/prepare-emulator.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {prepareEmulator} from '../tests/android/support/prepare-emulator.mjs';

// A device whose clock is `behind` ms behind this computer's. `stuck` ignores being set.
function device({behind = 0, emulator = true, stuck = false} = {}) {
  const calls = [];
  const adb = (...args) => {
    const command = args.slice(1).join(' ');
    calls.push(command);
    if (command === 'getprop ro.boot.qemu') return emulator ? '1\n' : '\n';
    if (command === 'date +%s%3N') return `${Date.now() - behind}\n`;
    const set = /^date -u @([\d.]+)$/.exec(command);
    if (set && !stuck) behind = Date.now() - Number(set[1]) * 1000;
    return '';
  };
  return {adb, calls, behind: () => behind, set: () => calls.filter(call => call.startsWith('date -u')).length};
}

test('a slow emulator clock is set to this computer\'s', () => {
  const slow = device({behind: 22_636});
  prepareEmulator(slow.adb);
  assert.ok(Math.abs(slow.behind()) < 100, `${slow.behind()} ms`);
  // Android would otherwise be free to put its own time back during the run.
  assert.ok(slow.calls.indexOf('settings put global auto_time 0') < slow.calls.findIndex(call => call.startsWith('date -u')));
  assert.ok(slow.calls.includes('settings put global auto_time 0'));
});
test('a fast one is too, and one that is right is left alone', () => {
  const fast = device({behind: -5_000});
  prepareEmulator(fast.adb);
  assert.ok(Math.abs(fast.behind()) < 100, `${fast.behind()} ms`);
  const right = device({behind: 20});
  prepareEmulator(right.adb);
  assert.equal(right.set(), 0);
});
test('a clock that can\'t be set stops the run', () => {
  assert.throws(() => prepareEmulator(device({behind: 20_000, stuck: true}).adb), /clock is 20\.\d s behind/);
});
test('the welcome card is kept away', () => {
  const emulator = device();
  prepareEmulator(emulator.adb);
  const touched = emulator.calls.indexOf('touch /data/local/tmp/blanc-walkthrough-off');
  assert.ok(touched >= 0 && emulator.calls.indexOf('chmod 644 /data/local/tmp/blanc-walkthrough-off') > touched);
});
test('an emulator is put online, so the network gate has something to see', () => {
  const emulator = device();
  prepareEmulator(emulator.adb);
  assert.ok(emulator.calls.includes('svc data enable'));
});
test('a phone is never changed', () => {
  const phone = device({behind: 20_000, emulator: false});
  prepareEmulator(phone.adb);
  assert.deepEqual(phone.calls, ['getprop ro.boot.qemu']);
});
test('every check that starts the fixtures starts from there, once adb is root', () => {
  const harness = fs.readFileSync(new URL('../tests/android/acceptance/support/device.mjs', import.meta.url), 'utf8');
  const start = harness.slice(harness.indexOf('export function startFixtures()'));
  assert.match(start.slice(0, start.indexOf('\n}\n')), /adb\('wait-for-device'\);\n  prepareEmulator\(adb\);/);
});
