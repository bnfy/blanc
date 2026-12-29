'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Chromium accepts both '-' and '--'. Match complete names (with optional
// values), so benign names such as --no-sandbox-helper do not match.
const { UNSAFE_EXEC_SWITCH } = require('../src/main/linux-sandbox-launch');

function listValue(source, key) {
  const line = source.split(/\r?\n/).find((candidate) => candidate.startsWith(`${key}=`));
  assert.ok(line, `${key} is missing from the desktop entry`);
  return line.slice(key.length + 1).split(';').filter(Boolean);
}

function readDesktopEntry(file) {
  if (!file) throw new Error('desktop entry path is required');
  return parseDesktopEntry(fs.readFileSync(file, 'utf8'));
}

function parseDesktopEntry(source) {
  const desktopEntry = source.split(/(?=^\[)/m)
    .find((section) => section.startsWith('[Desktop Entry]\n')
      || section.startsWith('[Desktop Entry]\r\n'));
  assert.ok(desktopEntry, 'desktop entry is missing [Desktop Entry]');
  assert.match(desktopEntry, /^Exec=\S.*$/m, 'Exec is missing or empty in the desktop entry');
  // Check action commands too: menu integration can expose those separately.
  // sandbox:true in webPreferences cannot undo Chromium's --no-sandbox flag.
  for (const line of source.split(/\r?\n/).filter((candidate) => candidate.startsWith('Exec='))) {
    assert.doesNotMatch(line, UNSAFE_EXEC_SWITCH,
      'desktop entry Exec must not disable Chromium sandboxing');
  }
  return { source, desktopEntry };
}

// Blanc Player (spec 2026-11-29) is never a browser: its own name and window
// class, a media category, and no WebBrowser category or MIME claim at all.
function verifyPlayerDesktopEntry(file) {
  verifyPlayerEntry(readDesktopEntry(file).desktopEntry);
}

function verifyPlayerEntry(desktopEntry) {
  assert.match(desktopEntry, /^Name=Blanc Player$/m, 'desktop entry must be named Blanc Player');
  assert.match(desktopEntry, /^StartupWMClass=blanc-player$/m, 'desktop entry must use the blanc-player window class');
  const categories = listValue(desktopEntry, 'Categories');
  assert.ok(!categories.includes('WebBrowser'), 'Player desktop entry must not claim the WebBrowser category');
  assert.ok(categories.includes('AudioVideo'), 'desktop entry is missing AudioVideo category');
  assert.doesNotMatch(desktopEntry, /^MimeType=/m, 'Player desktop entry must not declare a MimeType');
}

function verifyPlayerPackageEntry(source) {
  const { desktopEntry } = parseDesktopEntry(source);
  verifyPlayerEntry(desktopEntry);
  assert.deepEqual(source.match(/^Exec=.*$/gm), ['Exec="/opt/Blanc Player/blanc-ecs-launcher" %U']);
  assert.doesNotMatch(source, /x-scheme-handler|WebBrowser/);
}

function verifyPlayerPackage(file) {
  const { execFileSync } = require('node:child_process');
  // Stream the package through tar instead of buffering the unpacked runtime.
  const source = execFileSync('bash', ['-o', 'pipefail', '-c',
    'dpkg-deb --fsys-tarfile "$1" | tar -xOf - ./usr/share/applications/blanc-player.desktop',
    'player-desktop', file], { encoding: 'utf8' });
  verifyPlayerPackageEntry(source);
}

function verifyLinuxDesktopEntry(file) {
  const { desktopEntry } = readDesktopEntry(file);
  // Links and local HTML files (#1630) reach Blanc only through Exec's field
  // code: without %U a file manager's Open With launches Blanc with nothing.
  assert.match(desktopEntry, /^Exec=.*\s%U(?:\s|$)/m,
    'desktop entry Exec must pass URLs and files with %U');
  const categories = listValue(desktopEntry, 'Categories');
  const mimeTypes = listValue(desktopEntry, 'MimeType');

  for (const category of ['Network', 'WebBrowser']) {
    assert.ok(categories.includes(category), `desktop entry is missing ${category} category`);
  }
  for (const handler of ['x-scheme-handler/http', 'x-scheme-handler/https']) {
    assert.ok(mimeTypes.includes(handler), `desktop entry is missing ${handler}`);
  }
  for (const unsupported of ['text/html', 'application/xhtml+xml']) {
    assert.ok(!mimeTypes.includes(unsupported),
      `desktop entry claims unsupported local-file MIME type ${unsupported}`);
  }
}

if (require.main === module) {
  try {
    const [mode, file] = process.argv.slice(2);
    if (mode === '--player-package') verifyPlayerPackage(path.resolve(file));
    else if (mode === '--player') verifyPlayerDesktopEntry(file);
    else verifyLinuxDesktopEntry(mode);
    console.log('verify-linux-desktop-entry: ok');
  } catch (error) {
    console.error(`verify-linux-desktop-entry: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { verifyLinuxDesktopEntry, verifyPlayerDesktopEntry, verifyPlayerPackageEntry };
