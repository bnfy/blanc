#!/usr/bin/env node
// The beta's CycloneDX SBOM, its NOTICES.txt, and the notices-and-credits
// gate evidence.
//
//   node chromium/release/sbom.mjs build RELEASE.json SCAN.json SRC OUT_DIR
//   node chromium/release/sbom.mjs audit RELEASE.json SCAN.json SRC APP SBOM EVIDENCE
//
// SCAN.json is sbom_scan.py's list of the components //chrome:chrome ships,
// read with Chromium's own licence tooling from the candidate's output folder.
// build writes Blanc-Beta.cdx.json and NOTICES.txt (never over an existing
// file). audit checks a packaged app against them: the notices in
// Contents/Resources/notices are the reviewed bytes, Chromium-credits.html
// names every shipped component, the SBOM is exactly what build makes from
// the same inputs, and every folder Chromium's tooling skipped was reviewed.
// It writes the evidence file whatever the result and exits 1 on a failure.
// Nothing here builds, signs, launches or contacts anything.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {check, equal, reason, sha256, validateRelease} from './policy.mjs';
import {NOTICES, BLOCKER_ENGINE} from './verify.mjs';
import {blockerBundle} from './fork-notice.mjs';

export const ROOT = path.resolve(import.meta.dirname, '../..');
const EXTRA = path.join(import.meta.dirname, 'sbom-extra.json');
const BLANC_REF = 'blanc-beta';
// SPDX identifiers emitted as `id`; anything else is a `name` (CycloneDX
// validates ids against the SPDX list, names are free text).
const SPDX = new Set(['0BSD', 'Apache-2.0', 'APSL-2.0', 'Artistic-2.0', 'blessing', 'BSD-2-Clause', 'BSD-3-Clause',
  'BSD-3-Clause-Attribution', 'BSD-4-Clause', 'BSD-Source-Code', 'BSL-1.0', 'bzip2-1.0.6', 'CC-BY-3.0', 'CC-BY-4.0',
  'CC-BY-SA-3.0', 'CC0-1.0', 'curl', 'FTL', 'GPL-2.0-only', 'GPL-2.0-or-later', 'GPL-3.0-only', 'GPL-3.0-or-later',
  'HPND', 'ICU', 'IJG', 'ISC', 'LGPL-2.0-only', 'LGPL-2.0-or-later', 'LGPL-2.1-only', 'LGPL-2.1-or-later',
  'LGPL-3.0-only', 'LGPL-3.0-or-later', 'Libpng', 'libpng-2.0', 'MIT', 'MIT-0', 'MPL-1.1', 'MPL-2.0', 'NAIST-2003',
  'NCSA', 'OFL-1.1', 'OpenSSL', 'Python-2.0', 'SGI-B-2.0', 'Unicode-3.0', 'Unicode-DFS-2016', 'Unlicense', 'W3C',
  'X11', 'Zlib']);

export function licenses(expression) {
  const value = String(expression || '').trim();
  check(value, 'every component needs a licence');
  if (/ (AND|OR|WITH) /.test(value)) return [{expression: value}];
  // Chromium's README.chromium lists several licences with commas: all apply.
  return value.split(/,\s*/).filter(Boolean).map(item => SPDX.has(item) ? {license: {id: item}} : {license: {name: item}});
}

// A nonempty regular file's bytes, or null. Opened once and checked through
// that descriptor, so the bytes read are the file that was checked.
export function readRegular(file) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return null; }
  try {
    const stat = fs.fstatSync(fd);
    return stat.isFile() && stat.size > 0 ? fs.readFileSync(fd) : null;
  } finally { fs.closeSync(fd); }
}
function text(file) {
  const bytes = readRegular(file);
  check(bytes, `missing licence text: ${path.basename(file)}`);
  return bytes;
}
const inside = (base, rel) => {
  const full = path.resolve(base, rel);
  check(full.startsWith(path.resolve(base) + path.sep), 'a path leaves its tree');
  return full;
};

