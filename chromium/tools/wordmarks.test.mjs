import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, sep} from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {checkWordmarks} from './wordmarks.mjs';

test('the six approved Blanc wordmarks match their SHA-256 lock', () => {
  checkWordmarks();
});

test('a changed master or a missing pin fails the check', t => {
  const source = new URL('../../docs/design-system/wordmark/', import.meta.url);
  const temp = mkdtempSync(join(tmpdir(), 'blanc-wordmarks-'));
  t.after(() => rmSync(temp, {recursive: true, force: true}));
  const dir = pathToFileURL(temp + sep);
  cpSync(source, dir, {recursive: true});
  const name = 'blanc-wordmark-stacked-light.svg';
  const master = new URL(name, dir);
  const pins = new URL('wordmarks.lock.json', dir);
  writeFileSync(master, '<svg/>');
  assert.throws(() => checkWordmarks(dir), /stacked-light\.svg SHA-256 mismatch/);
  writeFileSync(master, readFileSync(new URL(name, source)));
  const lock = JSON.parse(readFileSync(pins, 'utf8'));
  delete lock[name];
  writeFileSync(pins, JSON.stringify(lock));
  assert.throws(() => checkWordmarks(dir), /stacked-light\.svg SHA-256 mismatch/);
});
