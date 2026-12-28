#!/usr/bin/env node
// The website PR for a published Blanc Beta, written from the public release
// (docs/chromium-beta-release.md, "Daily betas"; the runbook's lessons item 13).
// Run by Claude after verify-public. It changes, in a fresh worktree of
// origin/main on its own branch:
//   site/src/data/blanc-beta.json                the Download page tile
//   site/public/updates/chromium-beta/arm64.xml  the release appcast, byte for byte
//   cloudflare/ping-worker/src/dl.js             BETA_DOWNLOAD (/dl/beta)
//   security/audit-surface-inventory.json        dl.js's digest
//   docs/website-blanc-beta-<version>-claims.json the claims ledger
// and opens the PR. It refuses when the release's waivers differ from the
// limitations the page lists: then the page's text changes, which needs the
// owner's approval, so a person writes that PR.
//
//   node chromium/release/daily/site-pr.mjs chromium-beta-2.0.0-beta.N [--dry]
//   (--dry stops before committing: nothing is pushed or opened)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { check, equal, reason, sha256, assetName, validateRelease } from '../policy.mjs';
import { ROOT } from '../preflight.mjs';
import { COSIGN_IDENTITY, COSIGN_ISSUER, REPO } from '../release.mjs';
import { betaNumber, listedLimits, loadStanding } from '../standing.mjs';

// Each limitation the page lists, by the gate whose waiver it stands for.
export const LIMITATIONS = {
  'no-drm-handoff': 'Protected video, such as Netflix or Spotify.',
  'production-sync-real-device': 'Sync checked against the live Sync service.',
};
// The redesigned Download page describes the same limitations under “What to know”.
// Recognize only the reviewed sentences. New wording still needs review.
const DOWNLOAD_LIMITATIONS = {
  'no-drm-handoff': 'Use a separate app for Netflix or Spotify.',
  'production-sync-real-device': 'Sync is still in testing. Check your settings before pairing.',
};
function limitationFor(text) {
  return Object.keys(LIMITATIONS).find(g => text === LIMITATIONS[g] || text === DOWNLOAD_LIMITATIONS[g]);
}
const STANDING_EVIDENCE = {
  'no-drm-handoff': "Listed under 'Not in this beta yet'. The beta ships without Widevine (enable_widevine = false); the no-drm-handoff gate is waived under the owner's standing decision of 2026-11-14 (release.json gateWaivers).",
  'production-sync-real-device': "Listed under 'Not in this beta yet'. production-sync-real-device is waived under the owner's standing decision of 2026-11-14 (release.json gateWaivers); the release notes keep the caution that Sync isn't checked end to end.",
};

// A limitation kept after its waiver was retired: its gate passes, and the
// thing is still not in the beta.
const PASSED_EVIDENCE = {
  'no-drm-handoff': "Listed under 'Not in this beta yet'. The beta ships without Widevine (enable_widevine = false), so protected video does not play. The no-drm-handoff gate passes: a site that asks for protected video gets a notice offering to install Blanc Player, a separate app, and open the page there (the release's acceptance.json; waiver retired by the owner, 2026-11-17).",
};

const swap = (text, from, to, what) => {
  check(text.split(from).length === 2, `expected exactly one ${what}`);
  return text.replace(from, to);
};

// The tile's version lines (download.astro derives the same text from
// blanc-beta.json): the beta's number, its full version and build, the Chromium
// it is built on, and its release day. Each ledger claim carrying a `field` is
// rewritten from the release; every other claim is the page's fixed text.
const releaseDay = published => new Date(`${published}T00:00:00Z`)
  .toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export function versionClaims(r, published) {
  const n = betaNumber(r.version), major = r.chromiumVersion.split('.')[0];
  return {
    'beta-number': { text: `Beta ${n}`, field: 'beta-number',
      evidence: `release.json version ${r.version}: beta ${n} of Blanc Beta 2.0.0.` },
    'beta-version': { text: `${r.version} · build ${r.build}`, field: 'beta-version',
      evidence: `release.json version ${r.version} and build ${r.build}, the appcast's sparkle:version.` },
    'chromium-major': { text: `Chromium ${major}`, field: 'chromium-major',
      evidence: `release.json chromiumVersion ${r.chromiumVersion}, the fork's Chromium tree (chrome/VERSION unchanged from upstream).` },
    'chromium-version': { text: r.chromiumVersion, field: 'chromium-version',
      evidence: `release.json chromiumVersion ${r.chromiumVersion}; the release's SBOM names the same Chromium.` },
    requirement: { text: 'Apple Silicon Macs · macOS 13 or later', field: 'requirement',
      evidence: `release.json arches [arm64] under the owner's standing Intel waiver, minimumSystemVersion 13.0 (${r.version}).` },
    released: { text: `Released ${releaseDay(published)}`, field: 'released',
      evidence: `The GitHub pre-release ${r.tag} was published on ${published} (UTC).` },
  };
}

