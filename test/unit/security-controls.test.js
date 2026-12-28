'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '../..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

test('network/data inventory is complete enough to act as a release drift guard', () => {
  const inventory = JSON.parse(read('security/network-data-inventory.json'));
  assert.equal(inventory.schemaVersion, 1);
  assert.equal(
    inventory.principles.freshProfileNetworkChoices,
    'must-be-saved-before-first-send'
  );
  assert.equal(inventory.principles.blockerInputs, 'bundled-and-hash-verified');
  assert.ok(inventory.flows.length >= 12);
  const ids = new Set();
  for (const flow of inventory.flows) {
    assert.match(flow.id, /^[a-z0-9-]+$/);
    assert.equal(ids.has(flow.id), false, `duplicate flow ${flow.id}`);
    ids.add(flow.id);
    assert.ok(['desktop', 'website', 'ChatGPT plugin', 'Firefox or Safari companion'].includes(flow.surface));
    assert.ok(typeof flow.trigger === 'string' && flow.trigger.length > 3);
    assert.ok(Array.isArray(flow.data) && flow.data.length > 0);
    assert.ok(Array.isArray(flow.code) && flow.code.length > 0);
    for (const source of flow.code) {
      assert.equal(fs.existsSync(path.join(ROOT, source)), true, `${flow.id}: missing ${source}`);
    }
  }
  assert.equal(inventory.flows.find((flow) => flow.id === 'blanc-2-offer')?.recipient, 'blanc.day website host');
  for (const id of ['profile-sync', 'patron-license', 'newsletter']) {
    assert.equal(inventory.flows.find((flow) => flow.id === id)?.default, 'off', id);
  }
  for (const id of ['tab-handoff-chatgpt', 'tab-handoff-companion', 'tab-handoff-desktop-claim']) {
    assert.equal(inventory.flows.find((flow) => flow.id === id)?.default, 'off', id);
  }
  const localImport = inventory.flows.find((flow) => flow.id === 'tab-import-local-ipc');
  assert.match(localImport?.recipient ?? '', /no network recipient/);
  assert.ok(localImport.channels.includes('pages:tab-import:suggest-source-groups'));
  assert.ok(!localImport.channels.includes('pages:tab-import:select-folder'));
  assert.equal(inventory.flows.find((flow) => flow.id === 'onepassword-login-fill')?.default, 'off');
  assert.match(
    inventory.flows.find((flow) => flow.id === 'search-suggestions')?.default ?? '',
    /presented on/
  );
  assert.match(
    inventory.flows.find((flow) => flow.id === 'launch-usage-ping')?.default ?? '',
    /presented on/
  );
  assert.match(
    inventory.flows.find((flow) => flow.id === 'website-analytics')?.default ?? '',
    /restricted cookieless/
  );
});

