import {spawnSync} from 'node:child_process';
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

// Keep curl's output private until complete. Linking preserves exclusive creation.
export function downloadFile(url, file) {
  const dir = fs.mkdtempSync(path.join(path.dirname(file), '.download-'));
  const output = path.join(dir, path.basename(file));
  try {
    const result = spawnSync('curl', ['-q', '--write-out', '%{size_download}', '--fail', '--silent', '--show-error',
      '--proto', '=https', '--max-redirs', '0', '--max-time', '300', '-o', output, url], {encoding: 'utf8'});
    check(result.status === 0, 'could not download ' + path.basename(file));
    equal(fs.statSync(output).size, Number(result.stdout), 'download size differs for ' + path.basename(file));
    fs.chmodSync(output, 0o600);
    fs.linkSync(output, file);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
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
