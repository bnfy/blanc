import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { debData, debToTarball, tarballFolder, tarballName } from './tarball.mjs';

const version = '159.0.8154.925';
const tar = args => {
  const r = spawnSync('tar', args, { encoding: 'utf8', env: { ...process.env, COPYFILE_DISABLE: '1' } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};

// An ar archive in the Debian layout, written by hand so the test needs no
// dpkg: the global header, then 60-byte member headers padded to even sizes.
function arArchive(members) {
  const parts = [Buffer.from('!<arch>\n')];
  for (const [name, data] of members) {
    const header = (name + '/').padEnd(16) + '0'.padEnd(12) + '0'.padEnd(6) + '0'.padEnd(6) + '100644'.padEnd(8) +
      String(data.length).padEnd(10) + '`\n';
    parts.push(Buffer.from(header, 'latin1'), data);
    if (data.length % 2) parts.push(Buffer.from('\n'));
  }
  return Buffer.concat(parts);
}

function fixture(t, build = root => {
  const install = path.join(root, 'opt/bnfy/blanc-beta');
  fs.mkdirSync(path.join(install, 'locales'), { recursive: true });
  fs.writeFileSync(path.join(install, 'chrome'), 'browser');
  fs.chmodSync(path.join(install, 'chrome'), 0o755);
  fs.writeFileSync(path.join(install, 'locales', 'en-US.pak'), 'strings');
  fs.writeFileSync(path.join(install, 'chrome-sandbox'), 'sandbox');
  fs.chmodSync(path.join(install, 'chrome-sandbox'), 0o4755);
  fs.symlinkSync('chrome', path.join(install, 'blanc-beta'));
  fs.mkdirSync(path.join(root, 'usr/share/applications'), { recursive: true });
  fs.writeFileSync(path.join(root, 'usr/share/applications/blanc-beta.desktop'), '[Desktop Entry]');
}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tarball-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'root');
  fs.mkdirSync(root);
  build(root);
  tar(['-czf', path.join(dir, 'data.tar.gz'), '-C', root, '.']);
  const deb = path.join(dir, 'blanc-beta.deb');
  fs.writeFileSync(deb, arArchive([['debian-binary', Buffer.from('2.0\n')], ['control.tar.gz', Buffer.from('c')],
    ['data.tar.gz', fs.readFileSync(path.join(dir, 'data.tar.gz'))]]));
  return { dir, deb };
}

test('names the tarball by version and architecture', () => {
  assert.equal(tarballName(version, 'x64'), 'blanc-beta-159.0.8154.925-linux-x64.tar.gz');
  assert.equal(tarballFolder(version, 'arm64'), 'blanc-beta-159.0.8154.925-linux-arm64');
  assert.throws(() => tarballName(version, 'ia32'));
  assert.throws(() => tarballName('159.0', 'x64'));
});

test('the tarball holds only the package install folder under one top folder', t => {
  const { dir, deb } = fixture(t);
  const out = path.join(dir, tarballName(version, 'x64')), folder = tarballFolder(version, 'x64');
  assert.deepEqual(debToTarball({ deb, out, folder }), { entries: 5 });
  const names = tar(['-tzf', out]).split('\n').filter(Boolean).map(n => n.replace(/\/$/, '')).sort();
  assert.deepEqual(names, [folder, ...['blanc-beta', 'chrome', 'chrome-sandbox', 'locales', 'locales/en-US.pak'].map(n => folder + '/' + n)].sort());
  // The setuid sandbox helper keeps its mode, which unpacking as an ordinary
  // user would drop.
  assert.match(tar(['-tzvf', out]), /^-rwsr-xr-x .* blanc-beta-159\.0\.8154\.925-linux-x64\/chrome-sandbox$/m);
  const unpacked = path.join(dir, 'unpacked');
  fs.mkdirSync(unpacked);
  tar(['-xzf', out, '-C', unpacked]);
  assert.equal(fs.readlinkSync(path.join(unpacked, folder, 'blanc-beta')), 'chrome');
  assert.equal(fs.statSync(path.join(unpacked, folder, 'chrome')).mode & 0o777, 0o755);
  assert.ok(!/\._|desktop/.test(names.join('\n')), 'no AppleDouble files or other package paths');
  // A second run replaces the earlier tarball.
  debToTarball({ deb, out, folder });
});

test('refuses a package without the install folder or with two data members', t => {
  const { dir, deb } = fixture(t, root => fs.writeFileSync(path.join(root, 'README'), 'x'));
  assert.throws(() => debToTarball({ deb, out: path.join(dir, 'a.tar.gz'), folder: 'a' }), /opt\/bnfy\/blanc-beta/);
  const two = path.join(dir, 'two.deb');
  fs.writeFileSync(two, arArchive([['data.tar.gz', Buffer.from('a')], ['data.tar.xz', Buffer.from('b')]]));
  assert.throws(() => debData(two, dir), /one data member/);
  fs.writeFileSync(two, 'not an archive');
  assert.throws(() => debData(two, dir), /not a Debian package/);
});
