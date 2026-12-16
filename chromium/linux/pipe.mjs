// `first | second` without a shell: each program gets its arguments as an
// array, and the first one's whole output becomes the second one's input.
// The first program's output goes to a private temporary file, which the
// second reads as its standard input, so the second may stop reading early (cpio stops at
// its trailer) without the write failing with EPIPE, and a failure in the
// second program reports its own exit status and message. The Fedora x64
// install check failed with nothing but "spawnSync cpio EPIPE" when the second
// program's input was a buffer written into a pipe (nights 20261210-0400,
// runs 48524869274 and 48524880928). Either program failing throws, as
// `set -o pipefail` would.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAX = 2 ** 31 - 1;

function finished(result, program) {
  const message = result.stderr?.toString().trim();
  if (result.error) throw new Error(`${program}: ${result.error.message}${message ? `: ${message}` : ''}`);
  if (result.status !== 0) throw new Error(`${program}: ${message || result.signal || result.status}`);
  return result.stdout;
}

export function pipeSync([program, args], [nextProgram, nextArgs], {cwd} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-pipe-'));
  try {
    // One descriptor, opened once: the output is written at explicit
    // positions, which leave its offset at the start, so the second program
    // reads the whole stream from it without the file being opened again.
    const stream = fs.openSync(path.join(dir, 'stream'), 'wx+', 0o600);
    try {
      const output = finished(spawnSync(program, args, {cwd, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: MAX}), program);
      for (let written = 0; written < output.length;)
        written += fs.writeSync(stream, output, written, output.length - written, written);
      return finished(spawnSync(nextProgram, nextArgs, {cwd, stdio: [stream, 'pipe', 'pipe'], maxBuffer: MAX}), nextProgram);
    } finally {
      fs.closeSync(stream);
    }
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}
