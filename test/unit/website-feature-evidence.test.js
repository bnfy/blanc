const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const { execFileSync } = require('node:child_process');
const { runInNewContext } = require('node:vm');
const root = path.resolve(__dirname, '../..');
// Pre-2.0 evidence records name the family and Spaces pages at their original paths.
// Resolve those references against the same page at its new address.
const familySource = 'site/src/pages/blanc-1/tour.astro';
const movedPages = new Map([['site/src/pages/index.astro', familySource]]);
const read = file => fs.readFileSync(path.join(root, movedPages.get(file) ?? file), 'utf8');
const ledger = JSON.parse(read('docs/website-revamp-claims-v1.27.json'));
const captureLedger = JSON.parse(read('docs/website-trust-claims-v1.25.json'));
const previousLedger = JSON.parse(read('docs/website-v1.21-claims.json'));
const historicalLedger = JSON.parse(read('docs/website-v1.15-claims.json'));
const v132Ledger = JSON.parse(read('docs/website-v1.32-claims.json'));
const v133Ledger = JSON.parse(read('docs/website-v1.33-claims.json'));
const arcSwitchingLedger = JSON.parse(read('docs/website-arc-switching-claims-v1.38.json'));
const v134Ledger = JSON.parse(read('docs/website-v1.34-claims.json'));
const cinemaLedger = JSON.parse(read('docs/website-cinematic-homepage-claims-v1.34.json'));
const v140Ledger = JSON.parse(read('docs/website-v1.40-claims.json'));
const v145Ledger = JSON.parse(read('docs/website-v1.45-claims.json'));
const arc2Ledger = JSON.parse(read('docs/website-blanc-2-arc-claims.json'));
const media2Ledger = JSON.parse(read('docs/website-blanc-2-media-claims.json'));
const blocking2Ledger = JSON.parse(read('docs/website-blanc-2-ad-blocking-claims.json'));
const private2Ledger = JSON.parse(read('docs/website-blanc-2-private-tabs-claims.json'));
const ublockLedger = JSON.parse(read('docs/website-blanc-2-ublock-claims.json'));
const bangs2Ledger = JSON.parse(read('docs/website-blanc-2-bangs-claims.json'));
const security2Ledger = JSON.parse(read('docs/website-blanc-2-security-claims.json'));
const sync2Ledger = JSON.parse(read('docs/website-blanc-2-sync-claims.json'));
const profiles2Ledger = JSON.parse(read('docs/website-blanc-2-profiles-claims.json'));
const spaces2Ledger = JSON.parse(read('docs/website-blanc-2-workspaces-claims.json'));
movedPages.set(spaces2Ledger.retiredFrom, spaces2Ledger.pageSource);
const start2Ledger = JSON.parse(read('docs/website-blanc-2-start-page-claims.json'));
// Preserve checks on the last published Blanc 1 gallery and wording.
const originalStartGuide = execFileSync('git', ['show', 'f58699f002bdd64305e4dd324e50a26fe4629d79:site/src/pages/features/start-page.astro'], { cwd: root, encoding: 'utf8' });
const quiet2Ledger = JSON.parse(read('docs/website-blanc-2-quiet-tabs-claims.json'));
const vertical2Ledger = JSON.parse(read('docs/website-blanc-2-vertical-tabs-claims.json'));
const groups2Ledger = JSON.parse(read('docs/website-blanc-2-tab-groups-claims.json'));
const reopen2Ledger = JSON.parse(read('docs/website-blanc-2-reopen-closed-tabs-claims.json'));
const glance2Ledger = JSON.parse(read('docs/website-blanc-2-glance-claims.json'));
const gestures2Ledger = JSON.parse(read('docs/website-blanc-2-mouse-gestures-claims.json'));
const shortcuts2Ledger = JSON.parse(read('docs/website-blanc-2-shortcuts-claims.json'));
const island2Ledger = JSON.parse(read('docs/website-blanc-2-island-claims.json'));
const patron2Ledger = JSON.parse(read('docs/website-blanc-2-patron-claims.json'));
const about2Ledger = JSON.parse(read('docs/website-blanc-2-about-claims.json'));
const trust2Ledger = JSON.parse(read('docs/website-blanc-2-trust-claims.json'));
const policyLedger = JSON.parse(read('docs/website-blanc-2-privacy-claims.json'));
const arcWelcomeLedger = JSON.parse(read('docs/website-arc-welcome-claims.json'));
const compareLedger = JSON.parse(read('docs/website-compare-claims-2.0.0-beta.32.json'));
const iphoneLedger = JSON.parse(read('docs/website-iphone-1.0-claims.json'));
const spacesButtonLedger = JSON.parse(read('docs/website-spaces-button-claims.json'));
const onePasswordGuideLedger = JSON.parse(read('docs/website-1password-guide-claims.json'));
const ipadLedger = JSON.parse(read('docs/website-ipad-1.0.3-claims.json'));
const familyLedger = JSON.parse(read('docs/website-family-homepage-claims.json'));
const devicesLedger = JSON.parse(read('docs/website-homepage-devices-claims.json'));
const entities = { rsquo: '’', lsquo: '‘', amp: '&', ldquo: '“', rdquo: '”' };
// Compare source text only; consume incomplete tags and decode entities once.
const normalize = text => text.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*(?:>|$)/g, '').replace(/&(rsquo|lsquo|amp|ldquo|rdquo);/g, (_, name) => entities[name]).replace(/\s+/g, ' ').trim();
// Public v1.51.0 replaced the four Start Page layouts with one Start Page and
// widgets; the layout wording it retired leaves these ledgers' checks, and its
// new wording is recorded there (docs/website-v1.51-start-page-claims.json).
const v151StartLedger = JSON.parse(read('docs/website-v1.51-start-page-claims.json'));
const retiredWording = new Set(v151StartLedger.retiredWording);
// The Privacy & Security page was re-checked against public v1.52.0
// (docs/website-trust-v1.52-claims.json). Its retired wording leaves these
// checks only for the file it was retired from: other pages that still carry
// the same sentence stay guarded.
const v152TrustLedger = JSON.parse(read('docs/website-trust-v1.52-claims.json'));
// The Features page was brought up to public v1.52.0 the same way
// (docs/website-features-bento-claims-v1.52.json).
const v152BentoLedger = JSON.parse(read('docs/website-features-bento-claims-v1.52.json'));
// The tagline “A little less browser.” was retired on December 12, 2026
// (docs/website-tagline-retirement-2026-12-12.json): it leaves these checks
// for each file it left, and the headings that replace it are labels.
const taglineLedger = JSON.parse(read('docs/website-tagline-retirement-2026-12-12.json'));
const taglineLabels = file => taglineLedger.labels.filter(label => label.source === file).map(label => label.exactWording);
const retiredInFile = new Set([...v152TrustLedger.retired, ...v152BentoLedger.retired, ...taglineLedger.retired, ...familyLedger.retired].map(({ source, exactWording }) => `${source}\n${exactWording}`));
for (const record of [arc2Ledger, trust2Ledger, about2Ledger, media2Ledger, patron2Ledger, island2Ledger, shortcuts2Ledger, gestures2Ledger, glance2Ledger, reopen2Ledger, groups2Ledger, vertical2Ledger, quiet2Ledger, start2Ledger, spaces2Ledger, profiles2Ledger, sync2Ledger, blocking2Ledger, private2Ledger, security2Ledger, bangs2Ledger, ublockLedger, onePasswordGuideLedger]) {
  for (const text of record.retiredWording) retiredInFile.add(record.retiredFrom + '\n' + text);
}
// Retire only the old desktop wording replaced on the policy page.
for (const id of policyLedger.retiredFromV127) {
  const claim = ledger.claims.find(item => item.id === id);
  assert.equal(claim?.source, policyLedger.source, id);
  retiredInFile.add(claim.source + '\n' + claim.exactWording);
}
// The retired standalone page redirects to the still-checked Blanc 1 Support topic.
const retiredGuide = 'site/src/pages/features/1password.astro';
const isLive = claim => claim.source !== retiredGuide && !retiredWording.has(claim.exactWording) && !retiredInFile.has(`${claim.source}\n${claim.exactWording}`);
const live = claims => claims.filter(isLive);

// Many claims cite the same immutable release files. Check each revision/path
// pair once, batching new files per group so failures stay with the citing test.
const verifiedEvidence = new Set();
function assertEvidenceFiles(ref, files) {
  const pending = new Set();
  for (const file of files) {
    const spec = `${ref}:${file}`;
    if (!verifiedEvidence.has(spec)) pending.add(spec);
  }
  if (!pending.size) return;
  const specs = [...pending];
  // Batch mode exits successfully even for missing paths. Require an answer
  // for every input before caching any of them.
  const types = execFileSync('git', ['cat-file', '-z', '--batch-check=%(objecttype)'], {
    cwd: root, encoding: 'utf8', input: specs.join('\0') + '\0',
  }).trimEnd().split(/\r?\n/);
  assert.equal(types.length, specs.length, `incomplete Git evidence results for ${ref}`);
  for (const [i, spec] of specs.entries()) {
    assert.equal(types[i], 'blob', `expected an evidence file at ${spec}, got ${types[i]}`);
  }
  for (const spec of specs) verifiedEvidence.add(spec);
}

test('release evidence rejects missing files within a batch and checks each revision separately', () => {
  const ref = ledger.publicRelease;
  const missing = 'no-such-evidence-file.md';
  assert.throws(() => assertEvidenceFiles(ref, ['package.json', missing]), /no-such-evidence-file\.md missing/);
  assertEvidenceFiles(ref, ['package.json', 'package.json']);
  assert.throws(() => assertEvidenceFiles('no-such-release', ['package.json']), /no-such-release:package\.json missing/);
});

test('the Blanc 1 landing page distinguishes published features from the separate desktop beta', () => {
  const record = JSON.parse(read('docs/website-blanc-1-claims.json'));
  const page = normalize(read(record.source));
  assert.equal(execFileSync('git', ['rev-parse', record.publicRelease + '^{commit}'], { cwd: root, encoding: 'utf8' }).trim(), record.sourceSha);
  assert.ok(read(record.releaseRecord).includes(record.sourceSha));
  for (const claim of record.claims) {
    assert.ok(page.includes(claim.exactWording), claim.exactWording);
    assert.ok(claim.qualification && claim.evidence.length);
    if (claim.subject === 'Blanc 2 desktop beta') {
      assert.equal(claim.verdict, 'qualified');
      for (const file of claim.evidence) assert.ok(read(file).length, file);
    } else {
      assert.equal(claim.verdict, 'verified');
      assertEvidenceFiles(record.publicRelease, claim.evidence);
    }
  }
  const captures = read('docs/website-captures-v1.35.0.json');
  for (const state of ['resting', 'expanded']) {
    const file = 'site/public/press/blanc-island-' + state + '-v1.35.0-1280.webp';
    assert.ok(captures.includes(file) && fs.existsSync(path.join(root, file)), file);
  }
});

