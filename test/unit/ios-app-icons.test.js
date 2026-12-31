const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { IOS_APP_ICONS, IOS_APP_ICON_DIR, packageDigest } = require('../../scripts/ios-app-icons');

const ROOT = path.resolve(__dirname, '..', '..');
const SHARED_PLATFORMS = { circles: ['watchOS'], squares: 'shared' };

const packageDir = (icon) => path.join(ROOT, IOS_APP_ICON_DIR, `${icon.nativeName}.icon`);
const iconDocument = (icon) => JSON.parse(fs.readFileSync(path.join(packageDir(icon), 'icon.json'), 'utf8'));
const byName = (name) => IOS_APP_ICONS.find((icon) => icon.nativeName === name);


test('Sunrise 2 is the primary iOS icon with one alternate, Sunrise', () => {
  assert.deepEqual(IOS_APP_ICONS.map((icon) => icon.id), [
    'blanc-2', 'sunrise',
  ]);
  assert.deepEqual(IOS_APP_ICONS.map((icon) => icon.nativeName), [
    'AppIcon', 'Sunrise',
  ]);
  assert.equal(byName('AppIcon').label, 'Sunrise 2');
  assert.equal(byName('Sunrise').label, 'Sunrise');
  const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'settings-schema/schema.json'), 'utf8'));
  const labels = new Map(schema.appIcons.map((icon) => [icon.id, icon.label]));
  for (const icon of IOS_APP_ICONS.slice(1)) {
    assert.equal(icon.label, labels.get(icon.id), icon.id);
  }
  assert.equal(labels.has('blanc-2'), false, 'Sunrise 2 stays out of the shared schema');
});

test('every package exists and names only images it contains', () => {
  for (const icon of IOS_APP_ICONS) {
    const doc = iconDocument(icon);
    assert.deepEqual(doc['supported-platforms'], SHARED_PLATFORMS, icon.nativeName);
    assert.ok(doc.groups.length >= 1 && doc.groups.length <= 4, `${icon.nativeName} has 1–4 groups`);
    const named = doc.groups.flatMap((group) => group.layers.flatMap((layer) =>
      layer['image-name-specializations']?.map(({ value }) => value) ?? [layer['image-name']])).sort();
    const present = fs.readdirSync(path.join(packageDir(icon), 'Assets')).filter((name) => !name.startsWith('.')).sort();
    assert.deepEqual(present, [...new Set(named)].sort(), `${icon.nativeName} assets`);
  }
});

const PREVIEWS = path.join(ROOT, 'ios/Blanc/Blanc/Assets.xcassets');
const PREVIEW_LOCK = path.join(ROOT, 'ios/Blanc/app-icon-previews.lock.json');
const previewSet = (icon) => path.join(PREVIEWS, `AppIconPreview-${icon.nativeName}.imageset`);
const sha256 = (file) => require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('the iOS app bundles only catalog icons and their previews', () => {
  const names = IOS_APP_ICONS.map((icon) => icon.nativeName);
  const packages = fs.readdirSync(path.join(ROOT, IOS_APP_ICON_DIR)).filter((name) => name.endsWith('.icon'));
  const previews = fs.readdirSync(PREVIEWS).filter((name) => name.startsWith('AppIconPreview-'));
  assert.deepEqual(packages.sort(), names.map((name) => name + '.icon').sort());
  assert.deepEqual(previews.sort(), names.map((name) => 'AppIconPreview-' + name + '.imageset').sort());
});

test('every preview imageset has a dark-appearance image', async () => {
  const sharp = require('sharp');
  for (const icon of IOS_APP_ICONS) {
    const { images } = JSON.parse(fs.readFileSync(path.join(previewSet(icon), 'Contents.json'), 'utf8'));
    const light = images.filter((image) => !image.appearances);
    const dark = images.filter((image) => JSON.stringify(image.appearances) === JSON.stringify([{ appearance: 'luminosity', value: 'dark' }]));
    assert.equal(light.length, 1, `${icon.nativeName} light`);
    assert.equal(dark.length, 1, `${icon.nativeName} dark`);
    for (const image of [...light, ...dark]) {
      assert.equal(image.idiom, 'universal');
      assert.equal(image.scale, '3x');
      const { width, height } = await sharp(path.join(previewSet(icon), image.filename)).metadata();
      assert.deepEqual([width, height], [180, 180], image.filename);
    }
  }
});

test('the previews lock matches every package', () => {
  const lock = JSON.parse(fs.readFileSync(PREVIEW_LOCK, 'utf8'));
  assert.deepEqual(Object.keys(lock.icons), IOS_APP_ICONS.map((icon) => icon.nativeName));
  for (const icon of IOS_APP_ICONS) {
    const entry = lock.icons[icon.nativeName];
    assert.equal(entry.package, packageDigest(packageDir(icon)),
      `${icon.nativeName} changed since its previews were rendered: run npm run ios:icon-previews on a Mac`);
    assert.equal(entry.light, sha256(path.join(previewSet(icon), `${icon.nativeName}.png`)), `${icon.nativeName} light preview`);
    assert.equal(entry.dark, sha256(path.join(previewSet(icon), `${icon.nativeName}-dark.png`)), `${icon.nativeName} dark preview`);
  }
});

