import assert from 'node:assert/strict';
import test from 'node:test';
import {pipeSync} from '../linux/pipe.mjs';

const node = (code, ...args) => [process.execPath, ['-e', code, ...args]];
const big = node('process.stdout.write(Buffer.alloc(8 << 20, 97))');

test('the second program may stop reading early', () => {
  // A buffer written into a pipe failed with EPIPE here (cpio stops at its trailer).
  const first = node(`const b = Buffer.alloc(16); require('fs').readSync(0, b, 0, 16); process.stdout.write(b)`);
  assert.equal(pipeSync(big, first).toString(), 'a'.repeat(16));
});

test('the whole output of the first program reaches the second', () => {
  const count = node(`let n = 0; process.stdin.on('data', d => n += d.length).on('end', () => process.stdout.write(String(n)))`);
  assert.equal(pipeSync(big, count).toString(), String(8 << 20));
});

test('a failing second program reports its own message', () => {
  const fail = node(`process.stderr.write('cpio: bad archive'); process.exit(2)`);
  assert.throws(() => pipeSync(big, fail), new RegExp(`${process.execPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: cpio: bad archive`));
});

test('a failing first program stops before the second runs', () => {
  const fail = node(`process.stderr.write('rpm2cpio: not an rpm'); process.exit(1)`);
  assert.throws(() => pipeSync(fail, node('process.stdout.write("ran")')), /rpm2cpio: not an rpm/);
});

test('a missing program is named', () => {
  assert.throws(() => pipeSync(['blanc-no-such-program', []], big), /blanc-no-such-program: spawnSync blanc-no-such-program ENOENT/);
});
