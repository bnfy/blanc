// The public .tar.gz of a Linux beta, for people who package Blanc themselves
// (bnfy/blanc#1422). It is made from the signed .deb, never from a build
// output, so it holds exactly the files that the installed checks ran:
// opt/bnfy/blanc-beta/ moved under one top folder. It never updates itself.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const INSTALL = 'opt/bnfy/blanc-beta';

export function tarballName(version, arch) {
  if (arch !== 'x64' && arch !== 'arm64') throw new Error('Linux tarball architecture must be x64 or arm64.');
  if (!/^\d+(?:\.\d+){3}$/.test(version)) throw new Error('Expected a four-part Chromium version.');
  return `blanc-beta-${version}-linux-${arch}.tar.gz`;
}
export const tarballFolder = (version, arch) => tarballName(version, arch).slice(0, -'.tar.gz'.length);

function runTar(args, options = {}) {
  const result = spawnSync('tar', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, LC_ALL: 'C', COPYFILE_DISABLE: '1' }, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('tar ' + args[0] + ' failed: ' + (result.stderr || '').slice(-2000));
  return result.stdout;
}

// A .deb is an ar archive. Copy out its one data.tar.* member.
export function debData(deb, folder) {
  const fd = fs.openSync(deb, 'r');
  try {
    const size = fs.fstatSync(fd).size, magic = Buffer.alloc(8);
    fs.readSync(fd, magic, 0, 8, 0);
    if (magic.toString('latin1') !== '!<arch>\n') throw new Error('not a Debian package: ' + path.basename(deb));
    const found = [];
    for (let at = 8; at + 60 <= size;) {
      const header = Buffer.alloc(60);
      fs.readSync(fd, header, 0, 60, at);
      if (header.toString('latin1', 58, 60) !== '`\n') throw new Error('damaged Debian package header');
      const name = header.toString('latin1', 0, 16).trim().replace(/\/$/, '');
      const length = Number(header.toString('latin1', 48, 58).trim());
      if (!Number.isSafeInteger(length) || length < 0 || at + 60 + length > size) throw new Error('damaged Debian package member');
      if (/^data\.tar(?:\.(?:xz|gz|zst|bz2))?$/.test(name)) found.push({ name, start: at + 60, length });
      at += 60 + length + (length % 2);
    }
    if (found.length !== 1) throw new Error('expected one data member in ' + path.basename(deb));
    const { name, start, length } = found[0];
    const out = path.join(folder, name), block = Buffer.allocUnsafe(1024 * 1024);
    const outFd = fs.openSync(out, 'wx', 0o600);
    try {
      for (let done = 0; done < length;) {
        const n = fs.readSync(fd, block, 0, Math.min(block.length, length - done), start + done);
        if (n <= 0) throw new Error('short read in Debian package');
        fs.writeSync(outFd, block, 0, n);
        done += n;
      }
    } finally { fs.closeSync(outFd); }
    return out;
  } finally { fs.closeSync(fd); }
}

const clean = name => name.replace(/^\.\//, '').replace(/\/$/, '');
// bsdtar's verbose listing: mode, links, owner, group, size, date, name and
// any link target. Names are compared with the package folder swapped for
// the tarball folder, so a mode, owner, size or target change shows.
function verbose(archive, from, to) {
  const lines = runTar(['-tvf', archive]).split('\n').filter(Boolean);
  const kept = [];
  for (const line of lines) {
    const m = /^(\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+)(.+?)(\/?)((?: -> | link to ).*)?$/.exec(line);
    if (!m) throw new Error('unreadable archive listing: ' + line);
    const name = clean(m[2]);
    if (name !== from && !name.startsWith(from + '/')) continue;
    kept.push(m[1] + to + name.slice(from.length) + m[3] + (m[4] ?? ''));
  }
  return kept.sort();
}

// The browser executable alone is hundreds of megabytes; hash in blocks.
function hashFile(file) {
  const fd = fs.openSync(file, 'r'), block = Buffer.allocUnsafe(1024 * 1024), h = createHash('sha256');
  try {
    let n;
    while ((n = fs.readSync(fd, block, 0, block.length, null)) > 0) h.update(block.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

function inventory(root) {
  const entries = new Map();
  for (const entry of fs.readdirSync(root, { withFileTypes: true, recursive: true })) {
    const file = path.join(entry.parentPath, entry.name), rel = path.relative(root, file);
    const stat = fs.lstatSync(file);
    const kind = stat.isSymbolicLink() ? 'link' : stat.isDirectory() ? 'dir' : stat.isFile() ? 'file' : 'other';
    if (kind === 'other') throw new Error('unexpected special file: ' + rel);
    entries.set(rel, { kind, ...(kind === 'link' && { target: fs.readlinkSync(file) }),
      ...(kind === 'file' && { sha256: hashFile(file) }) });
  }
  return entries;
}

function sameContent(a, b) {
  const left = inventory(a), right = inventory(b);
  if (left.size !== right.size) throw new Error('tarball holds ' + right.size + ' entries; the package holds ' + left.size);
  for (const [rel, entry] of left) {
    if (JSON.stringify(right.get(rel)) !== JSON.stringify(entry)) throw new Error('tarball differs from the package at ' + rel);
  }
  return left.size;
}

// Makes |out| by copying the entries under opt/bnfy/blanc-beta/ straight
// from the package's data archive (bsdtar's @archive), so modes, owners and
// times are the package's own: unpacking as an ordinary user would drop the
// sandbox helper's setuid bit. Then checks the result against the package:
// the same verbose listing, nothing outside the top folder, and the same
// bytes and link targets after both are unpacked.
export function debToTarball({ deb, out, folder }) {
  if (!/^[\w.-]+$/.test(folder)) throw new Error('invalid tarball folder name');
  if (!/bsdtar/.test(runTar(['--version']))) throw new Error('making the Linux tarball needs bsdtar (macOS tar, or libarchive-tools)');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-tarball-'));
  try {
    const data = debData(deb, temp);
    const expected = verbose(data, INSTALL, folder);
    if (!expected.length) throw new Error('package has no ' + INSTALL);
    fs.rmSync(out, { force: true });
    runTar(['-czf', out, '--options', 'gzip:!timestamp', '--no-mac-metadata',
      '--include', './' + INSTALL, '--include', './' + INSTALL + '/*',
      '-s', '|^\\./' + INSTALL + '|' + folder + '|S', '@' + data]);
    const all = runTar(['-tzf', out]).split('\n').filter(Boolean).map(clean);
    for (const name of all) {
      if (name !== folder && !name.startsWith(folder + '/')) throw new Error('tarball entry outside its folder: ' + name);
    }
    const actual = verbose(out, folder, folder);
    if (all.length !== expected.length || JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error('tarball listing differs from the package');
    }
    const pkg = path.join(temp, 'deb'), check = path.join(temp, 'check');
    fs.mkdirSync(pkg); fs.mkdirSync(check);
    runTar(['-xf', data, '-C', pkg, './' + INSTALL]);
    runTar(['-xzf', out, '-C', check]);
    return { entries: sameContent(path.join(pkg, INSTALL), path.join(check, folder)) };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
