// The build server's daily cleanup: what it may remove, and that everything else stays.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {clean, inUse, named, stamp} from '../android/server/cleanup.mjs';

const now = Date.UTC(2026, 11, 30, 5, 15);
function tree(files) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-cleanup-')));
  for (const file of files) {
    fs.mkdirSync(path.join(root, path.dirname(file)), {recursive: true});
    fs.writeFileSync(path.join(root, file), file.endsWith('/result.json') ? '{"verdict": "pass"}' : file);
  }
  return root;
}
const all = root => fs.readdirSync(root, {recursive: true, withFileTypes: true}).filter(e => e.isFile())
  .map(e => path.relative(root, path.join(e.parentPath, e.name))).sort();
const run = (root, options = {}) => clean({root, remove: true, now, open: () => [], log: () => {}, ...options});

test('applies keep their newest three source copies, the last day\'s, and every backup', () => {
  const names = ['20261220-100000', '20261221-100000', '20261227-100000', '20261229-080000', '20261229-120000', '20261229-180000', '20261229-190000'];
  const root = tree([...names.flatMap(n => [`android/dev-tree/apply-${n}/export/chromium/a`, `android/dev-tree/apply-${n}/backup/journal.json`, `android/dev-tree/apply-${n}/previous-map.json`]),
    'android/dev-tree/a160-20261227-1200/export/a', 'android/dev-tree/notes.log']);
  run(root);
  assert.deepEqual(all(root).filter(f => f.includes('/export/')), ['android/dev-tree/a160-20261227-1200/export/a',
    ...names.slice(3).map(n => `android/dev-tree/apply-${n}/export/chromium/a`)]);
  assert.equal(all(root).filter(f => f.endsWith('journal.json')).length, names.length);
  assert.ok(all(root).includes('android/dev-tree/notes.log'));
  fs.rmSync(root, {recursive: true});
});

const night = n => ['result.json', 'ChromePublic.apk', 'ChromePublic.aab', 'gate/acceptance.log', 'attempt/source/a', 'attempt/backup/b'].map(f => `android/nightly/${n}/${f}`);
const nights = Array.from({length: 9}, (_, i) => `202612${21 + i}-0600`);

test('Android nightlies keep the newest five and the last pass whole, and every result', () => {
  const root = tree([...nights.flatMap(night), 'android/nightly/LAST-PASS']);
  fs.writeFileSync(path.join(root, 'android/nightly/LAST-PASS'), '20261222-0600\n');
  run(root);
  const whole = nights.filter(n => night(n).every(f => fs.existsSync(path.join(root, f))));
  assert.deepEqual(whole, ['20261222-0600', ...nights.slice(4)]);
  for (const n of nights) for (const f of ['result.json', 'gate/acceptance.log', 'attempt/backup/b']) assert.ok(fs.existsSync(path.join(root, 'android/nightly', n, f)));
  assert.equal(fs.existsSync(path.join(root, 'android/nightly/20261221-0600/ChromePublic.apk')), false);
  fs.rmSync(root, {recursive: true});
});

test('no Android nightly is touched when the last pass is unknown', () => {
  for (const last of [null, '', '20261101-0600']) {
    const root = tree(nights.flatMap(night)), before = all(root);
    if (last !== null) fs.writeFileSync(path.join(root, 'android/nightly/LAST-PASS'), last);
    const said = [];
    run(root, {log: line => said.push(line)});
    assert.deepEqual(all(root).filter(f => !f.endsWith('LAST-PASS')), before);
    assert.match(said.join(), /none is touched/);
    fs.rmSync(root, {recursive: true});
  }
});