test('public site ships baseline browser security headers and disclosure metadata', () => {
  const headers = read('site/public/_headers');
  for (const required of [
    "default-src 'self'", "object-src 'none'", "frame-ancestors 'none'",
    "base-uri 'self'", 'Strict-Transport-Security:',
    'X-Content-Type-Options: nosniff', 'Referrer-Policy:',
    'Permissions-Policy:', 'Cross-Origin-Opener-Policy: same-origin',
  ]) assert.match(headers, new RegExp(required.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  const securityTxt = read('site/public/.well-known/security.txt');
  assert.match(securityTxt, /^Contact: mailto:support@blanc\.day$/m);
  assert.match(securityTxt, /^Expires: 20\d\d-/m);
  assert.match(securityTxt, /^Policy: https:\/\/github\.com\/bnfy\/blanc\/security\/policy$/m);
});

test('privacy-facing defaults, hardened Electron fuses, and dependency surface do not regress', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies?.['@1password/sdk'], '0.6.0');
  assert.match(read('compliance/THIRD_PARTY_NOTICES.txt'), /@1password\/sdk 0\.6\.0/);
  assert.match(read('compliance/evidence/onepassword-sdk-0.6.0-LICENSE.txt'), /Copyright \(c\) 2024 1Password/);
  assert.equal(pkg.build?.protocols?.some((entry) => entry.schemes?.includes('file')), false);
  assert.deepEqual(pkg.build.electronFuses, {
    runAsNode: false,
    enableCookieEncryption: true,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    loadBrowserProcessSpecificV8Snapshot: false,
    grantFileProtocolExtraPrivileges: false,
  });
  const stagingSmoke = read('test/desktop/packaged-update-staging-smoke.mjs');
  assert.match(stagingSmoke, /launchPackagedOverCdp/);
  assert.doesNotMatch(stagingSmoke, /\b_electron\b/);
  assert.match(stagingSmoke, /updated root-owned app retained for inspection/);

  const schema = JSON.parse(read('settings-schema/schema.json'));
  assert.equal(schema.defaults.searchSuggestions, true);
  assert.equal(schema.defaults.usagePing, true);
  assert.equal(schema.internalDefaults.includes('onePasswordEnabled'), true);
  assert.equal(schema.internalDefaults.includes('onePasswordAccount'), true);
  assert.match(read('src/main/settings.js'), /onePasswordEnabled:\s*false/);
  assert.match(read('src/main/settings.js'), /onePasswordAccount:\s*''/);
  const currentOnePasswordSetupCopy = [
    read('src/main/credential-fill-controller.js'),
    read('src/renderer/pages/settings.html'),
    read('docs/1password-integration.md'),
  ].join('\n');
  assert.match(currentOnePasswordSetupCopy, /Integrate with 1Password SDKs/);
  assert.doesNotMatch(currentOnePasswordSetupCopy, /Integrate with other apps/);
  const main = read('src/main/main.js');
  assert.doesNotMatch(main, /require\(['"]@1password\/sdk['"]\)/);
  assert.match(main, /const ONE_PASSWORD_AVAILABLE = isOnePasswordAvailable\(\)/);
  assert.match(main, /ONE_PASSWORD_AVAILABLE\s*\?\s*createOnePasswordClient/);
  assert.match(main,
    /if \(ONE_PASSWORD_AVAILABLE\) \{\s*chromeHandle\('chrome:onepassword-fill'/s);
  assert.match(read('src/main/preload.js'),
    /\.\.\.\(ONE_PASSWORD_AVAILABLE \? \{\s*fillLoginFromOnePassword:/s);
  assert.doesNotMatch(read('src/main/preload.js'), /require\(['"]\.\/onepassword-availability['"]\)/);
  assert.match(read('src/main/pages.js'),
    /delete next\.onePasswordEnabled;\s*delete next\.onePasswordAccount;/s);
  assert.match(read('src/renderer/pages/settings.html'),
    /id="onePasswordSettings" hidden/);
  assert.match(main,
    /acceptanceTestMode\s*\|\|\s*app\.requestSingleInstanceLock\(\)/);
  assert.match(read('src/main/onepassword-broker.js'), /require\(['"]@1password\/sdk['"]\)/);
  assert.doesNotMatch(read('build/entitlements.mac.plist'), /disable-library-validation/);
  assert.doesNotMatch(read('build/entitlements.mac.inherit.plist'), /disable-library-validation/);
  const pluginEntitlements = read('build/entitlements.mac.plugin.plist');
  assert.match(pluginEntitlements, /allow-jit/);
  assert.match(pluginEntitlements, /disable-library-validation/);
  const afterSign = read('scripts/after-sign-verify.js');
  assert.match(afterSign, /com\.apple\.security\.cs\.allow-jit/);
  assert.match(afterSign, /['"]asn1parse['"]/);
  assert.match(afterSign, /['"]--der['"]/);
  assert.doesNotMatch(afterSign, /--entitlements['"],\s*['"]-['"]/);
  assert.equal(pkg.build.mac.sign, 'scripts/sign-mac.js');
  assert.match(read('src/main/onepassword-client.js'), /allowLoadingUnsignedLibraries:\s*true/);
  assert.match(read('src/main/onepassword-client.js'), /stdio:\s*'ignore'/);
});

test('public claims describe regional website consent, 1Password boundaries, bundled blocker inputs, private downloads, and double opt-in', () => {
  const privacy = read('site/src/pages/privacy.astro');
  const siteScript = read('site/src/scripts/site.js');
  assert.match(privacy, /<h3>Usage measurement<\/h3>/);
  assert.match(privacy, /<code>mahjong_play<\/code>/);
  assert.match(privacy, /<code>newtab_layout<\/code>/);
  assert.match(privacy, /<code>day1_default<\/code>/);
  assert.match(privacy, /<code>day1_browsed<\/code>/);
  assert.match(privacy, /not sent to the Google Analytics mirror/);
  assert.match(privacy, /never sent from private tabs/i);
  assert.match(privacy, /Search suggestions \(optional\)/);
  assert.match(privacy, /both choices are presented on/i);
  assert.match(privacy, /double opt-in/);
  assert.match(privacy, /private tab remains only in memory/i);
  assert.match(privacy, /hash-pinned EasyList and EasyPrivacy snapshots ship inside/);
  assert.match(privacy, /require opt-in in the EEA, UK and Switzerland and are on by default elsewhere/i);
  assert.match(privacy, /location cannot be determined.*stay off until you turn them on/i);
  assert.match(privacy, /Turn off stops future Google and OpenAI measurement.*reloads the page/is);
  // Every platform since the October 16, 2026 announcement of v1.34.0's support.
  assert.match(privacy, /1Password login fill \(off by default\)/);
  assert.match(privacy, /bounded check in an isolated world/i);
  assert.match(privacy, /reads form structure only—never field values, page text, or content/i);
  assert.match(privacy, /does not contact the 1Password SDK or credential broker/i);
  assert.match(privacy, /Blanc never fills automatically/i);
  assert.match(privacy, /chooser of at most ten items/);
  assert.match(privacy, /one selected Login item/);
  assert.doesNotMatch(privacy, /built-in usernames of at most ten candidates/);
  assert.doesNotMatch(privacy, /Candidate usernames/);
  assert.match(privacy, /does not save, log, sync, or send those credentials to Bananify/);
  const terms = read('site/src/pages/terms.astro');
  assert.match(terms, /not affiliated with, endorsed by, or certified by 1Password/);
  assert.match(terms, /1Password is not a party to these terms/);
  assert.match(privacy, /30-day quarantine/);
  assert.match(siteScript, /if \(loaded \|\| !allowed\(\)\) return/);
  assert.match(siteScript, /analytics_storage: 'granted'/);
});

test('every third-party GitHub Action is pinned to a full commit SHA', () => {
  const workflows = fs.readdirSync(path.join(ROOT, '.github/workflows'))
    .filter((name) => /\.ya?ml$/.test(name));
  for (const name of workflows) {
    for (const line of read(`.github/workflows/${name}`).split('\n')) {
      const match = line.match(/^\s*(?:-\s*)?uses:\s*([^\s#]+)/);
      if (!match || match[1].startsWith('./')) continue;
      assert.match(match[1], /^[^@]+@[a-f0-9]{40}$/, `${name}: ${match[1]}`);
    }
  }
});
