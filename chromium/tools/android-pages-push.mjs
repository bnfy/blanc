#!/usr/bin/env node
// Copies Blanc for Android's pages onto a phone or emulator and starts the debug app serving them
// from there (--blanc-pages-dir, pages_disk.h), so a page or adapter change is checked without a
// build. Preview builds only: a release build ignores the switch.
//
//   ANDROID_SERIAL=emulator-5556 node chromium/tools/android-pages-push.mjs [--package=ID] [--off]
//
// The first push restarts the app to pick up the switch; later pushes only need the page reloaded.
// Regenerate the adapter first (node chromium/tools/android-pages.mjs) after editing its template.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DEVICE_DIR = '/data/local/tmp/blanc-pages';
const COMMAND_LINE = '/data/local/tmp/chrome-command-line';
const SWITCH = `--blanc-pages-dir=${DEVICE_DIR}`;

// Every file the build embeds (pages_resources/BUILD.gn), keyed by the path it is served at.
export function pushPlan(root) {
  const pinned = JSON.parse(fs.readFileSync(path.join(root, 'blanc/android/pages.json'), 'utf8'));
  const pages = path.join(root, 'blanc/android/pages');
  const adapter = path.join(root, 'blanc/android/pages-adapter');
  return [
    ...['android-pages-adapter.js', 'android-start.js', 'android-start.css'].map(key => ({ key, source: path.join(adapter, key) })),
    ...[...pinned.files, ...(pinned.local ?? [])].map(key => ({ key, source: path.join(pages, key) })),
    ...pinned.start.files.map(file => ({ key: `start/${file}`, source: path.join(pages, 'start', file) })),
    ...pinned.start.alongside.map(({ file }) => ({ key: file, source: path.join(pages, file) })),
  ];
}

// The command line with this tool's switch removed, and added again unless turning it off.
export function withSwitch(commandLine, on) {
  const tokens = (commandLine.trim() || '_').split(/\s+/).filter(token => !token.startsWith('--blanc-pages-dir='));
  return [...tokens, ...(on ? [SWITCH] : [])].join(' ') + '\n';
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const options = process.argv.slice(2);
  const pkg = options.find(option => option.startsWith('--package='))?.slice('--package='.length) ?? 'me.bnfy.blanc.dev';
  const off = options.includes('--off');
  const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' });
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-pages-'));
  try {
    if (!off) {
      for (const { key, source } of pushPlan(root)) {
        fs.mkdirSync(path.dirname(path.join(stage, 'pages', key)), { recursive: true });
        fs.copyFileSync(source, path.join(stage, 'pages', key));
      }
      adb('shell', 'rm', '-rf', DEVICE_DIR);
      adb('push', path.join(stage, 'pages'), DEVICE_DIR);
      adb('shell', 'chmod', '-R', 'a+rX', DEVICE_DIR);
    }
    let current = '';
    try { current = adb('shell', 'cat', COMMAND_LINE); } catch { current = ''; }
    if (/No such file/.test(current)) current = '';
    const next = withSwitch(current, !off);
    if (next.trim() === current.trim()) {
      console.log(`Pushed ${DEVICE_DIR}. Reload the page.`);
      return;
    }
    fs.writeFileSync(path.join(stage, 'chrome-command-line'), next);
    adb('push', path.join(stage, 'chrome-command-line'), COMMAND_LINE);
    adb('shell', 'chmod', '644', COMMAND_LINE);
    adb('shell', 'am', 'set-debug-app', '--persistent', pkg);
    adb('shell', 'am', 'force-stop', pkg);
    console.log(off ? `Removed ${SWITCH}; ${pkg} serves its embedded pages again.`
                    : `Pushed ${DEVICE_DIR} and restarted ${pkg} with ${SWITCH}. Later pushes need only a reload.`);
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
