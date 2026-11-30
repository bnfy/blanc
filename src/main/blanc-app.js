'use strict';

// Blanc Player finds Blanc to bring forward and to open other sites' links in
// (spec docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md).
// "Blanc" is Blanc (Electron Blanc before the cutover, Blanc 2.0 after) or
// Blanc Beta, whichever is running, the frontmost first; else Blanc before
// Blanc Beta. Copies in the Trash or on a read-only volume, and entries whose
// program is gone, don't count. Blanc Player itself is never "Blanc".
//
// findBlancApps and pickBlancApp are pure over an injected probe; the probes
// and launchers below read the system (mdfind/lsappinfo/open on macOS, the
// per-user uninstall entries on Windows, XDG desktop entries on Linux).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');

const BLANC_KINDS = Object.freeze({
  blanc: Object.freeze({ bundleId: 'me.bnfy.bowser', wmClass: 'blanc' }),
  beta: Object.freeze({ bundleId: 'me.bnfy.blanc.beta', wmClass: 'blanc-beta' }),
});
const KIND_ORDER = ['blanc', 'beta'];

/** Which installed copy to use, or null. */
function pickBlancApp(apps) {
  const order = (app) => KIND_ORDER.indexOf(app.kind);
  const running = apps.filter((app) => app.running);
  if (running.length) {
    return [...running].sort((a, b) => (a.frontRank ?? Infinity) - (b.frontRank ?? Infinity) || order(a) - order(b))[0];
  }
  return [...apps].sort((a, b) => order(a) - order(b))[0] ?? null;
}

function windowsKind(displayName) {
  const name = String(displayName ?? '');
  if (/^Blanc Beta\b/.test(name)) return 'beta';
  if (/^Blanc(?: \d|$)/.test(name)) return 'blanc';
  return null;
}

function execProgram(exec) {
  const match = /^\s*(?:"([^"]+)"|(\S+))/.exec(String(exec ?? ''));
  return match ? match[1] ?? match[2] : null;
}

async function findBlancApps({ platform = process.platform, probe }) {
  const found = [];
  if (platform === 'darwin') {
    // macOS paths, whatever system runs this (the unit suite runs on Windows too).
    const trash = `${path.posix.join(probe.home, '.Trash')}/`;
    for (const kind of KIND_ORDER) {
      const { bundleId } = BLANC_KINDS[kind];
      for (const appPath of await probe.bundlePaths(bundleId)) {
        if (appPath.startsWith(trash) || await probe.isReadOnly(appPath)) continue;
        const frontRank = await probe.runningRank(bundleId);
        found.push({ kind, id: appPath, running: frontRank !== null, frontRank });
        break;
      }
    }
  } else if (platform === 'win32') {
    for (const install of await probe.installs()) {
      const kind = windowsKind(install.displayName);
      if (!kind || found.some((app) => app.kind === kind) || !install.executable) continue;
      if (!await probe.exists(install.executable)) continue;
      found.push({ kind, id: install.executable, running: await probe.running(install.executable), frontRank: null });
    }
  } else {
    for (const entry of await probe.desktopEntries()) {
      const kind = KIND_ORDER.find((candidate) => BLANC_KINDS[candidate].wmClass === String(entry.wmClass ?? '').toLowerCase());
      const program = execProgram(entry.exec);
      if (!kind || found.some((app) => app.kind === kind) || !program || !await probe.exists(program)) continue;
      found.push({ kind, id: entry.file, exec: entry.exec, running: await probe.running(program), frontRank: null });
    }
  }
  return found;
}

// ---- System probes ----

const run = (file, args) => new Promise((resolve) => {
  execFile(file, args, { timeout: 4000, windowsHide: true }, (error, stdout) => resolve(error ? '' : String(stdout)));
});

const exists = async (file) => {
  try { await fs.promises.access(file, fs.constants.X_OK); return true; } catch { return false; }
};

