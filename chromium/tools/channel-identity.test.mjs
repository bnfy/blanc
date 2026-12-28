// F0.3: each channel has its own identity, and the release channel never
// shares a data folder or Keychain item with shipping Electron Blanc, whose
// userData is ~/Library/Application Support/Blanc and whose safeStorage item
// is "Blanc Safe Storage".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const branding = text => Object.fromEntries(text.split('\n').filter(l => l.includes('=')).map(l => l.split(/=(.*)/s).slice(0, 2)));
const productDir = channel => {
  const config = read('blanc/config.gni');
  const m = /if \(blanc_channel == "release"\) \{\s*blanc_product_dir_name = "([^"]+)"\s*\} else \{\s*blanc_product_dir_name = "([^"]+)"/.exec(config);
  assert(m, 'config.gni names both channel data folders');
  return channel === 'release' ? m[1] : m[2];
};
const keychain = channel => {
  const patch = read('patches/0005-channel-identity.patch');
  const m = channel === 'release'
    ? /\+#elif BUILDFLAG\(BLANC_RELEASE_CHANNEL\)[\s\S]*?\+const char kDefaultServiceName\[\] = "([^"]+)"/.exec(patch)
    : /\n[+ ]#else\n[+ ]const char kDefaultServiceName\[\] = "([^"]+)"/.exec(patch);
  assert(m, 'patch 0005 names the ' + channel + ' Keychain service');
  return m[1];
};

test('release is Blanc with the shipping bundle ID', () => {
  const release = branding(read('blanc/branding/release/BRANDING'));
  assert.equal(release.PRODUCT_FULLNAME, 'Blanc');
  assert.equal(release.MAC_BUNDLE_ID, 'me.bnfy.bowser');
});

test('no channel shares a data folder or Keychain item with Electron or the other channel', () => {
  const electron = {dir: 'Blanc', keychain: 'Blanc Safe Storage'};
  const release = {dir: productDir('release'), keychain: keychain('release')};
  const preview = {dir: productDir('preview'), keychain: keychain('preview')};
  for (const channel of [release, preview]) {
    assert.notEqual(channel.dir, electron.dir);
    assert.notEqual(channel.keychain, electron.keychain);
    assert.doesNotMatch(channel.dir, /\//, 'a sibling folder, never nested');
  }
  assert.notEqual(release.dir, preview.dir);
  assert.notEqual(release.keychain, preview.keychain);
  assert.notEqual(preview.dir, 'Chromium', 'preview no longer falls back to Chromium\'s folder');
});

test('the app plist reads its data folder from the channel', () => {
  assert.match(read('patches/0005-channel-identity.patch'), /\+\t<key>CrProductDirName<\/key>\n\+\t<string>\$\{BLANC_PRODUCT_DIR_NAME\}<\/string>/);
  assert.match(read('patches/0005-channel-identity.patch'), /\+      "BLANC_PRODUCT_DIR_NAME=\$blanc_product_dir_name",/);
});

// Electron keeps the item under its app name plus " Key". The import asked for
// "Blanc" until 2026-12-21, found nothing, and left every sign-in and Sync's
// key behind; its other tests use a stand-in password, so none saw it.
test('the import asks for the Keychain item under the account Electron gives it', () => {
  const source = fs.readFileSync(new URL('../blanc/browser/ui/app_menus_mac.mm', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('ReadElectronSafeStoragePassword() {'), source.indexOf('bool ElectronBlancRunning()'));
  assert.match(body, /for \(NSString\* account in @\[ @"Blanc Key", @"Blanc" \]\)/);
  assert.match(body, /kSecAttrAccount : account/);
});

// The packaged app's Dock images take a path the prototype doesn't, so the
// native check can't see it. At the files' own 25 dpi AppKit kept 266 MB.
test('every image handed to the Dock is given its real size first', () => {
  const source = read('blanc/browser/ui/app_menus_mac.mm');
  assert.match(source, /NSImage\* SizedForDock\(NSImage\* image\) \{\n  image\.size = NSMakeSize\(512, 512\);/);
  const body = name => { const at = source.indexOf(`${name}(`); return source.slice(at, source.indexOf('\n}\n', at)); };
  assert.match(body('void SetDockIcon'), /SizedForDock\(image\);\n  \}\n  NSApp\.applicationIconImage = image;/);
  assert.match(body('bool SetDockIconFromBundle'), /NSApp\.applicationIconImage = SizedForDock\(image\);/);
  assert.equal(source.match(/applicationIconImage = (?!nil)/g).length, 2);
});

// ictool renders Display P3. Read as sRGB, the approved orange turned dull.
test('the Dock draws Sunrise 2 in its approved orange', async () => {
  const at = {left: 512, top: 430, width: 1, height: 1};
  for (const [file, orange] of [['Ink-light', [240, 74, 10]], ['Ink-dark', [255, 110, 48]]]) {
    const pixel = await sharp(path.join(root, `blanc/branding/beta/dock/${file}.png`)).extract(at).raw().toBuffer();
    orange.forEach((c, i) => assert.ok(Math.abs(pixel[i] - c) <= 4, `${file}: ${[...pixel]}`));
  }
});

test('Sunrise 2 preserves the ink preference and retires three original Sunrise colors', () => {
  const ui = read('blanc/browser/ui/blanc_prototype_ui.cc');
  assert.match(read('patches/0029-blanc-patron-icons.patch'), /RegisterStringPref\("blanc\.app_icon", "ink"\)/);
  assert.doesNotMatch(ui, /SetDefaultPrefValue\(kAppIconPref/, 'no channel replaces the registered default');
  // Blanc Beta and Blanc 2.0 share one catalog, whose bundle icon is Sunrise 2.
  const patch = read('patches/0082-blanc-beta-app-icon.patch');
  assert.doesNotMatch(patch, /branding\/beta\/(Assets|app)/);
  const catalog = JSON.parse(read('blanc/branding/release/icon-manifest.json'));
  assert.equal(catalog.stacks.ink, 'BlancDK');
  assert.equal(catalog.stacks['blanc-2'], 'Blanc2');
  assert.equal(catalog.stacks['blanc-2-cream'], 'Blanc2Cream');
  assert.match(read('patches/0029-blanc-patron-icons.patch'), /value: 'blanc-2', name: 'Blanc 2'/);
  assert.match(read('patches/0029-blanc-patron-icons.patch'), /value: 'blanc-2-cream', name: 'Blanc 2 White'/);
  assert.ok(ui.includes('icon != "blanc-2-cream"'));
  assert.ok(ui.includes('icon == "blanc-2-cream") file = dark ? "pages/icon-blanc-2.png" : "pages/icon-blanc-2-cream.png"'));
  assert.ok(ui.includes('icon != "blanc-2"'));
  assert.ok(ui.includes('icon == "blanc-2") file = "pages/icon-blanc-2.png"'));
  assert.equal(catalog.stacks.sunrise, 'Icon');
  // Every colorway the Dock can be handed has its Light and Dark image, built in.
  const {dock: renders} = JSON.parse(read('blanc/branding/beta/icon-manifest.json'));
  // White is a Light appearance. In Dark both marks use the dark tile.
  assert.notEqual(renders['Blanc2Cream-light.png'], renders['Blanc2-light.png']);
  assert.notEqual(renders['Blanc2Cream-light.png'], renders['Blanc2Cream-dark.png']);
  assert.equal(renders['Blanc2Cream-dark.png'], renders['Blanc2-dark.png']);
  const images = Object.keys(renders).sort();
  const dock = ui.slice(ui.indexOf('const char* stack = icon == "ink"'), ui.indexOf('SetDockIconFromBundle(std::string(stack)'));
  const stacks = [...dock.matchAll(/\? "(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(stacks, ['Ink', 'Blanc2', 'Blanc2Cream', 'Icon', 'SunriseDark']);
  assert.ok(ui.includes('icon == "ink") file = dark ? "pages/icon-ink.png" : "pages/icon-ink-light.png"'));
  assert.notEqual(renders['Ink-light.png'], renders['Ink-dark.png']);
  assert.deepEqual(fs.readdirSync(path.join(root, 'blanc/branding/beta/dock')).filter(f => f.endsWith('.png')).sort(), images);
  assert.deepEqual(stacks.flatMap(name => [`${name}-dark.png`, `${name}-light.png`]).sort(), images);
  assert.deepEqual([...read('blanc/BUILD.gn').match(/foreach\(name, \[ (.*?) \]\)/)[1].matchAll(/"(\w+)"/g)].map(m => m[1]).sort(), stacks.sort());
});