export function validateScan(scan, {target = '//chrome:chrome'} = {}) {
  equal(scan?.schema, 1, 'scan schema'); equal(scan.target, target, 'scan target');
  check(Array.isArray(scan.components) && scan.components.length > 100, 'scan lists too few components');
  equal(scan.components[0].name, 'The Chromium Project', 'scan starts with Chromium itself');
  check(Array.isArray(scan.skippedDirs), 'scan must record skipped folders');
}

// Shared Chromium inventory: read and verify the scanned licence bytes once.
// Desktop defaults remain its reviewed extras; other platforms supply their own.
export function gatherComponents(scan, src, {extra = JSON.parse(fs.readFileSync(EXTRA)), target = '//chrome:chrome'} = {}) {
  validateScan(scan, {target});
  const texts = new Map(); // sha256 -> bytes
  const keep = bytes => { const digest = sha256(bytes); texts.set(digest, bytes); return digest; };
  const chromium = [];
  const seen = new Map();
  for (const c of scan.components.slice(1)) {
    const files = c.licenseFiles.map(f => {
      const bytes = text(inside(src, f.path));
      equal(sha256(bytes), f.sha256, `licence text changed since the scan: ${c.name}`);
      return {path: f.path, sha256: keep(bytes)};
    });
    check(files.length > 0, `no licence text: ${c.name}`);
    const key = `${c.dir}#${c.name}`, n = (seen.get(key) || 0) + 1; seen.set(key, n);
    chromium.push({ref: `chromium:${c.dir}#${c.name}${n > 1 ? `#${n}` : ''}`, name: c.name, version: c.version || c.revision || null,
      revision: c.version && c.revision ? c.revision : null, url: c.url, license: c.license, cpe: c.cpePrefix, dir: c.dir, files});
  }
  for (const a of extra.chromiumAdditions) {
    const bytes = text(inside(src, a.licenseFile));
    chromium.push({ref: `chromium:${a.dir}#${a.name}`, name: a.name, version: a.version || null, revision: null, url: a.url,
      license: a.license, cpe: null, dir: a.dir, files: [{path: a.licenseFile, sha256: keep(bytes)}], addition: true});
  }
  const chromiumLicense = keep(text(path.join(src, 'LICENSE')));
  const reviewed = new Set([...Object.keys(extra.reviewedSkips), ...extra.chromiumAdditions.map(a => a.dir)]);
  const unreviewed = scan.skippedDirs.map(s => s.dir).filter(dir => !reviewed.has(dir));
  return {chromium, texts, chromiumLicense, unreviewed};
}

