// test/unit/patron-checkout-cta.test.js
// Guards the visible Patron purchase funnel: Settings must expose a same-frame
// Polar checkout CTA (sheet popup policy denies target=_blank) and keep the
// manual license path for reinstalls / additional devices.

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('fs');
const path = require('path');

const POLAR_CHECKOUT =
  'https://buy.polar.sh/polar_cl_auwRq39Q2hIVLJwANEqFWgWuZ8DGjdJmEI4mE0JaNDf';

const html = fs.readFileSync(
  path.join(__dirname, '../../src/renderer/pages/settings.html'),
  'utf8',
);
const page = fs.readFileSync(
  path.join(__dirname, '../../src/renderer/pages/settings.js'),
  'utf8',
);
const siteIndex = fs.readFileSync(
  path.join(__dirname, '../../site/src/pages/index.astro'),
  'utf8',
);

test('Settings Patron CTA is a same-frame link to the production Polar checkout', () => {
  const block = html.match(/<section class="settings-group" id="group-patron">[\s\S]*?<\/section>/)?.[0];
  assert.ok(block, 'no #group-patron section in settings.html');

  const cta = block.match(/<a\b[^>]*\bid="patronCheckout"[^>]*>[\s\S]*?<\/a>/)?.[0];
  assert.ok(cta, 'missing #patronCheckout CTA');
  assert.match(cta, new RegExp(`href="${POLAR_CHECKOUT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
  assert.doesNotMatch(cta, /\btarget\s*=/);
  assert.match(cta, /Become a Patron — \$4\/month or \$30\/year/);

  assert.match(block, /Blanc Patron is how you support Blanc’s development\./);
  assert.match(block, /Every\s+feature,\s+including\s+Blanc\s+Spaces,\s+is\s+free\s+for\s+everyone\./);
  assert.doesNotMatch(block, /unlock|lapse|pauses/i);
  assert.doesNotMatch(block, /Dock colorways|ember, plum, and gold|revert to Sunrise/);

  assert.match(
    block,
    /Already a Patron\? Enter the license key available under Purchases in Polar to activate this device\./,
  );
  assert.match(block, /id="patronKey"/);
  assert.match(block, /id="patronActivate"/);
});

test('the Settings checkout URL matches the live marketing-site Polar link', () => {
  assert.match(siteIndex, /href="\/patron"/);
  const patron = fs.readFileSync(path.join(__dirname, '../../site/src/pages/patron.astro'), 'utf8');
  assert.match(patron, new RegExp(POLAR_CHECKOUT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('Patron activation stays available on every platform; the icon picker remains macOS-gated', () => {
  assert.match(page, /supports\('supporter'\)/);
  assert.doesNotMatch(
    page,
    /supports\('supporter'\)\s*&&\s*supportsNativeAppIcon/,
  );
  assert.match(page, /const supportsNativeAppIcon = appIconPlatform\.startsWith\('Mac'\);/);
  assert.match(page, /getElementById\('patronCheckoutRow'\)/);
  assert.match(page, /patronCheckoutRow\.hidden = true/);
});
