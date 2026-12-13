import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {check, equal} from '../../release/policy.mjs';

export function readIfPresent(read, fallback) {
  try { return read(); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return fallback;
  }
}

// Hash large packages in bounded memory and measure the same open file.
export function fileInfo(file) {
  const {O_RDONLY, O_NOFOLLOW, O_NONBLOCK} = fs.constants;
  const fd = fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    check(stat.isFile(), 'regular release file required: ' + path.basename(file));
    const block = Buffer.allocUnsafe(1024 * 1024), hash = createHash('sha256');
    let n, size = 0;
    while ((n = fs.readSync(fd, block, 0, block.length, null)) > 0) {
      hash.update(block.subarray(0, n));
      size += n;
    }
    equal(size, stat.size, 'file size changed while hashing ' + path.basename(file));
    return {size, sha256: hash.digest('hex')};
  } finally { fs.closeSync(fd); }
}
