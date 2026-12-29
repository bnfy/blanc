// When the blocker's engine may start again, compiled on its own.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const tools = path.dirname(fileURLToPath(import.meta.url));
const proxy = fs.readFileSync(path.join(tools, '../blanc/services/blocker/blocker_proxy.cc'), 'utf8');

test('the engine gets longer to start each time, and stops after three restarts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-restarts-'));
  try {
    const out = path.join(dir, 'test');
    execFileSync('c++', ['-std=c++20', `-I${path.join(tools, '..')}`, path.join(tools, 'engine-restarts-test.cc'), '-o', out],
      {stdio: 'pipe'});
    assert.equal(execFileSync(out, {encoding: 'utf8'}).trim(), 'ok');
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

// December 28, 2026: a first start over 30 seconds blocked every page until
// Blanc was reopened, because only Android's engine started again.
test('every platform starts the engine again when a start takes too long or it ends', () => {
  const recover = proxy.match(/\n  void Recover\(\) \{\n([\s\S]*?)\n  \}\n/)[1];
  assert.doesNotMatch(recover, /BUILDFLAG/);
  assert.match(recover, /restarts_\.MayRestart\(/);
  assert.match(recover, /Start\(\)/);
});

// Requests waiting through a slow start must outlast every start, or their own
// limits refuse the pages the restarts are for.
test('a request\'s own limit allows for the engine\'s starts', () => {
  const fixed = [...proxy.matchAll(/^.*Start\(FROM_HERE, base::Seconds\(35\).*$/gm)].map(m => m[0].trim());
  assert.deepEqual(fixed, []);
  assert.equal([...proxy.matchAll(/Start\(FROM_HERE, Engine::Get\(\)\.Patience\(\)/g)].length, 5);
});
