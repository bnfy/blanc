import test from 'node:test';
import assert from 'node:assert/strict';
import {settled} from './fork-steps/glance.mjs';

// Mac night 20261206-2129 (Chromium 160): shipping's narrow-window step read the
// Island 150 ms after each resize and took 2 dots while it was still fitting
// toward 3, so the case failed both ways round ("back to 2 dots" after the
// download went; "nothing gave way" on the rerun).
test('the Island counts as settled only once the same state reads back several times', async () => {
 const reads=[{dots:2},{dots:2},{dots:3},{dots:3},{dots:3},{dots:3}];
 let i=0;
 const value=await settled(async()=>reads[Math.min(i++,reads.length-1)],{interval:0,reads:3,timeout:1000});
 assert.deepEqual(value,{dots:3});
});

test('an Island that never settles fails with its last state', async () => {
 let n=0;
 await assert.rejects(settled(async()=>({dots:n++}),{interval:0,reads:3,timeout:20}),/did not settle; last: \{"dots":\d+\}/);
});
