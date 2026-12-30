// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// Keeps the build server's disk from filling up. A systemd user timer runs it once a day from the
// ~/blanc-nightly clone (blanc-server-cleanup.timer); without --delete it only lists what it would remove.
//
// It removes two kinds of files, and only from android/dev-tree and android/nightly in ~/blanc-evidence:
// - copies of the source Git still has: `export` in dev-tree.sh's applies, `attempt/source` in nightlies;
// - the app packages of old nightlies.
// Results, logs, backups, releases, test builds made by hand and the out/ folders stay. So do the Windows
// and Linux nightlies: they remove their own apps, and only the Mac Studio knows which night passed last.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const DAY = 86_400_000;
export const KEEP = {applies: 3, applyDays: 1, nights: 5};

const APPLY = /^apply-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/;
const NIGHT = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/;
// The UTC time in a folder's name, or null for a name this script doesn't know.
export function stamp(name, pattern) {
  const m = pattern.exec(name);
  if (!m) return null;
  const time = Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6] ?? 0);
  // Date.UTC takes November 31 for December 1.
  return new Date(time).toISOString().replace(/\D/g, '').startsWith(m.slice(1).join('')) ? time : null;
}

// What to remove, relative to ~/blanc-evidence. `list(folder)` gives the names in a real folder, and
// [] for anything else; `isFile(name)` is whether it's a real file; `lastPass` is the nightly that
// passed last.
export function plan({list, isFile, lastPass, now, keep = KEEP}) {
  const out = [];
  // Newest first, and only real folders with something in them: a file or link with such a name
  // must not take the place of one that's kept.
  const known = (folder, pattern) => list(folder).filter(name => stamp(name, pattern) !== null && list(`${folder}/${name}`).length)
    .sort((a, b) => stamp(b, pattern) - stamp(a, pattern));
  const applies = known('android/dev-tree', APPLY).map(name => [name, `android/dev-tree/${name}`])
    // previous-map.json is written once the copy is complete; an interrupted one takes no place.
    .filter(([, folder]) => list(`${folder}/export`).length && isFile(`${folder}/previous-map.json`));
  for (const [name, folder] of applies.slice(keep.applies)) {
    if (now - stamp(name, APPLY) > keep.applyDays * DAY) out.push(`${folder}/export`);
  }

  const nights = known('android/nightly', NIGHT);
  // Without the last pass there's no telling which night to protect.
  if (nights.includes(lastPass)) {
    for (const name of nights.slice(keep.nights)) {
      if (name === lastPass) continue;
      const folder = `android/nightly/${name}`;
      if (list(`${folder}/attempt/source`).length) out.push(`${folder}/attempt/source`);
      for (const app of ['ChromePublic.apk', 'ChromePublic.aab']) if (isFile(`${folder}/${app}`)) out.push(`${folder}/${app}`);
    }
  }
  return out;
}

// Whether a running program uses something at or below `target`.
export function inUse(target, openPaths) {
  return openPaths.some(open => open === target || open.startsWith(target + path.sep));
}
// The paths a command line names, also after an equals sign, such as --apk=/a/b, and where they
// lead when they go through a link. A gate
// reads its app, closes it and opens it again minutes later, so what's open now isn't enough.
export function named(cmdline, cwd) {
  return cmdline.split('\0').flatMap(arg => [arg, arg.slice(arg.indexOf('=') + 1)]).filter(Boolean)
    .map(arg => path.resolve(cwd, arg))
    .flatMap(file => { try { return [file, fs.realpathSync(file)]; } catch { return [file]; } });
}
function openPaths() {
  const found = [];
  for (const pid of fs.readdirSync('/proc').filter(name => /^\d+$/.test(name))) {
    const links = [`/proc/${pid}/cwd`];
    try { links.push(...fs.readdirSync(`/proc/${pid}/fd`).map(fd => `/proc/${pid}/fd/${fd}`)); } catch { /* another user's, or gone */ }
    for (const link of links) try { found.push(fs.readlinkSync(link)); } catch { /* likewise */ }
    try { found.push(...named(fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8'), fs.readlinkSync(`/proc/${pid}/cwd`))); } catch { /* likewise */ }
  }
  return found;
}

function size(target) {
  const stat = fs.lstatSync(target);
  return stat.blocks * 512 + (stat.isDirectory() ? fs.readdirSync(target).reduce((sum, name) => sum + size(path.join(target, name)), 0) : 0);
}
const gb = bytes => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

export function clean({root, remove, now = Date.now(), open = openPaths, log = console.log}) {
  // Never through a link: every folder on the way must be a real one, and so must what's removed.
  const real = target => { try { return fs.realpathSync(target) === target; } catch { return false; } };
  const list = folder => {
    const target = path.join(root, folder);
    return real(target) && fs.lstatSync(target).isDirectory() ? fs.readdirSync(target) : [];
  };
  const isFile = name => { const target = path.join(root, name); return real(target) && fs.lstatSync(target).isFile(); };
  if (!real(root)) throw Error(`${root} is a link or missing, so nothing is touched`);
  const passed = () => {
    try {
      const read = name => { if (!isFile(name)) throw Error(name); return fs.readFileSync(path.join(root, name), 'utf8'); };
      const night = read('android/nightly/LAST-PASS').trim();
      return stamp(night, NIGHT) !== null && JSON.parse(read(`android/nightly/${night}/result.json`)).verdict === 'pass' ? night : null;
    } catch { return null; }
  };
  const lastPass = passed();
  if (!lastPass) log('LAST-PASS names no Android nightly that passed, so none is touched.');
  let total = 0, failed = 0;
  for (const item of plan({list, isFile, lastPass, now})) {
    const target = path.join(root, item);
    try {
      const bytes = size(target);
      // Asked again for each one, right before it goes: measuring them all takes a while.
      if (inUse(target, open())) { log(`skipped, in use: ${item}`); continue; }
      // And still what was planned: an app is one file, never a folder.
      const app = /\.(apk|aab)$/.test(item);
      if (app ? !isFile(item) : !list(item).length) { log(`skipped, changed: ${item}`); continue; }
      if (item.startsWith('android/nightly/') && passed() !== lastPass) { log(`skipped, the last pass changed: ${item}`); continue; }
      if (remove) fs.rmSync(target, {recursive: !app});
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
  const root = path.join(os.homedir(), 'blanc-evidence'), remove = process.argv.includes('--delete');
  const {total, failed} = clean({root, remove});
  const disk = fs.statfsSync(root);
  console.log(`${remove ? 'Removed' : 'Would remove'} ${gb(total)}. ${gb(disk.bavail * disk.bsize)} free of ${gb(disk.blocks * disk.bsize)}.`);
  if (failed) process.exitCode = 1;
}