test('a file or link named like a nightly protects nothing and takes no place', () => {
  const root = tree([...nights.flatMap(night), 'android/nightly/20261230-0600', 'android/nightly/LAST-PASS', 'elsewhere/20261231-0600/a']);
  fs.symlinkSync(path.join(root, 'elsewhere/20261231-0600'), path.join(root, 'android/nightly/20261231-0600'));
  const before = all(root);
  for (const last of ['20261230-0600', '20261231-0600']) {
    fs.writeFileSync(path.join(root, 'android/nightly/LAST-PASS'), last);
    run(root);
    assert.deepEqual(all(root), before);
  }
  fs.writeFileSync(path.join(root, 'android/nightly/LAST-PASS'), nights[8]);
  run(root);
  for (const f of nights.slice(4).flatMap(night)) assert.ok(fs.existsSync(path.join(root, f)), f);
  assert.ok(fs.existsSync(path.join(root, 'elsewhere/20261231-0600/a')));
  fs.rmSync(root, {recursive: true});
});

test('Windows and Linux nights, releases and hand-made builds are never touched', () => {
  const files = ['linux/nightly-20260101-0400/prototype-x64/blanc-linux-x64-candidate.tar.gz', 'windows/nightly-20260101-0400/beta/blanc-windows-candidate.zip',
    'linux/beta-918-x64/a.tar.gz', 'android/release/android-v1.0.0-11/ChromePublic.aab', 'android/reader-gate/ChromePublic.apk'];
  const root = tree([...files, ...nights.flatMap(night), 'android/nightly/LAST-PASS']);
  fs.writeFileSync(path.join(root, 'android/nightly/LAST-PASS'), nights[8]);
  run(root);
  for (const f of files) assert.ok(fs.existsSync(path.join(root, f)), f);
  fs.rmSync(root, {recursive: true});
});

test('odd shapes stay, and count for nothing', () => {
  const names = ['20261201-100000', '20261202-100000', '20261203-100000'];
  // Three later applies stopped while copying: no previous-map.json yet.
  const files = [...names.flatMap(n => [`android/dev-tree/apply-${n}/export/a`, `android/dev-tree/apply-${n}/previous-map.json`]),
    ...['04', '05', '06'].map(d => `android/dev-tree/apply-202612${d}-100000/export/a`)];
  let root = tree(files);
  run(root);
  assert.deepEqual(all(root), files);
  fs.rmSync(root, {recursive: true});

  root = tree([...nights.flatMap(night), 'android/nightly/20261131-0600/ChromePublic.apk', 'android/nightly/20261120-0600/ChromePublic.apk/evidence', 'marker']);
  fs.writeFileSync(path.join(root, 'marker'), nights[8]);
  fs.symlinkSync(path.join(root, 'marker'), path.join(root, 'android/nightly/LAST-PASS'));
  const before = all(root);
  run(root);
  assert.deepEqual(all(root), before);
  fs.rmSync(path.join(root, 'android/nightly/LAST-PASS'));
  fs.writeFileSync(path.join(root, 'android/nightly/LAST-PASS'), nights[8]);
  run(root);
  for (const f of ['20261131-0600/ChromePublic.apk', '20261120-0600/ChromePublic.apk/evidence']) assert.ok(fs.existsSync(path.join(root, 'android/nightly', f)), f);
  assert.equal(fs.existsSync(path.join(root, 'android/nightly', nights[0], 'ChromePublic.apk')), false);
  fs.rmSync(root, {recursive: true});
});

test('links and files in use stay, and a dry run removes nothing', () => {
  const names = ['20261201-100000', '20261202-100000', '20261203-100000', '20261204-100000', '20261205-100000'];
  const files = names.map(n => `android/dev-tree/apply-${n}/export/a`), maps = names.map(n => `android/dev-tree/apply-${n}/previous-map.json`);
  const exports = root => all(root).filter(f => f.includes('/export/'));
  let root = tree([...files, ...maps]);
  run(root, {remove: false});
  assert.deepEqual(exports(root), files);
  // Opened while an earlier one was being removed.
  let asked = 0;
  run(root, {open: () => (asked++ ? [path.join(root, files[0])] : [])});
  assert.deepEqual(exports(root), files.filter((_, i) => i !== 1));
  fs.rmSync(root, {recursive: true});

  root = tree([...files.slice(1), ...maps, 'precious/a']);
  fs.symlinkSync(path.join(root, 'precious'), path.join(root, `android/dev-tree/apply-${names[0]}/export`));
  run(root);
  assert.ok(fs.existsSync(path.join(root, 'precious/a')));
  const link = `${root}-link`;
  fs.symlinkSync(root, link);
  assert.throws(() => run(link), /is a link/);
  fs.rmSync(link);
  fs.rmSync(root, {recursive: true});
});

