'use strict';

// blanc.day/player, Blanc Player's download page
// (docs/superpowers/specs/2026-12-13-blanc-player-first-release-design.md,
// decision 8). Nothing about Blanc Player is public until a release backs it,
// so the page builds only when site/src/data/blanc-player.json names a
// published release (or with BLANC_SITE_PLAYER_PREVIEW=1), stays noindex and
// out of the sitemap, and nothing else on the site links to it. Every sentence
// on it is in docs/website-blanc-player-1.56.0-claims.json.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const crypto = require('node:crypto');

const root = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const PAGE = 'site/src/pages/[player].astro';
const page = read(PAGE);
const data = JSON.parse(read('site/src/data/blanc-player.json'));
const ledger = JSON.parse(read('docs/website-blanc-player-1.56.0-claims.json'));

function siteFiles(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return siteFiles(rel);
    return /\.(astro|js|mjs|json|md|html|ts)$/.test(entry.name) ? [rel] : [];
  });
}

test('the page is built only for a published release or an explicit preview', () => {
  assert.match(page, /export function getStaticPaths\(\) \{\n  const preview = process\.env\.BLANC_SITE_PLAYER_PREVIEW === '1';\n  return player\.release \|\| preview \? \[\{ params: \{ player: 'player' \} \}\] : \[\];\n\}/);
  assert.match(page, /robots="noindex,follow"/);
  assert.match(page, /path="\/player"/);
  assert.match(read('site/src/pages/sitemap.xml.js'), /'\/\[player\]'/, 'the route stays out of the sitemap');
  assert.match(read('site/scripts/verify-seo.mjs'), /NOINDEX_ROUTES = new Set\(\[[^\]]*'\/player'/, 'the SEO check expects it noindex');
});

test('until it is released, the data names no release and the handoff is off', () => {
  // Flip these only after release-player.sh publishes and the owner approves the
  // copy (docs/blanc-player-release.md); the handoff only after a published
  // Blanc Beta offers Get Blanc Player.
  if (data.release !== null) return;
  assert.equal(data.handoff, false);
  assert.equal(ledger.approvedOn, null);
  for (const claim of ledger.claims) assert.equal(claim.verdict, 'aspirational', claim.id);
});

test('a release can only be named once its claims are verified and approved', () => {
  if (data.release === null) return;
  assert.match(ledger.approvedOn, /^\d{4}-\d{2}-\d{2}$/);
  for (const claim of ledger.claims) {
    const due = claim.releaseBacked || (claim.shownOnlyWhen && data.handoff);
    if (due) assert.equal(claim.verdict, 'verified', claim.id);
  }
});

test('download links point only at bnfy/blanc-player release files with Player names', () => {
  const release = data.release ?? data.preview;
  assert.deepEqual(release.downloads.map((entry) => entry.platform), ['mac', 'windows', 'linux-deb', 'linux-rpm']);
  const names = {
    mac: `Blanc-Player-${release.version}-arm64.dmg`,
    windows: `Blanc-Player-Setup-${release.version}.exe`,
    'linux-deb': `blanc-player_${release.version}_amd64.deb`,
    'linux-rpm': `blanc-player-${release.version}.x86_64.rpm`,
  };
  for (const entry of release.downloads) {
    assert.equal(entry.name, names[entry.platform]);
    assert.equal(entry.url, `https://github.com/bnfy/blanc-player/releases/download/v${release.version}/${entry.name}`);
  }
  assert.equal(release.releaseUrl, `https://github.com/bnfy/blanc-player/releases/tag/v${release.version}`);
});

test('every sentence on the page is in the claims ledger', () => {
  const body = page.slice(page.indexOf('<main'), page.indexOf('</main>'));
  const text = body.replace(/<\/?code>/g, '')
    .replace(/\{handoff && \(/g, '').replace(/\{handoff && '([^']*)'\}/g, ' $1')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/<[^>]+>/g, '\n')
    .split('\n').map((line) => line.trim()).filter((line) => line && line !== ')}' && line !== ')');
  const wording = ledger.claims.map((claim) => claim.exactWording);
  const headings = new Set(['Blanc Player', 'Why Blanc sent you here', 'Download Blanc Player', 'Mac', 'Windows', 'Linux .deb', 'Linux .rpm',
    'What Blanc Player does', 'Updates and verification', 'its release page']);
  for (const line of text) {
    if (headings.has(line)) continue;
    const sentences = line.split(/(?<=\.)\s+(?=[A-Z])/);
    for (const sentence of sentences) {
      assert.ok(wording.some((claim) => claim.includes(sentence) || sentence.includes(claim)), `not in the ledger: ${sentence}`);
    }
  }
  for (const claim of ledger.claims) assert.equal(claim.source, PAGE, claim.id);
});

test('the handoff sentences show only when the handoff is on', () => {
  for (const claim of ledger.claims.filter((entry) => entry.shownOnlyWhen)) {
    const at = page.indexOf(claim.exactWording.split('.')[0]);
    assert.ok(at > 0, claim.id);
    assert.match(page.slice(Math.max(0, at - 300), at), /\{handoff && /, `${claim.id} sits inside a handoff block`);
  }
  const body = page.slice(page.indexOf('<main'), page.indexOf('</main>'));
  assert.doesNotMatch(body.replace(/\{handoff && \([\s\S]*?\n    \)\}/, ''), /protected video\. When a site needs it/);
});

test('nothing else on the site links to the page or names Blanc Player', () => {
  const others = siteFiles('site/src').filter((file) => !['site/src/pages/[player].astro', 'site/src/data/blanc-player.json', 'site/src/styles/player.css', 'site/src/pages/sitemap.xml.js'].includes(file));
  for (const file of others) {
    const text = read(file);
    assert.doesNotMatch(text, /href=["'{`][^"'}`]*\/player\b/, `${file} links to /player`);
    assert.doesNotMatch(text, /Blanc Player|blanc-player/, `${file} names Blanc Player`);
  }
  assert.ok(!fs.existsSync(path.join(root, 'site/public/player.html')));
});

test('Linux offers both packages and explains system updates with or without the handoff', () => {
  assert.doesNotMatch(page + JSON.stringify(data) + JSON.stringify(ledger), /AppImage/);
  for (const kind of ['deb', 'rpm']) {
    assert.ok(page.includes(`download('linux-${kind}')`));
    assert.ok(page.includes(`href={${kind}.url}>Linux .${kind}</a>`));
  }
  const body = page.replace(/\{handoff && \([\s\S]*?\n    \)\}/, '').replace(/<\/?code>/g, '');
  for (const sentence of [
    "x64 .deb or .rpm. Installing it adds Blanc's package repository, which brings Blanc Player's updates.",
    'With Blanc Beta installed, run sudo apt install blanc-player or sudo dnf install blanc-player.',
  ]) {
    assert.ok(body.includes(sentence), sentence);
    const claim = ledger.claims.find(item => item.exactWording === sentence);
    assert.equal(claim?.releaseBacked, true);
    assert.equal(claim.shownOnlyWhen, undefined);
  }
});

async function checkInstall(release, bytes, signature, publicKeyPem) {
  if (!release) {
    assert.equal(bytes, null);
    assert.equal(signature, null);
    return;
  }
  assert.ok(bytes && signature && publicKeyPem);
  const { verifyInstallFile } = await import('../../scripts/player-install-file.mjs');
  const file = verifyInstallFile({ bytes, signature, publicKeyPem });
  assert.equal(file.version, release.version);
  assert.equal(release.tag, `v${release.version}`);
  assert.deepEqual(file.files, release.installFiles);
  assert.equal(file.files['windows-x64'].url, release.downloads.find(entry => entry.platform === 'windows').url);
}

test('the public install file and signature exist only for the matching published release', async () => {
  const optional = (file) => fs.existsSync(path.join(root, file)) ? fs.readFileSync(path.join(root, file)) : null;
  if (data.release) assert.ok(Number.isFinite(Date.parse(data.release.publishedAt)));
  await checkInstall(data.release, optional('site/public/player-install.json'),
    optional('site/public/player-install.json.sig')?.toString() ?? null,
    data.release && read('build/player-install-key.pub'));
});

test('a signed fixture must agree with the release version, URLs, byte counts and digests', async () => {
  const { buildInstallFile, signInstallFile } = await import('../../scripts/player-install-file.mjs');
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const { version, downloads, tag } = data.preview;
  const bytes = buildInstallFile({ version, assets: [
    { platform: 'mac-arm64', name: `Blanc-Player-${version}-arm64-mac.zip`, size: 11, sha256: 'a'.repeat(64) },
    { platform: 'windows-x64', name: `Blanc-Player-Setup-${version}.exe`, size: 12, sha256: 'b'.repeat(64) },
  ] });
  const signature = signInstallFile(bytes, privateKey.export({ type: 'pkcs8', format: 'pem' }));
  const key = publicKey.export({ type: 'spki', format: 'pem' });
  const release = { version, tag, downloads, installFiles: JSON.parse(bytes).files };
  await checkInstall(release, bytes, signature, key);
  await assert.rejects(checkInstall(null, bytes, null));
  await assert.rejects(checkInstall(null, null, signature));
  await assert.rejects(checkInstall(release, bytes, null, key));
  await assert.rejects(checkInstall(release, Buffer.concat([bytes, Buffer.from(' ')]), signature, key));
  await assert.rejects(checkInstall({ ...release, version: '0.0.0' }, bytes, signature, key));
  for (const field of ['url', 'size', 'sha256']) {
    const changed = structuredClone(release);
    changed.installFiles['mac-arm64'][field] = field === 'size' ? 13 : 'different';
    await assert.rejects(checkInstall(changed, bytes, signature, key));
  }
});