// r: the public release.json; appcast: its appcast-arm64.xml text; dmg: {bytes, sha256};
// published: YYYY-MM-DD; publishedAt: GitHub's exact publish time, which the
// Download page counts its Last updated line from; files: the current contents on main.
export function siteFiles({ r, appcast, dmg, published, publishedAt, files, standing = loadStanding() }) {
  validateRelease(r);
  if (publishedAt !== undefined) check(publishedAt.slice(0, 10) === published, 'the publish time is not on the published day');
  equal(r.arches, ['arm64'], 'the site offers the Apple Silicon beta only');
  const n = betaNumber(r.version), name = assetName(r, 'arm64');
  const url = `https://github.com/${REPO}/releases/download/${r.tag}/${name}`;
  check(appcast.includes(`<enclosure url="${url}" length="${dmg.bytes}"`), 'the appcast does not point at the published DMG');
  const before = JSON.parse(files.betaJson);
  check(betaNumber(before.version) < n, 'the site already names this beta or a later one');
  const prev = JSON.parse(files.prevLedger);
  equal(prev.release, before.version, 'the previous claims ledger is not the site\'s current beta');
  // The page lists exactly these limitations; a change in waivers changes its text.
  const shown = prev.claims.map(c => limitationFor(c.text)).filter(Boolean).sort();
  const listed = listedLimits(standing, r.gateWaivers ?? {}).filter(g => LIMITATIONS[g]).sort();
  equal(listed, shown, 'the release\'s waivers differ from the limitations the page lists; the page text changes, so this PR needs the owner');

  const betaJson = JSON.stringify({
    version: r.version, build: r.build, tag: r.tag, published, publishedAt,
    releaseUrl: `https://github.com/${REPO}/releases/tag/${r.tag}`,
    dmg: { name, url, bytes: dmg.bytes, sha256: dmg.sha256 },
    feed: before.feed, requirement: before.requirement, chromium: r.chromiumVersion,
  }, null, 2) + '\n';
  const oldUrl = before.dmg.url;
  const dlJs = swap(files.dlJs, `export const BETA_DOWNLOAD = '${oldUrl}';`, `export const BETA_DOWNLOAD = '${url}';`, 'BETA_DOWNLOAD');
  const inventory = swap(files.inventory, sha256(Buffer.from(files.dlJs)), sha256(Buffer.from(dlJs)), 'dl.js inventory digest');
  const fresh = versionClaims(r, published);
  // A ledger from before the version figures (main before bnfy/blanc#1552) has
  // one requirement line ending in the version and no `field` lines; it keeps
  // that line, so this script works on either side of that merge.
  const legacy = !prev.claims.some(c => c.field);
  const LEGACY_REQUIREMENT = 'Apple Silicon Macs · macOS 13 or later · ';
  const ledger = {
    ...prev,
    release: r.version, tag: r.tag, sourceCommit: r.sourceCommit, publicRelease: published,
    releaseUrl: `https://github.com/${REPO}/releases/tag/${r.tag}`,
    releaseEvidence: "The release's own acceptance.json (every gate passed or waived under the owner's standing decisions) and docs/chromium-beta-release.md on chromium/next.",
    ownerDecisions: { ...prev.ownerDecisions, decisions: [...prev.ownerDecisions.decisions,
      `Beta.${n} (standing decision, owner 2026-11-14): the tile, its text and both limitations stay as for beta.${betaNumber(before.version)}; only the release it names changes. Its release notes keep the caution that Sync isn't checked end to end.`] },
    claims: prev.claims.map(c => {
      if (c.field) { check(fresh[c.field], `the claims ledger has an unknown field ${c.field}`); return fresh[c.field]; }
      if (legacy && c.text.startsWith(LEGACY_REQUIREMENT)) return { text: `${LEGACY_REQUIREMENT}${r.version}`, evidence: fresh.requirement.evidence };
      const gate = limitationFor(c.text);
      if (!gate) return c;
      const evidence = r.gateWaivers?.[gate] ? STANDING_EVIDENCE[gate] : PASSED_EVIDENCE[gate];
      check(evidence, `no evidence text for the limitation: ${gate}`);
      return { text: c.text, evidence: c.text === DOWNLOAD_LIMITATIONS[gate]
        ? evidence.replace("Listed under 'Not in this beta yet'.", "Listed under 'What to know'.")
        : evidence };
    }),
  };
  if (legacy) check(ledger.claims.some(c => c.text === `${LEGACY_REQUIREMENT}${r.version}`), 'the claims ledger has no requirement line');
  else for (const field of Object.keys(fresh)) check(ledger.claims.some(c => c.field === field), `the claims ledger has no ${field} line`);
  return {
    'site/src/data/blanc-beta.json': betaJson,
    'site/public/updates/chromium-beta/arm64.xml': appcast,
    'cloudflare/ping-worker/src/dl.js': dlJs,
    'security/audit-surface-inventory.json': inventory,
    [`docs/website-blanc-beta-${r.version}-claims.json`]: JSON.stringify(ledger, null, 2) + '\n',
  };
}

