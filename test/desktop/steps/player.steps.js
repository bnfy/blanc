'use strict';

// F64 Blanc Player's reduced role (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md).
// Scenarios run the development app as Player (@test-flavor-player). The
// first site is the fixture server's own address (127.0.0.1); the second is
// the same server under its insecure.test name, a different site.

const assert = require('node:assert/strict');
const { When, Then } = require('@cucumber/cucumber');
const ctx = require('../support/context');
const { waitForValue } = require('../support/poll');

const firstSiteUrl = (pathname) => `${ctx.fixturesBase}${pathname}`;
const secondSiteUrl = (pathname) => {
  const url = new URL(pathname, ctx.fixturesBase);
  url.hostname = 'insecure.test';
  return url.href;
};
const visibleWindows = async (world) => (await world.call('playerWindows')).filter((entry) => entry.visible);

// How another app (Blanc 2.0's notice) hands Player an address on macOS.
async function handOff(url) {
  await ctx.app.evaluate(({ app }, link) => app.emit('open-url', { preventDefault() {} }, link), url);
}

When('Blanc hands Player a page on the first site', async function () {
  this.playerUrl = firstSiteUrl('/player/first');
  await handOff(this.playerUrl);
});

When('Blanc hands Player another page on the first site', async function () {
  this.playerUrl = firstSiteUrl('/player/other');
  await handOff(this.playerUrl);
});

When('Blanc hands Player a page on the second site', async function () {
  this.secondUrl = secondSiteUrl('/player/second');
  await handOff(this.secondUrl);
});

When('Player is launched with a page on the first site', async function () {
  this.playerUrl = firstSiteUrl('/player/cold');
  await ctx.relaunch({ BLANC_TEST_FLAVOR: 'player' }, { extraArgs: [this.playerUrl] });
});

When("the first site's window is minimized", async function () {
  const [entry] = await visibleWindows(this);
  await this.call('playerMinimize', entry.id);
  await waitForValue(() => this.call('playerWindows'),
    (all) => all.some((candidate) => candidate.id === entry.id && candidate.minimized), 'the window minimized');
});

Then('Player shows one window, for the first site, on that page', async function () {
  const all = await waitForValue(() => visibleWindows(this),
    (list) => list.length === 1 && list[0].url === this.playerUrl, `one window on ${this.playerUrl}`);
  assert.equal(all[0].site, '127.0.0.1');
  assert.equal(all[0].tabCount, 1);
  assert.match(all[0].title, /^127\.0\.0\.1 — /);
});

Then('Player shows one window, for the first site, on the other page', async function () {
  const all = await waitForValue(() => this.call('playerWindows'),
    (list) => list.filter((entry) => entry.site === '127.0.0.1').length === 1
      && list.find((entry) => entry.site === '127.0.0.1').url === this.playerUrl, `the first site's window on ${this.playerUrl}`);
  assert.equal(all.filter((entry) => entry.site === '127.0.0.1')[0].tabCount, 1);
});

Then('Player shows two windows, one for each site', async function () {
  const all = await waitForValue(() => visibleWindows(this),
    (list) => list.length === 2 && list.some((entry) => entry.url === this.secondUrl), 'two site windows');
  assert.deepEqual(all.map((entry) => entry.site).sort(), ['127.0.0.1', 'insecure.test']);
});

Then("the first site's window is not minimized", async function () {
  await waitForValue(() => this.call('playerWindows'),
    (list) => list.some((entry) => entry.site === '127.0.0.1' && !entry.minimized && entry.visible), 'the window restored');
});

When('I note the session file', async function () {
  this.sessionFileBefore = await this.call('playerSessionFile');
});

Then('Player has left the session file as it was', async function () {
  // Give a debounced save its chance, then check nothing was written.
  await new Promise((resolve) => setTimeout(resolve, 800));
  assert.deepEqual(await this.call('playerSessionFile'), this.sessionFileBefore);
});