// Everything build and audit need, read once and cross-checked: each licence
// text's bytes against the scan, each Island file against the pinned asset
// manifest, each Blanc asset against compliance/policy.json.
export function gather(r, scan, src, {root = ROOT, extra = JSON.parse(fs.readFileSync(EXTRA))} = {}) {
  validateRelease(r, {allowLocalQualification: true});
  const {chromium, texts, chromiumLicense, unreviewed} = gatherComponents(scan, src, {extra});
  const keep = bytes => { const digest = sha256(bytes); texts.set(digest, bytes); return digest; };
  const policy = JSON.parse(fs.readFileSync(path.join(root, 'compliance/policy.json')));
  const island = JSON.parse(fs.readFileSync(path.join(root, 'chromium/blanc/island-assets.json'))).manifest;
  const blanc = extra.blancAssets.map(entry => {
    const base = entry.asset ? policy.assets.find(a => a.id === entry.asset) : entry;
    check(base, `unknown compliance asset: ${entry.asset}`);
    // chrome://extensions embeds two fonts independently of the Island.
    // Keep their licences until those bytes are removed from the header.
    const files = entry.embedded ? [] : entry.files.map(file => {
      const digest = sha256(fs.readFileSync(inside(path.join(root, 'chromium/blanc/island'), file)));
      equal(digest, island[file], `Island file differs from the pinned asset manifest: ${file}`);
      // A copied asset must be the very file compliance reviewed; a built one
      // (the bangs catalogue) is bound by the asset manifest alone.
      if (entry.asset && !entry.derived) equal(digest, sha256(fs.readFileSync(inside(root, base.file))), `Island file is not the reviewed ${entry.asset} file`);
      return {path: `island/${file}`, sha256: digest};
    });
    if (entry.embedded) {
      const bytes = fs.readFileSync(inside(root, base.file));
      const header = fs.readFileSync(inside(path.join(root, 'chromium/blanc'), entry.embedded), 'utf8');
      check(header.includes(`"${bytes.toString('base64')}"`), `missing embedded ${entry.asset}`);
      files.push({path: entry.embedded, sha256: sha256(bytes)});
    }
    return {ref: `blanc-asset:${entry.asset || entry.name}`, name: base.name, version: base.version || null, license: base.license,
      url: base.homepage, attribution: entry.attribution || base.attribution || null, noticeMatch: entry.noticeMatch || base.name,
      licenseText: keep(text(inside(root, base.licenseFile))), files};
  });
  // The embedded blocker: its bundle, the npm modules inside it and the
  // lists and resources it was compiled from, as its committed provenance says.
  const bundle = blockerBundle(root), blockerDir = path.join(root, 'chromium/blanc/third_party/blocker');
  const blocker = [
    ...bundle.packages.map(p => ({ref: `blocker:npm:${p.name}`, type: 'library', name: p.name, version: p.version, license: p.license,
      purl: `pkg:npm/${p.name.split('/').map(encodeURIComponent).join('/')}@${p.version}`, url: p.source, licenseTexts: p.licenseFiles.map(f => keep(text(path.join(blockerDir, f.file))))})),
    {ref: 'blocker:procedural-renderer', type: 'library', name: bundle.proceduralRenderer.name, version: bundle.proceduralRenderer.version,
      license: bundle.proceduralRenderer.license, url: 'https://github.com/ghostery/adblocker', hash: bundle.proceduralRenderer.bundleSha256,
      licenseTexts: bundle.proceduralRenderer.licenseFiles.map(f => keep(text(path.join(blockerDir, f.file))))},
    ...[{id: bundle.ghosteryResources.id, version: bundle.ghosteryResources.packageVersion, hash: bundle.ghosteryResources.sha256},
        ...bundle.filters.lists.map(l => ({id: l.id, version: bundle.filters.date, hash: l.sha256}))].map(d => {
      const a = policy.assets.find(x => x.id === d.id); check(a, `unknown compliance asset: ${d.id}`);
      return {ref: `blocker:data:${d.id}`, type: 'data', name: a.name, version: d.version, license: a.license, url: a.homepage, hash: d.hash, licenseTexts: []};
    }),
  ];
  const sparkleLicense = keep(text(path.join(root, 'chromium/blanc/third_party/sparkle/LICENSE')));
  const blancLicense = keep(text(path.join(root, 'chromium/blanc/notices/LICENSE')));
  // Shipped components Chromium's credits page misses, credited in the beta's
  // notice instead: each must still ship, with the licence text committed.
  const creditsAdditions = new Set((extra.creditsAdditions || []).map(a => {
    const shipped = chromium.find(c => c.name === a.name && c.dir === a.dir);
    check(shipped, `credits addition no longer ships: ${a.name}`);
    check(shipped.files.some(f => f.sha256 === sha256(text(inside(root, a.licenseFile)))), `credits addition's licence differs from the tree: ${a.name}`);
    return a.name;
  }));
  return {r, scan, extra, chromium, blanc, bundle, blocker, creditsAdditions, texts, sparkleLicense, chromiumLicense, blancLicense, unreviewed};
}

function uuidFrom(hex) {
  const h = hex.slice(0, 32).split('');
  h[12] = '5'; h[16] = ((parseInt(h[16], 16) & 3) | 8).toString(16);
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}
const prop = (name, value) => ({name, value: String(value)});
const site = url => /^https?:\/\//.test(url || '') ? [{type: 'website', url}] : undefined;

