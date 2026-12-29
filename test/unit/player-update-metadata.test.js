'use strict';

// Blanc Player's updater metadata is checked before anything reaches
// bnfy/blanc-player (scripts/verify-player-update-metadata.mjs): only Player's
// updater accepts it, Blanc's refuses it, and every file it names is staged
// with the size and SHA-512 it promises.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const yaml = require('js-yaml');

const script = path.join(__dirname, '../../scripts/verify-player-update-metadata.mjs');
// A file URL: on Windows, import() refuses a bare absolute path.
const load = () => import(pathToFileURL(script).href);
const version = '1.56.0';
const sha512 = (bytes) => crypto.createHash('sha512').update(bytes).digest('base64');

// The shapes electron-builder writes for each platform.
function stage({ macFiles, winFiles, metaVersion = version, mutate = () => {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'player-update-metadata-'));
  const write = (name) => { fs.writeFileSync(path.join(dir, name), `bytes of ${name}`); return fs.readFileSync(path.join(dir, name)); };
  const entry = (name) => { const bytes = write(name); return { url: name, sha512: sha512(bytes), size: bytes.length }; };
  const docs = {
    'latest-mac.yml': macFiles ?? [`Blanc-Player-${version}-arm64-mac.zip`, `Blanc-Player-${version}-arm64.dmg`],
    'latest.yml': winFiles ?? [`Blanc-Player-Setup-${version}.exe`],
  };
  for (const [name, files] of Object.entries(docs)) {
    const entries = files.map(entry);
    const info = { version: metaVersion, files: entries, path: entries[0].url, sha512: entries[0].sha512, releaseDate: '2026-12-13T00:00:00.000Z' };
    mutate(name, info, dir);
    fs.writeFileSync(path.join(dir, name), yaml.dump(info));
  }
  return dir;
}
const cli = (dir, platforms = 'mac,windows') =>
  spawnSync(process.execPath, [script, '--dir', dir, '--version', version, '--platforms', platforms], { encoding: 'utf8' });

test('Player\'s metadata for every platform passes', () => {
  const dir = stage();
  const result = cli(dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /latest-mac\.yml, latest\.yml/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('metadata that Blanc\'s updater would take, or that names a Blanc file, fails', async () => {
  const { checkDirectory } = await load();
  for (const [label, options] of [
    ['Blanc\'s Mac zip', { macFiles: [`Blanc-${version}-arm64-mac.zip`] }],
    ['a Blanc file beside Player\'s', { winFiles: [`Blanc-Player-Setup-${version}.exe`, `Blanc-Setup-${version}.exe`] }],
  ]) {
    const dir = stage(options);
    const problems = checkDirectory({ dir, version, platforms: ['mac', 'windows'] });
    assert.ok(problems.some((p) => /refuse|accept/.test(p)), `${label}: ${problems.join('; ')}`);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a wrong version, a changed file, a wrong size, a missing file or a path outside the release fails', async () => {
  const { checkDirectory } = await load();
  const cases = [
    ['version', { metaVersion: '1.55.1' }, /version 1\.55\.1/],
    ['changed bytes', { mutate: (name, info, dir) => { if (name === 'latest.yml') fs.appendFileSync(path.join(dir, info.files[0].url), 'x'); } }, /sha512|bytes/],
    ['size', { mutate: (name, info) => { if (name === 'latest.yml') info.files[0].size += 1; } }, /metadata says/],
    ['missing', { mutate: (name, info, dir) => { if (name === 'latest-mac.yml') fs.rmSync(path.join(dir, info.files[1].url)); } }, /not in the release/],
    ['nested url', { mutate: (name, info) => { if (name === 'latest.yml') info.files[0].url = `../Blanc-Player-Setup-${version}.exe`; } }, /plain release asset name/],
    ['path', { mutate: (name, info) => { if (name === 'latest-mac.yml') info.path = `Blanc-Player-${version}-other.zip`; } }, /path .* is not one of its files/],
    ['top-level sha512', { mutate: (name, info) => { if (name === 'latest-mac.yml') info.sha512 = 'AAAA'; } }, /top-level sha512/],
  ];
  for (const [label, options, expected] of cases) {
    const dir = stage(options);
    const problems = checkDirectory({ dir, version, platforms: ['mac', 'windows'] });
    assert.ok(problems.some((p) => expected.test(p)), `${label}: ${problems.join('; ') || 'no problem found'}`);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a selected platform without its metadata fails, and the CLI exits non-zero', () => {
  const dir = stage();
  fs.rmSync(path.join(dir, 'latest.yml'));
  assert.equal(cli(dir, 'mac').status, 0, 'Windows not selected');
  const result = cli(dir);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /latest\.yml: missing/);
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2, 'usage');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the updater metadata CLI refuses Linux even with a valid metadata file', () => {
  const dir = stage();
  fs.copyFileSync(path.join(dir, 'latest.yml'), path.join(dir, 'latest-linux.yml'));
  const result = cli(dir, 'linux');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /unknown platform: linux/);
  fs.rmSync(dir, { recursive: true, force: true });
});
