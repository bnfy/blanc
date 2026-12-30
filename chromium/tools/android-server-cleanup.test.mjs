// The build server's daily cleanup: what it may remove, and that everything else stays.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {clean, inUse, plan, stamp} from '../android/server/cleanup.mjs';

const now = Date.UTC(2026, 11, 30, 5, 15);
function tree(files) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-cleanup-')));
  for (const file of files) {
    fs.mkdirSync(path.join(root, path.dirname(file)), {recursive: true});
    fs.writeFileSync(path.join(root, file), file);
  }
  return root;
}
const all = root => fs.readdirSync(root, {recursive: true, withFileTypes: true}).filter(e => e.isFile())
  .map(e => path.relative(root, path.join(e.parentPath, e.name))).sort();
const run = (root, options = {}) => clean({root, remove: true, now, open: [], log: () => {}, ...options});

test('applies keep their newest three source copies, the last day\'s, and every backup', () => {
  const names = ['20261220-100000', '20261221-100000', '20261227-100000', '20261229-080000', '20261229-120000', '20261229-180000', '20261229-190000'];
  const root = tree([...names.flatMap(n => [`android/dev-tree/apply-${n}/export/chromium/a`, `android/dev-tree/apply-${n}/backup/journal.json`]),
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

test('desktop nights lose apps only when old and not among the newest three that have any', () => {
  const list = files => folder => [...new Set(files.filter(f => f.startsWith(folder + '/')).map(f => f.slice(folder.length + 1).split('/')[0]))];
  const app = n => `linux/nightly-${n}/prototype-x64/blanc-linux-x64-candidate.tar.gz`;
  const files = ['20261101-0400', '20261102-0400', '20261103-0400', '20261104-0400'].map(app);
  const others = ['linux/nightly-20261230-0400/server-result.json', 'linux/nightly-20261101-0400/server-result.json',
    'linux/beta-918-x64/blanc-linux-beta-x64-918-candidate.tar.gz', 'linux/manual-1/blanc-linux-x64-candidate.tar.gz',
    'windows/nightly-20261001-0400/beta/blanc-windows-candidate.zip', 'linux/plans/a.log'];
  assert.deepEqual(plan({list: list([...files, ...others]), lastPass: null, now}), [app('20261101-0400')]);
  assert.deepEqual(plan({list: list(files), lastPass: null, now: Date.UTC(2026, 10, 10)}), []);
});

test('links and files in use stay, and a dry run removes nothing', () => {
  const names = ['20261201-100000', '20261202-100000', '20261203-100000', '20261204-100000', '20261205-100000'];
  const files = names.map(n => `android/dev-tree/apply-${n}/export/a`);
  let root = tree(files);
  run(root, {remove: false});
  assert.deepEqual(all(root), files);
  run(root, {open: [path.join(root, files[0])]});
  assert.deepEqual(all(root), files.filter((_, i) => i !== 1));
  fs.rmSync(root, {recursive: true});

  root = tree([...files.slice(1), 'precious/a']);
  fs.mkdirSync(path.join(root, `android/dev-tree/apply-${names[0]}`));
  fs.symlinkSync(path.join(root, 'precious'), path.join(root, `android/dev-tree/apply-${names[0]}/export`));
  run(root);
  assert.ok(fs.existsSync(path.join(root, 'precious/a')));
  fs.rmSync(root, {recursive: true});
});

test('only exact folder names count, and "in use" means at or below', () => {
  assert.equal(stamp('apply-20261229-1806', /^apply-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/), null);
  assert.equal(inUse('/a/export', ['/a/export-2/x']), false);
  assert.equal(inUse('/a/export', ['/a/export/x']), true);
});
