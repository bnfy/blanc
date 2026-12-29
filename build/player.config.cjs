'use strict';

// Blanc Player: this source built under its own identity, for protected-video
// sites beside Blanc 2.0 (spec
// docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md). It starts
// from package.json's `build`, so Player keeps Blanc's runtime, fuses, files
// and hooks, and overrides only what makes it a different app. The hooks tell
// the two apart by appId (me.bnfy.blanc.player).
//   npm run dist:player       signed dmg/zip (Mac), installer (Windows), deb/rpm (Linux)
//   npm run dist:player:dir   unpacked, for checks
const base = require('../package.json').build;

const clone = (value) => JSON.parse(JSON.stringify(value));
const build = clone(base);

const NAME = 'Blanc Player';
// Player's own version, not Blanc's: Player is released on its own from main
// (owner, December 22, 2026). scripts/release-player.sh, the native workflow
// and the packaged app all read it from here; bump it for every Player release.
const VERSION = '1.0.2';

build.appId = 'me.bnfy.blanc.player';
build.productName = NAME;
// Baked into the packaged package.json: src/main/flavor.js reads it, and the
// product name sets the data folder (Blanc Player, never Blanc's). The npm
// name must differ too: electron-builder names the per-user Windows install
// folder, the updater's download cache and the Linux desktop file after it,
// so with Blanc's "blanc" Player would install into Blanc's folder.
build.extraMetadata = { name: 'blanc-player', productName: NAME, version: VERSION, blancFlavor: 'player' };
build.publish = { provider: 'github', owner: 'bnfy', repo: 'blanc-player', releaseType: 'release' };
// Never a browser: no http/https/blanc-import handler, no file types.
build.protocols = [];
delete build.fileAssociations;

delete build.mac.provisioningProfile;
const [major, minor, patch] = VERSION.split('.').map(Number);
build.mac.bundleVersion = String(major * 10000 + minor * 100 + patch);
// Use Blanc 2's Sunrise 2, independently of the legacy Electron browser.
// Icon Composer supplies the native Light, Dark, Clear and Tinted appearances.
build.mac.icon = 'build/player-icon/Icon.icon';
build.win.icon = 'chromium/blanc/branding/win/blanc.ico';
build.linux.icon = 'chromium/blanc/branding/linux/product_logo_256.png';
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

// Overrides electron-builder's default build/installer.nsh, Blanc's browser
// registration; Player's include writes nothing.
build.nsis = { ...build.nsis, artifactName: 'Blanc-Player-Setup-${version}.${ext}', include: 'build/player-installer.nsh' };

build.linux.executableName = 'blanc-player';
build.linux.target = [{ target: 'deb', arch: ['x64'] }, { target: 'rpm', arch: ['x64'] }];
build.linux.extraFiles = [{ from: 'build/player-linux/blanc-repository.asc', to: 'blanc-repository.asc' }];
build.linux.maintainer = 'Bananify Creative <support@blanc.day>';
build.linux.description = 'Play protected video with Blanc Player';
// electron-builder writes Categories from linux.category, over the entry's own.
build.linux.category = 'AudioVideo;Network';
build.linux.desktop = { entry: {
  Name: NAME, StartupWMClass: 'blanc-player', Exec: '"/opt/Blanc Player/blanc-ecs-launcher" %U',
} };

const linuxPackage = {
  packageName: 'blanc-player',
  afterInstall: 'build/player-linux/after-install.tpl',
  afterRemove: 'build/player-linux/after-remove.tpl',
  fpm: [
    'build/player-linux/blanc-player-repository=/etc/cron.daily/blanc-player',
    'build/player-linux/blanc-player.metainfo.xml=/usr/share/metainfo/blanc-player.metainfo.xml',
  ],
};
build.deb = {
  ...linuxPackage, artifactName: 'blanc-player_${version}_amd64.${ext}',
  fpm: ['--depends', 'gpg', '--depends', 'ca-certificates', '--depends', 'cron', ...linuxPackage.fpm],
};
build.rpm = {
  ...linuxPackage, artifactName: 'blanc-player-${version}.x86_64.${ext}',
  fpm: ['--depends', 'cronie', '--depends', 'cronie-anacron', ...linuxPackage.fpm],
};

// FpmTarget shares a desktop writer between packages. It rejects Exec in
// entry but accepts the command as its second argument. Keep the executable
// name unchanged for the core, icon, desktop ID and AppArmor profile.
build.afterExtract = async ({ electronPlatformName, targets, appOutDir }) => {
  if (electronPlatformName !== 'linux') return;
  const helpers = new Set();
  for (const target of targets) {
    if (!['deb', 'rpm'].includes(target.name)) continue;
    helpers.add(target.helper);
    // The loader splits LD_PRELOAD on spaces, including the one in Blanc Player.
    target.options.fpm.push(`${appOutDir}/blanc-cdm-preload.so=/usr/lib/blanc-player/blanc-cdm-preload.so`);
  }
  for (const helper of helpers) {
    const write = helper.writeDesktopEntry.bind(helper);
    helper.writeDesktopEntry = ({ desktop, ...options }) => {
      const { Exec, ...entry } = desktop.entry;
      return write({ ...options, desktop: { ...desktop, entry } }, Exec);
    };
  }
};

module.exports = build;
