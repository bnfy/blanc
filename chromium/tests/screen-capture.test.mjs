// lib/screen-capture.mjs's crop and lib/x11-grab.py's PNG writer, without a
// browser or an X display.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {clip} from './lib/screen-capture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

test('a window partly off the screen is clipped to the screen', () => {
  assert.deepEqual(clip({left: -7, top: 33, width: 1454, height: 907}, 1920, 1080), {left: 0, top: 33, width: 1447, height: 907});
  assert.deepEqual(clip({left: 40, top: 40, width: 1440, height: 900}, 1024, 768), {left: 40, top: 40, width: 984, height: 728});
  assert.deepEqual(clip({left: 40, top: 40, width: 1440, height: 900}, 1920, 1080), {left: 40, top: 40, width: 1440, height: 900});
});

test('x11-grab writes a valid RGB PNG of the rows it is given', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-x11-png-'));
  try {
    const file = path.join(dir, 'out.png');
    const script = `import importlib.util,sys
spec=importlib.util.spec_from_file_location('g',sys.argv[1]);g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)
raw=b''.join(b'\\x00'+bytes([200,120,40])*3 for _ in range(2))
open(sys.argv[2],'wb').write(g.png(3,2,raw))`;
    execFileSync('python3', ['-I', '-c', script, path.join(here, 'lib/x11-grab.py'), file]);
    const png = fs.readFileSync(file);
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(png.readUInt32BE(16), 3);
    assert.equal(png.readUInt32BE(20), 2);
    assert.equal(png[25], 2, 'color type RGB');
    const idat = png.indexOf('IDAT');
    const rows = zlib.inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)));
    assert.deepEqual([...rows.subarray(0, 4)], [0, 200, 120, 40]);
    assert.equal(rows.length, 2 * (1 + 3 * 3));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});
