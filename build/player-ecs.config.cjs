'use strict';

// Blanc Player's ECS build configuration, as a file. electron-builder reads a
// configuration file alone, but deep-merges a configuration object onto
// package.json's build (concatenating arrays, keeping keys the object
// deletes), which would hand Player Blanc's protocols and provisioning profile.
// scripts/build-ecs-production.cjs --flavor player passes this path; it sets
// BLANC_ECS_RELEASE for release builds before electron-builder loads it.
const { configuration } = require('../scripts/build-ecs-production.cjs');

module.exports = configuration({ release: process.env.BLANC_ECS_RELEASE === '1', flavor: 'player' });
