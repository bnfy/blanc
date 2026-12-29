// The beta's repository is the root of the bucket and of pkg.blanc.day. The
// stable browser has its own under stable/, with its own generations, because
// apt refuses every source when two files name one address with different keys.
export const PREFIX = Object.freeze({beta: '', stable: 'stable/'});
export const BROWSER = Object.freeze({beta: 'blanc-beta', stable: 'blanc'});

/** One channel's repository, seen as if it were the whole bucket. */
export function channelBucket(bucket, channel) {
  const prefix = PREFIX[channel];
  if (prefix === undefined) throw Error('Unknown repository channel: ' + channel);
  if (!prefix) return bucket;
  const view = {
    get: (key, ...rest) => bucket.get(prefix + key, ...rest),
    put: (key, ...rest) => bucket.put(prefix + key, ...rest),
    createMultipartUpload: (key, ...rest) => bucket.createMultipartUpload(prefix + key, ...rest),
    delete: keys => bucket.delete(Array.isArray(keys) ? keys.map(key => prefix + key) : prefix + keys),
    async list(options) {
      const page = await bucket.list({...options, prefix});
      const objects = page.objects.filter(o => o.key.startsWith(prefix)).map(o => ({key: o.key.slice(prefix.length)}));
      return {objects, truncated: page.truncated, cursor: page.cursor};
    },
  };
  if (bucket.head) view.head = key => bucket.head(prefix + key);
  return view;
}