test('the public-release claim ledger resolves to verified v1.27.0, including blocking providers', () => {
  assert.equal(ledger.publicRelease, 'v1.27.0');
  assert.equal(execFileSync('git', ['rev-parse', ledger.publicRelease], { cwd: root, encoding: 'utf8' }).trim(), ledger.sourceSha);
  assert.ok(ledger.claims.length > 200);
  const paths = new Set();
  for (const claim of live(ledger.claims)) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    const source = read(claim.source);
    assert.ok(normalize(source).includes(claim.exactWording) || source.replace(/\s+/g, ' ').includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = ledger.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: release evidence and qualifications`);
      for (const file of group.evidence) paths.add(file);
    }
  }
  assertEvidenceFiles(ledger.publicRelease, paths);
});

test('current authentication claims link completed evidence rather than the preparation record', () => {
  const completed = execFileSync('git', ['show', `${ledger.completedReleaseEvidenceRevision}:${ledger.releaseEvidence}`], {cwd:root,encoding:'utf8'});
  assert.ok(completed.includes(ledger.sourceSha));
  assert.match(completed, /Publication and independent verification/);
  assert.match(completed, /Adjacent public updater handoffs/);
});

// Public v1.52.0: the Privacy & Security page's release evidence, guides and
// connections, re-checked against the tag (docs/website-trust-v1.52-claims.json).
test('the Privacy & Security page resolves to verified public v1.52.0 evidence', () => {
  const record = v152TrustLedger;
  assert.equal(record.publicRelease, 'v1.52.0');
  assert.equal(execFileSync('git', ['rev-parse', `${record.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), record.sourceSha);
  // The release record was completed after the tag, so it is read at the
  // revision that finished it, and the page links that revision.
  const completed = execFileSync('git', ['show', `${record.completedReleaseEvidenceRevision}:${record.releaseEvidence}`], { cwd: root, encoding: 'utf8' });
  assert.ok(completed.includes(record.sourceSha));
  assert.match(completed, /^## Independent verification$/m);
  assert.match(completed, /^## Updater handoffs$/m);
  assert.ok(read('site/src/components/ReleaseEvidence.astro').includes(record.completedReleaseEvidenceRevision));
  for (const claim of record.claims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    // The Security guide replaced two Blanc 1 paragraphs. Keep verifying their release evidence below.
    const retired = claim.source === security2Ledger.retiredFrom && security2Ledger.retiredWording.includes(claim.exactWording);
    assert.equal(normalize(read(claim.source)).includes(claim.exactWording), !retired, `${claim.id}: exact wording drifted`);
    assert.ok(claim.evidenceGroups.length, `${claim.id}: no release evidence`);
    for (const key of claim.evidenceGroups) {
      const group = record.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(record.publicRelease, group.evidence);
    }
  }
  // Retired wording is gone from the page it was on.
  for (const { source, exactWording } of record.retired) assert.ok(!normalize(read(source)).includes(exactWording), `${source} still says “${exactWording}”`);
});

test('the v1.15 claim ledger remains paired with its immutable release evidence', () => {
  assert.equal(historicalLedger.publicRelease, 'v1.15.0');
  assert.equal(
    execFileSync('git', ['rev-parse', historicalLedger.publicRelease], { cwd: root, encoding: 'utf8' }).trim(),
    historicalLedger.sourceSha
  );
});

test('new guide benefit and qualification paragraphs remain covered by the exact-wording ledger', () => {
  for (const slug of ['start-page', 'glance', 'workspaces', 'profiles', 'reopen-closed-tabs', '1password']) {
    const file = `site/src/components/guides/${slug}.astro`;
    const claims = new Set([...ledger.claims, ...v132Ledger.claims, ...v133Ledger.claims, ...v140Ledger.claims, ...v145Ledger.claims, ...spacesButtonLedger.claims, ...onePasswordGuideLedger.claims].filter(claim => claim.source === file).map(claim => claim.exactWording));
    for (const match of read(file).matchAll(/<(h[123]|p|figcaption)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
      const wording = normalize(match[2]);
      if (wording.length > 20) assert.ok(claims.has(wording), `${slug}: unrecorded wording: ${wording}`);
    }
  }
});

test('the 1Password guide names every Blanc 1 platform and sends Blanc 2 to the extension', () => {
  const record = onePasswordGuideLedger;
  const releases = { desktop: record, beta: record.beta };
  for (const { publicRelease, sourceSha } of Object.values(releases)) {
    assert.equal(execFileSync('git', ['rev-parse', `${publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), sourceSha);
  }
  for (const claim of record.claims) {
    assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = record.evidenceGroups[key];
      assert.ok(group.qualification);
      assertEvidenceFiles(releases[group.release].publicRelease, group.evidence);
    }
  }
  for (const wording of record.retiredWording) assert.ok(!normalize(read(record.retiredFrom)).includes(wording), wording);
  const released = { exports: {} };
  runInNewContext(execFileSync('git', ['show', `${record.publicRelease}:src/main/onepassword-availability.js`], { cwd: root, encoding: 'utf8' }), { module: released, process });
  assert.deepEqual(['darwin', 'win32', 'linux'].map(released.exports.onePasswordAccelerator), ['Cmd+Alt+P', 'Ctrl+Shift+P', 'Ctrl+Shift+P']);
  assert.equal(released.exports.isOnePasswordDeviceSupported({ platform: 'win32', runningUnderARM64Translation: true }), false);
});

test('search landing pages are fully covered by the exact-wording ledger and link their external sources', () => {
  const sources = new Set([...(ledger.externalSources || []), ...compareLedger.externalSources].map(source => source.url));
  for (const file of ['site/src/pages/arc-alternative.astro', 'site/src/pages/ublock-origin-after-chrome.astro']) {
    const page = read(file);
    const claims = live([...ledger.claims, ...v132Ledger.claims, ...v133Ledger.claims, ...arcSwitchingLedger.claims, ...v140Ledger.claims, ...arcWelcomeLedger.claims, ...compareLedger.claims, ...arc2Ledger.claims, ...ublockLedger.claims]).filter(claim => claim.source === file);
    const wording = new Set(claims.map(claim => claim.exactWording));
    for (const match of page.matchAll(/<(h[123]|p|figcaption|th|td)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
      assert.ok(wording.has(normalize(match[2])), `${file}: unrecorded wording: ${normalize(match[2])}`);
    }
    // A claim about another product rests on a recorded first-party source the page links.
    for (const claim of claims) {
      if (claim.evidenceGroups.length === 0) assert.ok(claim.externalSources?.length, `${claim.id}: no release evidence or external source`);
      for (const url of claim.externalSources || []) {
        assert.ok(sources.has(url), `${claim.id}: unrecorded external source ${url}`);
        assert.ok(page.includes(`href="${url}"`), `${claim.id}: the page does not link ${url}`);
      }
    }
  }
});

for (const [name, record, pageSource] of [
  ['Arc import instructions and illustration', arc2Ledger, 'site/src/pages/arc-alternative.astro'],
  ['Media kit descriptions', media2Ledger, 'site/src/pages/media.astro'],
  ['Bangs directory', bangs2Ledger, 'site/src/pages/bangs.astro'],
  ['Security guide', security2Ledger, 'site/src/pages/features/security.astro'],
  ['Private tabs guide', private2Ledger, 'site/src/pages/features/private-tabs.astro'],
  ['Ad blocking guide', blocking2Ledger, 'site/src/pages/features/ad-blocking.astro'],
  ['Sync guide', sync2Ledger, 'site/src/pages/features/sync.astro'],
  ['Profiles guide', profiles2Ledger, 'site/src/pages/features/profiles.astro'],
  ['Spaces guide', spaces2Ledger, 'site/src/pages/features/spaces.astro'],
  ['Start Page guide', start2Ledger, 'site/src/pages/features/start-page.astro'],
  ['Quiet Tabs guide', quiet2Ledger, 'site/src/pages/features/quiet-tabs.astro'],
  ['Vertical tabs guide', vertical2Ledger, 'site/src/pages/features/vertical-tabs.astro'],
  ['Tab groups guide', groups2Ledger, 'site/src/pages/features/tab-groups.astro'],
  ['Reopen closed tabs guide', reopen2Ledger, 'site/src/pages/features/reopen-closed-tabs.astro'],
  ['Glance guide', glance2Ledger, 'site/src/pages/features/glance.astro'],
  ['Mouse gestures guide', gestures2Ledger, 'site/src/pages/features/mouse-gestures.astro'],
  ['Shortcuts guide', shortcuts2Ledger, 'site/src/pages/features/command-palette.astro'],
  ['Island guide', island2Ledger, 'site/src/pages/features/island.astro'],
  ['Patron terms and activation', patron2Ledger, 'site/src/pages/patron.astro'],
  ['About disclosures', about2Ledger, 'site/src/pages/about.astro'],
  ['Privacy & Security disclosures', trust2Ledger, 'site/src/pages/trust.astro'],
]) test(`Blanc 2 ${name} map to the three public desktop betas`, () => {
  assert.equal(record.pageSource ?? record.retiredFrom, pageSource);
  const page = normalize(read(pageSource));
  for (const text of record.retiredWording) assert.ok(!page.includes(text), text);
  assert.deepEqual(Object.keys(record.releases).sort(), ['linux', 'mac', 'windows']);
  for (const release of Object.values(record.releases)) {
    const tag = release.publicRelease;
    assert.equal(execFileSync('git', ['rev-parse', tag + '^{commit}'], { cwd: root, encoding: 'utf8' }).trim(), release.sourceSha);
    const published = JSON.parse(read(release.releaseEvidence));
    assert.equal(published.tag, tag);
    assert.equal(published.sourceCommit, release.sourceSha);
    for (const group of Object.values(record.evidenceGroups)) {
      assert.ok(group.qualification && group.evidence.length);
      assertEvidenceFiles(tag, group.evidence);
      for (const file of group.references || []) assert.ok(read(file).length > 0, file);
    }
  }
  for (const claim of record.claims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(claim.evidenceGroups.length && claim.evidenceGroups.every(key => record.evidenceGroups[key]), claim.id);
    const source = read(claim.source);
    assert.ok(normalize(source).includes(claim.exactWording) || source.includes(claim.exactWording), claim.id);
  }
});

test('Security uses the desktop site information states, permissions and exception removal', () => {
  const guide = read(security2Ledger.retiredFrom);
  const messages = JSON.parse(read('copy/messages/en.json'));
  const used = [...guide.matchAll(/messages\['([^']+)'\]\.message/g)].map(m => m[1]);
  assert.deepEqual(used, ['siteSecurity.secure.title', 'siteSecurity.secure.summary',
    'siteSecurity.insecure.title', 'siteSecurity.insecure.summary', 'siteSecurity.certError.title', 'certError.dateInvalid']);
  for (const { publicRelease } of Object.values(security2Ledger.releases)) {
    const source = file => execFileSync('git', ['show', publicRelease + ':' + file],
      {cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024});
    const strings = JSON.parse(source('copy/messages/en.json'));
    for (const key of used) assert.equal(messages[key].message, strings[key].message, publicRelease + ' ' + key);
    const host = source('chromium/blanc/island/host.js');
    assert.ok(host.includes('tab.siteInfo = BlancSiteSecurity.buildSiteInfo(tab.committedUrl'));
    assert.ok(host.includes("certificateError: certificate?.state === 'error'"));
    const model = source('chromium/blanc/island/site-security.js');
    assert.ok(model.includes("ERR_CERT_DATE_INVALID: 'certError.dateInvalid'"));
    const panel = source('chromium/blanc/island/overlay.js');
    assert.ok(panel.includes("panelSiteInfo.addEventListener('click'"));
    assert.ok(panel.includes('window.browserAPI.siteInfoForgetCertificateException()'));
    assert.ok(source('chromium/blanc/browser/ui/blanc_prototype_ui.cc').includes('RevokeUserAllowExceptionsHard'));
    const prompts = source('chromium/blanc/browser/ui/permission_prompt.inc');
    for (const type of ['kMicStream', 'kCameraStream', 'kGeolocation', 'kNotifications']) {
      assert.ok(prompts.includes('RequestType::' + type), publicRelease + ' ' + type);
    }
    assert.ok(source('chromium/blanc/island/extensions.js').includes('detail.siteAccess'));
  }
  assert.ok(guide.includes('Stop allowing') && guide.includes('Chrome Web Store'));
  assert.ok(!guide.includes('No general extension installation'));
});

test('the Private Tabs guide follows desktop session, Island and search behavior', () => {
  const guide = normalize(read(private2Ledger.retiredFrom));
  for (const { publicRelease } of Object.values(private2Ledger.releases)) {
    const source = file => execFileSync('git', ['show', publicRelease + ':chromium/blanc/' + file],
      {cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024});
    const session = source('private/private_tabs.h');
    assert.ok(session.includes('IsPrivateProfileOf(source, window_profile)') && session.includes('window_profile->GetPrimaryOTRProfile'));
    assert.ok(guide.includes('stay in the same private session') && guide.includes('Quit Blanc to clear the private session'));
    const overlay = source('island/overlay.js');
    assert.ok(overlay.includes("cmd: '/private'") && overlay.includes("footerNewPrivate.addEventListener('click'"));
    assert.ok(overlay.includes('if (activeTab()?.private) suppressProviderSuggestions = true'));
    assert.ok(guide.includes('/private') && guide.includes('skips search suggestions from your provider'));
    assert.ok(source('browser/ui/blanc_prototype_ui.cc').includes('InterceptAction(browser, kActionNewIncognitoWindow'));
    assert.ok(guide.includes('⌘ Shift N') && guide.includes('Ctrl Shift N'));
    const strip = source('island/renderer.js');
    assert.ok(strip.includes('pillPrivateChip.hidden = !tab?.private'));
    assert.match(strip, /for \(const chip of \[pillPrivateChip[^]*?window\.browserAPI\.closeTab\(state\.activeTabId\)/);
    assert.ok(source('services/blocker/blocking_policy.inc').includes('GetOriginalProfile()->GetPrefs()'));
    assert.ok(guide.includes('share ad blocking exceptions'));
  }
});

test('the uBlock Origin page keeps the provider switch and supported platforms specific to Blanc 1', () => {
  const { legacy, retiredFrom, retiredWording, claims, desktopEvidence } = ublockLedger;
  const source = read(retiredFrom);
  const page = normalize(source);
  // Reuse the desktop guide’s checked release tags, provider and per-site evidence.
  assert.deepEqual(JSON.parse(read(desktopEvidence)), blocking2Ledger);
  const sources = { ...blocking2Ledger.evidenceGroups, legacy };
  assert.equal(execFileSync('git', ['rev-parse', legacy.publicRelease + '^{commit}'], {cwd: root, encoding:'utf8'}).trim(), legacy.sourceSha);
  assert.ok(read(legacy.releaseEvidence).includes(legacy.sourceSha));
  assertEvidenceFiles(legacy.publicRelease, legacy.evidence);
  const release = file => JSON.parse(execFileSync('git', ['show', legacy.publicRelease + ':' + file], {cwd:root, encoding:'utf8'}));
  const platforms = release('src/main/ublock-platforms.json');
  const manifest = release('ublock/upstream/manifest.json');
  assert.equal(manifest.manifest_version, 2);
  assert.equal(manifest.version, platforms.ublock);
  assert.deepEqual(Object.keys(platforms.platforms).filter(k => platforms.platforms[k].enabled).sort(),
    ['darwin-arm64', 'darwin-x64', 'linux-x64', 'win32-x64']);
  assert.ok(page.includes('Blanc ' + legacy.publicRelease.slice(1) + ' includes uBlock Origin ' + manifest.version));
  assert.ok(page.includes('Only Blanc 1 lets you switch') && page.includes('Rosetta'));
  for (const text of retiredWording) assert.ok(!page.includes(text), text);
  for (const claim of claims) {
    assert.ok(page.includes(claim.exactWording) || source.includes(claim.exactWording), claim.id);
    assert.ok(claim.evidenceGroups.length && claim.evidenceGroups.every(key => sources[key]?.qualification), claim.id);
  }
  for (const [, , text] of source.matchAll(/<(li|summary)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    assert.ok(claims.some(c => c.exactWording === normalize(text)), text);
  }
});

test('the ad blocking guide follows the desktop provider, exceptions and commands', () => {
  const guide = normalize(read(blocking2Ledger.retiredFrom));
  for (const { publicRelease } of Object.values(blocking2Ledger.releases)) {
    const source = file => execFileSync('git', ['show', publicRelease + ':chromium/blanc/' + file],
      {cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024});
    const host = source('island/host.js');
    assert.ok(host.includes("active: 'blanc', choice: 'blanc', disabled: true, hidden: true"));
    assert.ok(host.includes('ublockAvailable: false') && guide.includes('belongs to Blanc 1'));
    assert.ok(source('services/blocker/blocking_policy.inc').includes('GetOriginalProfile()->GetPrefs()'));
    assert.ok(guide.includes('Regular and private tabs in the same profile share site exceptions'));
    const overlay = source('island/overlay.js');
    for (const cmd of ['/allow-ads', '/block-ads']) {
      assert.ok(overlay.includes("cmd: '" + cmd + "'") && guide.includes(cmd), publicRelease + ' ' + cmd);
    }
    const ui = source('browser/ui/blanc_prototype_ui.cc');
    assert.ok(ui.includes('SetBlockingSiteException(profile, url, false)') && ui.includes('SetBlockingEnabled(profile, !blanc::BlockingEnabled(profile))'));
    assert.ok(guide.includes('for the whole profile'));
    const lists = JSON.parse(source('third_party/blocker/bundle.json')).filters.lists.map(list => list.file);
    assert.ok(lists.includes('easylist.txt') && lists.includes('easyprivacy.txt'));
  }
});

test('the Sync guide uses desktop setup labels and distinguishes the two sharing choices', () => {
  const guide = normalize(read(sync2Ledger.retiredFrom));
  assert.equal(sync2Ledger.claims.filter(c => c.id.startsWith('key-step-')).length, 4);
  for (const {publicRelease} of Object.values(sync2Ledger.releases)) {
    const source = file => execFileSync('git', ['show', publicRelease + ':chromium/' + file],
      {cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024});
    const setup = source('patches/0042-blanc-sync-settings.patch');
    const layout = source('patches/0060-blanc-sync-layout.patch');
    for (const label of ['Turn on Sync', 'Add this device with a code', 'Connect', 'Other ways', 'Start with a name and passphrase']) {
      assert.ok(setup.includes('u"' + label + '"') && guide.includes(label), publicRelease + ' ' + label);
    }
    for (const label of ['Add device', 'Open tabs — From this device', 'Keep Spaces and groups in sync on this device', 'What syncs']) {
      assert.ok(layout.includes('>' + label + '<') && guide.includes(label), publicRelease + ' ' + label);
    }
    assert.ok(setup.includes('good for ten minutes') && guide.includes('ten minutes'));
    const recovery = source('patches/0160-blanc-sync-recovery-code.patch');
    assert.ok(recovery.includes('sync.copyRecoveryCode') && recovery.includes('u"Copy recovery code"'));
    assert.ok(guide.includes('Copy recovery code') && guide.includes('without a passphrase'));
    const island = source('blanc/island/overlay.js');
    assert.ok(island.includes("cmd: '/sync'") && island.includes('renderDevicesDrawer') && guide.includes('/sync'));
    assert.ok(island.includes("cmd: '/send'") && island.includes('sendActiveTabTo') && guide.includes('/send Laptop'));
    assert.ok(source('tests/fork-steps/sync.mjs').includes('new ungrouped local tab'));
    assert.ok(source('blanc/browser/sync/desktop_sync_service.cc').includes('ProfileManager::GetInitialProfileDir()'));
    assert.ok(guide.includes('default profile') && guide.includes('read-only list'));
  }
});

test('the Profiles guide matches the desktop picker, local sessions and Sync scope', () => {
  const guide = normalize(read(profiles2Ledger.retiredFrom));
  assert.equal(profiles2Ledger.claims.filter(c => c.id.startsWith('key-step-')).length, 3);
  for (const { publicRelease } of Object.values(profiles2Ledger.releases)) {
    const source = file => execFileSync('git', ['show', publicRelease + ':chromium/' + file],
      { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
    const picker = source('tests/fork-steps/profiles.mjs');
    for (const id of ['#blancProfiles', '#addProfile', '#nameInput', '#doneButton', '#removeConfirmationButton']) {
      assert.ok(picker.includes(id), publicRelease + ' ' + id);
    }
    assert.ok(picker.includes('each profile sees only its own Favorites') && picker.includes('document.cookie'));
    assert.ok(source('blanc/island/overlay.js').includes("cmd: '/settings'") && guide.includes('/settings'));
    assert.ok(source('blanc/browser/ui/chromium_settings_handler.inc').includes('ProfilePicker::Show('));
    assert.ok(source('blanc/browser/ui/spaces_across_profiles.inc').includes('OpenSpaceInProfile('));
    const sync = source('blanc/browser/sync/desktop_sync_service.cc');
    assert.ok(sync.includes('ProfileManager::GetInitialProfileDir()') && sync.includes('!profile->IsRegularProfile()'));
  }
  assert.doesNotMatch(guide, /Create profile window|requires its exact name|Personal is permanent/);
});

test('Spaces commands, presets, limits and recovery match the published desktop builds', () => {
  const guide = normalize(read(spaces2Ledger.pageSource));
  const { colors, symbols } = JSON.parse(read('site/src/data/space-identity.json'));
  for (const { publicRelease: tag } of Object.values(spaces2Ledger.releases)) {
    const island = file => execFileSync('git', ['show', tag + ':chromium/blanc/island/' + file],
      {cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024});
    const scope = { module: { exports: {} } };
    runInNewContext(island('space-identity.js'), scope);
    const { PRESETS, SYMBOLS } = scope.module.exports;
    assert.deepEqual(colors, JSON.parse(JSON.stringify(PRESETS)), tag);
    assert.deepEqual(symbols, JSON.parse(JSON.stringify(SYMBOLS)), tag);
    const ui = island('workspace-ui.js');
    const host = island('host.js');
    const overlay = island('overlay.js');
    for (const cmd of ['/space', '/bring-tabs']) {
      assert.ok(overlay.includes("cmd: '" + cmd + "'") && guide.includes(cmd), tag + ' ' + cmd);
    }
    assert.ok(ui.includes('if (existing) this.switchTo(existing); else beginNew({ name, thisProfile: true })'));
    assert.ok(ui.includes('ws.editor.thisWindow') && ui.includes('ws.editor.empty'));
    assert.ok(host.includes('const SPACE_LIMIT = 25;') && guide.includes('25 Spaces per profile'));
    assert.ok(host.includes('!tab.private') && host.includes('spaceProtection'));
    assert.ok(island('adapter.js').includes("'Move to Space'") && guide.includes('Move to Space'));
    assert.ok(ui.includes('api.restoreWorkspace') && ui.includes('api.undoRemoveWorkspace'));
  }
});

test('Start Page preview and controls match the three desktop builds', () => {
  const demo = read('site/src/components/KickturnPreview.astro');
  const guide = normalize(read(start2Ledger.retiredFrom));
  const labels = ['Kickturn', '24-hour clock', 'Shortcuts', 'Brush strokes', 'Allo', 'Roboto Flex', 'Glass', 'Solid', 'Favorites', 'On your other devices'];
  for (const {publicRelease: tag} of Object.values(start2Ledger.releases)) {
    const source = file => execFileSync('git', ['show', tag + ':chromium/blanc/island/pages/' + file],
      {cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024});
    const html = source('newtab.html');
    const adapter = source('newtab-adapter.js');
    const wallpaper = source('newtab-wallpaper.js');
    for (const label of labels) assert.ok(html.includes(label) && (guide + demo).includes(label), label);
    for (const key of ['hour24', 'shortcuts', 'strokes']) {
      assert.ok(html.includes('data-kickturn-option="' + key + '"') && demo.includes('name="' + key + '"'), key);
    }
    assert.ok(adapter.includes("isDesktop && !isPrivatePage && (fresh || value.source === 'kickturn')"));
    assert.ok(adapter.includes('count < 1 || count > 12') && guide.includes('1 to 12'));
    assert.ok(wallpaper.includes('hour >= 5') && wallpaper.includes('hour < 19') && wallpaper.includes("phaseForTime(date) === 'night'"));
    assert.ok(guide.includes('5 am') && guide.includes('7 pm'));
    assert.ok(source('start-pins.js').includes('[...pinned, ...rest].slice(0, limit)'));
    for (const name of ['canvas', 'mahjong']) assert.ok(html.includes('blanc://' + name + '/'));
    assert.doesNotMatch(guide, /match each space|ledger|billboard|tally/i);
  }
});

test('Quiet Tabs commands, eligibility and Mac preset preview match the shipped desktop builds', () => {
  const modes = read('site/src/components/QuietTabsModes.astro');
  const guide = normalize(read(quiet2Ledger.retiredFrom));
  for (const {publicRelease: tag} of Object.values(quiet2Ledger.releases)) {
    const source = file => execFileSync('git', ['show', tag + ':chromium/' + file],
      {cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024});
    assert.ok(source('blanc/island/overlay.js').includes("cmd: '/sleep'") && guide.includes('/sleep'));
    assert.ok(source('blanc/island/adapter.js').includes("item('quiet', 'tabsMenu.quiet', 'Quiet Tabs'"));
    assert.ok(source('blanc/island/host.js').includes("request('quietCandidate'"));
    assert.ok(source('blanc/browser/ui/blanc_prototype_ui.cc').includes('!explicit_quiet && TabPinned(model, index)'));
    assert.ok(source('blanc/browser/ui/blanc_quiet_probe.h').includes('window.scrollY > 3 * window.innerHeight'));
    const patch = source('patches/0159-blanc-performance-modes.patch');
    assert.ok(patch.includes('registry->RegisterStringPref("blanc.prototype.quiet_delay", "1h")'));
    assert.ok(patch.includes('+#if BUILDFLAG(IS_MAC)\n+      {"blanc.prototype.quiet_delay"'));
    assert.ok(/\+<if expr="is_macosx">\n\+[^\n]+\n\+  <blanc-performance/.test(patch));
    const names = patch.match(/export const names = \[(.+?)\]/)[1].replaceAll("'", '').split(', ');
    const delays = Array.from(patch.matchAll(/cap: \w+, delay: '(\w+)', preload:/g), m => m[1]);
    const labels = {'30m': 'After 30 min', '1h': 'After 1 hour', '6h': 'After 6 hours'};
    const presets = Array.from(modes.matchAll(/name: '([^']+)', delay: '([^']+)'/g), m => [m[1], m[2]]);
    assert.deepEqual(presets, names.map((name, i) => [name, labels[delays[i]]]));
    const images = Array.from(patch.matchAll(/data:image\/webp;base64,([\w+/=]+)/g), m => m[1]);
    assert.equal(images.length, names.length + 1);
    for (const [index, name] of [...names, 'Custom'].entries()) {
      const file = 'site/public/blanc-2/performance-' + name.toLowerCase() + '.webp';
      assert.ok(fs.readFileSync(path.join(root, file)).equals(Buffer.from(images[index], 'base64')), file);
    }
  }
});

test('Vertical tabs controls, resize steps and preview limits match the published builds', () => {
  const guide = normalize(read(vertical2Ledger.retiredFrom));
  for (const {publicRelease: tag} of Object.values(vertical2Ledger.releases)) {
    const island = file => execFileSync('git', ['show', tag + ':chromium/blanc/island/' + file], {cwd: root, encoding: 'utf8'});
    for (const [file, label] of [['overlay.html', 'Turn vertical tabs on'], ['index.html', 'Turn vertical tabs off']]) {
      assert.ok(island(file).includes(label) && guide.includes(label), tag + ' ' + label);
    }
    const shortcuts = island('shortcuts-table.js');
    for (const [key, hint] of [['meta', '⌥ ⌘ V'], ['ctrl', 'Ctrl Alt V']]) {
      assert.ok(shortcuts.split('\n').some(line => line.includes('"toggle-vertical-tabs"') &&
        line.includes('"mods":["' + key + '","alt"],"key":"V"')) && guide.includes(hint), tag + ' ' + hint);
    }
    assert.match(island('host.js'), /Math.max\(200, Math.min\(360, Number\(localStorage.getItem\('blanc.prototype.railWidth'\)\) \|\| 248\)\)/);
    const rail = island('vertical-tabs.js');
    assert.ok(rail.includes("resizeHandle.addEventListener('dblclick'"));
    assert.ok(rail.includes('event.shiftKey ? 24 : 8'));
    const hover = island('rail-hover.js');
    assert.ok(hover.includes('OPEN_DELAY_MS = 500'));
    assert.ok(hover.includes("if (tab.private) return 'private'"));
    assert.ok(hover.includes("if (tab.asleep) return 'quiet'"));
    assert.ok(hover.includes('group?.collapsed'));
  }
});

test('Tab groups menu labels, commands, color choices and pin placement match the published builds', () => {
  const source = read(groups2Ledger.retiredFrom);
  const guide = normalize(source);
  for (const { publicRelease: tag } of Object.values(groups2Ledger.releases)) {
    const island = file => execFileSync('git', ['show', tag + ':chromium/blanc/island/' + file], {cwd: root, encoding: 'utf8'});
    const overlay = island('overlay.js');
    const adapter = island('adapter.js');
    const identity = island('space-identity.js');
    const renderer = island('renderer.js');
    for (const command of ['/group', '/ungroup', '/close-group']) {
      assert.ok(guide.includes(command) && overlay.includes("cmd: '" + command + "'"), tag + ' ' + command);
    }
    for (const label of ['New Group…', 'Move to Group']) {
      assert.ok(guide.includes(label) && adapter.includes("'" + label + "'"), tag + ' ' + label);
    }
    const palette = [...identity.matchAll(/id: '(\w+)', hex: '(#[a-f0-9]{6})'/g)];
    assert.equal(palette.length, 8, tag);
    for (const [, id, hex] of palette) assert.ok(source.toLowerCase().includes("['" + id + "', '" + hex + "']"), tag + ' ' + id);
    assert.ok(renderer.includes('const pins = state.tabs.filter(isTilePin)') && renderer.includes('!!t.pinned && !t.groupId'), tag);
  }
});

test('Recently closed demo controls and shortcuts match the three published desktop builds', () => {
  const guide = normalize(read(reopen2Ledger.retiredFrom));
  const demo = read('site/src/components/RecentlyClosed.astro');
  for (const [platform, { publicRelease: tag }] of Object.entries(reopen2Ledger.releases)) {
    const island = file => execFileSync('git', ['show', tag + ':chromium/blanc/island/' + file], {cwd: root, encoding: 'utf8'});
    const scope = {window: {}};
    runInNewContext(island('shortcuts-table.js'), scope);
    const shortcuts = scope.window.BlancShortcuts[platform === 'windows' ? 'win' : platform];
    const chord = shortcuts.find(row => row.id === 'reopen-tab').keys[0];
    const labels = platform === 'mac' ? {meta: '⌘', shift: '⇧'} : {ctrl: 'Ctrl', shift: 'Shift'};
    assert.ok(guide.includes([...chord.mods.map(mod => labels[mod]), chord.key].join(' ')), tag);
    const overlay = island('overlay.js');
    assert.ok(guide.includes('/reopen') && overlay.includes("cmd: '/reopen'"), tag);
    for (const action of ['reopen', 'close']) {
      const icon = overlay.split("    " + action + ": '<svg")[1].split('</svg>')[0];
      assert.ok(demo.includes(icon.slice(icon.indexOf('<path'))), tag + ' ' + action);
    }
  }
});

test('Glance artwork and control names match the three published desktop builds', () => {
  const sprite = read('site/public/blanc-2/glance-controls.svg');
  const guide = normalize(read(glance2Ledger.retiredFrom));
  const controls = [...sprite.matchAll(/<symbol id="([^"]+)"[^>]*>(.*?)<\/symbol>/g)];
  assert.equal(controls.length, 5);
  for (const { publicRelease: tag } of Object.values(glance2Ledger.releases)) {
    const header = execFileSync('git', ['show', tag + ':chromium/blanc/island/index.html'], {cwd: root, encoding: 'utf8'});
    for (const [, id, paths] of controls) {
      const control = header.split('id="' + id + '"')[1].split('</svg>')[0];
      assert.ok(control.endsWith(paths), tag + ' ' + id);
      const name = control.match(/aria-label="([^"]+)"/)[1].split(' — ')[0];
      assert.ok(guide.includes(name), name);
    }
  }
});

test('Mouse gestures guide previews the defaults and names the actions in each published editor', () => {
  const guide = normalize(read(gestures2Ledger.retiredFrom));
  const demo = read('site/src/components/GesturePractice.astro');
  for (const { publicRelease: tag } of Object.values(gestures2Ledger.releases)) {
    const shipped = file => execFileSync('git', ['show', tag + ':chromium/' + file], { cwd: root, encoding: 'utf8' });
    const prefs = shipped('patches/0068-blanc-mouse-gestures.patch');
    const editor = shipped('patches/0155-blanc-appearance-order-and-gestures.patch');
    const strings = shipped('blanc/common/settings_strings.h');
    assert.ok(prefs.includes('RegisterBooleanPref("blanc.mouse_gestures.enabled", false)'), tag);
    assert.match(editor, /MAX_GESTURES = 16;/);
    assert.match(editor, /MAX_DIRECTIONS = 3;/);
    assert.ok(editor.includes('<settings-blanc-mouse-gestures>'));
    const label = key => strings.match(new RegExp('"blancGesture' + key + '", u"([^"]+)"'))[1];
    const defaults = [...prefs.matchAll(/\.Set\("([LRUD])", "(\w+)"\)/g)];
    assert.equal(defaults.length, 4);
    for (const [, key, action] of defaults) {
      const row = [key, label('Dir' + key), label('Action' + action)].map(text => "'" + text + "'").join(', ');
      assert.ok(demo.includes(row), tag + ' ' + row);
    }
    const actions = editor.match(/\+export const ACTIONS[^=]*= \[([^\]]+)\]/)[1];
    const names = [...actions.matchAll(/'(\w+)'/g)].map(([, key]) => label('Action' + key));
    assert.equal(names.length, 9);
    for (const name of names) assert.ok(guide.includes(name), tag + ' ' + name);
  }
});

test('About and the Media Kit use the approved Blanc 2 press artwork and reviewed copy', () => {
  const { icon, retiredFrom, claims } = about2Ledger;
  const source = read(retiredFrom);
  assert.ok(source.includes('src="' + icon.asset.slice('site/public'.length) + '"'));
  assert.equal(icon.asset, 'site/public/blanc-2/sunrise-2-light.png');
  const kit = read('site/src/data/media-kit.mjs');
  for (const [name, digest] of Object.entries(media2Ledger.pressIcons)) {
    const file = '/blanc-2/' + name;
    assert.ok(kit.includes(`png: '${file}'`), name);
    const bytes = fs.readFileSync(path.join(root, 'site/public', file));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), digest, name);
  }
  const reviewed = new Set(claims.map(claim => claim.exactWording));
  for (const [, , html] of source.matchAll(/<(h[12]|p)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    assert.ok(reviewed.has(normalize(html)), normalize(html));
  }
});

test('Privacy & Security copy stays covered by the beta review, including platform instructions', () => {
  for (const file of [trust2Ledger.retiredFrom, 'site/src/components/TrustReleases.astro']) {
    const source = read(file);
    const reviewed = new Set(trust2Ledger.claims.filter(c => c.source === file).map(c => c.exactWording));
    for (const [, , html] of source.matchAll(/<(h[123]|p|summary|legend|label|dt|dd)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
      // Template expressions (the release data and platform strings) are checked separately.
      const text = normalize(html);
      if (text && !text.includes('{')) assert.ok(reviewed.has(text), text);
    }
    for (const [, text] of source.matchAll(/(?:publisher|update): '(.+)',/g)) assert.ok(reviewed.has(text), text);
  }
  for (const [platform, release] of Object.entries(trust2Ledger.releases)) {
    const suffix = platform === 'mac' ? '' : '-' + platform;
    assert.equal(JSON.parse(read('site/src/data/blanc-beta' + suffix + '.json')).tag, release.publicRelease,
      'Review the privacy disclosures for the new ' + platform + ' beta');
  }
});

test('the policy distinguishes the published desktop builds, the collector and website measurement', () => {
  assert.equal(policyLedger.source, 'site/src/pages/privacy.astro');
  const policy = normalize(read(policyLedger.source));
  for (const id of policyLedger.retiredFromV127) {
    assert.ok(!policy.includes(ledger.claims.find(item => item.id === id).exactWording), id);
  }
  for (const group of Object.values(policyLedger.evidenceGroups)) {
    assert.ok(group.qualification && group.files.length);
    if (group.release === 'desktop') {
      for (const { publicRelease } of Object.values(trust2Ledger.releases)) assertEvidenceFiles(publicRelease, group.files);
    } else if (group.release) {
      assertEvidenceFiles(group.release, group.files);
    } else {
      for (const file of group.files) assert.ok(read(file).length, file);
    }
  }
  assert.equal(policyLedger.termsSource, 'site/src/pages/terms.astro');
  const terms = normalize(read(policyLedger.termsSource));
  for (const [document, claims] of [[policy, policyLedger.claims], [terms, policyLedger.termsClaims]]) {
    assert.ok(claims.length);
    for (const { exactWording, evidenceGroups } of claims) {
      assert.ok(document.includes(exactWording), exactWording);
      assert.ok(evidenceGroups.length && evidenceGroups.every(key =>
        policyLedger.evidenceGroups[key] || trust2Ledger.evidenceGroups[key]), exactWording);
    }
  }
});

test('browser legal pages cover the mobile releases and distinguish provider suggestions', () => {
  const { ios, android } = policyLedger.evidenceGroups;
  const policy = read(policyLedger.source);
  const terms = read(policyLedger.termsSource);
  const build = JSON.parse(read('chromium/android/release/ledger.json')).builds
    .filter(b => b.published?.some(p => p.track === 'production' && p.status === 'completed')).at(-1);
  assert.equal(build.tag, android.release, 'recheck the Android disclosures when production changes');
  assert.equal(build.versionName, android.version);
  assert.equal(execFileSync('git', ['rev-parse', android.release + '^{commit}'], { cwd: root, encoding: 'utf8' }).trim(), build.commit);
  const project = execFileSync('git', ['show', ios.release + ':ios/Blanc/Blanc.xcodeproj/project.pbxproj'], { cwd: root, encoding: 'utf8' });
  assert.ok(project.includes('MARKETING_VERSION = ' + ios.version + ';'));
  for (const [key, app] of Object.entries({ ios, android })) {
    assert.ok(policy.includes(app.store));
    for (const claims of [policyLedger.claims, policyLedger.termsClaims]) {
      assert.ok(claims.some(c => c.evidenceGroups.includes(key) && c.verdict === 'qualified'));
    }
  }
  assert.doesNotMatch(terms + policy, /mobile version is in development|Blanc for Android is in a beta|offers no search suggestions/i);
  const mobile = id => policy.split('<h2 id="' + id + '">')[1].split('<h2')[0];
  const apple = mobile('blanc-for-iphone');
  const google = mobile('blanc-for-android');
  assert.match(apple, /send eligible text to your selected search provider as you type/);
  assert.match(google, /doesn’t request search suggestions as you type/);
  for (const copy of [apple, google]) {
    assert.match(copy, /Settings → Privacy/);
    assert.match(copy, /background-only launches/);
    assert.match(copy, /keyed hash.*out of Google Analytics/);
  }
});

test('the comparison resolves to all three desktop betas and linked first-party pages', () => {
  const record = compareLedger;
  const dataFile = 'site/src/data/compare.json';
  const data = JSON.parse(read(dataFile));
  assert.equal(record.reviewed, data.checked);
  assert.deepEqual(Object.keys(record.releases), Object.keys(data.checkedAgainst));
  for (const [platform, release] of Object.entries(record.releases)) {
    assert.equal(release.publicRelease, data.checkedAgainst[platform]);
    const tag = release.publicRelease;
    assert.equal(execFileSync('git', ['rev-parse', tag + '^{commit}'], { cwd: root, encoding: 'utf8' }).trim(), release.sourceSha);
    const published = JSON.parse(read(release.releaseEvidence));
    assert.equal(published.tag, tag);
    assert.equal(published.sourceCommit, release.sourceSha);
    const lane = JSON.parse(execFileSync('git', ['show', tag + ':chromium/lanes/desktop.json'], { cwd: root, encoding: 'utf8' }));
    assert.equal(Number(lane.version.split('.')[0]), data.chromium);
    for (const group of Object.values(record.evidenceGroups)) {
      assert.ok(group.qualification && group.evidence.length);
      assertEvidenceFiles(tag, group.evidence);
      for (const file of group.references || []) assert.ok(read(file).length);
    }
  }
  const recorded = new Map(record.externalSources.map(source => [source.url, source]));
  for (const source of recorded.values()) assert.ok(source.publisher && source.accessedAt && source.supports, source.url);
  const pageFile = 'site/src/pages/compare.astro';
  for (const source of data.sources) assert.equal(recorded.get(source.url)?.accessedAt, data.sourcesChecked);
  const wording = file => new Set(record.claims.filter(claim => claim.source === file).map(claim => claim.exactWording));
  // The page's own copy: every heading and paragraph written in the page.
  // Elements that print data ({…}) are covered by the data file below.
  const page = read(pageFile);
  const pageWording = wording(pageFile);
  for (const match of page.matchAll(/<(h[123]|p|figcaption|th|td)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    if (match[2].includes('{')) continue;
    assert.ok(pageWording.has(normalize(match[2])), `${pageFile}: unrecorded wording: ${normalize(match[2])}`);
  }
  // The chart itself: every label, answer and column note in the data.
  const dataWording = wording(dataFile);
  const strings = [
    ...data.rows.flatMap(row => [row.label, ...Object.values(row.cells).map(cell => cell.text)]),
    ...data.columns.map(column => column.name),
    ...data.sources.map(source => source.title),
    ...data.groups.map(group => group.label),
  ];
  for (const text of strings) assert.ok(dataWording.has(text), `${dataFile}: unrecorded wording: ${text}`);
  // Each answer is recorded for its own row and browser, resting on the same
  // pages the chart cites for it (a Not stated answer cites all of them).
  const urlOf = new Map(data.sources.map(source => [source.id, source.url]));
  for (const row of data.rows) {
    for (const [column, cell] of Object.entries(row.cells)) {
      const claim = record.claims.find(entry => entry.source === dataFile && entry.row === row.id && entry.column === column);
      assert.ok(claim, `${row.id}/${column}: no claim for this cell`);
      assert.equal(claim.exactWording, cell.text, `${row.id}/${column}: recorded answer differs`);
      if (column === 'blanc') {
        assert.ok(claim.evidenceGroups.includes(row.id), row.id);
        continue;
      }
      const ids = cell.sources.length ? cell.sources : data.sources.filter(source => source.column === column).map(source => source.id);
      assert.deepEqual([...claim.externalSources].sort(), [...new Set(ids.map(id => urlOf.get(id)))].sort(), `${row.id}/${column}: sources differ`);
    }
  }
  // A claim about another product rests on recorded first-party pages the chart links.
  const linked = new Set(data.sources.map(source => source.url));
  for (const url of linked) assert.ok(recorded.has(url), `unrecorded source ${url}`);
  for (const claim of record.claims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    if (isLive(claim)) assert.ok(normalize(read(claim.source)).includes(claim.exactWording) || read(claim.source).includes(claim.exactWording), `${claim.id}: wording drifted`);
    for (const key of claim.evidenceGroups) assert.ok(record.evidenceGroups[key], `${claim.id}: ${key}`);
    if (claim.evidenceGroups.length === 0) assert.ok(claim.externalSources?.length, `${claim.id}: no release evidence or external source`);
    for (const url of claim.externalSources || []) assert.ok(recorded.has(url) && linked.has(url), `${claim.id}: ${url}`);
  }
  assert.match(page, /href=\{source\.url\}/, 'the page links every source');
});

test('Arc page welcome resolves to public v1.43.1 evidence; any owner waiver expires when a release ships it', () => {
  const record = arcWelcomeLedger;
  assert.equal(record.publicRelease, 'v1.43.1');
  assert.equal(execFileSync('git', ['rev-parse', `${record.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), record.sourceSha);
  assert.ok(read(record.releaseEvidence).includes(record.sourceSha));
  const newestRelease = JSON.parse(read('site/src/data/releases.json'))[0].tag;
  for (const claim of record.claims) {
    if (isLive(claim)) assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: wording drifted`);
    assert.ok(claim.evidenceGroups.length, claim.id);
    for (const key of claim.evidenceGroups) assert.ok(record.evidenceGroups[key]?.qualification, claim.id);
    if (claim.verdict === 'owner-waived') {
      // A waiver names the owner's decision and its risk, and lasts only until
      // a release ships the thing it describes: then it must be re-recorded.
      const { date, decision, risk, releaseCheck } = claim.ownerWaiver ?? {};
      assert.ok(date && decision && risk && releaseCheck?.path && releaseCheck.contains, `${claim.id}: incomplete waiver`);
      assert.ok(read(releaseCheck.path).includes(releaseCheck.contains), `${claim.id}: the waived capability is not on main`);
      let released;
      try {
        released = execFileSync('git', ['show', `${newestRelease}:${releaseCheck.path}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      } catch {
        assert.fail(`${claim.id}: cannot read ${releaseCheck.path} at ${newestRelease}; check the waiver by hand. ${claim.ownerWaiver.convertWhen}`);
      }
      assert.ok(!released.includes(releaseCheck.contains), `${claim.id}: ${newestRelease} ships it; record the claim against that release instead of the waiver`);
      for (const key of claim.evidenceGroups) {
        for (const file of record.evidenceGroups[key].evidence) assert.ok(fs.existsSync(path.join(root, file)), `${claim.id}: ${file}`);
      }
    } else {
      assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
      for (const key of claim.evidenceGroups) {
        assertEvidenceFiles(record.publicRelease, record.evidenceGroups[key].evidence);
      }
    }
  }
});

test('Arc switching guide and support link resolve to public v1.38.0 evidence', () => {
  const record = arcSwitchingLedger;
  assert.equal(record.publicRelease, 'v1.38.0');
  assert.equal(execFileSync('git', ['rev-parse', `${record.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), record.sourceSha);
  assert.ok(read(record.releaseEvidence).includes(record.sourceSha));
  for (const claim of record.claims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    if (isLive(claim)) assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: wording drifted`);
    assert.ok(claim.evidenceGroups.length, claim.id);
    for (const key of claim.evidenceGroups) {
      const group = record.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, claim.id);
      assertEvidenceFiles(record.publicRelease, group.evidence);
    }
  }
  assert.match(read('site/src/pages/support.astro'), /href="\/arc-alternative"/);
});

test('drag-to-reorder copy resolves to verified public v1.30.0 evidence', () => {
  const reorder = JSON.parse(read('docs/website-reorder-claims-v1.30.json'));
  assert.equal(reorder.publicRelease, 'v1.30.0');
  assert.equal(execFileSync('git', ['rev-parse', `${reorder.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), reorder.sourceSha);
  assert.ok(read(reorder.releaseEvidence).includes(reorder.sourceSha));
  for (const claim of live(reorder.claims)) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = reorder.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: release evidence and qualifications`);
      assertEvidenceFiles(reorder.publicRelease, group.evidence);
    }
  }
  // The archived Support guide keeps the original claims. The standalone
  // guide now uses the desktop beta evidence for the same interactions.
  const recorded = [...live(reorder.claims), ...live(ledger.claims), ...groups2Ledger.claims, ...vertical2Ledger.claims].map(claim => claim.exactWording);
  for (const file of new Set(reorder.claims.map(claim => claim.source))) {
    const prose = [...read(file).matchAll(/<(h[1-6]|p|figcaption)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(match => normalize(match[2]));
    for (const sentence of prose.flatMap(text => text.split(/(?<=[.!?])\s+/))) {
      if (!/\bdrag\b.*\b(tabs?|groups?|header)\b|Shift\+Up/i.test(sentence)) continue;
      assert.ok(recorded.some(wording => wording.includes(sentence)), `${file}: unrecorded reorder wording: ${sentence}`);
    }
  }
});

test('v1.32.0 Arc import, interface-language and /space copy resolves to verified public v1.32.0 evidence', () => {
  assert.equal(v132Ledger.publicRelease, 'v1.32.0');
  assert.equal(execFileSync('git', ['rev-parse', `${v132Ledger.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), v132Ledger.sourceSha);
  assert.ok(read(v132Ledger.releaseEvidence).includes(v132Ledger.sourceSha));
  for (const claim of v132Ledger.claims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    const source = read(claim.source);
    if (isLive(claim)) assert.ok(normalize(source).includes(claim.exactWording) || source.replace(/\s+/g, ' ').includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    assert.ok(claim.evidenceGroups.length, `${claim.id}: no release evidence`);
    for (const key of claim.evidenceGroups) {
      const group = v132Ledger.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: release evidence and qualifications`);
      assertEvidenceFiles(v132Ledger.publicRelease, group.evidence);
    }
  }
  // Any sentence on these pages about importing from Arc or about Blanc's
  // interface languages must be a recorded claim in this ledger, a later one
  // (v1.33, v1.35: Italian since v1.33.0) or the v1.27 one.
  const recorded = [...spaces2Ledger.claims, ...arc2Ledger.claims, ...v132Ledger.claims, ...v133Ledger.claims, ...ledger.claims, ...arcSwitchingLedger.claims, ...arcWelcomeLedger.claims, ...JSON.parse(read('docs/website-v1.35-claims.json')).claims].map(claim => claim.exactWording);
  const topic = /\bArc\b.*\b(Spaces?|import|sidebar|Favorites|StorableSidebar)\b|\b(German|Spanish|French|Portuguese|Italian|Dutch|Polish|Russian|Ukrainian|Turkish|Arabic|Hebrew|Hindi|Chinese|Japanese|Korean|Swedish|Danish|Norwegian|Finnish)\b|\binterface languages?\b|\btranslat(e|ed|ion|ions)\b/i;
  for (const file of new Set(v132Ledger.claims.map(claim => claim.source))) {
    const text = read(file);
    const blocks = file.endsWith('.json')
      ? JSON.parse(text).flatMap(entry => [entry.q, ...entry.a])
      : [...text.matchAll(/<(h[1-6]|p|figcaption|li)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(match => normalize(match[2]));
    for (const sentence of blocks.flatMap(block => block.split(/(?<=[.!?])\s+/))) {
      if (!topic.test(sentence)) continue;
      assert.ok(recorded.some(wording => wording.includes(sentence)), `${file}: unrecorded v1.32.0 wording: ${sentence}`);
    }
  }
  // v1.32.0 made the Arc page's old "cannot import" wording false.
  assert.doesNotMatch(read('site/src/pages/arc-alternative.astro'), /does not import directly from Arc|import your Arc data/);
});

test('v1.33.0 free Blanc Spaces copy resolves to verified public v1.33.0 evidence', () => {
  assert.equal(v133Ledger.publicRelease, 'v1.33.0');
  assert.equal(execFileSync('git', ['rev-parse', `${v133Ledger.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), v133Ledger.sourceSha);
  assert.ok(read(v133Ledger.releaseEvidence).includes(v133Ledger.sourceSha));
  for (const claim of live(v133Ledger.claims)) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    const source = read(claim.source);
    assert.ok(normalize(source).includes(claim.exactWording) || source.replace(/\s+/g, ' ').includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    assert.ok(claim.evidenceGroups.length, `${claim.id}: no release evidence`);
    for (const key of claim.evidenceGroups) {
      const group = v133Ledger.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: release evidence and qualifications`);
      assertEvidenceFiles(v133Ledger.publicRelease, group.evidence);
    }
  }
  // Since v1.33.0 Patron unlocks nothing: no page this ledger covers may tie
  // Patron to Blanc Spaces, its creation gate or its lapse rules again.
  for (const file of new Set(v133Ledger.claims.map(claim => claim.source))) {
    const text = file.endsWith('.json') ? JSON.parse(read(file)).flatMap(entry => [entry.q, ...entry.a]).join(' ') : normalize(read(file));
    assert.doesNotMatch(text, /Patron adds|with Blanc Patron,|Active Patrons can|requires an active Patron|active Patron membership|Blanc Spaces is a Patron feature|If membership lapses/i, `${file}: retired Patron gate`);
  }
});

test('v1.34.0 Kagi and custom search copy resolves to verified public v1.34.0 evidence', () => {
  assert.equal(v134Ledger.publicRelease, 'v1.34.0');
  assert.equal(execFileSync('git', ['rev-parse', `${v134Ledger.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), v134Ledger.sourceSha);
  assert.ok(read(v134Ledger.releaseEvidence).includes(v134Ledger.sourceSha));
  for (const claim of live(v134Ledger.claims)) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    const source = read(claim.source);
    assert.ok(normalize(source).includes(claim.exactWording) || source.replace(/\s+/g, ' ').includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    assert.ok(claim.evidenceGroups.length, `${claim.id}: no release evidence`);
    for (const key of claim.evidenceGroups) {
      const group = v134Ledger.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: release evidence and qualifications`);
      assertEvidenceFiles(v134Ledger.publicRelease, group.evidence);
    }
  }
  // Kagi needs an account: wherever the site names Kagi as a search engine,
  // that qualification travels with it.
  for (const file of new Set(v134Ledger.claims.map(claim => claim.source).filter(file => file !== retiredGuide))) {
    const text = normalize(read(file));
    if (/\bKagi\b/.test(text)) assert.match(text, /Kagi needs a Kagi account/, `${file}: Kagi without its account qualification`);
    assert.doesNotMatch(text, /Search with DuckDuckGo, Google, Bing or Brave\./, `${file}: retired four-engine wording`);
  }
});

test('the cinematic homepage copy resolves to public v1.34.0 evidence and dated first-party Chrome sources', () => {
  assert.equal(cinemaLedger.publicRelease, 'v1.34.0');
  assert.equal(execFileSync('git', ['rev-parse', `${cinemaLedger.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), cinemaLedger.sourceSha);
  assert.ok(read(cinemaLedger.releaseEvidence).includes(cinemaLedger.sourceSha));
  const drifted = (claim) => {
    const source = read(claim.source);
    return !(normalize(source).includes(claim.exactWording) || source.replace(/\s+/g, ' ').includes(claim.exactWording));
  };
  for (const claim of live(cinemaLedger.claims)) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(!drifted(claim), `${claim.id}: exact wording drifted`);
    assert.ok(claim.evidenceGroups.length, `${claim.id}: no release evidence`);
    for (const key of claim.evidenceGroups) {
      const group = cinemaLedger.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: release evidence and qualifications`);
      assertEvidenceFiles(cinemaLedger.publicRelease, group.evidence);
    }
  }
  // Claims about Chrome cite Google's own pages, read on a stated date.
  assert.match(cinemaLedger.accessed, /^\d{4}-\d{2}-\d{2}$/);
  for (const claim of cinemaLedger.externalClaims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(!drifted(claim), `${claim.id}: exact wording drifted`);
    assert.ok(claim.sources.length && claim.sources.every(url => /^https:\/\/(support\.google\.com|developer\.chrome\.com|chromewebstore\.google\.com)\//.test(url)), `${claim.id}: first-party source`);
  }
});

test('the family introduction matches the desktop release and Mail beta evidence', () => {
  const { publicRelease, sourceSha, claims, evidenceGroups, retired } = familyLedger;
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  assert.equal(git('rev-parse', publicRelease + '^{commit}').trim(), sourceSha);
  assert.ok(read(evidenceGroups.browser.evidence[0]).includes(sourceSha));
  assert.match(git('show', publicRelease + ':src/renderer/index.html'), /Search, tabs & commands/);
  assert.match(git('show', publicRelease + ':src/main/settings.js'), /adblockEnabled: true/);
  for (const { group, source, exactWording } of claims) {
    assert.ok(normalize(read(source)).includes(exactWording), exactWording);
    const entry = evidenceGroups[group];
    assert.ok(entry.qualification && entry.evidence.length);
    for (const file of entry.evidence) assert.ok(fs.existsSync(path.join(root, file)), file);
  }
  for (const { source, exactWording } of retired) assert.ok(!normalize(read(source)).includes(exactWording), exactWording);
});

test('every sentence on the Blanc 1 page is recorded in a claims ledger or named as a label', () => {
  const file = 'site/src/pages/index.astro';
  const source = read(file);
  const recorded = [familyLedger, cinemaLedger, ledger, v132Ledger, v133Ledger, v134Ledger, JSON.parse(read('docs/website-reorder-claims-v1.30.json')),
    JSON.parse(read('docs/website-v1.36-claims.json')), JSON.parse(read('docs/website-v1.38-claims.json')), v140Ledger, JSON.parse(read('docs/website-v1.43-claims.json')), v145Ledger, iphoneLedger, ipadLedger, JSON.parse(read('docs/website-homepage-measurement-claims.json')), JSON.parse(read('docs/website-homepage-mail-reservation-claims.json')), JSON.parse(read('docs/website-homepage-start-widgets-claims.json')), devicesLedger, JSON.parse(read('docs/website-android-1.0-2026-12-10-claims.json'))]
    .flatMap(item => live([...item.claims, ...(item.externalClaims || [])]))
    .filter(claim => claim.source === file)
    .map(claim => claim.exactWording)
    .concat(cinemaLedger.labels, familyLedger.labels, taglineLabels(file));
  const markup = source.slice(source.indexOf('<BaseLayout'));
  const units = [...markup.matchAll(/<(h[1-6]|p|li|figcaption|caption|strong)\b[^>]*>([\s\S]*?)<\/\1>/g)]
    .map(match => normalize(match[2])).filter(text => text && !text.includes('{'));
  // The switching steps, the comparison and the questions live in the
  // frontmatter as data, so their strings are checked as written there.
  // Start after the preview image names, which are asset paths, not page copy.
  const data = source.slice(source.indexOf('const structuredData'), source.indexOf('<BaseLayout'));
  for (const [, text] of data.matchAll(/(?:title|body|limit|step|note|label|name): "([^"]+)"/g)) units.push(text);
  for (const match of data.matchAll(/^\s*\["([^"]+)", "([^"]+)"(?:, "([^"]*)", "([^"]+)", "([^"]*)")?\],?$/gm)) {
    for (const text of match.slice(1)) if (text && !['yes', 'no', 'part'].includes(text)) units.push(text);
  }
  assert.ok(units.length > 100, 'homepage prose found');
  for (const unit of units) {
    if (recorded.some(wording => wording.includes(unit))) continue;
    for (const sentence of unit.split(/(?<=[.?!])\s+(?=[A-Z“])/)) {
      assert.ok(recorded.some(wording => wording.includes(sentence)), `homepage sentence is not recorded: “${sentence}”`);
    }
  }
});

// The hero's device tour: desktop wording from public v1.52.0, the rest from
// Blanc for iPhone and iPad 1.1, the App Store version on sale since November 22.
test('the homepage device tour resolves to v1.52.0 and App Store version 1.1', () => {
  const record = devicesLedger;
  assert.equal(record.iosRelease, '1.1 (202611220258)');
  assert.equal(execFileSync('git', ['rev-parse', `${record.iosSourceSha}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), record.iosSourceSha);
  const project = execFileSync('git', ['show', `${record.iosSourceSha}:ios/Blanc/Blanc.xcodeproj/project.pbxproj`], { cwd: root, encoding: 'utf8' });
  assert.match(project, /MARKETING_VERSION = 1\.1;/);
  assert.match(project, /TARGETED_DEVICE_FAMILY = "1,2";/);
  // App Store Connect records 1.1 on sale, from this build and source.
  const row = read(record.releaseEvidence).split('\n').find(line => /^\| \d+ \| Version 1\.1 \| on sale \d{4}-\d{2}-\d{2} \|/.test(line));
  assert.ok(row, 'docs/ios/app-store-connect.md records 1.1 on sale');
  assert.ok(row.includes('202611220258') && row.includes(record.iosSourceSha.slice(0, 9)), 'that row names build 202611220258 and its source');
  assert.ok(row.includes('iPhone Duo'), 'with its iPhone Duo screenshots');
  const page = normalize(read(familySource));
  for (const claim of record.claims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    assert.ok(claim.evidenceGroups.length, `${claim.id}: no release evidence`);
    for (const key of claim.evidenceGroups) {
      const group = record.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(group.ref, group.evidence);
      for (const file of group.records || []) assert.ok(fs.existsSync(path.join(root, file)), `${claim.id}: ${file}`);
    }
  }
  for (const prohibited of record.prohibitedClaims) assert.ok(!page.includes(prohibited), `homepage says “${prohibited}”`);
  // Every device the tour shows is one of these captures, and the capture is in the 1.1 set.
  const shown = [...read(familySource).matchAll(/\/devices\/[a-z0-9.-]+\.webp/g)].map(match => `site/public${match[0]}`);
  assert.ok(shown.length >= 4);
  const recorded = record.captures.map(item => item.shown.replace(/-\d+\.webp$/, ''));
  for (const file of shown) {
    assert.ok(fs.existsSync(path.join(root, file)), file);
    assert.ok(recorded.includes(file.replace(/-\d+\.webp$/, '')), `${file} is not a recorded 1.1 capture`);
  }
  for (const { capture } of record.captures) assert.ok(fs.existsSync(path.join(root, capture)), capture);
});

// The reservation banner shows on the homepage too, from the header, so the
// homepage scan above never reads it: its sentences are checked here.
test('every sentence in the Blancmail reservation banner is recorded in its ledger', () => {
  const file = 'site/src/components/MailReserveBanner.astro';
  const recorded = JSON.parse(read('docs/website-homepage-mail-reservation-claims.json')).claims
    .filter(claim => claim.source === file).map(claim => claim.exactWording);
  const ending = JSON.parse(read('site/src/data/mail-reservations.json')).endings[0];
  const link = read(file).match(/<a class="mail-reserve-banner"[\s\S]*?<\/a>/)[0]
    .replace(/<span[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/span>/g, '')
    .replaceAll('{ending}', ending);
  const sentences = normalize(link).split(/(?<=[.?!])\s+(?=[A-Z“])/);
  assert.deepEqual(sentences, ['Blancmail is in beta on iPhone.', `Get yours for free @${ending}.`, `Get your @${ending} email address.`]);
  for (const sentence of sentences) assert.ok(recorded.includes(sentence), `banner sentence is not recorded: “${sentence}”`);
});

test('feature guide pages show only ledger-recorded captures or same-size WebP companions of them', async () => {
  const ledgers = fs.readdirSync(path.join(root, 'docs')).filter(name => /^website-.*captures?-.*\.json$/.test(name));
  const recorded = new Set(ledgers.flatMap(name =>
    [...read(`docs/${name}`).matchAll(/"file": "site\/public\/(feature-captures\/[^"]+)"/g)].map(match => match[1])));
  const pagesDir = path.join(root, 'site/src/pages/features');
  for (const page of fs.readdirSync(pagesDir).filter(name => name.endsWith('.astro'))) {
    for (const [, file] of read(`site/src/pages/features/${page}`).matchAll(/\/(feature-captures\/[A-Za-z0-9._-]+)/g)) {
      if (recorded.has(file)) continue;
      const png = file.replace(/\.webp$/, '.png');
      assert.ok(file.endsWith('.webp') && recorded.has(png), `${page}: ${file} is not recorded in a capture ledger`);
      const [webpMeta, pngMeta] = await Promise.all([file, png].map(f => sharp(path.join(root, 'site/public', f)).metadata()));
      assert.deepEqual([webpMeta.width, webpMeta.height], [pngMeta.width, pngMeta.height], `${page}: ${file} differs in size from ${png}`);
    }
  }
});

test('Features bento copy resolves to verified public v1.30.1 evidence, and every sentence on it is recorded', () => {
  const bento = JSON.parse(read('docs/website-features-bento-claims-v1.30.json'));
  const reorder = JSON.parse(read('docs/website-reorder-claims-v1.30.json'));
  const file = 'site/src/pages/features.astro';
  assert.equal(bento.publicRelease, 'v1.30.1');
  assert.equal(execFileSync('git', ['rev-parse', `${bento.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), bento.sourceSha);
  assert.ok(read(bento.releaseEvidence).includes(bento.sourceSha));
  const page = read(file);
  for (const claim of live(bento.claims)) {
    assert.equal(claim.source, file, claim.id);
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(page).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = bento.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: release evidence and qualifications`);
      assertEvidenceFiles(bento.publicRelease, group.evidence);
      // Observations of the installed public release: the shown value must be
      // one that was measured, and it must appear in the page's demo and copy.
      for (const measurement of group.measurements ?? []) {
        const record = JSON.parse(read(measurement));
        assert.equal(record.publicRelease, bento.publicRelease, measurement);
        assert.equal(`v${record.installedVersion}`, bento.publicRelease, measurement);
        assert.ok(record.runs.some(run => run.count === record.shown.count && new URL(run.finalUrl).hostname.endsWith(record.shown.host)), `${measurement}: shown value was measured`);
        const demo = read('site/src/components/bento/demos/ShieldDemo.astro');
        if (record.favicon) {
          assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root, record.favicon.file))).digest('hex'), record.favicon.sha256, `${measurement}: favicon bytes`);
          assert.ok(demo.includes(record.favicon.file.replace('site/public', '')), `${measurement}: demo shows the recorded favicon`);
        }
        assert.ok(demo.includes(`host = '${record.shown.host}'`) && demo.includes(`count = ${record.shown.count};`), `${measurement}: demo shows the measured value`);
        if (claim.exactWording.includes(record.shown.host)) {
          assert.ok(claim.exactWording.includes(`The ${record.shown.count} shown was measured on ${record.shown.host}`), `${measurement}: note names the measured value`);
        }
      }
    }
  }
  for (const measurement of Object.values(bento.evidenceGroups).flatMap(group => group.measurements ?? [])) {
    const {shown} = JSON.parse(read(measurement));
    assert.ok(bento.claims.some(claim => claim.exactWording.includes(shown.host)), `${measurement}: the page says where its count came from`);
  }
  // Every text element above the unchanged Patron and download sections is a
  // recorded claim in this ledger, the reorder ledger, or the v1.27 ledger.
  const v135Ledger = JSON.parse(read('docs/website-v1.35-claims.json'));
  const recorded = [...bento.claims, ...reorder.claims, ...ledger.claims, ...v132Ledger.claims, ...v133Ledger.claims, ...v134Ledger.claims, ...v135Ledger.claims, ...JSON.parse(read('docs/website-v1.36-claims.json')).claims, ...JSON.parse(read('docs/website-v1.38-claims.json')).claims, ...v140Ledger.claims, ...v151StartLedger.claims, ...v152BentoLedger.claims].filter(claim => claim.source === file).map(claim => claim.exactWording).concat(taglineLabels(file));
  const scope = page.slice(page.indexOf('<main'), page.indexOf('class="bento-patron"'));
  for (const [, , text] of scope.matchAll(/<(h[1-6]|p|figcaption|li|button)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const wording = normalize(text);
    // Glyph-only controls (the popover's ← and → buttons) carry no claim.
    if (/\p{L}/u.test(wording)) assert.ok(recorded.includes(wording), `${file}: unrecorded copy: ${wording}`);
  }
});

// Renamable tab titles (added before the release by owner decision) and the
// six interface languages, verified against public v1.35.0.
test('v1.35.0 site copy resolves to verified public v1.35.0 evidence', () => {
  const v135 = JSON.parse(read('docs/website-v1.35-claims.json'));
  assert.equal(v135.publicRelease, 'v1.35.0');
  assert.equal(execFileSync('git', ['rev-parse', `${v135.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), v135.sourceSha);
  assert.ok(read(v135.releaseEvidence).includes(v135.sourceSha));
  assert.equal(fs.existsSync(path.join(root, 'docs/website-candidate-claims-v1.35.0.json')), false);
  for (const claim of live(v135.claims)) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = v135.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(v135.publicRelease, group.evidence);
    }
  }
  const notes = execFileSync('git', ['show', `${v135.publicRelease}:docs/press/release-notes/v1.35.0.md`], { cwd: root, encoding: 'utf8' });
  assert.match(notes, /Rename Tab…/);
  assert.match(notes, /Reset Tab Title/);
  for (const code of ['de', 'es', 'fr', 'it', 'pt-BR']) {
    assert.match(execFileSync('git', ['show', `${v135.publicRelease}:copy/messages/${code}.json`], { cwd: root, encoding: 'utf8' }), /"status": "selectable"/, code);
  }
});

// Tab group colors, the group menu, ungrouped placement and ungrouped link
// children, recorded against public v1.37.0 once it shipped.
test('v1.37.0 tab group copy resolves to verified public v1.37.0 evidence', () => {
  const v137 = JSON.parse(read('docs/website-v1.37-claims.json'));
  assert.equal(v137.publicRelease, 'v1.37.0');
  assert.equal(execFileSync('git', ['rev-parse', `${v137.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), v137.sourceSha);
  assert.ok(read(v137.releaseEvidence).includes(v137.sourceSha));
  for (const claim of live(v137.claims)) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = v137.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(v137.publicRelease, group.evidence);
    }
  }
  // The retired wording stays off both pages.
  for (const file of new Set(v137.claims.map(claim => claim.source).filter(file => file !== retiredGuide))) {
    const text = normalize(read(file));
    for (const retired of v137.prohibitedClaims) assert.ok(!text.includes(retired), `${file}: still says “${retired}”`);
  }
  const notes = execFileSync('git', ['show', `${v137.publicRelease}:docs/press/release-notes/v1.37.0.md`], { cwd: root, encoding: 'utf8' });
  assert.match(notes, /\*\*Tab group colors\.\*\*/);
  assert.match(notes, /\*\*Links open as ungrouped tabs\.\*\*/);
});

// Your own Start Page image (F49) and the Start Page Color wallpaper (F50),
// announced once public v1.38.0 shipped them.
test('v1.38.0 Start Page wallpaper copy resolves to verified public v1.38.0 evidence', () => {
  const v138 = JSON.parse(read('docs/website-v1.38-claims.json'));
  assert.equal(v138.publicRelease, 'v1.38.0');
  assert.equal(execFileSync('git', ['rev-parse', `${v138.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), v138.sourceSha);
  assert.ok(read(v138.releaseEvidence).includes(v138.sourceSha));
  for (const claim of live(v138.claims)) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = v138.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(v138.publicRelease, group.evidence);
    }
  }
  for (const label of v138.labels) assert.ok(normalize(label.source === start2Ledger.retiredFrom ? originalStartGuide : read(label.source)).includes(label.exactWording), `label drifted: ${label.exactWording}`);
  // Every wallpaper sentence on the page is recorded, and no per-space image is promised.
  const raw = originalStartGuide;
  const section = raw.slice(raw.indexOf('<section class="feature-copy-grid" aria-labelledby="start-page-wallpaper-title">'), raw.indexOf('aria-labelledby="start-page-clock-title"'));
  assert.ok(section.includes('Your image'), 'the wallpaper section is on the page');
  const recorded = new Set([...v138.claims, ...v138.labels, ...v151StartLedger.claims].map(entry => entry.exactWording));
  const sentences = section.split(/<[^>]+>/).map(node => normalize(node)).filter(node => /\p{L}/u.test(node))
    .flatMap(node => node.split(/(?<=\.)\s+/));
  assert.ok(sentences.length >= 14, 'every wallpaper sentence is read');
  for (const sentence of sentences) assert.ok(recorded.has(sentence), `unrecorded wallpaper copy: ${sentence}`);
  const page = normalize(raw).toLowerCase();
  for (const retired of v138.prohibitedClaims) assert.ok(!page.includes(retired.toLowerCase()), `start page still says “${retired}”`);
  const notes = execFileSync('git', ['show', `${v138.publicRelease}:docs/press/release-notes/v1.38.0.md`], { cwd: root, encoding: 'utf8' });
  assert.match(notes, /\*\*Your own Start Page image\.\*\*/);
  assert.match(notes, /\*\*A Start Page color\.\*\*/);
});

// Glance as a card floating over the page (F34) and Split View for side by
// side (F53), announced once public v1.40.0 shipped them.
test('v1.40.0 floating Glance copy resolves to verified public v1.40.0 evidence', () => {
  assert.equal(v140Ledger.publicRelease, 'v1.40.0');
  assert.equal(execFileSync('git', ['rev-parse', `${v140Ledger.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), v140Ledger.sourceSha);
  assert.ok(read(v140Ledger.releaseEvidence).includes(v140Ledger.sourceSha));
  for (const claim of live(v140Ledger.claims)) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    const source = read(claim.source);
    assert.ok(normalize(source).includes(claim.exactWording) || source.includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = v140Ledger.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(v140Ledger.publicRelease, group.evidence);
    }
  }
  // The side-by-side Glance of v1.35.0 to v1.39.0 is gone from every page that describes Glance.
  for (const file of new Set(v140Ledger.claims.map(claim => claim.source))) {
    const text = normalize(read(file));
    for (const retired of v140Ledger.prohibitedClaims) assert.ok(!text.includes(retired), `${file}: still says “${retired}”`);
  }
  const notes = execFileSync('git', ['show', `${v140Ledger.publicRelease}:docs/press/release-notes/v1.40.0.md`], { cwd: root, encoding: 'utf8' });
  assert.match(notes, /\*\*Glance floats over the page\.\*\*/);
  assert.match(notes, /\*\*Split View\.\*\*/);
});

// The directory and its popular order must still match every desktop build
// advertised on the site, even when Blanc 1 pins a new catalog independently.
test('Bangs matches each public Blanc 2 catalog and the Island hint examples', () => {
  const data = JSON.parse(read('site/src/data/bangs.json'));
  for (const { publicRelease } of Object.values(bangs2Ledger.releases)) {
    const bytes = execFileSync('git', ['show', publicRelease + ':chromium/blanc/island/pages/bangs-catalog.js'], {
      cwd: root, maxBuffer: 20 * 1024 * 1024,
    });
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), data.catalogSha256, publicRelease);
  }
  for (const [code, name] of [['yt', 'YouTube'], ['gh', 'GitHub']]) {
    assert.equal(data.entries.find(entry => entry[0] === code)[2], name);
  }
  assert.equal(bangs2Ledger.directoryCount, `${data.count.toLocaleString('en-US')} built-in bangs in Blanc 2 for desktop.`);
});

// The /bangs lines that bangs.astro builds from its pinned data, keyed by
// their normalized source, expanded as the page expands them.
function bangsPageDynamicLines() {
  const bangData = JSON.parse(read('site/src/data/bangs.json'));
  const countText = bangData.count.toLocaleString('en-US');
  return new Map([
    // The featured cards: icon tile, host, name and codes, all from the data.
    ["{tile.letter}{card.host.replace(/^www\\./, '')}{card.name}{card.codes.map((code) => {`!${code}`})}", []],
    ['{`And ${moreText} more.`}', [`And ${(bangData.count - 19).toLocaleString('en-US')} more.`]],
    ['{`${countText} built-in bangs in Blanc 2 for desktop.`}', [`${countText} built-in bangs in Blanc 2 for desktop.`]],
    ['{tile.letter}{`!${row.code}`}{row.name}{shownAliases(row.aliases).map((code) => {code} )}{moreAliases(row.aliases)}{row.host}{row.via && {`via ${row.via}`}}', [...new Set(Object.values(bangData.via))].map(via => `via ${via}`)],
    ['{`Showing all ${countText}`}', [`Showing all ${countText}`]],
  ]);
}

test('bangs privacy copy holds only for a code typed first, and names the engines some bangs use', () => {
  // The app stops asking for suggestions only once a bang is in the box, so
  // words typed before a trailing bang may already have gone to the engine.
  const section = (source, id, end) => source.slice(source.indexOf(id), source.indexOf(end, source.indexOf(id)));
  const features = read('site/src/pages/features.astro');
  const pop = section(features, 'id="pop-bangs-title"', '</FeaturePop>');
  assert.match(pop, /not through your search engine/);
  assert.doesNotMatch(pop, /before or after/);
  const page = read('site/src/pages/bangs.astro');
  assert.match(section(page, 'id="bangs-title"', '</section>'), /code before your search/);
  const privacy = section(page, 'id="bangs-how-title"', '</section>');
  assert.match(privacy, /A bang typed at the end is different/);
  assert.match(privacy, /through Google or DuckDuckGo/);
  assert.doesNotMatch(privacy, /another search engine/);
});

test('v1.36.0 bangs copy resolves to verified public v1.36.0 evidence', () => {
  const v136 = JSON.parse(read('docs/website-v1.36-claims.json'));
  const bangsData = JSON.parse(read('site/src/data/bangs.json'));
  assert.equal(v136.publicRelease, 'v1.36.0');
  assert.equal(execFileSync('git', ['rev-parse', `${v136.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), v136.sourceSha);
  assert.ok(read(v136.releaseEvidence).includes(v136.sourceSha));
  assert.equal(fs.existsSync(path.join(root, 'docs/website-candidate-claims-bangs.json')), false);
  // The copy's evidence stays anchored at v1.36.0, where it was verified. The
  // bang data is re-pinned to each later release (npm run site:bangs), so it
  // must match its own release tag and still carry v1.36.0's list.
  assert.equal(execFileSync('git', ['rev-parse', `${bangsData.release}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(),
    bangsData.ref, 'the bang data is pinned to its release tag');
  assert.equal(bangsData.catalogSha256, '8129954e3909f0c0bc6a738d5f9b3164965c2822c7aeb344dcf87814f16e756e',
    'a changed bang list needs its copy re-verified, not just re-pinned');
  const builtFromData = new Set([...bangsPageDynamicLines().values()].flat());
  for (const claim of v136.claims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    const source = read(claim.source);
    // Meta copy lives in the BaseLayout tag's attributes, which normalize() strips.
    const literal = normalize(source).includes(claim.exactWording) || source.replace(/\s+/g, ' ').includes(claim.exactWording);
    const built = claim.source === 'site/src/pages/bangs.astro' && builtFromData.has(claim.exactWording);
    const retired = claim.source === bangs2Ledger.retiredFrom && bangs2Ledger.retiredWording.includes(claim.exactWording);
    assert.ok(literal || built || retired, `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = v136.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(v136.publicRelease, group.evidence);
    }
  }
  const notes = execFileSync('git', ['show', `${v136.publicRelease}:docs/press/release-notes/v1.36.0.md`], { cwd: root, encoding: 'utf8' });
  assert.match(notes, /\*\*Bangs\.\*\*/);
  assert.match(notes, /!yt lofi/);
});

// Check both current copy and unchanged directory labels from v1.36.
test('every sentence on the bangs page is recorded', () => {
  const file = 'site/src/pages/bangs.astro';
  const source = read(file);
  const v136 = JSON.parse(read('docs/website-v1.36-claims.json'));
  const recorded = [...live(v136.claims), ...bangs2Ledger.claims].filter(claim => claim.source === file).map(claim => claim.exactWording);
  recorded.push(bangs2Ledger.directoryCount);
  const markup = source.slice(source.indexOf('<section class="guide-intro'));
  const units = [...markup.matchAll(/<(h[1-6]|p|li|figcaption|strong|button|a|summary)\b[^>]*>([\s\S]*?)<\/\1>/g)]
    .map(match => normalize(match[2])).filter(Boolean);
  // Lines built from data are expanded the way the page builds them; any
  // other line with an expression fails rather than being skipped.
  const dynamic = bangsPageDynamicLines();
  const expanded = units.flatMap(unit => {
    if (!unit.includes('{')) return [unit];
    assert.ok(dynamic.has(unit), `bangs page line built from an expression is not expanded here: “${unit}”`);
    return dynamic.get(unit);
  });
  assert.ok(expanded.length > 15, 'the page copy was found');
  for (const unit of expanded) {
    if (recorded.some(wording => wording.includes(unit))) continue;
    for (const sentence of unit.split(/(?<=[.?!])\s+(?=[A-Z“\d])/)) {
      assert.ok(recorded.some(wording => wording.includes(sentence)), `bangs page sentence is not recorded: “${sentence}”`);
    }
  }
  for (const attribute of ['title', 'description', 'ogDescription', 'ogImageAlt']) {
    const value = source.match(new RegExp(`\\b${attribute}=\\{"([^"]+)"\\}`))?.[1];
    assert.ok(value && recorded.includes(value), `bangs page ${attribute} is not recorded`);
  }
});

// The runtime Blanc is built on, reworded once public v1.43.0 moved to
// castLabs' Electron for Content Security.
test('v1.43 runtime copy resolves to verified public v1.43.1 evidence', () => {
  const v143 = JSON.parse(read('docs/website-v1.43-claims.json'));
  assert.equal(v143.publicRelease, 'v1.43.1');
  assert.equal(execFileSync('git', ['rev-parse', `${v143.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), v143.sourceSha);
  assert.ok(read(v143.releaseEvidence).includes(v143.sourceSha));
  for (const claim of v143.claims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = v143.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(v143.publicRelease, group.evidence);
    }
  }
  for (const file of ['site/src/components/guides/foundations.astro', 'site/src/data/support-questions.json']) {
    const text = normalize(read(file));
    for (const retired of v143.prohibitedClaims) assert.ok(!text.includes(retired), `${file} still says “${retired}”`);
  }
  const runtime = JSON.parse(execFileSync('git', ['show', `${v143.publicRelease}:build/ecs-runtime.json`], { cwd: root, encoding: 'utf8' }));
  assert.match(runtime.version, /\+wvcus$/);
});

// Shared Spaces, Recently closed for shared Spaces, Sync without a
// passphrase and iPhone pairing, recorded once public v1.45.0 shipped them.
test('v1.45.0 Shared Spaces and Sync copy resolves to verified public v1.45.0 evidence', () => {
  assert.equal(v145Ledger.publicRelease, 'v1.45.0');
  assert.equal(execFileSync('git', ['rev-parse', `${v145Ledger.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), v145Ledger.sourceSha);
  assert.ok(read(v145Ledger.releaseEvidence).includes(v145Ledger.sourceSha));
  for (const claim of live(v145Ledger.claims)) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    assert.ok(claim.evidenceGroups.length, `${claim.id}: no release evidence`);
    for (const key of claim.evidenceGroups) {
      const group = v145Ledger.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(v145Ledger.publicRelease, group.evidence);
    }
  }
  for (const file of new Set(v145Ledger.claims.map(claim => claim.source))) {
    const text = normalize(read(file));
    for (const retired of v145Ledger.prohibitedClaims) assert.ok(!text.includes(retired), `${file}: still says “${retired}”`);
  }
  const notes = execFileSync('git', ['show', `${v145Ledger.publicRelease}:docs/press/release-notes/v1.45.0.md`], { cwd: root, encoding: 'utf8' });
  assert.match(notes, /\*\*Shared Spaces\.\*\*/);
  assert.match(notes, /\*\*Turn on Sync without a passphrase\.\*\*/);
  assert.match(notes, /\*\*Connect your iPhone\.\*\*/);
});

// The Spaces button (#1450, #1454): the resting Island carries no Space mark,
// and the command panel's Spaces button shows the current space. Both first
// shipped in public v1.49.0 (November 13, 2026); v1.48.0 has neither.
test('the Spaces button copy resolves to the public release that ships #1450 and #1454', () => {
  const record = spacesButtonLedger;
  assert.equal(record.publicRelease, 'v1.49.0');
  assert.equal(execFileSync('git', ['rev-parse', `${record.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), record.sourceSha);
  for (const commit of Object.keys(record.requiredCommits)) {
    execFileSync('git', ['merge-base', '--is-ancestor', commit, record.publicRelease], { cwd: root });
  }
  assert.ok(read(record.releaseEvidence).includes(record.sourceSha));
  const retired = new Map(record.supersededClaims.map(claim => [claim.id, claim]));
  for (const claim of record.claims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    if (isLive(claim)) assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    assert.equal(retired.get(claim.replaces)?.source, claim.source, `${claim.id}: records the wording it replaces`);
    for (const key of claim.evidenceGroups) {
      const group = record.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(record.publicRelease, group.evidence);
    }
  }
  for (const file of new Set(record.claims.map(claim => claim.source))) {
    const text = normalize(read(file));
    for (const retiredWording of record.prohibitedClaims) assert.ok(!text.includes(retiredWording), `${file}: still says “${retiredWording}”`);
  }
});

// Blanc for iPhone and iPad 1.0.3, the first App Store version that runs on
// iPad (#1479, #1480). The wording and its evidence are checked now; the copy
// is held until App Review approves 1.0.3. While approvedOn and publicRelease
// are both null this test reports itself skipped ("held"), so the PR stays
// green but unmerged; once either is set, both must name the approval and the
// day 1.0.3 went on sale, recorded in App Store Connect.
test('Blanc for iPhone and iPad copy resolves to App Store version 1.0.3 once App Review approves it', t => {
  const record = ipadLedger;
  assert.equal(record.iosRelease, '1.0.3 (202611121714)');
  assert.equal(execFileSync('git', ['rev-parse', `${record.iosSourceSha}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), record.iosSourceSha);
  for (const commit of Object.keys(record.requiredCommits)) {
    execFileSync('git', ['merge-base', '--is-ancestor', commit, record.iosSourceSha], { cwd: root });
  }
  // The submitted build runs on iPhone and iPad, in every iPad orientation, from iOS 18.4.
  const project = execFileSync('git', ['show', `${record.iosSourceSha}:ios/Blanc/Blanc.xcodeproj/project.pbxproj`], { cwd: root, encoding: 'utf8' });
  assert.match(project, /TARGETED_DEVICE_FAMILY = "1,2";/);
  assert.doesNotMatch(project, /TARGETED_DEVICE_FAMILY = 1;/);
  assert.match(project, /IPHONEOS_DEPLOYMENT_TARGET = 18\.4;/);
  assert.match(project, /MARKETING_VERSION = 1\.0\.3;/);
  assert.match(project, /UISupportedInterfaceOrientations_iPad = "UIInterfaceOrientationPortrait UIInterfaceOrientationPortraitUpsideDown UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight";/);
  const retired = new Map(record.supersededClaims.map(claim => [claim.id, claim]));
  for (const claim of record.claims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    if (claim.replaces) assert.equal(retired.get(claim.replaces)?.source, claim.source, `${claim.id}: records the wording it replaces`);
    assert.ok(claim.evidenceGroups.length, `${claim.id}: no release evidence`);
    for (const key of claim.evidenceGroups) {
      const group = record.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(group.ref, group.evidence);
      for (const file of group.records || []) assert.ok(fs.existsSync(path.join(root, file)), `${claim.id}: ${file}`);
    }
  }
  for (const claim of retired.values()) assert.ok(!normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: retired wording is still on the page`);
  const files = new Set([...record.claims.map(claim => claim.source), 'site/src/pages/compare.astro', 'site/src/data/compare.json']);
  for (const file of files) {
    const text = normalize(read(file));
    for (const prohibited of record.prohibitedClaims) assert.ok(!text.includes(prohibited), `${file}: says “${prohibited}”`);
  }

  // Held until App Review approves 1.0.3 and it is on sale: don't merge or deploy while skipped.
  if (record.approvedOn == null && record.publicRelease == null) return t.skip('held until App Review approves iOS 1.0.3');
  assert.ok(record.approvedOn && record.publicRelease, `held: ${record.pending}`);
  for (const date of [record.approvedOn, record.publicRelease]) assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(record.publicRelease >= record.approvedOn, 'on sale after approval');
  // The App Store Connect record names 1.0.3 as approved or released, with its build and source.
  const connect = read(record.releaseEvidence);
  const row = connect.split('\n').find(line => /^\| \d+ \| [^|]*1\.0\.3[^|]*\| (?:approved|released)\b/.test(line));
  assert.ok(row, 'docs/ios/app-store-connect.md records 1.0.3 as approved or released');
  assert.ok(row.includes('202611121714') && row.includes(record.iosSourceSha.slice(0, 9)), 'that row names build 202611121714 and its source');
  const availability = JSON.parse(read('site/src/data/ios-availability.json'));
  assert.equal(availability.channel, 'app-store');
  assert.equal(availability.ipadBuild, record.iosRelease);
  assert.equal(availability.ipadSince, record.publicRelease);
  // The privacy policy's date covers its iPad disclosure.
  const updated = read('site/src/pages/privacy.astro').match(/Last updated (\w+ \d{1,2}, \d{4})/)[1];
  assert.ok(new Date(`${updated} UTC`).toISOString().slice(0, 10) >= record.approvedOn, 'privacy policy Last updated predates the approval');
});

// Blanc for iPhone 1.0 on the App Store, recorded once the owner released it.
test('Blanc for iPhone App Store copy resolves to the released 1.0 build and its App Store Connect record', () => {
  const record = iphoneLedger;
  assert.equal(record.iosRelease, '1.0 (202611030537)');
  assert.equal(execFileSync('git', ['rev-parse', `${record.iosSourceSha}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), record.iosSourceSha);
  // The App Store Connect record names the released build and its source.
  const connect = read(record.releaseEvidence);
  assert.match(connect, /\| 21 \| Releasing 1\.0 \| released 2026-11-06 \|/);
  assert.ok(connect.includes('202611030537') && connect.includes(record.iosSourceSha.slice(0, 9)));
  const availability = JSON.parse(read('site/src/data/ios-availability.json'));
  assert.equal(availability.channel, 'app-store');
  assert.equal(availability.build, record.iosRelease);
  assert.match(availability.storeUrl, /^https:\/\/apps\.apple\.com\/app\/id6828027794$/);
  // The released build is iPhone only and needs iOS 18.4, as the copy says.
  const project = execFileSync('git', ['show', `${record.iosSourceSha}:ios/Blanc/Blanc.xcodeproj/project.pbxproj`], { cwd: root, encoding: 'utf8' });
  assert.match(project, /IPHONEOS_DEPLOYMENT_TARGET = 18\.4;/);
  assert.match(project, /MARKETING_VERSION = 1\.0;/);
  for (const claim of record.claims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    assert.ok(claim.evidenceGroups.length, `${claim.id}: no release evidence`);
    for (const key of claim.evidenceGroups) {
      const group = record.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(group.ref, group.evidence);
      for (const file of group.records || []) assert.ok(fs.existsSync(path.join(root, file)), `${claim.id}: ${file}`);
    }
  }
  const files = new Set([...record.claims.map(claim => claim.source), 'site/src/pages/compare.astro', 'site/src/data/compare.json', 'site/src/data/roadmap.json']);
  for (const file of files) {
    const text = normalize(read(file));
    for (const retired of record.prohibitedClaims) assert.ok(!text.includes(retired), `${file}: still says “${retired}”`);
  }
});

// The clock's Font & color (F54) and the hero gallery of customized Start
// Pages, announced once public v1.41.0 shipped them.
test('v1.41.0 Start Page clock copy resolves to verified public v1.41.0 evidence', () => {
  const v141 = JSON.parse(read('docs/website-v1.41-claims.json'));
  assert.equal(v141.publicRelease, 'v1.41.0');
  assert.equal(execFileSync('git', ['rev-parse', `${v141.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), v141.sourceSha);
  assert.ok(read(v141.releaseEvidence).includes(v141.sourceSha));
  for (const claim of live(v141.claims)) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = v141.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(v141.publicRelease, group.evidence);
    }
  }
  // Every sentence in the clock section is recorded.
  const raw = originalStartGuide;
  const section = raw.slice(raw.indexOf('aria-labelledby="start-page-clock-title"'), raw.indexOf('aria-labelledby="start-page-section-1"'));
  const recorded = new Set([...v141.claims, ...v151StartLedger.claims].map(claim => claim.exactWording));
  const units = [...section.matchAll(/<(h[1-6]|p)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(match => normalize(match[2]));
  assert.ok(units.length >= 9, 'every clock heading and paragraph is read');
  for (const unit of units) assert.ok(recorded.has(unit), `unrecorded clock copy: ${unit}`);
  // Every gallery caption is a recorded label, and each capture is in the ledger.
  const designs = JSON.parse(read('site/src/data/start-page-designs.json'));
  const labels = new Set(v141.labels.map(label => label.exactWording));
  const captures = new Set(JSON.parse(read('docs/website-captures-v1.41.0.json')).captures.map(capture => capture.file).filter(file => file.includes('/clock-')));
  for (const design of designs) {
    assert.ok(labels.has(design.style), `unrecorded caption: ${design.style}`);
    if (design.credit) assert.ok(labels.has(design.credit), `unrecorded credit: ${design.credit}`);
    assert.ok(captures.has(`site/public/feature-captures/clock-${design.name}-v1.41.0.png`), `${design.name}: not in the capture ledger`);
  }
  assert.equal(designs.length, captures.size);
  const page = normalize(raw);
  for (const retired of v141.prohibitedClaims) assert.ok(!page.includes(retired), `start page still says “${retired}”`);
  const notes = execFileSync('git', ['show', `${v141.publicRelease}:docs/press/release-notes/v1.41.0.md`], { cwd: root, encoding: 'utf8' });
  assert.match(notes, /\*\*Clock Font & color\.\*\*/);
});

test('public product captures match their reviewed dimensions, hashes, and source release', () => {
  const manifests = [
    ['docs/website-captures-v1.15.json', historicalLedger.publicRelease, historicalLedger.sourceSha, 10],
    ['docs/website-captures-v1.21.json', previousLedger.publicRelease, previousLedger.sourceSha, 5],
    ['docs/website-captures-v1.30.1.json', 'v1.30.1', '9e337ac583e81bae509cfc970b9d97a81f3287ba', 4],
    ['docs/website-captures-v1.31.0.json', 'v1.31.0', '5bb0e0da01e05d612382fa99a434524ed2c5b108', 4],
    ['docs/website-captures-v1.36.0.json', 'v1.36.0', '3c214274958c15d8f3b28f8c61f2fac26937e333', 6],
    ['docs/website-captures-v1.38.0.json', 'v1.38.0', '87538deee7e8acd0019f25bdae74f22a7481cb2d', 14],
    ['docs/website-captures-v1.40.0.json', 'v1.40.0', '17ed22052bc0e1d0c0ce3920cbcb85c4792d306e', 1],
    ['docs/website-captures-float-island-v1.40.0.json', 'v1.40.0', '17ed22052bc0e1d0c0ce3920cbcb85c4792d306e', 2],
    ['docs/website-captures-v1.41.0.json', 'v1.41.0', '9298b0916987ea9628bb2bee014717e85cd11628', 35],
    ['docs/website-captures-spaces-v1.51.0.json', 'v1.51.0', '2c3d17db9b8573f4047e8732aaf8f0972ef9e724', 2],
  ];
  for (const [file, release, sourceSha, expectedCount] of manifests) {
    const manifest = JSON.parse(read(file));
    assert.equal(manifest.release, release);
    assert.equal(manifest.sourceSha, sourceSha);
    assert.equal(execFileSync('git', ['rev-parse', manifest.release], { cwd: root, encoding: 'utf8' }).trim(), manifest.sourceSha);
    assert.equal(manifest.settings.usagePing, false);
    assert.equal(manifest.settings.searchSuggestions, false);
    assert.equal(manifest.captures.length, expectedCount);
    for (const capture of manifest.captures) {
      const bytes = fs.readFileSync(path.join(root, capture.file));
      assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [capture.width, capture.height]);
      assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), capture.sha256, capture.file);
      assert.equal(capture.verdict, 'verified');
      assert.ok(capture.state && capture.evidence.length);
    }
  }
});

test('the new homepage capture is tied to public v1.25.0 and its faithful export', () => {
  const manifest = JSON.parse(read('docs/website-trust-capture-v1.25.json'));
  assert.equal(manifest.release, captureLedger.publicRelease);
  assert.equal(manifest.sourceSha, captureLedger.sourceSha);
  for (const item of [manifest, manifest.displayAsset]) {
    const bytes = fs.readFileSync(path.join(root, item.file));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), item.sha256);
  }
  // The homepage's time-of-day MacBook section was removed on November 23,
  // 2026 (owner); the Features page still shows those captures.
  const homepage = read(familySource);
  assert.doesNotMatch(homepage, /home-wallpaper-|time-of-day wallpaper/);
});


test('hero wallpaper scenes retain actual public captures and phase provenance', async () => {
  const manifest = JSON.parse(read('docs/website-wallpaper-captures-v1.31.0.json'));
  assert.equal(manifest.release, 'v1.31.0');
  assert.equal(execFileSync('git', ['rev-parse', manifest.release], { cwd: root, encoding: 'utf8' }).trim(), manifest.sourceSha);
  assert.equal(manifest.settings.newtabDynamicWallpaper, true);
  assert.equal(manifest.settings.layout, 'billboard');
  assert.equal(manifest.settings.usagePing, false);
  assert.equal(manifest.settings.searchSuggestions, false);
  assert.deepEqual(manifest.captures.map(item => [item.phase, item.theme]), ['dawn', 'day', 'dusk', 'night'].flatMap(phase => [[phase, 'light'], [phase, 'dark']]));
  const releasedModule = { exports: {} };
  runInNewContext(execFileSync('git', ['show', `${manifest.release}:src/renderer/pages/newtab-wallpaper.js`], { cwd: root, encoding: 'utf8' }), { module: releasedModule });
  const policy = releasedModule.exports;
  for (const capture of manifest.captures) {
    const fixture = new Date(2026, 9, 2, capture.localHourFixture);
    assert.equal(policy.phaseForTime(fixture), capture.phase);
    assert.match(capture.chromeTint, /^#[0-9a-f]{6}$/);
    const expected = [1, 3, 5].map(i => parseInt(capture.chromeTint.slice(i, i + 2), 16));
    for (const item of [capture, capture.displayAsset]) {
      const { data } = await sharp(path.join(root, item.file)).extract({
        left: Math.round(item.width * 0.15), top: Math.round(item.height * 0.02), width: 1, height: 1,
      }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      assert.ok(expected.every((value, i) => Math.abs(value - data[i]) <= 2), `${capture.phase}: native tint matches the screenshot strip`);
    }
    for (const item of [capture, capture.displayAsset]) {
      const bytes = fs.readFileSync(path.join(root, item.file));
      assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), item.sha256);
    }
    const bytes = fs.readFileSync(path.join(root, capture.file));
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [capture.width, capture.height]);
  }
});

// The homepage and /features show the Start Page as public v1.38.0 draws it
// (the footer on the wallpaper, the Customize popover's Wallpaper section, and
// your own image), captured from the public DMG. They replace the v1.35.0 set,
// which keeps its ledger and files for the pages that still show it.
test('Start Page captures are tied to public v1.38.0 and are all the homepage shows', async () => {
  const manifest = JSON.parse(read('docs/website-captures-v1.38.0.json'));
  assert.equal(manifest.status, 'public');
  assert.equal(manifest.release, 'v1.38.0');
  assert.equal(execFileSync('git', ['rev-parse', `${manifest.release}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), manifest.sourceSha);
  assert.equal(manifest.source.version, '1.38.0');
  assert.equal(manifest.source.bundleBuild, '1380');
  assert.match(manifest.source.artifact, /Blanc-1\.38\.0-arm64\.dmg/);
  assert.match(manifest.replaces, /website-captures-v1\.35\.0\.json/);
  assert.equal(manifest.wallpaperSettings.newtabDynamicWallpaper, true);
  assert.deepEqual(manifest.wallpapers.map(item => [item.phase, item.theme]), ['dawn', 'day', 'dusk', 'night'].map(phase => [phase, 'light']));
  const releasedModule = { exports: {} };
  runInNewContext(execFileSync('git', ['show', `${manifest.release}:src/renderer/pages/newtab-wallpaper.js`], { cwd: root, encoding: 'utf8' }), { module: releasedModule });
  const hash = file => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
  for (const capture of manifest.wallpapers) {
    assert.equal(releasedModule.exports.phaseForTime(new Date(2026, 9, 16, capture.localHourFixture)), capture.phase);
    const expected = [1, 3, 5].map(i => parseInt(capture.chromeTint.slice(i, i + 2), 16));
    for (const item of [capture, capture.displayAsset]) {
      const { data } = await sharp(path.join(root, item.file)).extract({
        left: Math.round(item.width * 0.15), top: Math.round(item.height * 0.02), width: 1, height: 1,
      }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      assert.ok(expected.every((value, i) => Math.abs(value - data[i]) <= 2), `${capture.phase}: native tint matches the screenshot strip`);
      assert.equal(hash(item.file), item.sha256, item.file);
    }
  }
  const display = JSON.parse(read('site/src/data/display-images.json'));
  // Layouts, Mahjong and the wallpaper states carry same-size WebP companions.
  for (const capture of manifest.captures) {
    assert.equal(hash(capture.file), capture.sha256, capture.file);
    assert.equal(hash(capture.webp.file), capture.webp.sha256, capture.webp.file);
  }
  // The Island stage's three states, over Smithsonian pages, with their
  // display copies made from these exact files: public v1.36.0, whose open
  // Island's lower section changed (the v1.35.0 stage stays in its ledger).
  const island = JSON.parse(read('docs/website-captures-v1.36.0.json')).island;
  assert.deepEqual(island.captures.map(capture => capture.state), ['rest', 'tabs', 'command']);
  assert.match(island.rights, /CC0/);
  for (const capture of island.captures) {
    assert.equal(hash(capture.file), capture.sha256, capture.file);
    const jobs = display.filter(item => `site/public/${item.source}` === capture.file);
    assert.equal(jobs.length, 2, `${capture.file} has a phone and a tile copy`);
    for (const job of jobs) assert.equal(job.sourceSha256, capture.sha256);
    // The homepage stage shows the wide crop of the same window, 1:1 on 2x screens.
    assert.equal(hash(capture.wide.file), capture.wide.sha256, capture.wide.file);
    const wide = display.filter(item => `site/public/${item.source}` === capture.wide.file);
    assert.deepEqual(wide.map(job => [job.output, job.width, job.sourceSha256]),
      [[capture.wide.file.replace('site/public/', '').replace('-wide.webp', '-display.webp'), 1960, capture.wide.sha256]]);
  }
  const pin = read(familySource).split('id="island"')[1].split('</section>')[0];
  const pinned = [...pin.matchAll(/\/revamp\/island-[a-z0-9.-]+\.webp/g)].map(match => match[0]);
  assert.equal(pinned.length, 6);
  for (const file of pinned) assert.match(file, /^\/revamp\/island-smithsonian-(rest|tabs|command)-v1\.36\.0-(800|display)\.webp$/);
  // Every Start Page capture on the homepage is one of these public captures.
  const homepage = read(familySource);
  const shown = [...homepage.matchAll(/\/feature-captures\/(?:home-wallpaper-|ledger-|billboard-|shelf-|tally-|\$\{name\.toLowerCase\(\)\}-)[^"`]*\.webp/g)].map(match => match[0]);
  // None since the owner removed the time-of-day stage (November 23, 2026);
  // the layouts card gave way to v1.51.0's one Start Page
  // (docs/website-homepage-start-widgets-claims.json). Any that return must
  // still be public v1.38.0 captures.
  const homeKnown = new Set([...manifest.wallpapers.map(item => item.displayAsset.file), ...manifest.captures.map(item => item.webp.file)].map(file => file.replace('site/public', '')));
  for (const file of shown) {
    assert.match(file, /-v1\.38\.0\.webp$/, `${file} is not a v1.38.0 capture`);
    if (!file.includes('${')) assert.ok(homeKnown.has(file), `${file} is not in the v1.38.0 ledger`);
  }
  for (const time of ['dawn', 'day', 'dusk', 'night']) {
    assert.ok(manifest.wallpapers.some(item => item.displayAsset.file === `site/public/feature-captures/home-wallpaper-${time}-v1.38.0.webp`), time);
  }
  // The Features page shows the same captures: the time-of-day tile, the
  // layouts, Mahjong and the Island, never the older public captures.
  const features = read('site/src/pages/features.astro');
  const known = new Set([
    ...manifest.wallpapers.map(item => item.displayAsset.file),
    ...manifest.captures.map(item => item.webp.file),
    ...island.captures.flatMap(item => ['-800.webp', '-1400.webp'].map(copy => item.file.replace('.webp', copy))),
    // Mahjong after its v1.49.0 refresh, and v1.51.0's one Start Page.
    ...JSON.parse(read('docs/website-mahjong-capture-v1.49.0.json')).captures.map(item => item.webp.file),
    ...JSON.parse(read('docs/website-start-widgets-capture-v1.51.0.json')).captures.map(item => item.file),
  ].map(file => file.replace('site/public', '')));
  const featureCaptures = [...features.matchAll(/\/(?:feature-captures|revamp)\/(?:home-wallpaper|ledger|billboard|shelf|tally|mahjong|start-page|start-widgets|island)[^"\s,]*\.webp/g)].map(match => match[0]);
  assert.ok(featureCaptures.length >= 8);
  for (const file of featureCaptures) assert.ok(known.has(file), `${file} on /features is not a recorded public capture`);
});

// Public v1.52.0: the Features page's newer tiles (docs/website-features-bento-claims-v1.52.json).
test('the Features page’s v1.52.0 tiles resolve to the tagged release, and the wording they retired is gone', () => {
  const record = v152BentoLedger;
  assert.equal(record.publicRelease, 'v1.52.0');
  assert.equal(execFileSync('git', ['rev-parse', `${record.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), record.sourceSha);
  assert.ok(read(record.releaseEvidence).includes(record.sourceSha));
  for (const claim of record.claims) {
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(read(claim.source)).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = record.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(record.publicRelease, group.evidence);
    }
  }
  for (const { source, exactWording } of record.retired) {
    const text = read(source);
    assert.ok(!text.includes(`>${exactWording}<`), `${source}: still shows “${exactWording}”`);
  }
});

// Public v1.51.0's one Start Page with widgets (docs/website-v1.51-start-page-claims.json).
test('v1.51.0 Start Page copy resolves to the tagged release, and its retired layout wording is gone', () => {
  assert.equal(v151StartLedger.publicRelease, 'v1.51.0');
  assert.equal(execFileSync('git', ['rev-parse', `${v151StartLedger.publicRelease}^{commit}`], { cwd: root, encoding: 'utf8' }).trim(), v151StartLedger.sourceSha);
  for (const claim of v151StartLedger.claims) {
    const source = claim.source === start2Ledger.retiredFrom ? originalStartGuide : read(claim.source);
    assert.ok(['verified', 'qualified'].includes(claim.verdict), claim.id);
    assert.ok(normalize(source).includes(claim.exactWording), `${claim.id}: exact wording drifted`);
    for (const key of claim.evidenceGroups) {
      const group = v151StartLedger.evidenceGroups[key];
      assert.ok(group?.qualification && group.evidence.length, `${claim.id}: evidence and qualification`);
      assertEvidenceFiles(v151StartLedger.publicRelease, group.evidence);
    }
  }
  for (const file of ['site/src/pages/features/start-page.astro', 'site/src/pages/features.astro', 'site/src/pages/index.astro']) {
    const text = normalize(read(file));
    for (const wording of retiredWording) assert.ok(!text.includes(wording), `${file}: still says “${wording}”`);
  }
});

test('the retired Teams pilot routes to Support and stays off the Roadmap', () => {
  const routes = JSON.parse(read('site/src/data/legacy-routes.json'));
  assert.equal(routes['/teams'], '/support#contact');
  assert.ok(!fs.existsSync(path.join(root, 'site/src/pages/teams.astro')));
  assert.match(read('site/src/pages/support.astro'), /id="contact"/);
  assert.doesNotMatch(read('site/src/pages/roadmap.astro'), /blanc-for-teams|Blanc for Teams|Blanc%20for%20Teams|pilot teams/i);
});
