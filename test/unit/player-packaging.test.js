'use strict';

// Blanc Player's electron-builder configuration (spec
// docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md): its own
// identity on every platform, never a browser, Apple Silicon only, publishing
// to bnfy/blanc-player. Blanc's own configuration must not move.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const config = require('../../build/player.config.cjs');
const blanc = require('../../package.json').build;
const { appIdFor } = require('../../src/main/app-identity');

test('Player is its own app, built as the player flavor', () => {
  assert.equal(config.appId, 'me.bnfy.blanc.player');
  assert.equal(config.appId, appIdFor('player'));
  assert.equal(config.productName, 'Blanc Player');
  assert.deepEqual(config.extraMetadata, { name: 'blanc-player', productName: 'Blanc Player', version: config.extraMetadata.version, blancFlavor: 'player' });
});

test('Player has its own version, which the build bakes in and the Mac build number follows', () => {
  const { version } = config.extraMetadata;
  assert.match(version, /^\d+\.\d+\.\d+$/);
  const [major, minor, patch] = version.split('.').map(Number);
  assert.ok(minor < 100 && patch < 100);
  assert.equal(config.mac.bundleVersion, String(major * 10000 + minor * 100 + patch));
  assert.ok(fs.existsSync(path.join(__dirname, `../../docs/press/release-notes/player-v${version}.md`)), 'its release notes are checked in');
});

test('Player shares no install folder, updater cache or desktop ID with Blanc', () => {
  // electron-builder names a per-user one-click Windows install folder, the
  // updater's download cache and the Linux desktop file from the npm name,
  // not the product name (targetUtil.getWindowsInstallationDirName,
  // AppInfo.updaterCacheDirName): with Blanc's "blanc" both apps would install
  // to %LOCALAPPDATA%\\Programs\\blanc and Player's uninstaller would remove Blanc.
  const { getWindowsInstallationDirName } = require('app-builder-lib/out/targets/targetUtil');
  const blancName = require('../../package.json').name;
  const name = config.extraMetadata.name;
  assert.notEqual(name, blancName);
  const oneClickPerUser = config.nsis.oneClick !== false && config.nsis.perMachine !== true;
  assert.ok(oneClickPerUser, 'Player installs like Blanc: one click, per user');
  assert.equal(getWindowsInstallationDirName({ productFilename: 'Blanc Player', sanitizedName: name }, !oneClickPerUser), 'blanc-player');
  assert.equal(getWindowsInstallationDirName({ productFilename: 'Blanc', sanitizedName: blancName }, false), 'blanc');
  assert.equal(`${name}-updater`, 'blanc-player-updater');
});

test('Player updates from its own release repository', () => {
  assert.deepEqual(config.publish, { provider: 'github', owner: 'bnfy', repo: 'blanc-player', releaseType: 'release' });
});

test('Player registers for no scheme or file type', () => {
  assert.deepEqual(config.protocols, []);
  assert.equal(config.fileAssociations, undefined);
  assert.equal(config.mac.extendInfo.CFBundleDocumentTypes, undefined);
  assert.equal(config.mac.extendInfo.CFBundleURLTypes, undefined);
});

test('Player on the Mac: its name, Apple Silicon only, Blanc\'s signer, no profile', () => {
  assert.equal(config.mac.extendInfo.CFBundleDisplayName, 'Blanc Player');
  const usage = Object.entries(config.mac.extendInfo).filter(([key]) => key.endsWith('UsageDescription'));
  assert.ok(usage.length >= 4);
  for (const [key, value] of usage) assert.match(value, /Blanc Player/, key);
  assert.equal(config.mac.provisioningProfile, undefined);
  assert.equal(config.mac.identity, blanc.mac.identity);
  assert.deepEqual(config.mac.target, [{ target: 'dmg', arch: ['arm64'] }, { target: 'zip', arch: ['arm64'] }]);
  assert.equal(config.mac.entitlements, 'build/entitlements.player.mac.plist');
  assert.equal(config.mac.entitlementsInherit, blanc.mac.entitlementsInherit);
});

test('Player\'s entitlements are Blanc\'s without the profile-bound keys', () => {
  // Comments may explain what was removed; only the plist's keys and values count.
  const player = read('build/entitlements.player.mac.plist');
  const values = [...player.matchAll(/<(key|string)>([^<]*)<\/\1>/g)].map((m) => m[2]);
  for (const key of ['keychain-access-groups', 'com.apple.application-identifier', 'com.apple.developer.team-identifier']) {
    assert.ok(!values.includes(key), key);
  }
  assert.ok(!values.some((value) => value.includes('me.bnfy.bowser')), 'no value names Blanc\'s app ID');
  const keys = (text) => [...text.matchAll(/<key>([^<]+)<\/key>/g)].map((m) => m[1]);
  const removed = new Set(['keychain-access-groups', 'com.apple.application-identifier', 'com.apple.developer.team-identifier']);
  assert.deepEqual(keys(player), keys(read('build/entitlements.mac.plist')).filter((k) => !removed.has(k)));
});