// Deterministic: the same inputs always give the same bytes, so audit can
// rebuild and compare instead of trusting a file it was handed.
export function makeSbom(g, {platform = 'desktop', productName = 'Blanc Beta', productRef = BLANC_REF} = {}) {
  const desktop = platform === 'desktop';
  check(desktop || platform === 'android', 'unknown SBOM platform');
  const {r} = g;
  const chromiumRef = 'chromium', sparkleRef = 'sparkle';
  const components = [
    {type: 'framework', 'bom-ref': chromiumRef, name: 'Chromium', version: r.chromiumVersion, licenses: licenses('BSD-3-Clause'),
      purl: `pkg:generic/chromium@${r.chromiumVersion}`, externalReferences: [{type: 'vcs', url: 'https://chromium.googlesource.com/chromium/src'}],
      properties: [prop('blanc:upstreamCommit', r.upstream), prop('blanc:licenseText:sha256', g.chromiumLicense)]},
    ...(desktop ? [{type: 'framework', 'bom-ref': sparkleRef, name: 'Sparkle', version: r.sparkle.version, licenses: licenses('MIT'),
      purl: `pkg:github/sparkle-project/Sparkle@${r.sparkle.version}`,
      hashes: [{alg: 'SHA-256', content: r.sparkle.archiveSHA256}],
      externalReferences: [{type: 'distribution', url: `https://github.com/sparkle-project/Sparkle/releases/tag/${r.sparkle.version}`}],
      properties: [prop('blanc:licenseText:sha256', g.sparkleLicense)]}] : []),
    ...g.blanc.map(b => ({type: 'file', 'bom-ref': b.ref, name: b.name, ...(b.version ? {version: b.version} : {}), licenses: licenses(b.license),
      ...(b.attribution ? {copyright: b.attribution} : {}), externalReferences: site(b.url),
      properties: [...b.files.map(f => prop(`blanc:file:${f.path}:sha256`, f.sha256)), prop('blanc:licenseText:sha256', b.licenseText)]})),
    ...(desktop ? [{type: 'file', 'bom-ref': 'blocker-engine', name: 'Blanc blocker engine bundle', version: g.bundle.engineVersion,
      licenses: licenses('MPL-2.0 AND CC-BY-SA-3.0-or-later'), hashes: [{alg: 'SHA-256', content: g.bundle.bundleSha256}],
      properties: [prop('blanc:path', BLOCKER_ENGINE), prop('blanc:referenceAppSha256', g.bundle.referenceAppSha256)]}] : []),
    ...g.blocker.map(b => ({type: b.type, 'bom-ref': b.ref, name: b.name, version: b.version, licenses: licenses(b.license),
      ...(b.purl ? {purl: b.purl} : {}), ...(b.hash ? {hashes: [{alg: 'SHA-256', content: b.hash}]} : {}), externalReferences: site(b.url),
      properties: b.licenseTexts.map(t => prop('blanc:licenseText:sha256', t))})),
    ...g.chromium.map(c => ({type: c.type || 'library', 'bom-ref': c.ref, name: c.name, ...(c.version ? {version: c.version} : {}),
      licenses: licenses(c.license), ...(c.hash ? {hashes: [{alg: 'SHA-256', content: c.hash}]} : {}), ...(/^cpe:/.test(c.cpe || '') ? {cpe: c.cpe} : {}), externalReferences: site(c.url),
      properties: [prop('blanc:chromiumDir', c.dir), ...(c.revision ? [prop('blanc:revision', c.revision)] : []),
        ...(c.version ? [] : [prop('blanc:inTreeAt', r.chromiumVersion)]), ...(c.addition ? [prop('blanc:skippedByLicensesPy', 'true')] : []),
        ...c.files.map(f => prop(`blanc:licenseText:${f.path}:sha256`, f.sha256))]})),
  ].map(c => JSON.parse(JSON.stringify(c)));
  const refs = new Set();
  for (const c of components) { check(!refs.has(c['bom-ref']), `duplicate component: ${c['bom-ref']}`); refs.add(c['bom-ref']); }
  const body = {
    metadata: {
      tools: {components: [{type: 'application', name: 'blanc chromium/release/sbom.mjs'}, {type: 'application', name: 'chromium tools/licenses/licenses.py'}]},
      component: {type: 'application', 'bom-ref': productRef, name: productName, version: r.version, licenses: licenses('MIT'),
        externalReferences: [{type: 'vcs', url: 'https://github.com/bnfy/blanc'}],
        properties: [prop('blanc:sourceCommit', r.sourceCommit), prop('blanc:inputDigest', r.inputDigest), prop('blanc:build', r.build),
          prop('blanc:gnTarget', g.scan.target), prop('blanc:licenseText:sha256', g.blancLicense),
          ...g.extra.notBundled.map(n => prop('blanc:notBundled', `${n.name}: ${n.reason}`))]},
    },
    components,
    dependencies: [
      {ref: productRef, dependsOn: [chromiumRef, ...(desktop ? [sparkleRef, 'blocker-engine'] : []), ...g.blanc.map(b => b.ref)]},
      ...(desktop ? [{ref: 'blocker-engine', dependsOn: g.blocker.map(b => b.ref)}] : []),
      {ref: chromiumRef, dependsOn: g.chromium.map(c => c.ref)},
    ],
  };
  const serial = `urn:uuid:${uuidFrom(sha256(JSON.stringify(body)))}`;
  return JSON.stringify({bomFormat: 'CycloneDX', specVersion: '1.6', serialNumber: serial, version: 1, ...body}, null, 2) + '\n';
}

