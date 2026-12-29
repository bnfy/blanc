import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {open, readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {BROWSER, channelBucket, PREFIX} from '../channels.mjs';
import {channelOf, jsonBytes, planUpload, pointerFor, pruneKeys, sha256, withPublisherLock} from '../plan-upload.mjs';

const partSize = 8 * 1024 * 1024;

async function digestStream(stream) {
  const hash = createHash('sha256');
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}

async function putBytes(bucket, op, options, bytes) {
  if (sha256(bytes) !== op.sha256) throw Error('Local tree differs: ' + op.file);
  await bucket.put(op.key, bytes, {...options, sha256: op.sha256});
}

async function putFile(bucket, directory, signed, op) {
  const options = {httpMetadata: {cacheControl: op.cacheControl}};
  const file = path.join(directory, op.file);
  const existing = await bucket.get(op.key);
  if (existing) {
    if (await digestStream(existing.body) !== op.sha256) throw Error('Immutable object differs: ' + op.key);
    return;
  }
  if (op.file === 'signed-tree.json') return putBytes(bucket, op, options, Buffer.from(jsonBytes(signed)));
  // One handle for the size check and every read, so they see the same file.
  const handle = await open(file, 'r');
  try {
    if ((await handle.stat()).size <= partSize) return await putBytes(bucket, op, options, await handle.readFile());
    // Each request to the remote R2 binding stays below the Worker body limit.
    const upload = await bucket.createMultipartUpload(op.key, options);
    try {
      const hash = createHash('sha256');
      const parts = [];
      const buffer = Buffer.alloc(partSize);
      for (;;) {
        let filled = 0;
        while (filled < partSize) {
          const {bytesRead} = await handle.read(buffer, filled, partSize - filled, null);
          if (!bytesRead) break;
          filled += bytesRead;
        }
        if (!filled) break;
        const part = buffer.subarray(0, filled);
        hash.update(part);
        parts.push(await upload.uploadPart(parts.length + 1, part));
      }
      if (hash.digest('hex') !== op.sha256) throw Error('Local tree differs: ' + op.file);
      await upload.complete(parts);
    } catch (error) {
      await upload.abort();
      throw error;
    }
  } finally {
    await handle.close();
  }
}

/** How much of the stable release apt offers now, read from the signed apt indexes. */
export async function signedRollout(directory, signed) {
  const found = new Set();
  for (const arch of ['amd64', 'arm64']) {
    const file = `deb/dists/stable/main/binary-${arch}/Packages`;
    const row = signed.files.find(entry => entry.path === file);
    if (!row) throw Error('A stable tree needs its apt index: ' + file);
    const bytes = await readFile(path.join(directory, file));
    if (sha256(bytes) !== row.sha256) throw Error('Local tree differs: ' + file);
    const entries = bytes.toString().split('\n\n').filter(text => new RegExp(`^Package: ${BROWSER.stable}$`, 'm').test(text));
    if (entries.length !== 1) throw Error('Expected one stable package in ' + file);
    const value = /^Phased-Update-Percentage: (.*)$/m.exec(entries[0])?.[1] ?? '100';
    if (!/^(?:0|[1-9]\d?|100)$/.test(value)) throw Error('Invalid rollout in ' + file);
    found.add(Number(value));
  }
  if (found.size !== 1) throw Error('The two architectures have different rollouts');
  return [...found][0];
}

async function verifyPublic(ops, readBack, held) {
  for (const op of ops) {
    if (op.file === 'signed-tree.json') continue; // private retention inventory
    // While Fedora is held, the plain dnf addresses answer for the generation it is held on.
    const response = await readBack(held && op.file.startsWith('rpm/') ? op.key : op.file);
    if (!response.ok || await digestStream(response.body) !== op.sha256) {
      throw Error('Public read-back differs: ' + op.file);
    }
  }
}

async function prune(bucket, current) {
  const retained = new Map();
  for (const generation of new Set([current.generation, ...current.previous, current.rpmGeneration ?? current.generation])) {
    const obj = await bucket.get(`generations/${generation}/signed-tree.json`);
    if (!obj) throw Error('Missing retained inventory: ' + generation);
    const signed = await obj.json();
    const ops = planUpload(signed, {generation, target: 'staging'});
    retained.set(generation, ops.filter(op => op.phase === 'pool').map(op => op.key));
  }
  const keys = [];
  let page;
  do {
    page = await bucket.list({cursor: page?.cursor});
    keys.push(...page.objects.map(o => o.key));
  } while (page.truncated);
  const obsolete = pruneKeys(keys, retained);
  for (let i = 0; i < obsolete.length; i += 1000) await bucket.delete(obsolete.slice(i, i + 1000));
}

// dnf has no phasing, so Fedora stays on the last fully released generation. The
// first release has nothing before it to stay on.
function nextRpmGeneration(pointer, rollout) {
  return pointer && rollout < 100 ? pointer.rpmGeneration ?? pointer.generation : undefined;
}

function nextHistory(pointer) {
  return pointer ? [pointer.generation, ...pointer.previous].slice(0, 2) : [];
}

export async function publishTree(root, directory, signed, {target, generation, provenDigest, expectedPredecessor, readBack}) {
  // Check the proof before acquiring even the lock in production.
  planUpload(signed, {target, generation, provenDigest});
  if (target === 'production' && expectedPredecessor === undefined) {
    throw Error('Production needs the predecessor recorded in the release journal');
  }
  const channel = channelOf(signed);
  const bucket = channelBucket(root, channel);
  const rollout = channel === 'stable' ? await signedRollout(directory, signed) : 100;
  return withPublisherLock(bucket, async () => {
    const object = await bucket.get('current.json');
    const old = object && await object.json();
    if (old && (!Number.isSafeInteger(old.generation) || !Array.isArray(old.previous) ||
        old.generation > generation || (old.generation === generation && old.digest !== signed.digest))) {
      throw Error('Refusing to replace or roll back a published generation');
    }
    const resumed = old?.generation === generation;
    if (target === 'production') {
      // On recovery only our exact pointer (including history) can resume the read-back.
      const expected = resumed ? pointerFor({
        generation, digest: signed.digest, previous: nextHistory(expectedPredecessor),
        rpmGeneration: nextRpmGeneration(expectedPredecessor, rollout),
      }) : expectedPredecessor;
      if (!isDeepStrictEqual(old, expected)) throw Error('Production pointer conflicts with the journaled predecessor');
    }
    const previous = resumed ? old.previous : nextHistory(old);
    const rpmGeneration = resumed ? old.rpmGeneration : nextRpmGeneration(old, rollout);
    const current = pointerFor({generation, digest: signed.digest, previous, rpmGeneration});
    const ops = planUpload(signed, {target, generation, provenDigest, previous, rpmGeneration});
    if (!resumed) {
      for (const op of ops) {
        if (op.phase === 'pointer') {
          await bucket.put(op.key, jsonBytes(current), {sha256: op.sha256, httpMetadata: {cacheControl: op.cacheControl}});
        } else {
          await putFile(bucket, directory, signed, op);
        }
      }
    }
    await verifyPublic(ops, file => readBack(PREFIX[channel] + file), rpmGeneration !== undefined);
    await prune(bucket, current);
    return current;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [target, directory, number, manifest, provenDigest, predecessor] = process.argv.slice(2);
  const expectedPredecessor = target === 'production' ? JSON.parse(predecessor) : undefined;
  const signed = JSON.parse(await readFile(manifest, 'utf8'));
  const generation = Number(number);
  planUpload(signed, {target, generation, provenDigest});
  const origin = target === 'production' ? 'https://pkg.blanc.day' : 'https://pkg-staging.blanc.day';
  const {getPlatformProxy} = await import('wrangler');
  const proxy = await getPlatformProxy({
    configPath: fileURLToPath(new URL('./wrangler.toml', import.meta.url)),
    environment: target, remoteBindings: true, persist: false,
  });
  try {
    const current = await publishTree(proxy.env.PACKAGES, directory, signed, {
      target, generation, provenDigest, expectedPredecessor, readBack: file => fetch(origin + '/' + file, {redirect: 'error'}),
    });
    console.log(`Verified ${target} generation ${current.generation}, SHA-256 ${current.digest}`);
  } finally {
    await proxy.dispose();
  }
}

