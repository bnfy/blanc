#!/usr/bin/env node
// Bundles shipping's sync from a release tag, with the shims, for the sandboxed
// runner. Reads git, never the working tree. `--check` fails if the committed
// bundle or hash differs. No dependency: it only needs CommonJS.
import {execFileSync} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const runner = path.resolve(here, '../blanc/services/sync_runner');
const SHIMS = ['crypto', 'fs', 'path', 'os', 'child_process', 'async_hooks', 'url', 'electron', 'spaces', 'desktop-spaces', 'desktop-tabs', 'favorites-mirror'];
const EXTERNAL = {crypto: 'crypto', 'node:crypto': 'crypto', fs: 'fs', 'node:fs': 'fs', path: 'path', 'node:path': 'path',
  os: 'os', child_process: 'child_process', 'node:async_hooks': 'async_hooks', 'node:url': 'url', electron: 'electron'};

// Shipping's Favorites manager, which the fork's flat Favorites pages can't show (see bundle()).
export const MANAGER_OFF = "__require('src/main/bookmarks.js').setManagerLive(false);";

// A value as JavaScript source, safe wherever the bundle is read.
const literal = value => JSON.stringify(value).replace(/[<>\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

// Every script and JSON file of a tag's src/, and its package.json, in two git calls: a call for
// each module a bundle takes would be a couple of hundred.
const sources = new Map();
function sourcesAt(tag) {
  if (sources.has(tag)) return sources.get(tag);
  const git = (args, input) => execFileSync('git', ['-C', root, ...args], {input, maxBuffer: 1e9, stdio: ['pipe', 'pipe', 'ignore']});
  const files = git(['ls-tree', '-r', '-z', '--name-only', tag, 'src', 'package.json']).toString()
    .split('\0').filter(file => /\.(js|json)$/.test(file) && !file.includes('\n'));
  const out = git(['cat-file', '--batch'], files.map(file => `${tag}:${file}\n`).join(''));
  const found = new Map();
  let at = 0;
  for (const file of files) {
    const end = out.indexOf(10, at);
    const size = Number(/ blob (\d+)$/.exec(out.toString('utf8', at, end))?.[1]);
    if (!Number.isInteger(size)) throw Error(`cannot read ${tag}:${file}`);
    found.set(file, out.toString('utf8', end + 1, end + 1 + size));
    at = end + 1 + size + 1;
  }
  sources.set(tag, found);
  return found;
}

export function bundle(tag) {
  const files = sourcesAt(tag);
  const show = file => files.get(file) ?? null;
  const modules = new Map(), maps = new Map();
  const visit = target => {
    const id = [target, `${target}.js`, `${target}.json`].find(file => modules.has(file) || show(file) != null);
    if (!id) throw Error(`missing ${target}`);
    if (modules.has(id)) return id;
    const source = show(id);
    modules.set(id, source);
    if (id.endsWith('.json')) return id;
    const map = {};
    maps.set(id, map);
    for (const [, name] of source.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      if (name.startsWith('.')) map[name] = visit(path.posix.normalize(path.posix.join(path.posix.dirname(id), name)));
      else if (EXTERNAL[name]) map[name] = `shim:${EXTERNAL[name]}`;
      else throw Error(`unknown module ${name} in ${id}`);
    }
    return id;
  };
  visit('src/main/sync.js');
  // Shared Spaces' window and sharing rules, which desktop reaches from main.js.
  visit('src/main/shared-spaces-service.js');
  visit('src/main/shared-spaces-runtime.js');
  visit('src/main/document-policy.js');
  const synced = /const SYNCED_KEYS = (\[[^\]]*\]);/.exec(modules.get('src/main/settings.js'));
  if (!synced) throw Error('SYNCED_KEYS not found in settings.js');
  // startPagePins and, from v1.50.0, favoritesLayout ride in the settings payload but aren't
  // settings.js's own keys: sync.js gives them to their own stores.
  const hasLayout = modules.has('src/main/favorites-layout.js');
  const known = literal([...JSON.parse(synced[1].replace(/'/g, '"')), 'startPagePins', ...(hasLayout ? ['favoritesLayout'] : [])]);
  // The Favorites manager's two behaviors (bnfy/blanc#1590) leave results only its folder tree
  // shows; the fork's Favorites pages are the flat list until it adopts the tree (D40), so a
  // tag that has the switch turns them off before Sync can merge or import anything.
  const managerOff = /\bsetManagerLive\b/.test(modules.get('src/main/bookmarks.js') ?? '') ? `${MANAGER_OFF}\n` : '';
  const shim = name => fs.readFileSync(path.join(runner, 'shims', `${name}.js`), 'utf8');
  const themes = Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'tokens/tokens.json'), 'utf8')).visualThemes);
  const entries = SHIMS.map(name => `${literal(`shim:${name}`)}:[function(module,exports,require){\n${shim(name)}\n},{}]`);
  for (const id of [...modules.keys()].sort()) {
    let source = modules.get(id);
    if (id === 'src/main/settings.js') source += '\n' + shim('desktop-settings');
    if (id === 'src/main/sync.js' && !/\bfavoritesUpToDate\b/.test(source)) source += '\n' + shim('favorites-quiet');
    if (id === 'package.json') {
      const {productName, version} = JSON.parse(source);
      entries.push(`${literal(id)}:[function(module){module.exports=${literal({productName, version})}},{}]`);
    } else if (id.endsWith('.json')) {
      entries.push(`${literal(id)}:[function(module){module.exports=${literal(JSON.parse(source))}},{}]`);
    } else {
      entries.push(`${literal(id)}:[function(module,exports,require){\n${source}\n},${literal(maps.get(id))}]`);
    }
  }
  return `// Generated by chromium/tools/build-sync-bundle.mjs from ${tag}. Don't edit.
${shim('prelude')}
const desktopVisualThemes = ['darwin', 'win32', 'linux', 'android'].includes(__host.platform) ? ${literal(themes)} : null;
(function(g){'use strict';const M={${entries.join(',\n')}};const C={};
function load(id){if(C[id])return C[id].exports;const e=M[id];if(!e)throw new Error('no module '+id);const m=C[id]={exports:{}};
e[0](m,m.exports,r=>{const t=e[1][r];if(!t)throw new Error('no require '+r+' in '+id);return load(t)});return m.exports}
g.__require=load;})(globalThis);
${shim('api')}
const knownSettings = ${known};
if (desktopVisualThemes) knownSettings.push('visualTheme');
__keepUnknownSettings(knownSettings);
__require('src/main/sync.js');
${managerOff}__require('shim:electron').__sealFlush();
${hasLayout ? '__adoptKeptLayout();\n' : ''}__require('src/main/sync.js').init();
__listen();
${hasLayout ? "// Another device's folders and order reach the browser as a change to Favorites.\n__require('src/main/favorites-layout.js').onMerged(() => __host.emit('favorites', ''));\n" : ''}`;
}

export const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');
export const hashHeader = hash => `// Generated by chromium/tools/build-sync-bundle.mjs. Don't edit.
#ifndef BLANC_SERVICES_SYNC_RUNNER_BUNDLE_HASH_H_
#define BLANC_SERVICES_SYNC_RUNNER_BUNDLE_HASH_H_
namespace blanc {
inline constexpr char kBlancSyncBundleSha256[] = "${hash}";
}  // namespace blanc
#endif  // BLANC_SERVICES_SYNC_RUNNER_BUNDLE_HASH_H_
`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tag = (t => t.bundleTag ?? t.shippingTag)(JSON.parse(fs.readFileSync(path.resolve(here, '../tracker.json'), 'utf8')));
  const text = bundle(tag), header = hashHeader(sha256(text));
  const bundlePath = path.join(runner, 'generated/sync-bundle.js'), headerPath = path.join(runner, 'bundle_hash.h');
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(bundlePath, 'utf8') !== text || fs.readFileSync(headerPath, 'utf8') !== header) {
      console.error('sync bundle is stale: run node chromium/tools/build-sync-bundle.mjs');
      process.exit(1);
    }
  } else {
    fs.writeFileSync(bundlePath, text);
    fs.writeFileSync(headerPath, header);
  }
  console.log(`${tag}: ${text.length} bytes, ${sha256(text)}`);
}
