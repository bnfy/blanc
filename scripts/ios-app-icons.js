'use strict';

// Sunrise 2 keeps the primary icon's stable blanc-2 identifier. The original Sunrise remains selectable.
// Sunrise reuses the Mac's artwork and layer settings, its own dark tile included, so iOS offers no Sunrise Dark.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { sunrisePackage } = require('./sunrise-2');
const { createIconDocument } = require('./after-pack-app-icons');
const APP_ICON_ASSETS = require('../src/main/app-icon-assets');
const { appIcons: SCHEMA_ICONS } = require('../settings-schema/schema.json');

const ROOT = path.join(__dirname, '..');
const IOS_APP_ICON_DIR = 'ios/Blanc/Blanc/AppIcons';
const SCHEMA_LABELS = new Map(SCHEMA_ICONS.map((icon) => [icon.id, icon.label]));

// The primary icon comes first. Shared icons take their labels from the settings schema.
const IOS_APP_ICONS = Object.freeze([
  ['blanc-2', 'AppIcon', 'Sunrise 2'],
  ['sunrise', 'Sunrise'],
].map(([id, nativeName, label = SCHEMA_LABELS.get(id)]) => Object.freeze({ id, nativeName, label })));

const SHARED_PLATFORMS = { circles: ['watchOS'], squares: 'shared' };

function macPackage(definition) {
  const file = path.join(ROOT, 'build/app-icons/Icon.icon/Assets', definition.imageName);
  return { doc: createIconDocument(definition), images: { [definition.imageName]: fs.readFileSync(file) } };
}

async function iosAppIconFiles() {
  const files = {};
  for (const { id, nativeName } of IOS_APP_ICONS) {
    const { doc, images } = id === 'blanc-2' ? await sunrisePackage() : macPackage(APP_ICON_ASSETS[id]);
    const dir = `${IOS_APP_ICON_DIR}/${nativeName}.icon`;
    files[`${dir}/icon.json`] = `${JSON.stringify({ ...doc, 'supported-platforms': SHARED_PLATFORMS }, null, 2)}\n`;
    for (const [name, bytes] of Object.entries(images)) files[`${dir}/Assets/${name}`] = bytes;
  }
  return files;
}

/**
 * sha256 over a package's files: sorted relative paths, each with its bytes.
 * Dotfiles (Finder's .DS_Store) are skipped.
 */
function packageDigest(packageDir) {
  const hash = crypto.createHash('sha256');
  const files = fs.readdirSync(packageDir, { recursive: true })
    .map((name) => name.split(path.sep).join('/'))
    .filter((name) => !name.split('/').some((part) => part.startsWith('.')))
    .filter((name) => fs.statSync(path.join(packageDir, name)).isFile())
    .sort();
  for (const name of files) hash.update(`${name}\0`).update(fs.readFileSync(path.join(packageDir, name)));
  return hash.digest('hex');
}

module.exports = { IOS_APP_ICONS, IOS_APP_ICON_DIR, iosAppIconFiles, packageDigest };
