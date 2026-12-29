'use strict';
// /download, reimagined on 2026-11-14 (owner: far fewer words, Blanc Beta up
// front): every piece of text on the page is recorded in a claims ledger or
// listed as a label, the system switch works without scripting, and the
// script only preselects the visitor's system.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const page = read('site/src/pages/download.astro');
const record = JSON.parse(read('docs/website-download-redesign-2026-11-14-claims.json'));
// Since the Android open beta (December 9, 2026) the Android tab and row are
// recorded in their own ledger; its Download page claims join the record.
const androidRecord = JSON.parse(read('docs/website-android-1.0-2026-12-10-claims.json'));
record.claims = [...record.claims, ...androidRecord.claims.filter((claim) => claim.source === 'site/src/pages/download.astro')];
record.labels = [...record.labels, ...androidRecord.labels];
const entities = { rsquo: '’', lsquo: '‘', amp: '&', ldquo: '“', rdquo: '”' };
const normalize = (text) => text.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ')
  .replace(/&(rsquo|lsquo|amp|ldquo|rdquo);/g, (_, name) => entities[name]).replace(/↗/g, ' ')
  .replace(/\s+/g, ' ').replace(/\s+([.,?])/g, '$1').trim();
const main = page.slice(page.indexOf('<main'), page.indexOf('</main>'));
// Release-specific text is checked in each platform's beta ledger. The
// secondary version summary has a separate requirement per desktop OS.
const withoutBeta = main
  .replace(/<article class="dl-beta-row[^"]*"[\s\S]*?<\/article>/g, '')
  .replace(/<details class="dl-facts">\s*<summary>([\s\S]*?)<\/summary>/, (_, inner) =>
    '<p>' + inner.replace(/<span\b[^>]*>/g, '</p><p>').replace(/<\/span>/g, '') + '</p>');