// Once main has the changelog's beta file (bnfy/blanc, docs/superpowers/specs/
// 2026-11-23-changelog-all-builds-design.md), the beta's website PR also
// refreshes blanc.day/changelog: the generator reads every published release,
// this beta included. Before that, nothing changes.
export function changelogFiles(tree, runner) {
  if (!fs.existsSync(path.join(tree, 'site/src/data/beta-releases.json'))) return [];
  runner('node', ['scripts/generate-site-changelog.mjs'], { cwd: tree });
  return ['site/src/data/beta-releases.json', 'site/src/data/releases.json'];
}

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...options });
  return { ok: result.status === 0, out: result.stdout ?? '' };
};
const must = (command, args, message, options) => { const r = run(command, args, options); check(r.ok, message); return r.out; };

function main(tag, dry = false) {
  check(/^chromium-beta-2\.0\.0-beta\.[1-9]\d*$/.test(tag ?? ''), 'usage: site-pr.mjs chromium-beta-2.0.0-beta.N [--dry]');
  const view = JSON.parse(must('gh', ['api', `repos/${REPO}/releases/tags/${tag}`], 'GitHub did not show the release'));
  check(view.draft === false && view.prerelease === true, 'the release is not a published pre-release');
  const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-site-pr-'));
  try {
    // Logged out, as anyone downloads them; the checksums verified against the pinned Sigstore identity.
    for (const name of ['release.json', 'appcast-arm64.xml', 'SHA256SUMS', 'SHA256SUMS.sigstore.json']) {
      const asset = view.assets.find(a => a.name === name);
      check(asset, `the release has no ${name}`);
      must('/usr/bin/curl', ['-fsSL', '--proto', '=https', '-o', path.join(fresh, name), asset.browser_download_url], 'a public download failed');
    }
    must('cosign', ['verify-blob', '--bundle', path.join(fresh, 'SHA256SUMS.sigstore.json'), '--certificate-identity', COSIGN_IDENTITY,
      '--certificate-oidc-issuer', COSIGN_ISSUER, path.join(fresh, 'SHA256SUMS')], 'the checksums did not verify against the pinned identity');
    const sums = Object.fromEntries(fs.readFileSync(path.join(fresh, 'SHA256SUMS'), 'utf8').trim().split('\n').map(l => l.split(/\s+\*?/).reverse()));
    for (const name of ['release.json', 'appcast-arm64.xml']) equal(sha256(fs.readFileSync(path.join(fresh, name))), sums[name], `${name} is not the signed one`);
    const r = JSON.parse(fs.readFileSync(path.join(fresh, 'release.json'), 'utf8'));
    equal(r.tag, tag, 'release.json names another tag');
    const appcast = fs.readFileSync(path.join(fresh, 'appcast-arm64.xml'), 'utf8');
    const dmgAsset = view.assets.find(a => a.name === assetName(r, 'arm64'));
    check(dmgAsset && /^[a-f0-9]{64}$/.test(sums[dmgAsset.name] ?? ''), 'the DMG is not in the signed checksums');
    const dmg = { bytes: dmgAsset.size, sha256: sums[dmgAsset.name] };
    const published = view.published_at.slice(0, 10);

    must('git', ['-C', ROOT, 'fetch', '-q', 'origin', 'main'], 'could not fetch main');
    const branch = `site/blanc-beta-${r.version}`, tree = path.join(fresh, 'main');
    must('git', ['-C', ROOT, 'worktree', 'add', '-q', ...(dry ? ['--detach'] : ['-b', branch]), tree, 'origin/main'], 'could not make a worktree of main');
    try {
      const read = rel => fs.readFileSync(path.join(tree, rel), 'utf8');
      const before = JSON.parse(read('site/src/data/blanc-beta.json'));
      const out = siteFiles({ r, appcast, dmg, published, publishedAt: view.published_at, files: {
        betaJson: read('site/src/data/blanc-beta.json'), dlJs: read('cloudflare/ping-worker/src/dl.js'),
        inventory: read('security/audit-surface-inventory.json'), prevLedger: read(`docs/website-blanc-beta-${before.version}-claims.json`) } });
      for (const [rel, text] of Object.entries(out)) fs.writeFileSync(path.join(tree, rel), text);
      const changelog = changelogFiles(tree, (command, args, options) => must(command, args, 'the changelog did not regenerate', options));
      must('node', ['--test', 'test/unit/site-blanc-beta.test.js'], 'the site\'s beta tests failed', { cwd: tree });
      must('node', ['scripts/audit-surface-inventory.mjs', '--check'], 'the audit inventory check failed', { cwd: tree });
      if (dry) return `dry run: the PR would change ${[...Object.keys(out), ...changelog].join(', ')}; the site's beta tests pass`;
      must('git', ['-C', tree, 'add', ...Object.keys(out), ...changelog], 'could not stage the files');
      const title = `Website: Blanc Beta ${r.version} on the Download page, its update feed and /dl/beta`;
      must('git', ['-C', tree, 'commit', '-q', '-m', `${title}\n\nGenerated by chromium/release/daily/site-pr.mjs from the public release ${r.tag}: the update feed is its appcast byte for byte, the Download tile and /dl/beta name its DMG, and the claims ledger records it under the owner's standing decisions. Only the tile's version lines change.`], 'could not commit');
      must('git', ['-C', tree, 'push', '-q', '-u', 'origin', branch], 'could not push the branch');
      const body = `Blanc Beta ${r.version} was published as a pre-release: https://github.com/${REPO}/releases/tag/${r.tag}\n\n`
        + `- \`site/public/updates/chromium-beta/arm64.xml\`: the release's appcast, byte for byte (checked against the Sigstore-signed checksums).\n`
        + `- \`site/src/data/blanc-beta.json\` and \`BETA_DOWNLOAD\`: the ${dmg.bytes}-byte DMG, SHA-256 \`${dmg.sha256}\`.\n`
        + `- \`docs/website-blanc-beta-${r.version}-claims.json\`: the same claims; the waivers are the owner's standing decisions.\n\n`
        + `Generated by \`chromium/release/daily/site-pr.mjs\`. Deploy blanc-ping before the site.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n`;
      return must('gh', ['pr', 'create', '--repo', REPO, '--base', 'main', '--head', branch, '--title', title, '--body', body], 'could not open the PR').trim();
    } finally {
      run('git', ['-C', ROOT, 'worktree', 'remove', '--force', tree]);
    }
  } finally { fs.rmSync(fresh, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { console.log(main(process.argv[2], process.argv[3] === '--dry')); }
  catch (error) { console.error(`Site PR stopped: ${reason(error)}.`); process.exitCode = 1; }
}
