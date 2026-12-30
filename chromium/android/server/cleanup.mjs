// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// Keeps the build server's disk from filling up. A systemd user timer runs it once a day from the
// ~/blanc-nightly clone (blanc-server-cleanup.timer); without --delete it only lists what it would remove.
//
// It removes two kinds of files, and only from the folders named here:
// - copies of the source Git still has: `export` in dev-tree.sh's applies, `attempt/source` in nightlies;
// - the packaged apps of old nightlies.
// Results, logs, backups, releases, beta packages, test builds made by hand and the out/ folders stay.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const DAY = 86_400_000;
export const KEEP = {applies: 3, applyDays: 1, androidNights: 5, desktopNights: 3, desktopDays: 14};

const APPLY = /^apply-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/;
const NIGHT = /^(?:nightly-)?(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/;
// The UTC time in a folder's name, or null for a name this script doesn't know. Desktop nights are
// named in US Eastern time, a few hours off, which their 14 days don't notice.
export function stamp(name, pattern) {
  const m = pattern.exec(name);
  return m ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6] ?? 0) : null;
}

const known = (names, pattern) => names.filter(name => stamp(name, pattern) !== null)
  .sort((a, b) => stamp(b, pattern) - stamp(a, pattern));

// What to remove, relative to ~/blanc-evidence. `list(folder)` gives a folder's names, [] when it
// isn't there; `lastPass` is the Android nightly that passed last.
export function plan({list, lastPass, now, keep = KEEP}) {
  const out = [];
  const applies = known(list('android/dev-tree'), APPLY).map(name => [name, `android/dev-tree/${name}`])
    .filter(([, folder]) => list(folder).includes('export'));
  for (const [name, folder] of applies.slice(keep.applies)) {
    if (now - stamp(name, APPLY) > keep.applyDays * DAY) out.push(`${folder}/export`);
  }

  const nights = known(list('android/nightly'), NIGHT);
  // Without the last pass there's no telling which night to protect.
  if (nights.includes(lastPass)) {
    for (const name of nights.slice(keep.androidNights)) {
      if (name === lastPass) continue;
      const folder = `android/nightly/${name}`;
      if (list(`${folder}/attempt`).includes('source')) out.push(`${folder}/attempt/source`);
      for (const app of ['ChromePublic.apk', 'ChromePublic.aab']) if (list(folder).includes(app)) out.push(`${folder}/${app}`);
    }
  }

  // The desktop nightlies remove their own apps once a later night passes. This catches the ones an
  // interrupted night left. The newest nights that still have apps stay however old they are, so the
  // last passing one does too.
  for (const platform of ['linux', 'windows']) {
    const apps = known(list(platform).filter(name => name.startsWith('nightly-')), NIGHT).map(name => [name,
      list(`${platform}/${name}`).flatMap(part => list(`${platform}/${name}/${part}`)
        .filter(file => /^blanc-(linux|windows)-.*candidate\.(tar\.gz|zip)$/.test(file))
        .map(file => `${platform}/${name}/${part}/${file}`))]).filter(([, files]) => files.length);
    for (const [name, files] of apps.slice(keep.desktopNights)) if (now - stamp(name, NIGHT) > keep.desktopDays * DAY) out.push(...files);
  }
  return out;
}

// Whether a running program has a file or folder at or below `target` open.
export function inUse(target, openPaths) {
  return openPaths.some(open => open === target || open.startsWith(target + path.sep));
}
function openPaths() {
  const found = [];
  for (const pid of fs.readdirSync('/proc').filter(name => /^\d+$/.test(name))) {
    const links = [`/proc/${pid}/cwd`];
    try { links.push(...fs.readdirSync(`/proc/${pid}/fd`).map(fd => `/proc/${pid}/fd/${fd}`)); } catch { /* another user's, or gone */ }
    for (const link of links) try { found.push(fs.readlinkSync(link)); } catch { /* likewise */ }
  }
  return found;
}

function size(target) {
  const stat = fs.lstatSync(target);
  return stat.blocks * 512 + (stat.isDirectory() ? fs.readdirSync(target).reduce((sum, name) => sum + size(path.join(target, name)), 0) : 0);
}
const gb = bytes => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

export function clean({root, remove, now = Date.now(), open = openPaths(), log = console.log}) {
  // Never through a link: every folder on the way must be a real one, and so must what's removed.
  const real = target => { try { return fs.realpathSync(target) === target; } catch { return false; } };
  const list = folder => {
    const target = path.join(root, folder);
    return real(target) && fs.lstatSync(target).isDirectory() ? fs.readdirSync(target) : [];
  };
  let lastPass = null;
  try { lastPass = fs.readFileSync(path.join(root, 'android/nightly/LAST-PASS'), 'utf8').trim(); } catch { /* none yet */ }
  if (list('android/nightly').length && !list('android/nightly').includes(lastPass)) log('LAST-PASS names no Android nightly, so none is touched.');
  let total = 0, failed = 0;
  for (const item of plan({list, lastPass, now})) {
    const target = path.join(root, item);
    if (!real(target)) { log(`skipped, a link: ${item}`); continue; }
    if (inUse(target, open)) { log(`skipped, in use: ${item}`); continue; }
    try {
      const bytes = size(target);
      if (remove) fs.rmSync(target, {recursive: true});
      total += bytes;
      log(`${remove ? 'removed' : 'would remove'} ${gb(bytes)}: ${item}`);
    } catch (error) { failed++; log(`failed: ${item}: ${error.message}`); }
  }
  return {total, failed};
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (os.platform() !== 'linux') throw Error('The cleanup runs only on the Linux build server');
  const extra = process.argv.slice(2).filter(arg => arg !== '--delete');
  if (extra.length) throw Error('Usage: cleanup.mjs [--delete]');
  const root = fs.realpathSync(path.join(os.homedir(), 'blanc-evidence')), remove = process.argv.includes('--delete');
  const {total, failed} = clean({root, remove});
  const disk = fs.statfsSync(root);
  console.log(`${remove ? 'Removed' : 'Would remove'} ${gb(total)}. ${gb(disk.bavail * disk.bsize)} free of ${gb(disk.blocks * disk.bsize)}.`);
  if (failed) process.exitCode = 1;
}
