// Compile the shipping Mac colorways into the Mac icon catalog Blanc Beta and
// Blanc 2.0 share.
//   node build-catalog.mjs
// The bundle icon takes the name BlancDK (patch 0005). Keep Sunrise as
// a separate stack for people who chose it in Appearance.
import sharp from 'sharp';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import icons from '../../../../scripts/after-pack-app-icons.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '../release');
const work = await fs.mkdtemp(path.join(os.tmpdir(), 'blanc-icons-'));
const hash = async file => crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');
// Each colorway's compiled name: the default takes BlancDK.
const STACKS = {ink: 'BlancDK', 'blanc-2': 'Blanc2', 'blanc-2-cream': 'Blanc2Cream', 'sunrise': 'Icon', 'sunrise-dark': 'SunriseDark', 'sunrise-gold': 'SunriseGold', 'sunrise-spectrum': 'SunriseSpectrum', 'sunrise-amber': 'SunriseAmber'};
try {
  const packages = await icons.writeMacIconPackages(work);
  // Only override the light tile in the fork's copies. Keep the original
  // dark fills and Icon Composer layers, including the Sunrise Amber rim.
  const white = '#FFFFFF';
  for (const id of ['sunrise', 'sunrise-amber']) {
    const file = path.join(work, STACKS[id] + '.icon', 'icon.json');
    const doc = JSON.parse(await fs.readFile(file, 'utf8'));
    doc.fill = {solid: icons.iconComposerColor(white)};
    await fs.writeFile(file, JSON.stringify(doc, null, 2));
  }
  const ink = path.join(work, 'BlancDK.icon');
  await fs.mkdir(path.join(ink, 'Assets'), { recursive: true });
  // Icon Composer supplies the tile and rim. Keep the paint on its own
  // glass layer so the system can light it and render Clear and Tinted.
  const svg = await fs.readFile(path.join(here, '../ink.svg'), 'utf8');
  const mark = svg.replace(/<g id="tile">.*<\/g>/, '');
  await sharp(Buffer.from(mark)).png().toFile(path.join(ink, 'Assets', 'ink.png'));
  const document = icons.createIconDocument({
    background: '#2F271F', darkBackground: '#1D1814',
    imageName: 'ink.png', layerName: 'Ink', glass: true, specular: true,
  });
  await fs.writeFile(path.join(ink, 'icon.json'), JSON.stringify(document, null, 2));
  packages.push(ink);

  // Use the Island's actual brushwork. Inset the rays and underline inside
  // the same glass tile as Ink without changing the bundle's primary icon.
  const versions = [
    {id: 'blanc-2', background: '#2F271F', darkBackground: '#1D1814'},
    // Keep the stored preference and catalog name for existing selections.
    {id: 'blanc-2-cream', background: white, darkBackground: '#1D1814'},
  ];
  const two = await sharp(path.join(here, '../../island/icons/blanc-2.svg'))
    .resize(864, 864).extend({ top: 80, bottom: 80, left: 80, right: 80, background: '#00000000' })
    .png().toBuffer();
  for (const {id, background, darkBackground} of versions) {
    const pkg = path.join(work, STACKS[id] + '.icon');
    await fs.mkdir(path.join(pkg, 'Assets'), { recursive: true });
    await fs.writeFile(path.join(pkg, 'Assets', 'blanc-2.png'), two);
    const doc = icons.createIconDocument({
      background, darkBackground, imageName: 'blanc-2.png', layerName: 'Blanc 2', glass: true, specular: true,
    });
    await fs.writeFile(path.join(pkg, 'icon.json'), JSON.stringify(doc, null, 2));
    packages.push(pkg);
  }
  const compiled = path.join(work, 'compiled');
  await fs.mkdir(compiled);
  execFileSync('xcrun', ['actool', ...packages, '--compile', compiled, '--output-partial-info-plist',
    path.join(compiled, 'info.plist'), '--app-icon', 'BlancDK', '--include-all-app-icons',
    '--target-device', 'mac', '--minimum-deployment-target', '13.0', '--platform', 'macosx'], { stdio: 'inherit' });
  const manifestFile = path.join(out, 'icon-manifest.json');
  const manifest = await fs.readFile(manifestFile).then(JSON.parse, () => ({}));
  manifest.note = 'Compiled from this checkout’s Mac Icon Composer packages by branding/beta/build-catalog.mjs, for Blanc Beta and Blanc 2.0. BlancDK is Ink. Icon is the original Sunrise.';
  manifest.colorway = 'ink';
  manifest.minimumDeploymentTarget = '13.0';
  manifest.iconJson = {};
  manifest.outputs = {};
  manifest.stacks = STACKS;
  manifest.actool = execFileSync('xcrun', ['actool', '--version', '--output-format', 'human-readable-text'], { encoding: 'utf8' }).match(/short-bundle-version: (.+)/)[1].trim();
  for (const pkg of packages) manifest.iconJson[path.basename(pkg, '.icon')] = await hash(path.join(pkg, 'icon.json'));
  for (const [file, source] of [['Assets.car', 'Assets.car'], ['app.icns', 'BlancDK.icns']]) {
    await fs.copyFile(path.join(compiled, source), path.join(out, file));
    manifest.outputs[file] = await hash(path.join(out, file));
  }
  await fs.writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
  execFileSync(process.execPath, [path.join(here, 'render-dock-icons.mjs'), work], { stdio: 'inherit' });
  // Unpackaged builds use the embedded PNG instead of the bundle's Dock images.
  // Sunrise's original page icon is also the Android Start Page favicon.
  const fallback = {'blanc-2': 'blanc-2', 'blanc-2-cream': 'blanc-2-cream',
    sunrise: 'sunrise-white', 'sunrise-amber': 'sunrise-amber'};
  for (const [id, name] of Object.entries(fallback)) {
    await sharp(path.join(here, 'dock', STACKS[id] + '-light.png')).resize(256, 256)
      .png().toFile(path.join(here, '../../island/pages', 'icon-' + name + '.png'));
  }
} finally {
  await fs.rm(work, { recursive: true, force: true });
}