test('reused packages match their Mac layers byte for byte', () => {
  const same = (packaged, source) => assert.deepEqual(
    fs.readFileSync(packaged), fs.readFileSync(path.join(ROOT, source)), path.relative(ROOT, packaged));
  same(path.join(packageDir(byName('Sunrise')), 'Assets/sunrise-mark.png'), 'build/app-icons/Icon.icon/Assets/sunrise-mark.png');
});

test('the Swift catalog and Xcode settings match the brand catalog', () => {
  const swift = fs.readFileSync(path.join(ROOT, 'ios/Blanc/Blanc/AppIconChoice.swift'), 'utf8');
  const rawValues = [...swift.matchAll(/^\s*case (\w+)(?: = "([^"]+)")?$/gm)]
    .map(([, name, raw]) => raw ?? name);
  assert.deepEqual(rawValues, IOS_APP_ICONS.map((icon) => icon.id), 'AppIconChoice cases in catalog order');
  for (const icon of IOS_APP_ICONS.slice(1)) assert.match(swift, new RegExp(`"${icon.nativeName}"`), icon.nativeName);

  const project = fs.readFileSync(path.join(ROOT, 'ios/Blanc/Blanc.xcodeproj/project.pbxproj'), 'utf8');
  const names = IOS_APP_ICONS.slice(1).map((icon) => icon.nativeName).join(' ');
  // Xcode quotes a list, not a single name.
  const alternates = names.includes(' ') ? `"${names}"` : names;
  assert.equal(IOS_APP_ICONS[0].nativeName, 'AppIcon', 'the standard icon is the primary');
  const count = (needle) => project.split(needle).length - 1;
  assert.equal(count(`ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = ${alternates};`), 2, 'both app configurations');
  assert.equal(count('ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;'), 2);
});

test('the brand build generates every iOS icon package', async () => {
  const { iosAppIconFiles } = require('../../scripts/ios-app-icons');
  const files = await iosAppIconFiles();
  const packages = Object.keys(files).filter((file) => file.endsWith('/icon.json')).sort();
  const generated = IOS_APP_ICONS
    .map(({ nativeName }) => `${IOS_APP_ICON_DIR}/${nativeName}.icon/icon.json`).sort();
  assert.deepEqual(packages, generated);
  assert.equal(iosAppIconFiles.length, 0, 'iosAppIconFiles takes no layer argument');
  for (const [file, bytes] of Object.entries(files)) {
    assert.deepEqual(fs.readFileSync(path.join(ROOT, file)), Buffer.from(bytes), file);
  }
  assert.match(fs.readFileSync(path.join(ROOT, 'scripts/build-brand-assets.js'), 'utf8'), /iosAppIconFiles\(\)/);
});

test('ASSET-LICENSE.md reserves the iPhone icon artwork', () => {
  const license = fs.readFileSync(path.join(ROOT, 'ASSET-LICENSE.md'), 'utf8');
  assert.match(license, /`ios\/Blanc\/Blanc\/AppIcons\/`/);
  assert.match(license, /`ios\/Blanc\/Blanc\/Assets\.xcassets\/AppIconPreview-\*\.imageset\/`/);
  assert.doesNotMatch(license, /AppIcon\.appiconset/);
});

test('package digests ignore dotfiles such as Finder\'s .DS_Store', () => {
  const os = require('node:os');
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-icon-digest-'));
  try {
    fs.cpSync(packageDir(byName('AppIcon')), copy, { recursive: true });
    const before = packageDigest(copy);
    fs.writeFileSync(path.join(copy, '.DS_Store'), 'finder');
    fs.writeFileSync(path.join(copy, 'Assets', '.DS_Store'), 'finder');
    assert.equal(packageDigest(copy), before);
  } finally {
    fs.rmSync(copy, { recursive: true, force: true });
  }
});

test('the primary iOS icon uses the Sunrise 2 on white in light mode and ink in dark mode', async () => {
  const sharp = require('sharp');
  const icon = byName('AppIcon');
  const doc = iconDocument(icon);
  const layer = doc.groups[0].layers[0];
  assert.deepEqual(layer['image-name-specializations'], [
    { value: 'sunrise-2.png' },
    { appearance: 'dark', value: 'sunrise-2-dark.png' },
    { appearance: 'tinted', value: 'sunrise-2-dark.png' },
  ]);
  assert.equal(doc.groups[0].specular, true);
  assert.equal(layer.glass, true);
  const dark = doc['fill-specializations'].find(s => s.appearance === 'dark');
  assert.equal(doc.fill['automatic-gradient'], 'extended-srgb:1.00000,1.00000,1.00000,1.00000');
  assert.equal(dark.value['automatic-gradient'], 'extended-srgb:0.11373,0.09412,0.07843,1.00000');
  const svg = fs.readFileSync(path.join(ROOT, 'assets/sunrise-2.svg'), 'utf8');
  for (const [name, color] of [['sunrise-2.png', '#F04A0A'], ['sunrise-2-dark.png', '#FF6E30']]) {
    const mark = await sharp(Buffer.from(svg.replace('#F04A0A', color))).raw().toBuffer();
    const art = await sharp(path.join(packageDir(icon), 'Assets', name)).raw().toBuffer();
    assert.ok(art.equals(mark), name);
  }
});
