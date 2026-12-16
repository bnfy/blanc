'use strict';
// Blanc Player (spec 2026-11-29): no provisioning profile and no passkey
// entitlement, its signer checked against the pinned identity instead, and its
// helpers named after it. Blanc's requirements are unchanged.
const test = require('node:test');
const assert = require('node:assert/strict');
const { macSignatureRequirements } = require('../../scripts/after-sign-verify.js');
const pkg = require('../../package.json');

const context = (id, productFilename) => ({ packager: { appInfo: { id, productFilename } } });

test('Blanc keeps its profile and passkey requirements', () => {
  assert.deepEqual(macSignatureRequirements(context('me.bnfy.bowser', 'Blanc'), pkg), {
    profile: pkg.build.mac.provisioningProfile, webauthnGroup: true, pinnedSigner: null, helperPrefix: 'Blanc Helper',
  });
});

test('Player has no profile and no passkey group, and is checked against the pinned signer', () => {
  assert.deepEqual(macSignatureRequirements(context('me.bnfy.blanc.player', 'Blanc Player'), pkg), {
    profile: null, webauthnGroup: false, pinnedSigner: pkg.build.mac.identity, helperPrefix: 'Blanc Player Helper',
  });
});