// One plain-text notice for the release page: every component with its
// licence, and each distinct licence text once, cited by digest.
export function makeNotices(g) {
  const {r} = g;
  const used = [];
  const cite = digest => { if (!used.includes(digest)) used.push(digest); return `[text ${digest.slice(0, 12)}]`; };
  const line = (name, version, license, url, digests) =>
    `- ${name}${version ? ` ${version}` : ''} — ${license}${url ? ` — ${url}` : ''}\n` +
    (digests.length ? `  Licence: ${digests.map(cite).join(' ')}\n` : '');
  let out = `BLANC BETA ${r.version} (build ${r.build}) — NOTICES\n\n` +
    'Blanc is released under the MIT License. Blanc Beta is built on Chromium and includes the third-party\n' +
    'components below. Each licence text appears once at the end, cited by the start of its SHA-256 digest.\n\n';
  out += 'BLANC\n\n' + line('Blanc Beta', r.version, 'MIT', 'https://github.com/bnfy/blanc', [g.blancLicense]);
  out += '\nFRAMEWORKS\n\n' + line('Chromium', r.chromiumVersion, 'BSD-3-Clause', 'https://www.chromium.org/', [g.chromiumLicense]) +
    line('Sparkle', r.sparkle.version, 'MIT', 'https://sparkle-project.org/', [g.sparkleLicense]);
  out += '\nBLANC INTERFACE ASSETS\n\n' + g.blanc.map(b => line(b.name, b.version, b.license, b.url, [b.licenseText]) +
    (b.attribution ? `  Attribution: ${b.attribution}\n` : '')).join('');
  out += `\nCONTENT BLOCKER (engine bundle sha256 ${g.bundle.bundleSha256})\n\n` + g.blocker.map(b =>
    line(b.name, b.version, b.license, b.url, b.licenseTexts)).join('');
  out += '\nCHROMIUM THIRD-PARTY COMPONENTS\n\n' + g.chromium.map(c => line(c.name, c.version, c.license, c.url, c.files.map(f => f.sha256))).join('');
  out += '\nLICENCE TEXTS\n';
  for (const digest of used) out += `\n==== [text ${digest.slice(0, 12)}] sha256 ${digest} ====\n\n${g.texts.get(digest).toString('utf8').replace(/\s+$/, '')}\n`;
  return out;
}