test('Player\'s Windows installer writes no browser registration', () => {
  assert.equal(config.nsis.include, 'build/player-installer.nsh');
  const nsh = read('build/player-installer.nsh');
  assert.match(nsh, /!macro customInstall/);
  assert.match(nsh, /!macro customUnInstall/);
  for (const forbidden of ['WriteRegStr', 'WriteRegDWORD', 'RegisteredApplications', 'StartMenuInternet', 'BlancURL', 'BlancHTML']) {
    assert.doesNotMatch(nsh, new RegExp(forbidden), forbidden);
  }
});

test('Player on Linux: its own desktop entry, never a browser', () => {
  assert.equal(config.linux.executableName, 'blanc-player');
  // electron-builder writes Categories from linux.category alone, over any
  // Categories in the desktop entry (LinuxTargetHelper), so the category is
  // where Player's role lives.
  assert.equal(config.linux.category, 'AudioVideo;Network');
  assert.equal(config.linux.desktop.entry.Categories, undefined);
  assert.equal(config.linux.desktop.entry.StartupWMClass, 'blanc-player');
  assert.equal(config.linux.desktop.entry.MimeType, undefined);
});

test('Player\'s artifacts are named for Player', () => {
  assert.equal(config.dmg.artifactName, 'Blanc-Player-${version}-${arch}.${ext}');
  assert.equal(config.mac.artifactName, 'Blanc-Player-${version}-${arch}-mac.${ext}');
  assert.equal(config.nsis.artifactName, 'Blanc-Player-Setup-${version}.${ext}');
  assert.equal(config.deb.artifactName, 'blanc-player_${version}_amd64.${ext}');
  assert.equal(config.rpm.artifactName, 'blanc-player-${version}.x86_64.${ext}');
});

test('Player keeps Blanc\'s runtime, fuses and hooks', () => {
  for (const key of ['electronFuses', 'files', 'directories', 'afterPack', 'beforePack', 'afterSign', 'toolsets']) {
    assert.deepEqual(config[key], blanc[key], key);
  }
});

test('Blanc\'s own build configuration is unchanged', () => {
  assert.deepEqual(blanc, JSON.parse(read('test/unit/fixtures/blanc-build-config.json')));
});

test('Player is built through the ECS production builder, after its signing preflight', () => {
  const { scripts } = require('../../package.json');
  assert.equal(scripts['dist:player'], 'node scripts/preflight-mac-signing.mjs --flavor player && node scripts/build-ecs-production.cjs --flavor player');
  assert.equal(scripts['dist:player:dir'], 'node scripts/preflight-mac-signing.mjs --flavor player && node scripts/build-ecs-production.cjs --flavor player --dir');
});

test('Player builds only x64 deb and rpm packages with the launcher and repository key', () => {
  assert.deepEqual(config.linux.target, ['deb', 'rpm'].map(target => ({ target, arch: ['x64'] })));
  assert.deepEqual(config.linux.extraFiles, [{ from: 'build/player-linux/blanc-repository.asc', to: 'blanc-repository.asc' }]);
  for (const target of ['deb', 'rpm']) {
    const options = config[target];
    assert.equal(options.packageName, 'blanc-player');
    assert.equal(options.afterInstall, 'build/player-linux/after-install.tpl');
    assert.equal(options.afterRemove, 'build/player-linux/after-remove.tpl');
    assert.ok(options.fpm.includes('build/player-linux/blanc-player.metainfo.xml=/usr/share/metainfo/blanc-player.metainfo.xml'));
    assert.ok(options.fpm.includes('build/player-linux/blanc-player-repository=/etc/cron.daily/blanc-player'));
  }
  assert.equal(config.linux.desktop.entry.Exec, '"/opt/Blanc Player/blanc-ecs-launcher" %U');
});

test('the installed builder writes the launcher command for both targets', async (t) => {
  const { LinuxTargetHelper } = require('app-builder-lib/out/targets/LinuxTargetHelper');
  const { verifyPlayerPackageEntry } = require('../../scripts/verify-linux-desktop-entry');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'player-desktop-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const helper = new LinuxTargetHelper({
    config, platformSpecificBuildOptions: config.linux, executableName: config.linux.executableName,
    appInfo: { productName: 'Blanc Player', sanitizedProductName: 'Blanc Player' },
    info: { metadata: { desktopName: 'blanc-player.desktop' } }, fileAssociations: [],
    getTempFile: () => path.join(dir, 'entry.desktop'),
  });
  const targets = ['deb', 'rpm'].map(name => ({ name, helper, options: structuredClone({ ...config.linux, ...config[name] }) }));
  await config.afterExtract({ targets, electronPlatformName: 'linux', appOutDir: dir });
  for (const target of targets) {
    const entry = fs.readFileSync(await target.helper.writeDesktopEntry(target.options), 'utf8');
    verifyPlayerPackageEntry(entry);
    for (const bad of [entry.replace('blanc-ecs-launcher', 'blanc-player'), entry.replace('StartupWMClass=', 'Other='),
      entry.replace('AudioVideo', 'WebBrowser'), entry + 'MimeType=x-scheme-handler/http;\n']) {
      assert.throws(() => verifyPlayerPackageEntry(bad));
    }
    assert.ok(target.options.fpm.includes(`${dir}/blanc-cdm-preload.so=/usr/lib/blanc-player/blanc-cdm-preload.so`));
  }
});
