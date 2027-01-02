import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

// split-install.sh installs a gates bundle the way Google Play does (bundletool's split set for the
// connected device) and runs the blocking scenario on that install. Beta.8 passed every gate on a
// single APK while Play's split install left the blocker without its assets.
const script = new URL('../tests/android/split-install.sh', import.meta.url);
const runner = new URL('../tests/android/acceptance/run.sh', import.meta.url);

function fixture({serial = 'emulator-5554', paths = 'package:/data/app/me.bnfy.blanc/base.apk\npackage:/data/app/me.bnfy.blanc/split_chrome.apk\n', acceptance = 0} = {}) {
  assert.ok(fs.existsSync(script), 'split-install.sh exists');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'split-install-'));
  const write = (name, text, mode) => { const dest = path.join(home, name); fs.mkdirSync(path.dirname(dest), {recursive: true}); fs.writeFileSync(dest, text, mode ? {mode} : {}); };
  write('repo/chromium/tests/android/split-install.sh', fs.readFileSync(script), 0o755);
  write('repo/chromium/tests/android/acceptance/run.sh', `#!/bin/bash\necho "acceptance $*" >> "$TRACE"\nexit ${acceptance}\n`, 0o755);
  const src = 'chromium-android/src';
  write(`${src}/third_party/jdk/current/bin/java`, `#!/bin/bash\necho "java $*" >> "$TRACE"\necho "\${ANDROID_ADB_SERVER_PORT:-shared} \${ADB_LOCAL_TRANSPORT_MAX_PORT:-all}" >> "$TRACE.server"\nfor a in "$@"; do case "$a" in --output=*) echo apks > "\${a#--output=}";; esac; done\n`, 0o755);
  write(`${src}/third_party/android_build_tools/bundletool/cipd/bundletool.jar`, 'fixture jar');
  write(`${src}/build/android/chromium-debug.keystore`, 'fixture keystore');
  write(`${src}/third_party/android_sdk/public/platform-tools/adb`, `#!/bin/bash\ncase "$*" in kill-server|start-server) echo "\${ANDROID_ADB_SERVER_PORT:-shared} $* \${ADB_LOCAL_TRANSPORT_MAX_PORT:-}" >> "$TRACE.adb"; exit 0;; esac\necho "adb $*" >> "$TRACE"\ncase "$*" in *"pm path"*) printf '${paths.replace(/\n/g, '\\n')}';; esac\n`, 0o755);
  write('gates.aab', 'fixture bundle');
  const r = spawnSync('bash', [path.join(home, 'repo/chromium/tests/android/split-install.sh'), path.join(home, 'gates.aab'), path.join(home, 'evidence')],
    {encoding: 'utf8', env: {...process.env, HOME: home, TRACE: path.join(home, 'trace'), ANDROID_SERIAL: serial, BLANC_ANDROID_PACKAGE: 'me.bnfy.blanc'}});
  const apksLeft = fs.existsSync(path.join(home, 'evidence/gates.apks'));
  const trace = fs.existsSync(path.join(home, 'trace')) ? fs.readFileSync(path.join(home, 'trace'), 'utf8') : '';
  const read = name => fs.existsSync(path.join(home, name)) ? fs.readFileSync(path.join(home, name), 'utf8').trim().split('\n').map(line => line.trim()) : [];
  const servers = read('trace.server'), adbServer = read('trace.adb');
  fs.rmSync(home, {recursive: true, force: true});
  return {...r, trace, apksLeft, servers, adbServer};
}

test('split install uninstalls, installs the device split set, checks the chrome split, then runs blocking without reinstalling', () => {
  const r = fixture();
  assert.equal(r.status, 0, r.stderr);
  const lines = r.trace.trim().split('\n');
  assert.match(lines[0], /^adb -s emulator-5554 uninstall me\.bnfy\.blanc$/);
  assert.match(lines[1], /^java -jar \S+bundletool\.jar build-apks --bundle=\S+gates\.aab --output=\S+evidence\/gates\.apks --connected-device --device-id=emulator-5554 /);
  assert.match(lines[1], /--ks=\S+chromium-debug\.keystore/);
  assert.match(lines[1], / --overwrite( |$)/);
  assert.match(lines[2], /^java -jar \S+bundletool\.jar install-apks --apks=\S+evidence\/gates\.apks --device-id=emulator-5554 /);
  assert.match(lines[3], /^adb -s emulator-5554 shell pm path me\.bnfy\.blanc$/);
  assert.match(lines[4], /^acceptance --installed \S+evidence\/acceptance --tags @F12-1$/);
  assert.equal(lines.length, 5);
  assert.equal(r.apksLeft, false, 'the 300 MB split set is removed once installed');
});
// bundletool opens every listed emulator's console, so one that has stopped answering (emulator-5556,
// December 30 and 31, 2026) timed out the install on emulator-5554.
test('bundletool gets its own adb server that looks no further than the gate emulator, and it is stopped afterwards', () => {
  const r = fixture();
  assert.deepEqual(r.servers, ['5041 5555', '5041 5555']);
  assert.deepEqual(r.adbServer, ['5041 kill-server 5555', '5041 start-server 5555', '5041 kill-server 5555']);
  const failed = fixture({paths: 'package:/data/app/me.bnfy.blanc/base.apk\n'});
  assert.equal(failed.adbServer.at(-1), '5041 kill-server 5555', 'a failed install stops its server too');
});
test('a phone keeps the shared adb server', () => {
  const r = fixture({serial: 'R5CT1234567'});
  assert.deepEqual(r.servers, ['shared all', 'shared all']);
  assert.deepEqual(r.adbServer, []);
});
test('an install without the chrome split fails before the blocking scenario', () => {
  const r = fixture({paths: 'package:/data/app/me.bnfy.blanc/base.apk\n'});
  assert.notEqual(r.status, 0); assert.match(r.stderr, /split_chrome\.apk/); assert.doesNotMatch(r.trace, /^acceptance/m);
});
test('a failing blocking scenario fails the split install', () => { assert.notEqual(fixture({acceptance: 1}).status, 0); });
test('the acceptance runner skips its own install for an already installed app', () => {
  const text = fs.readFileSync(runner, 'utf8');
  assert.match(text, /if \[ "\$APK" != --installed \]; then adb install -r "\$APK" >\/dev\/null; fi/);
});
