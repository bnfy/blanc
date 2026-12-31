'use strict';

// Blanc 2 on Linux is a package, which only the administrator's password can
// install: Blanc 1 shows the command, and once Blanc 2 is there says which
// older file can go. It runs no command and deletes nothing. The names are
// Blanc 2's own (chromium/linux/identity.md on chromium/next).

const fs = require('node:fs');

const { ASK_AGAIN_MS } = require('./blanc-2-offer');

const LAUNCHER = '/usr/bin/blanc';
const PROGRAMS = ['/opt/bnfy/blanc/chrome', LAUNCHER];

// The addresses were checked by blanc-2-offer.js. Ubuntu and Debian desktops
// have wget; dnf downloads by itself.
const COMMANDS = {
  deb: (url) => `wget -O blanc.deb ${url} && sudo apt install ./blanc.deb`,
  rpm: (url) => `sudo dnf install ${url}`,
};

/** 'deb' or 'rpm' from /etc/os-release, or null for a system the commands don't fit. */
function packageFamily(osRelease) {
  const names = new Set();
  for (const line of String(osRelease ?? '').split('\n')) {
    const [, value] = /^(?:ID|ID_LIKE)=(.*)$/.exec(line.trim()) ?? [];
    for (const name of (value ?? '').replace(/["']/g, '').split(/\s+/)) names.add(name);
  }
  if (names.has('debian') || names.has('ubuntu')) return 'deb';
  if (names.has('fedora') || names.has('rhel')) return 'rpm';
  return null;
}

async function showInstructions({ offer, family, intro, notes, t, showDialog, copy, openDownload }) {
  const command = family ? COMMANDS[family](offer.packages[family]) : null;
  const actions = [
    ...(command ? [[t('move.linux.copy'), () => copy(command)]] : []),
    [t('move.linux.openDownload'), openDownload],
    [t('move.later'), () => {}],
  ];
  const { response } = await showDialog({
    type: 'info',
    message: t('move.ready.message'),
    detail: [intro, t(command ? 'move.linux.command' : 'move.linux.download'), command, ...notes].filter(Boolean).join('\n\n'),
    buttons: actions.map(([label]) => label),
    defaultId: 0,
    cancelId: actions.length - 1,
  });
  actions[response]?.[1]();
}

async function showInstalled({ appImage, t, showDialog, openBlanc2 }) {
  const { response } = await showDialog({
    type: 'info',
    message: t('move.linux.installed.message'),
    ...(appImage ? { detail: t('move.linux.installed.detail', { path: appImage }) } : {}),
    buttons: [t('move.linux.installed.open'), t('move.later')],
    defaultId: 0,
    cancelId: 1,
  });
  if (response === 0) openBlanc2();
}

function canRun(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

// Both have to run: what a removed or half-installed package leaves behind
// opens nothing, and the text says the older Blanc can go.
const isInstalled = (programs = PROGRAMS) => programs.every(canRun);

/** Starts Blanc 2. False when it didn't start, so this Blanc can come back. */
function openLauncher({ spawn, env, launcher = LAUNCHER }) {
  const child = spawn(launcher, [], { detached: true, stdio: 'ignore', env });
  child.on('error', () => {});
  child.unref();
  return child.pid !== undefined;
}

function installedNoticeDue({ platform, appImage, installed, askedAt, now }) {
  if (platform !== 'linux' || !appImage || !installed) return false;
  const since = now - askedAt;
  return !(askedAt && since >= 0 && since < ASK_AGAIN_MS);
}

module.exports = { PROGRAMS, installedNoticeDue, isInstalled, openLauncher, packageFamily, showInstalled, showInstructions };
