// Screen coordinates in device pixels, as offline-bars.mjs reads them from the emulator (1080 x 1920 at 480 dpi).
import assert from 'node:assert/strict';
import test from 'node:test';
import {problemsFor} from '../tests/android/offline-bars.mjs';

const online = {offline: false, side: 'bottom', screen: 1920, statusBar: 72, density: 3, page: 616, strip: 0,
  bottomBar: false, pill: {top: 1680, bottom: 1810}};
const offline = {...online, offline: true, page: 595, strip: 63};
const top = {side: 'top', pill: {top: 102, bottom: 252}};
const topOffline = {side: 'top', pill: {top: 165, bottom: 315}};

test('the page has the whole area under the status bar, less the strip while offline', () => {
  for (const seen of [online, offline, {...online, ...top}, {...offline, ...topOffline}]) assert.deepEqual(problemsFor(seen), []);
});

test("the space Chrome's bars took is reported", () => {
  // The readings from before patch 0140: with the bottom bar, without it, and back online.
  assert.match(problemsFor({...offline, page: 459, bottomBar: true}).join(), /136 dp lost.*bottom bar/);
  assert.match(problemsFor({...offline, page: 539}).join(), /56 dp lost/);
  assert.match(problemsFor({...online, page: 560}).join(), /56 dp lost/);
  // Waiting off screen counts too: going offline brought it in.
  assert.match(problemsFor({...online, bottomBar: true}).join(), /bottom bar/);
});

test('a missing strip, page or Island never passes', () => {
  assert.match(problemsFor({...offline, strip: 0, page: 616}).join(), /no "No internet connection" strip/);
  assert.match(problemsFor({...online, strip: 63, page: 595}).join(), /still there/);
  for (const page of [null, undefined, NaN]) assert.match(problemsFor({...online, page}).join(), /no page height/);
  assert.match(problemsFor({...online, pill: null}).join(), /no Island/);
  assert.match(problemsFor({...online, side: 'top'}).join(), /Island's top is at 1680, not 102/);
  assert.match(problemsFor({...online, pill: top.pill}).join(), /isn't at the bottom/);
});

test("an Island at the top stays clear of the strip's words, and goes back once online", () => {
  assert.match(problemsFor({...offline, ...top}).join(), /top is at 102, not 165/);
  assert.match(problemsFor({...online, ...topOffline}).join(), /top is at 165, not 102/);
});
