import {createHash, randomUUID} from 'node:crypto';
import {BROWSER} from './channels.mjs';
import {isMetadataPath, packageInfo, poolCache} from './paths.mjs';

const SHA256 = /^[a-f0-9]{64}$/;
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const jsonBytes = value => JSON.stringify(value, null, 2) + '\n';

function checkGeneration(value) {
  if (!Number.isSafeInteger(value) || value < 1) throw Error('Expected a positive numeric generation');
}

/** The repository a signed tree belongs to, from its own browser packages. */
export function channelOf({files}) {
  const names = new Set(files.map(file => packageInfo(file.path)?.name));
  const channels = Object.keys(BROWSER).filter(channel => names.has(BROWSER[channel]));
  if (channels.length > 1) throw Error('A tree mixes beta and stable packages');
  return channels[0] ?? 'beta';
}

/** current.json. Fedora reads rpmGeneration while a newer release is only partly rolled out. */
export function pointerFor({generation, digest, previous, rpmGeneration}) {
  return {generation, digest, previous, ...(rpmGeneration === undefined ? {} : {rpmGeneration})};
}

export function planUpload(signedTree, {target, provenDigest, generation, previous = [], rpmGeneration}) {
  checkGeneration(generation);
  if (!['production', 'staging'].includes(target)) throw Error('Unknown repository target');
  if (previous.length > 2) throw Error('Invalid generation history');
  previous.forEach((n, i) => {
    checkGeneration(n);
    if (n >= (i ? previous[i - 1] : generation)) throw Error('Generation history must decrease');
  });
  if (rpmGeneration !== undefined) {
    checkGeneration(rpmGeneration);
    if (rpmGeneration >= generation) throw Error('Fedora can only be held on an earlier generation');
  }
  const {schema, digest, files} = signedTree;
  if (schema !== 1 || !Array.isArray(files) || !files.length) throw Error('Invalid tree inventory');
  let prior = '';
  for (const entry of files) {
    const {path, sha256} = entry;
    if (typeof path !== 'string' || !/^[a-zA-Z0-9._/-]+$/.test(path) ||
        path.split('/').some(p => !p || p === '.' || p === '..') || path <= prior || !SHA256.test(sha256)) {
      throw Error('Invalid, unsorted or duplicate tree entry: ' + path);
    }
    prior = path;
    if (!packageInfo(path) && !isMetadataPath(path)) {
      throw Error('Unknown tree path: ' + path);
    }
  }
  if (sha256(files.map(f => f.sha256 + '  ' + f.path + '\n').join('')) !== digest) {
    throw Error('Tree digest differs from inventory');
  }
  if (target === 'production' && provenDigest !== digest) throw Error('Production needs the staging-proven digest');
  const pool = [], metadata = [];
  const builds = new Set();
  let hasPlayer = false;
  for (const {path: file, sha256} of files) {
    const pkg = packageInfo(file);
    if (pkg) {
      if (pkg.name === 'blanc-player') hasPlayer = true;
      else builds.add(pkg.version.split('.').at(-1));
      pool.push({key: file, file, sha256, cacheControl: poolCache, phase: 'pool'});
    } else {
      metadata.push({key: `generations/${generation}/${file}`, file, sha256, cacheControl: 'no-cache', phase: 'generation'});
    }
  }
  const channel = channelOf(signedTree);
  if (rpmGeneration !== undefined && channel !== 'stable') throw Error('Only the stable repository holds Fedora back');
  // A Player publication can carry a signed Beta build into a later generation, and
  // a stable rollout change or withdrawal publishes signed packages again.
  const republishes = hasPlayer || channel === 'stable';
  if (builds.size !== 1 || (!builds.has(String(generation)) && !(republishes && Number([...builds][0]) < generation))) {
    throw Error('Generation differs from signed package build');
  }
  // These two files are serialized with jsonBytes by the publisher.
  const pointer = pointerFor({generation, digest, previous, rpmGeneration});
  return [...pool, ...metadata, {
    key: `generations/${generation}/signed-tree.json`, file: 'signed-tree.json',
    sha256: sha256(jsonBytes(signedTree)), cacheControl: 'no-cache', phase: 'generation',
  }, {
    key: 'current.json', file: 'current.json', sha256: sha256(jsonBytes(pointer)),
    cacheControl: 'no-cache', phase: 'pointer',
  }];
}

export function pruneKeys(keys, retained) {
  const keep = new Set([...retained.values()].flat());
  const groups = new Map();
  for (const key of keys) {
    const info = packageInfo(key);
    if (!info) continue;
    const group = [key.split('/')[0], info.name, info.arch].join('/');
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push({key, version: info.version});
  }
  for (const group of groups.values()) {
    group.sort((a, b) => b.version.localeCompare(a.version, 'en', {numeric: true}));
    for (const {key} of group.slice(0, 3)) keep.add(key);
  }
  return keys.filter(key => {
    if (packageInfo(key)) return !keep.has(key);
    const match = /^generations\/(\d+)\//.exec(key);
    return match && !retained.has(Number(match[1]));
  });
}

export async function withPublisherLock(bucket, action) {
  const lock = await bucket.put('publisher.lock', randomUUID(), {
    onlyIf: new Headers({'If-None-Match': '*'}),
  });
  if (!lock) throw Error('Another publisher holds the repository lock');
  try {
    return await action();
  } finally {
    await bucket.delete('publisher.lock');
  }
}

