const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

test('staging feed renames metadata and copies only validated referenced artifacts', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-staging-feed-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'dist');
  const output = path.join(root, 'feed');
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'latest-mac.yml'), 'version: 1.11.0-staging.1\npath: Blanc.zip\n');
  fs.writeFileSync(path.join(source, 'Blanc.zip'), 'zip');
  fs.writeFileSync(path.join(source, 'Blanc.zip.blockmap'), 'map');
  const { prepareStagingFeed } = await import('../../scripts/prepare-staging-update-feed.mjs');
  const result = prepareStagingFeed({
    sourceDir: source, outputDir: output, platform: 'mac', expectedVersion: '1.11.0-staging.1',
  });
  assert.equal(result.metadata, 'staging-mac.yml');
  assert.deepEqual(result.assets, ['Blanc.zip', 'Blanc.zip.blockmap']);
  assert.equal(fs.existsSync(path.join(output, 'latest-mac.yml')), false);
});

test('staging feed rejects missing, traversing, mismatched, and dirty inputs', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-staging-invalid-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'dist');
  fs.mkdirSync(source);
  const metadata = path.join(source, 'latest-mac.yml');
  const { prepareStagingFeed } = await import('../../scripts/prepare-staging-update-feed.mjs');
  fs.writeFileSync(metadata, 'version: 1.11.0\npath: missing.zip\n');
  assert.throws(() => prepareStagingFeed({ sourceDir: source, outputDir: path.join(root, 'a'), platform: 'mac' }), /missing/);
  fs.writeFileSync(metadata, 'version: 1.11.0\npath: ..\\escape.zip\n');
  assert.throws(() => prepareStagingFeed({ sourceDir: source, outputDir: path.join(root, 'b'), platform: 'mac' }), /unsafe/);
  fs.writeFileSync(metadata, 'version: 1.11.0\npath: candidate.zip\n');
  fs.writeFileSync(path.join(source, 'candidate.zip'), 'zip');
  assert.throws(() => prepareStagingFeed({ sourceDir: source, outputDir: path.join(root, 'c'), platform: 'mac', expectedVersion: '1.12.0' }), /does not match/);
  const dirty = path.join(root, 'dirty');
  fs.mkdirSync(dirty);
  fs.writeFileSync(path.join(dirty, 'keep'), 'data');
  assert.throws(() => prepareStagingFeed({ sourceDir: source, outputDir: dirty, platform: 'mac' }), /not empty/);

  fs.writeFileSync(metadata, 'version: 1.11.0\nfiles:\n  - url: candidate.zip\n  - url: absent.zip\n');
  const partial = path.join(root, 'partial');
  assert.throws(
    () => prepareStagingFeed({ sourceDir: source, outputDir: partial, platform: 'mac' }),
    /missing artifact/
  );
  assert.deepEqual(fs.readdirSync(partial), [], 'a failed copy leaves no partial staging feed');
});

// Blanc Player (spec 2026-11-29): its own feed, never mixed with Blanc's.
function feedSource(root, assets) {
  const source = path.join(root, 'dist');
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'latest-mac.yml'),
    `version: 1.52.0\nfiles:\n${assets.map((a) => `  - url: ${a}\n`).join('')}path: ${assets[0]}\n`);
  for (const asset of assets) fs.writeFileSync(path.join(source, asset), 'zip');
  return source;
}

test('a Player staging feed carries Player\'s artifacts', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'player-staging-feed-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = feedSource(root, ['Blanc-Player-1.52.0-arm64-mac.zip']);
  const { prepareStagingFeed } = await import('../../scripts/prepare-staging-update-feed.mjs');
  const result = prepareStagingFeed({ sourceDir: source, outputDir: path.join(root, 'feed'), platform: 'mac', flavor: 'player' });
  assert.equal(result.metadata, 'staging-mac.yml');
  assert.deepEqual(result.assets, ['Blanc-Player-1.52.0-arm64-mac.zip']);
});

test('Blanc\'s and Player\'s updates are never prepared for each other', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'player-staging-mixed-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const { prepareStagingFeed } = await import('../../scripts/prepare-staging-update-feed.mjs');
  fs.mkdirSync(path.join(root, 'blanc'));
  const blancSource = feedSource(path.join(root, 'blanc'), ['Blanc-1.52.0-arm64-mac.zip']);
  assert.throws(() => prepareStagingFeed({ sourceDir: blancSource, outputDir: path.join(root, 'a'), platform: 'mac', flavor: 'player' }),
    /not Blanc Player's/);
  fs.mkdirSync(path.join(root, 'player'));
  const playerSource = feedSource(path.join(root, 'player'), ['Blanc-Player-1.52.0-arm64-mac.zip']);
  assert.throws(() => prepareStagingFeed({ sourceDir: playerSource, outputDir: path.join(root, 'b'), platform: 'mac' }),
    /Blanc Player's/);
  assert.throws(() => prepareStagingFeed({ sourceDir: playerSource, outputDir: path.join(root, 'c'), platform: 'mac', flavor: 'beta' }),
    /unknown flavor/);
  for (const dir of ['a', 'b', 'c']) assert.equal(fs.existsSync(path.join(root, dir)), false, `${dir}: nothing written`);
});