test('every piece of text on the page is recorded or a label (the beta tiles have their own ledgers)', () => {
  const recorded = new Set([...record.claims.map((claim) => claim.exactWording), ...record.labels]);
  const pieces = [
    ...[...withoutBeta.matchAll(/<(h1|h2|h3|p|li|summary|label|dt|dd|button)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2]),
    ...[...withoutBeta.matchAll(/<a\b[^>]*class="(?:dl-button|dl-installer)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[1]),
  ].map(normalize).filter(Boolean);
  for (const piece of pieces) {
    const sentences = recorded.has(piece) ? [piece] : piece.split(/(?<=[.?]) (?=[A-Z])/);
    for (const sentence of sentences) assert.ok(recorded.has(sentence), `unrecorded text on /download: ${sentence}`);
  }
  for (const claim of record.claims) {
    assert.ok(normalize(main).includes(claim.exactWording), `${claim.id}: wording drifted`);
    assert.ok(['verified', 'qualified'].includes(claim.verdict) && claim.evidence.length > 20, `${claim.id}: verdict and evidence`);
  }
});

test('each new sentence rests on a claim recorded in an earlier, checked ledger', () => {
  const known = new Map();
  for (const file of fs.readdirSync(path.join(root, 'docs')).filter((f) => /^website-.*claims.*\.json$/.test(f))) {
    const ledger = JSON.parse(read(`docs/${file}`));
    for (const list of Object.values(ledger)) if (Array.isArray(list)) for (const claim of list) if (claim?.id) known.set(claim.id, file);
  }
  for (const claim of record.claims) for (const id of claim.rests) assert.ok(known.has(id), `${claim.id} rests on unknown claim ${id}`);
});

test('the system switch works without scripting and every download is a counted link', () => {
  const radios = [...page.matchAll(/<input class="dl-radio" type="radio" name="dl-os" id="dl-os-(\w+)" value="(\w+)"( checked)? \/>/g)];
  assert.deepEqual(radios.map((m) => m[2]), ['mac', 'win', 'linux', 'iphone', 'android']);
  assert.deepEqual(radios.filter((m) => m[3]).map((m) => m[2]), ['mac'], 'Mac shows without scripting');
  for (const os of ['mac', 'win', 'linux', 'iphone', 'android']) {
    assert.match(page, new RegExp(`<label for="dl-os-${os}"[^>]*>`));
    assert.match(page, new RegExp(`<div class="dl-panel" data-os="${os}"( id="\\w+")?>`));
  }
  const css = read('site/src/styles/blanc-2/download.css');
  for (const [os, id] of [['mac', 'beta'], ['win', 'beta-windows'], ['linux', 'beta-linux']]) {
    assert.ok(css.includes('#dl-os-' + os + ':checked ~ .dl-betas #' + id), os + ' selects its beta');
    assert.ok(css.includes('#dl-os-' + os + ':checked ~ .dl-legacy .dl-panel[data-os="' + os + '"]'), os + ' selects its matching legacy download');
  }
  for (const os of ['iphone', 'android']) {
    assert.ok(css.includes('#dl-os-' + os + ':checked ~ .dl-panels .dl-panel[data-os="' + os + '"]'));
  }
  for (const target of ['mac-arm64', 'mac-x64', 'win', 'linux', 'beta', 'beta-win']) assert.match(page, new RegExp(`href="/dl/${target}"`));
  const mobile = [...main.matchAll(/<article class="dl-beta-row dl-beta-row--mobile" id="(beta-\w+)"[\s\S]*?<\/article>/g)];
  // No Android betas are planned once 1.0.0 is on Google Play (owner, December 9, 2026), and the
  // iPhone and iPad TestFlight row left when the owner turned its public link off (December 11, 2026).
  assert.deepEqual(mobile.map((m) => m[1]), [], 'the Betas panel has no phone rows');
  assert.match(page, /const androidStoreUrl = 'https:\/\/play\.google\.com\/store\/apps\/details\?id=me\.bnfy\.blanc';/);
  assert.match(page, /<h1 id="download-title">Download <span>Blanc\s*<img src="\/blanc-2\/Paint-2\.svg"[^>]*alt="2"/);
  assert.ok(css.includes(':is(#dl-os-iphone, #dl-os-android):checked ~ :is(.dl-betas, .dl-legacy, .dl-desktop)'), 'phones do not show either desktop edition');
  assert.doesNotMatch(main, /<h[12][^>]*>[^<]*\.<\/h[12]>/, 'no full stops after large headings');
});

test('the Windows warning note sits between both Windows downloads and shows only for Windows', () => {
  const note = page.indexOf('<p class="dl-win-note">');
  assert.ok(note > page.indexOf('href="/dl/beta-win"') && note < page.indexOf('id="legacy"'), 'beside both Windows downloads');
  assert.match(page.slice(note, page.indexOf('</p>', note)), /the publisher is Bananify Creative/, 'names the publisher to check');
  const css = read('site/src/styles/blanc-2/download.css');
  assert.match(css, /\.dl-chooser :is\([^)]*\.dl-win-note\) \{ display: none; \}/, 'hidden by default');
  assert.deepEqual([...css.matchAll(/#dl-os-(\w+):checked ~ \.dl-win-note/g)].map((m) => m[1]), ['win']);
});

test('legacy offers direct Mac downloads and keeps Homebrew optional without scripting', () => {
  const legacy = page.slice(page.indexOf('<details class="dl-legacy" id="legacy">'));
  const panel = legacy.slice(0, legacy.indexOf('<div class="dl-panel" data-os="win">'));
  const options = panel.match(/<div class="dl-actions" data-download-options>([\s\S]*?)<\/div>/)?.[1] ?? '';
  assert.match(options, /id="dl-mac-arm64"[^>]*href="\/dl\/mac-arm64">Apple silicon<\/a>/);
  assert.match(options, /id="dl-mac-x64"[^>]*href="\/dl\/mac-x64" hidden>Intel Mac<\/a>/);
  assert.match(options, /type="checkbox" id="dl-homebrew" \/>/);
  assert.match(options, /<label for="dl-homebrew">Homebrew<\/label>/);
  assert.ok(read('site/src/styles/blanc-2/download.css').includes('.dl-brew-toggle:not(:checked) ~ .dl-brew { display: none; }'));
  assert.doesNotMatch(legacy, /dl-method-tabs|dl-hint|Download didn’t start|<li>/);
  assert.match(panel, /<code><span class="terminal-prompt" aria-hidden="true">% <\/span>brew install --cask bnfy\/tap\/blanc<\/code>/);
  assert.match(panel, /<button type="button" class="terminal-copy" data-terminal-copy="brew install --cask bnfy\/tap\/blanc"[^>]* hidden>Copy<\/button>/);
  assert.equal((page.match(/data-terminal-status/g) || []).length, 1, 'one status line for the Copy button');
  assert.doesNotMatch(page, /dl-tile--brew/, 'Homebrew has no tile of its own any more');
});

test('the switcher respects explicit platform links before device detection', async () => {
  const { detectSystem, initDownloadSwitcher } = await import('../../site/src/scripts/download-switcher.js');
  assert.equal(detectSystem('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'win');
  assert.equal(detectSystem('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'mac');
  assert.equal(detectSystem('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'iphone', 'iPadOS asks for desktop sites');
  assert.equal(detectSystem('Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X)'), 'iphone');
  assert.equal(detectSystem('Mozilla/5.0 (X11; Linux x86_64)'), 'linux');
  assert.equal(detectSystem('Mozilla/5.0 (Linux; Android 15)'), 'android', 'Android opens the Android tab, never Linux');
  const radios = ['mac', 'win', 'linux', 'iphone'].map((value) => ({ value, checked: value === 'mac' }));
  const chooser = { querySelector: (selector) => radios.find((r) => selector.includes(`value="${r.value}"`)) };
  const view = { document: { querySelector: () => chooser }, navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', maxTouchPoints: 0 } };
  assert.equal(initDownloadSwitcher(view), 'linux');
  assert.equal(radios.find((r) => r.value === 'linux').checked, true);
  assert.equal(initDownloadSwitcher({ document: { querySelector: () => null }, navigator: view.navigator }), null);
  // The site navigation links /download#iphone: that opens the iPhone tab whatever the system.
  assert.match(page, /<div class="dl-panel" data-os="iphone" id="iphone">/);
  const nav = await import('../../site/src/data/navigation.mjs');
  assert.ok(JSON.stringify(nav).includes('/download#iphone'), 'the navigation still links the iPhone tab');
  radios.forEach((r) => { r.checked = r.value === 'mac'; });
  const legacy = { open: false };
  const linked = { querySelector: (selector) => selector === '#legacy' ? legacy : chooser.querySelector(selector) };
  const viaHash = { document: { querySelector: () => linked }, navigator: view.navigator, location: { hash: '#iphone' } };
  assert.equal(initDownloadSwitcher(viaHash), 'iphone');
  assert.equal(radios.find((r) => r.value === 'iphone').checked, true);
  for (const [hash, system] of [['#beta', 'mac'], ['#beta-windows', 'win'], ['#beta-linux', 'linux'], ['#dl-win', 'win'], ['#dl-linux', 'linux'], ['#android', 'android'], ['#"]x', 'linux'], ['#legacy', 'linux'], ['#dl-mac-x64', 'mac']]) {
    assert.equal(initDownloadSwitcher({ ...viaHash, location: { hash } }), system, hash);
    assert.equal(legacy.open, ['#legacy', '#dl-mac-x64'].includes(hash));
  }
  assert.equal(initDownloadSwitcher({ ...viaHash, navigator: { userAgent: 'iPhone' }, location: { hash: '#betas' } }), 'mac');
});

test('nothing on the page sends visitors to TestFlight while the iPhone and iPad beta is retired', () => {
  // The owner turned the public TestFlight link off on December 11, 2026; the
  // iPhone tab's App Store button is how to get Blanc for iPhone and iPad.
  assert.doesNotMatch(normalize(main), /testflight/i, 'no TestFlight in the page text');
  assert.doesNotMatch(page, /testflight\.apple\.com|joinUrl/, 'no TestFlight link');
  assert.match(page, /<a class="dl-button" href=\{ios\.storeUrl\}[^>]*>Get it on the App Store<\/a>/);
  const ios = JSON.parse(read('site/src/data/ios-availability.json'));
  assert.equal(ios.joinUrl, undefined, 'no TestFlight link left in the iOS data');
  const retired = record.retiredClaims.map((claim) => claim.id);
  for (const id of ['dl-2026-12-09-01', 'dl-2026-11-23-03']) assert.ok(retired.includes(id), `${id} is retired`);
});
