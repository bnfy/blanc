#!/usr/bin/env node
// Blanc Player's updater metadata, checked before anything is published to
// bnfy/blanc-player (spec docs/superpowers/specs/2026-12-13-blanc-player-first-release-design.md).
//
// electron-updater reads latest-mac.yml, latest.yml and latest-linux.yml from
// the release it finds. For each file present this proves that:
// - it names the version being released;
// - every file it points at is one of Player's (Blanc-Player-*), so Player's
//   own updater accepts it and Blanc's refuses it (src/main/update-flavor.js,
//   the same rule the apps run);
// - each named file is in the staged release with the size and SHA-512 the
//   metadata promises, so an update never fails its own integrity check.
//   node scripts/verify-player-update-metadata.mjs --dir <staged> --version 1.56.0 --platforms mac,windows,linux
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const yaml = require('js-yaml');
const { updateBelongsTo } = require('../src/main/update-flavor.js');

export const METADATA_FILES = { mac: 'latest-mac.yml', windows: 'latest.yml', linux: 'latest-linux.yml' };

const sha512 = (bytes) => crypto.createHash('sha512').update(bytes).digest('base64');

// Returns a list of problems; an empty list means the metadata is sound.
// readFile(name) returns the staged file's bytes, or null when it is absent.
export function checkUpdateMetadata({ name, text, version, readFile }) {
  const problems = [];
  let info;
  try {
    info = yaml.load(text);
  } catch (error) {
    return [`${name}: not YAML (${error.message})`];
  }
  if (!info || typeof info !== 'object') return [`${name}: empty`];
  if (String(info.version) !== version) problems.push(`${name}: version ${info.version}, expected ${version}`);
  const files = Array.isArray(info.files) ? info.files : [];
  if (files.length === 0) problems.push(`${name}: lists no files`);
  if (!updateBelongsTo(info, 'player')) problems.push(`${name}: Blanc Player's updater would refuse it (a file not named Blanc-Player-*)`);
  if (updateBelongsTo(info, 'blanc')) problems.push(`${name}: Blanc's updater would accept it`);
  for (const file of files) {
    const url = String(file?.url ?? '');
    if (!url || url !== path.basename(url)) {
      problems.push(`${name}: file url ${JSON.stringify(url)} is not a plain release asset name`);
      continue;
    }
    const bytes = readFile(url);
    if (bytes == null) {
      problems.push(`${name}: names ${url}, which is not in the release`);
      continue;
    }
    if (Number(file.size) !== bytes.length) problems.push(`${name}: ${url} is ${bytes.length} bytes, metadata says ${file.size}`);
    if (file.sha512 !== sha512(bytes)) problems.push(`${name}: ${url} does not match its sha512`);
  }
  if (info.path != null && !files.some((file) => file?.url === info.path)) {
    problems.push(`${name}: path ${info.path} is not one of its files`);
  }
  if (info.sha512 != null && info.path != null && files.find((file) => file?.url === info.path)?.sha512 !== info.sha512) {
    problems.push(`${name}: top-level sha512 differs from ${info.path}'s`);
  }
  return problems;
}

export function checkDirectory({ dir, version, platforms }) {
  const problems = [];
  const readFile = (name) => {
    const file = path.join(dir, name);
    return fs.existsSync(file) ? fs.readFileSync(file) : null;
  };
  for (const platform of platforms) {
    const name = METADATA_FILES[platform];
    if (!name) {
      problems.push(`unknown platform: ${platform}`);
      continue;
    }
    const bytes = readFile(name);
    if (bytes == null) {
      problems.push(`${name}: missing`);
      continue;
    }
    problems.push(...checkUpdateMetadata({ name, text: bytes.toString('utf8'), version, readFile }));
  }
  return problems;
}

function main(argv) {
  const option = (key) => {
    const at = argv.indexOf(`--${key}`);
    return at === -1 ? undefined : argv[at + 1];
  };
  const dir = option('dir');
  const version = option('version');
  const platforms = (option('platforms') ?? '').split(',').filter(Boolean);
  if (!dir || !version || platforms.length === 0) {
    console.error('usage: verify-player-update-metadata.mjs --dir <staged> --version <x.y.z> --platforms mac,windows,linux');
    return 2;
  }
  const problems = checkDirectory({ dir: path.resolve(dir), version, platforms });
  for (const problem of problems) console.error(problem);
  if (problems.length) return 1;
  console.log(`Blanc Player update metadata OK — ${platforms.map((p) => METADATA_FILES[p]).join(', ')}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
