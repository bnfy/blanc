'use strict';

// Which app this build is: Blanc, or Blanc Player, the same source built under
// its own identity for protected-video sites (spec
// docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md).
// build/player.config.cjs bakes `blancFlavor: 'player'` and the product name
// into the packaged package.json, the file read here, so plain `node --test`
// can load this module too. Only an official Blanc package is Blanc; anything
// else fails closed as Player, which switches services and registrations off.
const pkg = require('../../package.json');

const OFFICIAL_APP_NAME = 'Blanc';

function flavorOf(packageJson) {
  const official = packageJson?.productName === OFFICIAL_APP_NAME
    && (packageJson.blancFlavor === undefined || packageJson.blancFlavor === 'blanc');
  return official ? 'blanc' : 'player';
}

const FLAVOR = flavorOf(pkg);

function isPlayer(flavor = FLAVOR) {
  return flavor !== 'blanc';
}

// The one-time Bowser -> Blanc data copy belongs to Blanc alone: Player's
// data folder starts empty and never takes another app's data.
function shouldMigrateBowserData({ isPackaged, flavor = FLAVOR }) {
  return Boolean(isPackaged) && !isPlayer(flavor);
}

module.exports = { OFFICIAL_APP_NAME, FLAVOR, flavorOf, isPlayer, shouldMigrateBowserData };