export function build(r, scan, src, outDir, options) {
  const g = gather(r, scan, src, options);
  check(g.unreviewed.length === 0, `Chromium's licence tooling skipped unreviewed folders: ${g.unreviewed.join(', ')}`);
  const sbom = makeSbom(g), notices = makeNotices(g);
  fs.writeFileSync(path.join(outDir, 'Blanc-Beta.cdx.json'), sbom, {flag: 'wx'});
  fs.writeFileSync(path.join(outDir, 'NOTICES.txt'), notices, {flag: 'wx'});
  return {components: JSON.parse(sbom).components.length, sbomSHA256: sha256(sbom), noticesSHA256: sha256(notices)};
}

const ENTITIES = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", '#x27': "'"};
export function creditTitles(html) {
  return new Set([...html.matchAll(/<span class="title">([^<]*)<\/span>/g)]
    .map(m => m[1].replace(/&(#?\w+);/g, (all, e) => ENTITIES[e] ?? (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : all)).trim()));
}

// The packaged notice must name what the beta ships and nothing it doesn't.
// These are the Electron app's components that the Chromium fork never carries.
export const ELECTRON_ONLY = ['Electron ', '@1password/sdk', 'electron-updater', 'uBlock Origin', 'app.asar', 'Dark Reader'];

export function audit(r, scan, src, app, sbomBytes, options) {
  const failures = [], notices = {};
  const fail = message => failures.push(message);
  const g = gather(r, scan, src, options);
  if (g.unreviewed.length) fail(`unreviewed folders skipped by Chromium's licence tooling: ${g.unreviewed.join(', ')}`);
  const expected = makeSbom(g);
  if (sha256(sbomBytes) !== sha256(expected)) fail('the SBOM is not what build makes from this scan and tree');
  const dir = path.join(app, 'Contents/Resources/notices'), packaged = {};
  for (const name of NOTICES) {
    packaged[name] = readRegular(path.join(dir, name));
    if (!packaged[name]) { fail(`missing packaged notice: ${name}`); continue; }
    notices[name] = sha256(packaged[name]);
  }
  const root = options?.root || ROOT;
  const reviewed = {'LICENSE': 'chromium/blanc/notices/LICENSE', 'THIRD-PARTY-NOTICES.md': 'chromium/blanc/notices/THIRD-PARTY-NOTICES.md',
    'ASSET-LICENSE.md': 'chromium/blanc/notices/ASSET-LICENSE.md', 'THIRD_PARTY_NOTICES.txt': 'chromium/blanc/notices/THIRD_PARTY_NOTICES.txt',
    'Sparkle-LICENSE': 'chromium/blanc/third_party/sparkle/LICENSE'};
  for (const [name, source] of Object.entries(reviewed))
    if (notices[name] && notices[name] !== sha256(fs.readFileSync(path.join(root, source)))) fail(`packaged ${name} differs from ${source}`);
  if (notices['Chromium-LICENSE'] && notices['Chromium-LICENSE'] !== g.chromiumLicense) fail('packaged Chromium-LICENSE differs from the tree');
  let missingCredits = [], titles = new Set();
  if (notices['Chromium-credits.html']) {
    titles = creditTitles(packaged['Chromium-credits.html'].toString('utf8'));
    missingCredits = g.chromium.filter(c => !c.addition && !titles.has(c.name) && !g.creditsAdditions.has(c.name)).map(c => c.name);
    if (missingCredits.length) fail(`Chromium-credits.html leaves out ${missingCredits.length} shipped components`);
  }
  let missingNotice = [], extraneous = [];
  if (notices['THIRD_PARTY_NOTICES.txt']) {
    const notice = packaged['THIRD_PARTY_NOTICES.txt'].toString('utf8');
    missingNotice = [...g.blanc.filter(b => !notice.includes(b.noticeMatch)).map(b => b.name), ...[...g.creditsAdditions].filter(name => !notice.includes(`- ${name} `))];
    extraneous = ELECTRON_ONLY.filter(name => notice.includes(name)).map(name => name.trim());
    if (missingNotice.length) fail(`THIRD_PARTY_NOTICES.txt leaves out: ${missingNotice.join(', ')}`);
    if (extraneous.length) fail(`THIRD_PARTY_NOTICES.txt describes the Electron app (names ${extraneous.join(', ')}), not the beta`);
  }
  const engine = readRegular(path.join(app, BLOCKER_ENGINE));
  if (!engine) fail('the app embeds no blocker engine');
  else if (sha256(engine) !== g.bundle.bundleSha256) fail('the embedded blocker engine is not the pinned bundle');
  const info = plist(path.join(app, 'Contents/Info.plist'));
  if (!info) fail('the app has no readable Info.plist');
  else if (String(info.CFBundleVersion) !== String(r.build)) fail('the app is not this release\'s build');
  return {schema: 1, gate: 'notices-and-credits', status: failures.length ? 'fail' : 'pass', failures,
    release: {version: r.version, build: r.build, sourceCommit: r.sourceCommit, inputDigest: r.inputDigest},
    app: {name: path.basename(app), bundleVersion: info?.CFBundleVersion ?? null, shortVersion: info?.CFBundleShortVersionString ?? null},
    scan: {target: scan.target, outDir: scan.outDir, components: scan.components.length, skippedDirs: scan.skippedDirs.map(s => s.dir)},
    sbom: {sha256: sha256(sbomBytes), components: g.chromium.length + g.blanc.length + g.blocker.length + 3, notBundled: g.extra.notBundled.map(n => n.name)},
    notices, credits: {titles: titles.size, missing: missingCredits}, blancNotice: {missing: missingNotice, extraneous}};
}

// Info.plist as an object, or null. XML plists (what the build writes) parse
// anywhere, so the audit and its tests run on Linux CI; a binary one needs
// macOS's plutil, fed the bytes already read.
export function plist(file) {
  const bytes = readRegular(file);
  if (!bytes) return null;
  const xml = bytes.toString('utf8');
  if (/^\s*(<\?xml|<!DOCTYPE plist|<plist)/.test(xml)) {
    const out = {};
    for (const m of xml.matchAll(/<key>([^<]+)<\/key>\s*<(string|integer)>([^<]*)<\/\2>/g)) out[m[1]] = m[3];
    return out;
  }
  if (process.platform !== 'darwin') return null;
  const result = spawnSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '-'], {input: bytes, encoding: 'utf8'});
  return result.status === 0 ? JSON.parse(result.stdout) : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [mode, ...rest] = process.argv.slice(2);
  try {
    const read = file => JSON.parse(fs.readFileSync(file));
    if (mode === 'build' && rest.length === 4) {
      const [release, scan, src, out] = rest;
      console.log(JSON.stringify(build(read(release), read(scan), path.resolve(src), out)));
    } else if (mode === 'audit' && rest.length === 6) {
      const [release, scan, src, app, sbom, evidence] = rest;
      const result = audit(read(release), read(scan), path.resolve(src), path.resolve(app), fs.readFileSync(sbom));
      fs.writeFileSync(evidence, JSON.stringify(result, null, 2) + '\n', {flag: 'wx'});
      console.log(JSON.stringify({status: result.status, failures: result.failures, evidenceSHA256: sha256(fs.readFileSync(evidence))}));
      if (result.status !== 'pass') process.exitCode = 1;
    } else check(false, 'usage: sbom.mjs build RELEASE.json SCAN.json SRC OUT_DIR | audit RELEASE.json SCAN.json SRC APP SBOM EVIDENCE');
  } catch (error) { console.error(`SBOM ${mode || ''} failed: ${reason(error)}`); process.exitCode = 1; }
}
