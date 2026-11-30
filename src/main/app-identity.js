// Stable application identity shared by runtime integrations. Keep package.json
// build.appId aligned; unit coverage fails if packaging and runtime ever drift.
// The historical Bowser id is intentional so updates and OS identity survive
// the Blanc rename.
const { FLAVOR } = require('./flavor');

// Blanc Player is this source built under its own identity (spec
// docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md);
// build/player.config.cjs carries the same id.
const APP_IDS = Object.freeze({ blanc: 'me.bnfy.bowser', player: 'me.bnfy.blanc.player' });

function appIdFor(flavor) {
  return flavor === 'blanc' ? APP_IDS.blanc : APP_IDS.player;
}

const APP_ID = appIdFor(FLAVOR);

module.exports = { APP_ID, APP_IDS, appIdFor };
