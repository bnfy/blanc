// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// Updating Blanc with Sync on. Android keeps scheduled jobs across an app update, by number, so a
// phone's saved background Sync must still be Sync in the new build. Chromium 160 gave Sync's number
// (120) to its own in-app update restart; TaskIds in the new build decides what the saved job runs.
// Installs the old build, turns Sync on, updates over it, and runs the saved job before any window
// opens. Both builds are debug builds of the same key. ANDROID_SERIAL names the emulator.
//
//   node chromium/tests/android/update-sync.mjs --from <old.apk> --apk <new.apk> --evidence <dir>
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {Device, PACKAGE, adb, sleep, startFixtures} from './acceptance/support/device.mjs';
import {startWorker, useWorker, value} from './support/sync-device.mjs';

const require = createRequire(import.meta.url);
const {peer} = require('./support/sync-peer.cjs');
const JOB = '120', SERVICE = 'BackgroundTaskJobService';
const BEFORE = 'https://before.example/', LATER = 'https://later.example/', AFTER = 'https://after.example/';

const option = name => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
const from = option('--from'), apk = option('--apk'), evidence = option('--evidence');
if (!from || !apk || !evidence) { console.error('Usage: update-sync.mjs --from <old.apk> --apk <new.apk> --evidence <dir>'); process.exit(2); }
fs.mkdirSync(evidence, {recursive: true});

const version = () => /versionName=(\S+)/.exec(adb('shell', 'dumpsys', 'package', PACKAGE))?.[1];
const running = () => { try { return Boolean(adb('shell', 'pidof', PACKAGE).trim()); } catch { return false; } };
const jobs = name => {
  const dump = adb('shell', 'dumpsys', 'jobscheduler', PACKAGE);
  fs.writeFileSync(path.join(evidence, `jobs-${name}.txt`), dump);
  return [...dump.matchAll(/^\s+JOB \S*\/(\d+): .*$/gm)].filter(([line]) => line.includes(SERVICE)).map(([, id]) => id);
};
const stored = () => adb('shell', 'run-as', PACKAGE, 'cat', 'app_chrome/blanc_sync/bookmarks.json');
const has = (list, url) => [...list].some(item => item.url === url);
const problems = [];
const step = (name, ok, detail = '') => {
  console.log(`${ok ? 'pass' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) problems.push(name);
};

const stopFixtures = startFixtures();
let worker;
try {
  try { adb('uninstall', PACKAGE); } catch {} // not installed
  adb('install', from);
  worker = await startWorker();
  useWorker(worker);
  adb('logcat', '-c');
  const d = new Device();
  await d.reset();
  const old = version();
  const device = peer('Studio', worker.url);
  if (!(await device.sync.startNew({handle: 'tester'})).ok) throw Error('peer account');
  device.module('bookmarks').saveFavorite(BEFORE, 'Before');
  await device.pass();
  await worker.quiet();
  device.sync.resetRequestWindowForTest();
  const {code} = await device.sync.beginPairing();
  await value('sync.joinWithCode', [code]);
  step('Sync is on in the old build', has(await value('bookmarks.listBookmarks'), BEFORE), old);
  step(`the old build saved job ${JOB}`, jobs('before').includes(JOB));

  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
  sleep(2);
  adb('install', '-r', apk);
  step('the update is installed and no window has opened', version() !== undefined, `${old} to ${version()}`);
  sleep(5);
  step(`job ${JOB} is still scheduled after the update`, jobs('updated').includes(JOB));

  await worker.quiet();
  device.sync.resetRequestWindowForTest();
  device.module('bookmarks').saveFavorite(LATER, 'Later');
  await device.pass();
  await worker.quiet();
  step('the new Favorite is not on the phone yet', !stored().includes('later.example'));
  if (running()) adb('shell', 'am', 'kill', PACKAGE);
  adb('logcat', '-c');
  adb('shell', 'cmd', 'jobscheduler', 'run', '-f', PACKAGE, JOB);
  let brought = false;
  for (let i = 0; i < 40 && !brought; i++) { sleep(1); brought = stored().includes('later.example'); }
  const log = adb('logcat', '-d');
  fs.writeFileSync(path.join(evidence, 'job-logcat.txt'), log);
  step('the job saved by the old build ran Sync in the new one', brought);
  step('nothing crashed', !/FATAL EXCEPTION|Fatal signal/.test(log));
  const top = adb('shell', 'dumpsys', 'activity', 'activities').split('\n').find(line => /topResumedActivity|mResumedActivity/.test(line)) ?? '';
  step('it opened no window', !top.includes(PACKAGE), top.trim().slice(0, 120));

  await d.launch();
  await worker.quiet();
  await value('sync.resetRequestWindowForTest');
  const list = await value('test.favorites');
  step('both Favorites show after the update', has(list, BEFORE) && has(list, LATER));
  await value('bookmarks.saveFavorite', [AFTER, 'After']);
  await value('sync.syncNow', [], 120);
  await worker.quiet();
  device.sync.resetRequestWindowForTest();
  await device.pass();
  step('a Favorite added after the update reaches the other device', has(device.module('bookmarks').listBookmarks(), AFTER));
  const after = jobs('after');
  step(`job ${JOB} is scheduled once`, after.filter(id => id === JOB).length === 1, after.join(' '));
} catch (error) {
  step('the check ran to the end', false, error.message);
} finally {
  worker?.stop();
  stopFixtures();
}
fs.writeFileSync(path.join(evidence, 'update-sync.json'), JSON.stringify({problems, from, apk, checkedAt: new Date().toISOString()}, null, 2) + '\n');
console.log(problems.length ? `Update with Sync on: FAIL (${problems.length})` : 'Update with Sync on: pass');
process.exit(problems.length ? 1 : 0);
