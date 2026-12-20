// An Electron Blanc data folder for the profile importer's native tests: the
// synthetic fixture (tools/importer-fixtures.mjs) written to a new temporary
// folder, and a digest of every file in it, so a test can require that an
// import changed nothing in its source.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {writeFixture, buildFixture} from '../../tools/importer-fixtures.mjs';

// Writes the fixture under |parent| and returns the data folder and the answer key.
export function makeImportSource(parent, change = null, version = undefined) {
  const out = path.join(parent, 'electron-source-' + crypto.randomUUID());
  writeFixture(out, version);
  const userData = path.join(out, 'userData');
  if (change) change(userData);
  return {userData, expected: buildFixture(version).expected};
}

// Every file under |dir| with its size, mode and SHA-256, in path order.
export function digestTree(dir) {
  const rows = [];
  const walk = folder => {
    for (const entry of fs.readdirSync(folder, {withFileTypes: true}).sort((a, b) => a.name < b.name ? -1 : 1)) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) { rows.push([path.relative(dir, full) + '/', 'dir']); walk(full); continue; }
      // One open file for both the facts and the bytes, so they describe the same file.
      const fd = fs.openSync(full, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try {
        const stat = fs.fstatSync(fd);
        rows.push([path.relative(dir, full), stat.size, stat.mode & 0o777, stat.mtimeMs,
          crypto.createHash('sha256').update(fs.readFileSync(fd)).digest('hex')]);
      } finally { fs.closeSync(fd); }
    }
  };
  walk(dir);
  return JSON.stringify(rows);
}

// What Chromium kept in a 1.x profile's folder: its cookies, each {host, name,
// value} and sealed under |password|, written as the version 24 database
// Electron 45 has.
export function writeElectronCookies(folder, cookies, password) {
  fs.mkdirSync(path.join(folder, 'Network'), {recursive: true});
  const rows = cookies.map(({host, name, value, port = 80}) => ({host, name, port,
    sealed: electronSeal(Buffer.concat([crypto.createHash('sha256').update(host).digest(), Buffer.from(value)]), password).toString('hex')}));
  execFileSync('python3', ['-c', `
import json, sqlite3, sys, time
db = sqlite3.connect(sys.argv[1])
db.execute('CREATE TABLE meta(key LONGVARCHAR NOT NULL UNIQUE PRIMARY KEY, value LONGVARCHAR)')
db.executemany('INSERT INTO meta VALUES(?,?)', [('version', '24'), ('last_compatible_version', '24')])
db.execute('CREATE TABLE cookies(creation_utc INTEGER NOT NULL,host_key TEXT NOT NULL,top_frame_site_key TEXT NOT NULL,name TEXT NOT NULL,value TEXT NOT NULL,encrypted_value BLOB NOT NULL,path TEXT NOT NULL,expires_utc INTEGER NOT NULL,is_secure INTEGER NOT NULL,is_httponly INTEGER NOT NULL,last_access_utc INTEGER NOT NULL,has_expires INTEGER NOT NULL,is_persistent INTEGER NOT NULL,priority INTEGER NOT NULL,samesite INTEGER NOT NULL,source_scheme INTEGER NOT NULL,source_port INTEGER NOT NULL,last_update_utc INTEGER NOT NULL,source_type INTEGER NOT NULL,has_cross_site_ancestor INTEGER NOT NULL)')
now = int((time.time() + 11644473600) * 1000000)
for c in json.load(sys.stdin):
    db.execute('INSERT INTO cookies VALUES(' + ','.join('?' * 20) + ')', (now, c['host'], '', c['name'], '', bytes.fromhex(c['sealed']), '/', now + 30 * 86400 * 1000000, 0, 0, now, 1, 1, 1, -1, 1, c['port'], now, 1, 0))
db.commit()
`, path.join(folder, 'Network', 'Cookies')], {input: JSON.stringify(rows)});
}

// A Sync key protected as Electron's safeStorage does on macOS (Chromium's
// OSCrypt "v10": AES-128-CBC under a key derived from the Keychain item's
// password), for a test's own invented key and password.
export const electronProtect = (key, password) => electronSeal(Buffer.from(key.toString('base64')), password).toString('base64');
export function electronSeal(bytes, password) {
  const derived = crypto.pbkdf2Sync(password, 'saltysalt', 1003, 16, 'sha1');
  const cipher = crypto.createCipheriv('aes-128-cbc', derived, Buffer.alloc(16, ' '));
  return Buffer.concat([Buffer.from('v10'), cipher.update(bytes), cipher.final()]);
}
