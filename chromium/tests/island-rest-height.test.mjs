import test from 'node:test';
import assert from 'node:assert/strict';
import {restingPillHeight} from './fork-steps/window-layout.mjs';

// Mac night 20261207-1419: the Studio's real pointer rested about 210 px below
// the top of the screen, inside the Island's 250 px proximity range, so the
// default Island swelled 2% and measured 44.8 px; shipping's size check
// (tabs-and-groups.feature:367) rounded that to 45 on both tries.
test('the size check divides the proximity swell back out, as the Island does', () => {
 assert.equal(Math.round(restingPillHeight({height:44.80115509033203,k:0.9,open:false})),44);
 assert.equal(restingPillHeight({height:50,k:0,open:false}),50);
});

test('an open shield or Spaces menu draws no swell, so nothing is divided out', () => {
 assert.equal(restingPillHeight({height:44,k:1,open:true}),44);
});
