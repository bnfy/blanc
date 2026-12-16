'use strict';

// Blanc Player finds Blanc (or Blanc Beta) to bring forward and to open links
// in (spec docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md):
// whichever is running, the frontmost first; else Blanc before Blanc Beta.
// Copies in the Trash or on a read-only volume, and entries whose program is
// gone, don't count.
const test = require('node:test');
const assert = require('node:assert/strict');

const { pickBlancApp, findBlancApps, BLANC_KINDS } = require('../../src/main/blanc-app');

const app = (kind, running = false, frontRank = null) => ({ kind, id: `${kind}-id`, running, frontRank });

test('a running Blanc Beta beats an installed Blanc', () => {
  assert.equal(pickBlancApp([app('blanc'), app('beta', true, 3)]).kind, 'beta');
});

test('of two running, the frontmost wins; without a rank, Blanc', () => {
  assert.equal(pickBlancApp([app('blanc', true, 5), app('beta', true, 2)]).kind, 'beta');
  assert.equal(pickBlancApp([app('beta', true, null), app('blanc', true, null)]).kind, 'blanc');
  assert.equal(pickBlancApp([app('beta', true, null), app('blanc', true, 4)]).kind, 'blanc');
});

test('none running: Blanc before Blanc Beta; nothing installed: null', () => {
  assert.equal(pickBlancApp([app('beta'), app('blanc')]).kind, 'blanc');
  assert.equal(pickBlancApp([]), null);
});

test('macOS finds Blanc and Blanc Beta by bundle id, skipping Trash and read-only copies', async () => {
  const found = await findBlancApps({
    platform: 'darwin',
    probe: {
      bundlePaths: async (bundleId) => ({
        'me.bnfy.bowser': ['/Users/a/.Trash/Blanc.app', '/Volumes/Blanc/Blanc.app', '/Applications/Blanc.app'],
        'me.bnfy.blanc.beta': ['/Volumes/Blanc Beta/Blanc Beta.app'],
      }[bundleId] ?? []),
      isReadOnly: async (appPath) => appPath.startsWith('/Volumes/'),
      runningRank: async (bundleId) => (bundleId === 'me.bnfy.bowser' ? 1 : null),
      home: '/Users/a',
    },
  });
  assert.deepEqual(found, [{ kind: 'blanc', id: '/Applications/Blanc.app', running: true, frontRank: 1 }]);
});

test('Windows finds the installed executables that exist', async () => {
  const found = await findBlancApps({
    platform: 'win32',
    probe: {
      installs: async () => [
        { displayName: 'Blanc 1.53.0', executable: 'C:\\Users\\a\\AppData\\Local\\Programs\\blanc\\Blanc.exe' },
        { displayName: 'Blanc Player 1.53.0', executable: 'C:\\Users\\a\\AppData\\Local\\Programs\\blanc-player\\Blanc Player.exe' },
        { displayName: 'Blanc Beta', executable: 'C:\\gone\\chrome.exe' },
      ],
      exists: async (file) => !file.startsWith('C:\\gone'),
      running: async (file) => file.endsWith('Blanc.exe'),
    },
  });
  assert.deepEqual(found, [{ kind: 'blanc', id: 'C:\\Users\\a\\AppData\\Local\\Programs\\blanc\\Blanc.exe', running: true, frontRank: null }]);
});

test('Linux finds desktop entries by window class whose program exists', async () => {
  const found = await findBlancApps({
    platform: 'linux',
    probe: {
      desktopEntries: async () => [
        { file: '/home/a/.local/share/applications/blanc.desktop', wmClass: 'Blanc', exec: '/home/a/Apps/Blanc.AppImage %U' },
        { file: '/usr/share/applications/blanc-beta.desktop', wmClass: 'blanc-beta', exec: '/opt/bnfy/blanc-beta/blanc-beta %U' },
        { file: '/usr/share/applications/blanc-player.desktop', wmClass: 'blanc-player', exec: '/opt/x/blanc-player %U' },
      ],
      exists: async (file) => file !== '/home/a/Apps/Blanc.AppImage',
      running: async () => false,
    },
  });
  assert.deepEqual(found, [{
    kind: 'beta', id: '/usr/share/applications/blanc-beta.desktop', exec: '/opt/bnfy/blanc-beta/blanc-beta %U', running: false, frontRank: null,
  }]);
});

test('Blanc Player itself is never "Blanc"', () => {
  assert.deepEqual(Object.keys(BLANC_KINDS).sort(), ['beta', 'blanc']);
  assert.ok(!Object.values(BLANC_KINDS).some((kind) => kind.bundleId === 'me.bnfy.blanc.player'));
});

test('a desktop entry launches with the address in place of %U, or appended', () => {
  const { execArgs } = require('../../src/main/blanc-app');
  assert.deepEqual(execArgs('/opt/bnfy/blanc-beta/blanc-beta %U', 'https://a.example/'), { program: '/opt/bnfy/blanc-beta/blanc-beta', args: ['https://a.example/'] });
  assert.deepEqual(execArgs('"/home/a/My Apps/Blanc.AppImage" --no-sandbox %u', null), { program: '/home/a/My Apps/Blanc.AppImage', args: ['--no-sandbox'] });
  assert.deepEqual(execArgs('/usr/bin/blanc %F', 'https://a.example/'), { program: '/usr/bin/blanc', args: ['https://a.example/'] });
});
