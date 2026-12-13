import {isMetadataPath, packageInfo, poolCache} from '../paths.mjs';

const mirrorlist = /^(rpm\/stable\/(?:x86_64|aarch64))\/mirrorlist$/;
const aptProof = /^proof\/(deb\/dists\/stable\/main\/(?:binary-(?:amd64|arm64)\/Packages(?:\.gz)?|dep11\/Components-(?:amd64|arm64)\.yml(?:\.gz)?))$/;
const rpmProof = /^proof\/(rpm\/stable\/(?:x86_64|aarch64)\/repodata\/)((?:primary|filelists|other)\.xml\.gz)$/;

function miss(status = 404) {
  return new Response(null, {status, headers: {'Cache-Control': 'no-store'}});
}

async function objectResponse(bucket, key, request, cacheControl) {
  const head = request.method === 'HEAD';
  const obj = head && bucket.head ? await bucket.head(key) : await bucket.get(key);
  if (!obj) return miss();
  const headers = new Headers({'Cache-Control': cacheControl, 'Content-Length': String(obj.size)});
  if (obj.httpEtag) headers.set('ETag', obj.httpEtag);
  if (key.endsWith('.xml')) headers.set('Content-Type', 'application/xml');
  return new Response(head ? null : obj.body, {headers});
}

// Resolve fixed staging names to the actual content-addressed objects without
// exposing the private inventory or redirecting the proof client.
async function proofIndex(bucket, prefix, request, apt, rpm) {
  const inventory = await bucket.get(prefix + 'signed-tree.json');
  if (!inventory) return miss();
  const {files} = await inventory.json();
  const matches = files.filter(row => apt ? row.path === apt[1] : row.path === rpm[1] + row.sha256 + '-' + rpm[2]);
  if (matches.length !== 1) return miss();
  const {path, sha256} = matches[0];
  const index = apt ? path.slice(0, path.lastIndexOf('/') + 1) + 'by-hash/SHA256/' + sha256 : path;
  if (!isMetadataPath(index)) return miss();
  return objectResponse(bucket, prefix + index, request, 'no-cache');
}

export default {
  async fetch(request, {PACKAGES: bucket}) {
    if (!['GET', 'HEAD'].includes(request.method)) return miss(405);
    const url = new URL(request.url);
    let path = url.pathname.slice(1);
    if (packageInfo(path)) return objectResponse(bucket, path, request, poolCache);
    if (path === 'current.json') return objectResponse(bucket, path, request, 'no-cache');

    const pinned = /^generations\/([1-9]\d*)\/(.*)$/.exec(path);
    if (pinned) path = pinned[2];
    const mirror = !pinned && mirrorlist.exec(path);
    const proof = pinned && url.hostname === 'pkg-staging.blanc.day';
    const apt = proof && aptProof.exec(path), rpm = proof && rpmProof.exec(path);
    if (!mirror && !apt && !rpm && !isMetadataPath(path) && !(pinned && packageInfo(path))) return miss();
    const current = await bucket.get('current.json');
    if (!current) return miss();
    const {generation, previous} = await current.json();
    const retained = [generation, ...previous];
    if (pinned) {
      if (!retained.includes(Number(pinned[1]))) return miss();
      if (apt || rpm) return proofIndex(bucket, 'generations/' + pinned[1] + '/', request, apt, rpm);
      if (packageInfo(path)) return objectResponse(bucket, path, request, poolCache);
      return objectResponse(bucket, `generations/${pinned[1]}/${path}`, request, 'no-cache');
    }
    if (mirror) {
      const address = `${url.origin}/generations/${generation}/${mirror[1]}/\n`;
      return new Response(request.method === 'HEAD' ? null : address,
        {headers: {'Cache-Control': 'no-cache', 'Content-Type': 'text/plain'}});
    }
    // Content-addressed indexes can still be requested after the apt InRelease fetch.
    const search = path.includes('/by-hash/') || /\/[a-f0-9]{64}-/.test(path) ? retained : [generation];
    for (const n of search) {
      const response = await objectResponse(bucket, `generations/${n}/${path}`, request, 'no-cache');
      if (response.ok) return response;
    }
    return miss();
  },
};