const macProbe = {
  home: os.homedir(),
  bundlePaths: async (bundleId) => (await run('mdfind', [`kMDItemCFBundleIdentifier == '${bundleId}'`]))
    .split('\n').map((line) => line.trim()).filter((line) => line.endsWith('.app')),
  // Mounted disk images and other volumes: LaunchServices keeps them
  // registered, but they aren't installations.
  isReadOnly: async (appPath) => appPath.startsWith('/Volumes/'),
  runningRank: async (bundleId) => {
    const asn = /ASN:0x[0-9a-f]+-0x[0-9a-f]+/i.exec(await run('lsappinfo', ['find', `bundleid=${bundleId}`]))?.[0];
    if (!asn) return null;
    const order = (await run('lsappinfo', ['visibleProcessList'])).match(/ASN:0x[0-9a-f]+-0x[0-9a-f]+/gi) ?? [];
    const index = order.findIndex((entry) => entry.toLowerCase() === asn.toLowerCase());
    return index === -1 ? order.length : index;
  },
};

const UNINSTALL_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall';
const windowsProbe = {
  installs: async () => {
    const out = await run('reg', ['query', UNINSTALL_KEY, '/s']);
    const installs = [];
    let current = null;
    for (const line of out.split(/\r?\n/)) {
      if (line.startsWith('HKEY_')) { current = {}; installs.push(current); continue; }
      const value = /^\s+(DisplayName|DisplayIcon|InstallLocation)\s+REG_\w+\s+(.*)$/.exec(line);
      if (current && value) current[value[1]] = value[2].trim();
    }
    return installs.map((install) => {
      const icon = install.DisplayIcon ? install.DisplayIcon.replace(/^"|"?,\s*-?\d+$|"$/g, '') : null;
      const executable = icon && /\.exe$/i.test(icon) ? icon
        : install.InstallLocation ? path.win32.join(install.InstallLocation, 'Blanc.exe') : null;
      return { displayName: install.DisplayName, executable };
    });
  },
  exists: async (file) => {
    try { await fs.promises.access(file); return true; } catch { return false; }
  },
  running: async (file) => (await run('tasklist', ['/FI', `IMAGENAME eq ${path.win32.basename(file)}`, '/NH']))
    .toLowerCase().includes(path.win32.basename(file).toLowerCase()),
};

function xdgApplicationDirs(env = process.env) {
  const dataHome = env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  const dataDirs = (env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').filter(Boolean);
  return [dataHome, ...dataDirs].map((dir) => path.join(dir, 'applications'));
}

const linuxProbe = {
  desktopEntries: async () => {
    const entries = [];
    for (const dir of xdgApplicationDirs()) {
      let names = [];
      try { names = await fs.promises.readdir(dir); } catch { continue; }
      for (const name of names.filter((file) => file.endsWith('.desktop'))) {
        const file = path.join(dir, name);
        let text = '';
        try { text = await fs.promises.readFile(file, 'utf8'); } catch { continue; }
        const field = (key) => new RegExp(`^${key}=(.*)$`, 'm').exec(text)?.[1]?.trim() ?? null;
        entries.push({ file, wmClass: field('StartupWMClass'), exec: field('Exec') });
      }
    }
    return entries;
  },
  exists,
  running: async (program) => (await run('pgrep', ['-f', program])).trim().length > 0,
};

const PROBES = { darwin: macProbe, win32: windowsProbe, linux: linuxProbe };

function systemProbe(platform = process.platform) {
  return PROBES[platform] ?? linuxProbe;
}

// ---- Launchers ----

function detached(file, args) {
  try {
    spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: false }).unref();
    return true;
  } catch {
    return false;
  }
}

function execArgs(exec, url) {
  const tokens = String(exec).match(/"[^"]*"|\S+/g)?.map((token) => token.replace(/^"|"$/g, '')) ?? [];
  const [program, ...rest] = tokens;
  const placeholder = rest.findIndex((token) => /^%[uU]$/.test(token));
  const args = rest.filter((token, index) => index === placeholder || !/^%[a-zA-Z]$/.test(token));
  if (placeholder === -1) return { program, args: url ? [...args, url] : args };
  return { program, args: args.flatMap((token) => (/^%[uU]$/.test(token) ? (url ? [url] : []) : [token])) };
}

/** Bring `app` forward, opening it with `url` when one is given. */
function launchBlancApp(app, url = null, platform = process.platform) {
  if (platform === 'darwin') return detached('open', ['-a', app.id, ...(url ? [url] : [])]);
  if (platform === 'win32') return detached(app.id, url ? ['--', url] : []);
  const { program, args } = execArgs(app.exec, url);
  return program ? detached(program, args) : false;
}

module.exports = { BLANC_KINDS, pickBlancApp, findBlancApps, systemProbe, launchBlancApp, execArgs };
