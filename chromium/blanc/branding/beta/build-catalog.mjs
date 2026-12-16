// Compile the shipping Mac colorways into a Mac icon catalog.
//   node build-catalog.mjs [beta|release]
// The fork's Info.plist names the bundle icon BlancDK (patch 0005), so each
// channel compiles its default colorway under that name: the beta's is Sunrise
// Gold, release's (Blanc 2.0 stable) is plain Sunrise. Output goes to
// branding/<channel>/. Only the beta has Dock images (render-dock-icons.mjs).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import icons from '../../../../scripts/after-pack-app-icons.js';

const channel = process.argv[2] ?? 'beta';
if (channel !== 'beta' && channel !== 'release') throw Error('Usage: build-catalog.mjs [beta|release]');
const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', channel);
const work = await fs.mkdtemp(path.join(os.tmpdir(), `blanc-${channel}-icons-`));
const hash = async file => crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');
const NOTES = {
  beta: 'Compiled from this checkout’s Mac Icon Composer packages. BlancDK is the beta’s Sunrise Gold default.',
  release: 'Compiled from this checkout’s Mac Icon Composer packages by branding/beta/build-catalog.mjs release. BlancDK is Blanc 2.0’s Sunrise default; Sunrise Gold is SunriseGold.',
};
// Each colorway's compiled name: the default takes BlancDK.
const STACKS = {
  beta: {'sunrise': 'Icon', 'sunrise-dark': 'SunriseDark', 'sunrise-gold': 'BlancDK', 'sunrise-spectrum': 'SunriseSpectrum', 'sunrise-amber': 'SunriseAmber'},
  release: {'sunrise': 'BlancDK', 'sunrise-dark': 'SunriseDark', 'sunrise-gold': 'SunriseGold', 'sunrise-spectrum': 'SunriseSpectrum', 'sunrise-amber': 'SunriseAmber'},
};
try {
  let packages = await icons.writeMacIconPackages(work, channel === 'beta' ? { SunriseGold: 'BlancDK' } : {});
  if (channel === 'release') {
    // The shared writer always names plain Sunrise Icon.
    await fs.rename(path.join(work, 'Icon.icon'), path.join(work, 'BlancDK.icon'));
    packages = packages.map(pkg => path.basename(pkg) === 'Icon.icon' ? path.join(work, 'BlancDK.icon') : pkg);
  }
  const out = path.join(work, 'compiled');
  await fs.mkdir(out);
  execFileSync('xcrun', ['actool', ...packages, '--compile', out, '--output-partial-info-plist',
    path.join(out, 'info.plist'), '--app-icon', 'BlancDK', '--include-all-app-icons',
    '--target-device', 'mac', '--minimum-deployment-target', '13.0', '--platform', 'macosx'], { stdio: 'inherit' });
  const manifestFile = path.join(here, 'icon-manifest.json');
  const manifest = await fs.readFile(manifestFile).then(JSON.parse, () => ({}));
  delete manifest.shipping;
  delete manifest.shippingRef;
  manifest.note = NOTES[channel];
  manifest.colorway = channel === 'beta' ? 'sunrise-gold' : 'sunrise';
  manifest.minimumDeploymentTarget = '13.0';
  manifest.iconJson = {};
  manifest.outputs = {};
  manifest.stacks = STACKS[channel];
  manifest.actool = execFileSync('xcrun', ['actool', '--version', '--output-format', 'human-readable-text'], { encoding: 'utf8' }).match(/short-bundle-version: (.+)/)[1].trim();
  for (const pkg of packages) manifest.iconJson[path.basename(pkg, '.icon')] = await hash(path.join(pkg, 'icon.json'));
  for (const [file, source] of [['Assets.car', 'Assets.car'], ['app.icns', 'BlancDK.icns']]) {
    await fs.copyFile(path.join(out, source), path.join(here, file));
    manifest.outputs[file] = await hash(path.join(here, file));
  }
  await fs.writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
  if (channel === 'beta') execFileSync(process.execPath, [path.join(here, 'render-dock-icons.mjs'), work], { stdio: 'inherit' });
} finally {
  await fs.rm(work, { recursive: true, force: true });
}