test('an app that turns into a folder while the cleanup runs stays', () => {
  const root = tree([...nights.flatMap(night), 'android/nightly/LAST-PASS']), app = path.join(root, 'android/nightly', nights[0], 'ChromePublic.apk');
  fs.writeFileSync(path.join(root, 'android/nightly/LAST-PASS'), nights[8]);
  let swapped = false;
  run(root, {open: () => {
    if (!swapped) { fs.rmSync(app); fs.mkdirSync(app); fs.writeFileSync(path.join(app, 'evidence'), 'a'); swapped = true; }
    return [];
  }});
  assert.ok(fs.existsSync(path.join(app, 'evidence')));
  assert.equal(fs.existsSync(path.join(root, 'android/nightly', nights[0], 'ChromePublic.aab')), false);
  fs.rmSync(root, {recursive: true});
});

test('a last pass that did not pass protects nothing, so nothing goes', () => {
  for (const result of ['{"verdict": "fail"}', 'not JSON', null]) {
    const root = tree([...nights.flatMap(night), 'android/nightly/LAST-PASS']), record = path.join(root, 'android/nightly', nights[8], 'result.json');
    fs.writeFileSync(path.join(root, 'android/nightly/LAST-PASS'), nights[8]);
    if (result === null) fs.rmSync(record); else fs.writeFileSync(record, result);
    const before = all(root);
    run(root);
    assert.deepEqual(all(root), before);
    fs.rmSync(root, {recursive: true});
  }
});

test('no night goes once the last pass changes while the cleanup runs', () => {
  const root = tree([...nights.flatMap(night), 'android/nightly/LAST-PASS']), marker = path.join(root, 'android/nightly/LAST-PASS');
  fs.writeFileSync(marker, nights[8]);
  const before = all(root);
  run(root, {open: () => { fs.writeFileSync(marker, nights[0]); return []; }});
  assert.deepEqual(all(root), before);
  fs.rmSync(root, {recursive: true});
});

test('an app named on a running command line is in use', () => {
  const app = '/e/android/nightly/20261221-0600/ChromePublic.apk';
  for (const line of [`node\0gate.mjs\0--apk\0${app}\0`, `node\0--apk=${app}\0`, 'node\0--apk\0nightly/20261221-0600/ChromePublic.apk\0']) {
    assert.equal(inUse(app, named(line, '/e/android')), true, line);
  }
  assert.equal(inUse(app, named(`node\0${app}.sha256\0`, '/e')), false);

  const root = tree([app.slice(3)]), real = path.join(root, app.slice(3));
  fs.symlinkSync(path.dirname(real), path.join(root, 'latest'));
  assert.equal(inUse(real, named('node\0--apk\0ChromePublic.apk\0', path.dirname(real))), true);
  assert.equal(inUse(real, named(`node\0${path.join(root, 'latest/ChromePublic.apk')}\0`, '/')), true);
  fs.rmSync(root, {recursive: true});
});

test('only exact folder names count, and "in use" means at or below', () => {
  assert.equal(stamp('apply-20261229-1806', /^apply-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/), null);
  assert.equal(inUse('/a/export', ['/a/export-2/x']), false);
  assert.equal(inUse('/a/export', ['/a/export/x']), true);
});
