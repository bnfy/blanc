// Android's debug builds can serve Blanc's pages from a folder on the phone (--blanc-pages-dir),
// so a page or adapter change is checked without a build. Release and official builds compile it
// out, and only files the build embeds are ever read from disk.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pushPlan } from './android-pages-push.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

test('disk pages are compiled only where disk assets are on', () => {
  const disk = read('blanc/android/pages_resources/pages_disk.cc');
  assert.match(disk, /#if BUILDFLAG\(ENABLE_BLANC_DISK_ASSETS\)/);
  assert.match(disk, /"blanc-pages-dir"/);
  assert.match(disk, /if \(!IsServed\(path\)\)/, 'only embedded files are read from disk');
  assert.match(disk, /IsAbsolute\(\)/, 'a relative folder is ignored');
  assert.match(read('blanc/android/pages_resources/BUILD.gn'), /"\/\/blanc:buildflags"/);
  assert.match(read('blanc/config.gni'), /blanc_disk_assets = blanc_channel == "preview" && !is_official_build/);
  for (const args of ['release-arm64.gn', 'release-x64.gn']) {
    const text = read(`android/args/${args}`);
    assert.match(text, /^is_official_build = true$/m);
    assert.match(text, /^blanc_channel = "release"$/m);
  }
});

test('the pages UI reads disk off the UI thread and falls back to the embedded copy', () => {
  const ui = read('blanc/android/browser/blanc_pages_ui.cc');
  assert.match(ui, /pages_resources::DiskRoot\(\)/);
  assert.match(ui, /base::ThreadPool::PostTaskAndReplyWithResult\([\s\S]{0,200}base::MayBlock\(\)/);
  assert.match(ui, /pages_resources::ReadFromDisk\(root, name\)[\s\S]{0,120}pages_resources::Find\(name\)/);
});

test('the push plan lays files out as the build embeds them', () => {
  const plan = pushPlan(root);
  const keys = new Map(plan.map(entry => [entry.key, entry.source]));
  assert.equal(keys.get('android-pages-adapter.js'), path.join(root, 'blanc/android/pages-adapter/android-pages-adapter.js'));
  assert.equal(keys.get('android-start.css'), path.join(root, 'blanc/android/pages-adapter/android-start.css'));
  const pinned = JSON.parse(read('blanc/android/pages.json'));
  assert.equal(keys.get(pinned.files[0]), path.join(root, 'blanc/android/pages', pinned.files[0]));
  assert.equal(keys.get(`start/${pinned.start.files[0]}`), path.join(root, 'blanc/android/pages/start', pinned.start.files[0]));
  for (const { key, source } of plan) {
    assert.ok(fs.existsSync(source), `${key} has a source`);
    assert.doesNotMatch(key, /\.\.|^\//);
  }
});

test('the switch is added once and removed cleanly', async () => {
  const { withSwitch } = await import('./android-pages-push.mjs');
  assert.equal(withSwitch('', true), '_ --blanc-pages-dir=/data/local/tmp/blanc-pages\n');
  const gate = '_ --ignore-certificate-errors --blanc-pages-dir=/data/local/tmp/blanc-pages';
  assert.equal(withSwitch(gate, true), gate + '\n');
  assert.equal(withSwitch(gate, false), '_ --ignore-certificate-errors\n');
  const quoted = '_ --host-resolver-rules="MAP a  127.0.0.1" --blanc-pages-dir=/old';
  assert.equal(withSwitch(quoted, false), '_ --host-resolver-rules="MAP a  127.0.0.1"\n', 'quoted spacing is kept');
  assert.equal(withSwitch(withSwitch(quoted, true), true), withSwitch(quoted, true), 'adding twice changes nothing');
});

test('every gate clears pushed pages before it checks the APK', () => {
  const lib = read('tests/android/gate-lib.sh');
  assert.match(lib, /rm -rf \/data\/local\/tmp\/blanc-pages/);
  assert.match(lib, /--blanc-pages-dir=/);
  assert.match(lib, /^gate_clear_pushed_pages$/m, 'it runs when a gate sources the file');
  for (const gate of ['release-gate.sh', 'a5a-gate.sh', 'a5c-gate.sh']) {
    assert.match(read(`tests/android/${gate}`), /gate-lib\.sh/);
  }
});

test('a failed disk read is logged, not silent', () => {
  assert.match(read('blanc/android/pages_resources/pages_disk.cc'), /LOG\(WARNING\) << "blanc-pages-dir/);
});
