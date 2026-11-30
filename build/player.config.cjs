'use strict';

// Blanc Player: this source built under its own identity, for protected-video
// sites beside Blanc 2.0 (spec
// docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md). It starts
// from package.json's `build`, so Player keeps Blanc's runtime, fuses, files
// and hooks, and overrides only what makes it a different app. The hooks tell
// the two apart by appId (me.bnfy.blanc.player).
//   npm run dist:player       signed dmg/zip (Mac), installer (Windows), AppImage (Linux)
//   npm run dist:player:dir   unpacked, for checks
const base = require('../package.json').build;

const clone = (value) => JSON.parse(JSON.stringify(value));
const build = clone(base);

const NAME = 'Blanc Player';

build.appId = 'me.bnfy.blanc.player';
build.productName = NAME;
// Baked into the packaged package.json: src/main/flavor.js reads it, and the
// product name sets the data folder (Blanc Player, never Blanc's). The npm
// name must differ too: electron-builder names the per-user Windows install
// folder, the updater's download cache and the Linux desktop file after it,
// so with Blanc's "blanc" Player would install into Blanc's folder.
build.extraMetadata = { name: 'blanc-player', productName: NAME, blancFlavor: 'player' };
build.publish = { provider: 'github', owner: 'bnfy', repo: 'blanc-player', releaseType: 'release' };
// Never a browser: no http/https/blanc-import handler, no file types.
build.protocols = [];
delete build.fileAssociations;

delete build.mac.provisioningProfile;
build.mac.icon = 'build/player-icons/icon.png';
build.mac.entitlements = 'build/entitlements.player.mac.plist';
// Apple Silicon only: Intel Macs keep Electron Blanc, which plays protected video.
build.mac.target = [{ target: 'dmg', arch: ['arm64'] }, { target: 'zip', arch: ['arm64'] }];
build.mac.artifactName = 'Blanc-Player-${version}-${arch}-mac.${ext}';
build.mac.extendInfo = {
  CFBundleDisplayName: NAME,
  NSMicrophoneUsageDescription: 'Blanc Player allows websites you approve to use your microphone.',
  NSCameraUsageDescription: 'Blanc Player allows websites you approve to use your camera.',
  NSAudioCaptureUsageDescription: 'Blanc Player lets you share this Mac’s screen and system audio with a website after you choose a source.',
  NSDownloadsFolderUsageDescription: 'Blanc Player saves the files you download to your Downloads folder.',
};
build.dmg = { ...(build.dmg ?? {}), artifactName: 'Blanc-Player-${version}-${arch}.${ext}' };

build.win.icon = 'build/player-icons/icon.ico';
// Overrides electron-builder's default build/installer.nsh, Blanc's browser
// registration; Player's include writes nothing.
build.nsis = { ...build.nsis, artifactName: 'Blanc-Player-Setup-${version}.${ext}', include: 'build/player-installer.nsh' };

build.linux.icon = 'build/player-icons/icon.png';
build.linux.executableName = 'blanc-player';
build.linux.artifactName = 'Blanc-Player-${version}.${ext}';
// electron-builder writes Categories from linux.category, over the entry's own.
build.linux.category = 'AudioVideo;Network';
build.linux.desktop = { entry: { Name: NAME, StartupWMClass: 'blanc-player' } };

module.exports = build;
