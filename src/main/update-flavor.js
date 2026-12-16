'use strict';

// Blanc and Blanc Player (spec 2026-11-29) are signed by the same publisher,
// so a signature can't tell one app's update from the other's; the artifact
// names can (build/player.config.cjs names Player's Blanc-Player-*). Each app
// refuses the other's update before downloading it, so a mixed-up feed can
// never replace Player with Blanc or Blanc with Player.
const { FLAVOR } = require('./flavor');

const PLAYER_ARTIFACT = /^Blanc-Player-/;

const fileName = (url) => String(url ?? '').split(/[\\/]/).pop();

function updateBelongsTo(info, flavor = FLAVOR) {
  const names = [...(Array.isArray(info?.files) ? info.files.map((file) => file?.url) : []), info?.path]
    .filter((url) => url != null).map(fileName);
  if (flavor === 'player') return names.length > 0 && names.every((name) => PLAYER_ARTIFACT.test(name));
  // Blanc keeps every update it always took; it only refuses Player's.
  return !names.some((name) => PLAYER_ARTIFACT.test(name));
}

module.exports = { updateBelongsTo };
