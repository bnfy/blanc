'use strict';

// F64 Blanc Player's reduced role (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md).
// Scenarios run the development app as Player (@test-flavor-player). The
// first site is the fixture server's own address (127.0.0.1); the second is
// the same server under its insecure.test name, a different site.

const assert = require('node:assert/strict');
const { Given, When, Then } = require('@cucumber/cucumber');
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
  // Opened before anything else is handed over, so "then" means later.
  await waitForValue(() => this.call('playerRecentSites'), (rows) => rows.some((row) => row.site === '127.0.0.1'), 'the first site opened');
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

// ---- Links (F64-6 to F64-8) ----



Given('Blanc is installed', async function () {
  await this.call('playerSetBlancApps', [{ kind: 'blanc', id: 'test-blanc', running: false, frontRank: null }]);
  await this.call('playerBlancRequests');
});

async function playerPage(world, url) {
  return waitForValue(async () => ctx.app.windows().find((page) => page.url() === url), Boolean, `the page ${url}`);
}

async function addLink(page, id, href, target = null) {
  await page.evaluate(({ linkId, linkHref, linkTarget }) => {
    const link = document.createElement('a');
    link.id = linkId;
    link.href = linkHref;
    link.textContent = linkId;
    link.style.cssText = 'display:inline-block;padding:20px;font-size:20px';
    if (linkTarget) link.target = linkTarget;
    document.body.prepend(link);
  }, { linkId: id, linkHref: href, linkTarget: target });
}

When('I click a link on the page to the second site', async function () {
  this.secondUrl = secondSiteUrl('/player/linked');
  const page = await playerPage(this, this.playerUrl);
  await addLink(page, 'player-cross-site', this.secondUrl);
  // Player cancels this navigation, so the click mustn't wait for it.
  await page.click('#player-cross-site', { noWaitAfter: true });
});

When('the page sends itself to the second site', async function () {
  this.secondUrl = secondSiteUrl('/player/moved');
  const page = await playerPage(this, this.playerUrl);
  await page.evaluate((url) => { window.location.href = url; }, this.secondUrl);
});

When('the page opens a pop-up on the second site', async function () {
  this.secondUrl = secondSiteUrl('/player/popup');
  const page = await playerPage(this, this.playerUrl);
  await page.evaluate((url) => { window.open(url, 'player-popup', 'width=420,height=360'); }, this.secondUrl);
});

When('I click a new-tab link on the page to the first site', async function () {
  this.sameSiteUrl = firstSiteUrl('/player/same-site');
  const page = await playerPage(this, this.playerUrl);
  await addLink(page, 'player-same-site', this.sameSiteUrl, '_blank');
  await page.click('#player-same-site');
});

Then("Blanc was asked to open the second site's page", async function () {
  const requests = await waitForValue(() => this.call('playerBlancRequests'), (list) => list.length > 0, 'a request to Blanc');
  assert.deepEqual(requests, [{ kind: 'blanc', url: this.secondUrl }]);
});

Then('Blanc was asked to open nothing', async function () {
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.deepEqual(await this.call('playerBlancRequests'), []);
});

Then("the first site's window stayed on its page", async function () {
  await new Promise((resolve) => setTimeout(resolve, 500));
  const windows = await visibleWindows(this);
  assert.equal(windows.length, 1);
  assert.equal(windows[0].url, this.playerUrl);
});

Then("the first site's window shows the second site's page", async function () {
  await waitForValue(() => this.call('playerWindows'),
    (list) => list.some((entry) => entry.site === '127.0.0.1' && entry.url === this.secondUrl), 'the window on the second site');
});

Then("a pop-up window shows the second site's page", async function () {
  await waitForValue(async () => ctx.app.windows().find((page) => page.url() === this.secondUrl), Boolean, 'the pop-up');
});

Then('the first site\'s window shows that page, still with one page', async function () {
  const list = await waitForValue(() => this.call('playerWindows'),
    (all) => all.some((entry) => entry.site === '127.0.0.1' && entry.url === this.sameSiteUrl), 'the same-site page in the window');
  assert.equal(list.find((entry) => entry.site === '127.0.0.1').tabCount, 1);
});

// ---- The Island (F64-9 to F64-12) ----

const island = (world, site, options) => world.call('playerIsland', site, options);

Given("Blanc isn't installed", async function () {
  await this.call('playerSetBlancApps', []);
});

Given('Player has never opened a page', async function () {
  await this.call('playerResetFirstVisit');
});

Then('the Island shows only Back, Forward, Reload and the site', async function () {
  const state = await waitForValue(() => island(this, '127.0.0.1'),
    (value) => value?.flavor === 'player' && value.domain?.startsWith('127.0.0.1'), "Player's Island");
  assert.equal(state.flavor, 'player');
  assert.equal(state.navButtons, 3, 'Back, Forward and Reload');
  assert.doesNotMatch(state.text, /Blanc/, 'no app name and no Blanc button');
  assert.match(state.domain, /^127\.0\.0\.1(:\d+)?$/);
});

Then('the Island has no address field, tab dots, shield, Space mark, favorite, downloads or close button', async function () {
  const state = await island(this, '127.0.0.1');
  assert.deepEqual(
    { dots: state.dots, shield: state.shield, space: state.space, actions: state.actions, shortcuts: state.shortcuts },
    { dots: false, shield: false, space: false, actions: false, shortcuts: false },
  );
});

When('I choose Open Blanc in the recent-sites window', async function () {
  await this.call('playerHomeScript', `document.getElementById('openBlanc').click()`);
});

Then('Blanc was asked to come forward without a page', async function () {
  const requests = await waitForValue(() => this.call('playerBlancRequests'), (list) => list.length > 0, 'a request to Blanc');
  assert.deepEqual(requests, [{ kind: 'blanc', url: null }]);
});

Then('the line {string} shows under the Island', async function (lead) {
  const state = await waitForValue(() => island(this, '127.0.0.1'), (value) => value?.notice?.startsWith(lead), 'the first-visit line');
  assert.match(state.notice, /Your tabs, Favorites and Spaces stay in Blanc\./);
});

Then('the page kept the keyboard focus', async function () {
  const state = await island(this, '127.0.0.1');
  assert.equal(state.stripFocused, false, 'the line never takes focus');
});

When('I press {string} on that line', async function (label) {
  const state = await island(this, '127.0.0.1');
  assert.equal(state.noticeAction, label);
  await island(this, '127.0.0.1', { click: '#playerNoticeAction' });
});

Then('no line shows under the Island', async function () {
  await waitForValue(() => island(this, '127.0.0.1'), (value) => value && value.notice === null, 'the line gone');
});

Then("no line shows under the second site's Island", async function () {
  const state = await waitForValue(() => island(this, 'insecure.test'), (value) => value?.flavor === 'player', "the second site's Island");
  assert.equal(state.notice, null);
});

Then('no menu item answers New Tab, New Window, the address field, Reopen Closed Tab or a tab number', async function () {
  const accelerators = (await this.call('playerMenuAccelerators')).map((item) => item.accelerator.toLowerCase());
  for (const removed of ['cmdorctrl+t', 'cmdorctrl+n', 'cmdorctrl+l', 'cmdorctrl+shift+t', 'cmdorctrl+1', 'cmdorctrl+shift+n']) {
    assert.ok(!accelerators.includes(removed), `${removed} is in Player's menus`);
  }
});

Then("clicking the Island's site name opens nothing", async function () {
  await island(this, '127.0.0.1', { click: '#pillDomain' });
  await new Promise((resolve) => setTimeout(resolve, 400));
  const state = await island(this, '127.0.0.1');
  assert.equal(state.overlayMode, null);
});

// F64-24: a light Island was the brightest thing beside a film.
Then('the Island is dark with fully round ends in light mode', async function () {
  const { look } = await waitForValue(() => island(this, '127.0.0.1'),
    (value) => value?.flavor === 'player' && value.look.lightMode && value.domain?.startsWith('127.0.0.1'), "Player's Island in light mode");
  assert.equal(look.face, 'rgba(31, 31, 31, 0.94)');
  assert.equal(look.ink, 'rgb(245, 245, 245)');
  // Chromium computes `round` as superellipse(1).
  assert.equal(look.corner, 'superellipse(1)');
  assert.ok(look.radius >= look.height / 2, `a ${look.radius}px corner on a ${look.height}px Island`);
});

// ---- Recent sites and quitting (F64-13 to F64-17) ----

const homeRows = (world) => world.call('playerHomeScript', `[...document.querySelectorAll('.player-home-row')].map((row) => ({
  site: row.dataset.site,
  name: row.querySelector('.player-home-name').textContent,
  host: row.querySelector('.player-home-host').textContent,
}))`);

Given('Player has played no site', async function () {
  await this.call('playerResetRecentSites');
});

// A song or episode changing in the background isn't opening the site again.
Given("the first site's page then changes its title", async function () {
  await waitForValue(() => this.call('playerRecentSites'), (rows) => rows.length === 2, 'both sites opened');
  const page = await playerPage(this, this.playerUrl);
  await page.evaluate(() => { document.title = 'The next song'; });
  await new Promise((resolve) => setTimeout(resolve, 400));
});

When('Player is opened directly', async function () {
  // Let the recorded sites' debounced save reach disk, then start Player
  // with no address.
  await new Promise((resolve) => setTimeout(resolve, 600));
  await ctx.relaunch({ BLANC_TEST_FLAVOR: 'player' });
  await waitForValue(() => this.call('playerHomeState'), (state) => state?.visible === true, 'the recent-sites window');
});

Then('the recent-sites window lists the second site, then the first', async function () {
  const rows = await waitForValue(() => homeRows(this), (list) => Array.isArray(list) && list.length === 2, 'two rows');
  assert.deepEqual(rows.map((row) => row.site), ['insecure.test', '127.0.0.1']);
  assert.match(rows[1].host, /^127\.0\.0\.1:\d+$/);
});

Then('Player shows no site window', async function () {
  assert.deepEqual((await visibleWindows(this)).filter((entry) => entry.site), []);
});

When('I open the first site from the recent-sites window', async function () {
  await waitForValue(() => homeRows(this), (list) => Array.isArray(list) && list.length > 0, 'a row');
  await this.call('playerHomeScript', `document.querySelector('.player-home-row[data-site="127.0.0.1"] .player-home-open').click()`);
});

Then('Player shows one window, for the first site, on its home page', async function () {
  const home = `${ctx.fixturesBase}/`;
  await waitForValue(() => visibleWindows(this), (list) => list.length === 1 && list[0].url === home, `one window on ${home}`);
});

Then('the recent-sites window has closed', async function () {
  await waitForValue(() => this.call('playerHomeState'), (state) => state === null, 'the list closed');
});

When('I remove the second site from the recent-sites window', async function () {
  await waitForValue(() => homeRows(this), (list) => Array.isArray(list) && list.length === 2, 'two rows');
  await this.call('playerHomeScript', `document.querySelector('.player-home-row[data-site="insecure.test"] .player-home-remove').click()`);
});

Then('the recent-sites window lists only the first site', async function () {
  const rows = await waitForValue(() => homeRows(this), (list) => Array.isArray(list) && list.length === 1, 'one row');
  assert.equal(rows[0].site, '127.0.0.1');
  assert.deepEqual((await this.call('playerRecentSites')).map((row) => row.site), ['127.0.0.1']);
});

Then('the recent-sites window says {string}', async function (text) {
  const shown = await waitForValue(() => this.call('playerHomeScript', `(() => {
    const empty = document.getElementById('empty');
    return empty && !empty.hidden ? empty.textContent.trim() : null;
  })()`), Boolean, 'the empty line');
  assert.equal(shown, text);
});

Then('the recent-sites window offers no Open Blanc button', async function () {
  assert.equal(await this.call('playerHomeScript', `document.getElementById('openBlanc').hidden`), true);
});

Given('Player quits with its last window', async function () {
  await this.call('playerArmQuit');
});

When('I close every Player window', async function () {
  this.playerExited = new Promise((resolve) => ctx.app.process().once('exit', resolve));
  for (const entry of await visibleWindows(this)) await this.call('playerClose', entry.id);
  await this.call('playerCloseHome').catch(() => {});
});

Then('Player has quit', async function () {
  const code = await Promise.race([this.playerExited, new Promise((resolve) => setTimeout(() => resolve('still running'), 8000))]);
  assert.notEqual(code, 'still running');
});

// ---- Settings (F64-18, F64-19) ----

const settingsScript = (world, script) => world.call('playerSettingsScript', script);

When("I open Player's Settings", async function () {
  await this.call('playerOpenSettings');
  await waitForValue(() => settingsScript(this, `document.readyState === 'complete' && !!document.getElementById('sectionAbout')`), Boolean, "Player's Settings");
});

Then("Player's Settings shows Sites, Blocking, Permissions, Language and About", async function () {
  const shown = await waitForValue(() => settingsScript(this, `[...document.querySelectorAll('section')].filter((s) => !s.hidden).map((s) => s.id)`),
    (ids) => Array.isArray(ids) && ids.includes('sectionAbout'), 'the sections');
  for (const id of ['sectionSites', 'sectionBlocking', 'sectionPermissions', 'sectionLanguage', 'sectionAbout']) assert.ok(shown.includes(id), id);
  const version = await waitForValue(() => settingsScript(this, `document.getElementById('version').textContent`), Boolean, 'the version');
  assert.match(version, /\d+\.\d+\.\d+/);
});

Then("Player's Settings shows no Sync, Profiles, Spaces, Appearance or search settings", async function () {
  const ids = await settingsScript(this, `[...document.querySelectorAll('section')].map((s) => s.id)`);
  assert.deepEqual(ids.filter((id) => !['sectionSites', 'sectionBlocking', 'sectionPermissions', 'sectionOnePassword', 'sectionLanguage', 'sectionAbout'].includes(id)), []);
});

Then('no Settings sheet covers a site window', async function () {
  assert.equal(await this.call('playerSheetShown'), false);
});

Given("the first site's page has set a cookie", async function () {
  const page = await playerPage(this, this.playerUrl);
  await page.evaluate(() => { document.cookie = 'player-session=1; max-age=3600; path=/'; });
  assert.match(await page.evaluate(() => document.cookie), /player-session=1/);
});

When("I clear the first site's data in Player's Settings", async function () {
  await waitForValue(() => settingsScript(this, `!!document.querySelector('#sites .player-settings-row[data-site="127.0.0.1"] button')`), Boolean, "the first site's row");
  await settingsScript(this, `document.querySelector('#sites .player-settings-row[data-site="127.0.0.1"] button').click()`);
  await waitForValue(() => settingsScript(this, `document.querySelector('#sites .player-settings-row[data-site="127.0.0.1"] button').disabled`), Boolean, 'the data cleared');
});

Then("the first site's page has no cookie after a reload", async function () {
  const page = await playerPage(this, this.playerUrl);
  await page.reload();
  assert.doesNotMatch(await page.evaluate(() => document.cookie), /player-session=1/);
});

// ---- Blocking (F64-20) ----

Then("Player's View menu offers {string}", async function (label) {
  await waitForValue(() => this.call('playerMenuItem', 'player-ads'), (item) => item?.label === label, `the menu item "${label}"`);
});

When('I choose that menu item', async function () {
  await this.call('playerMenuItem', 'player-ads', { click: true });
});

Then('ads are allowed on {word}', async function (host) {
  await waitForValue(() => this.call('playerAdExceptions'), (hosts) => Array.isArray(hosts) && hosts.includes(host), `ads allowed on ${host}`);
});

// ---- Download and update lines (F64-21, F64-22) ----

When('a download from the page finishes', async function () {
  await waitForValue(() => island(this, '127.0.0.1'), (value) => value && value.notice === null, 'no line yet');
  await this.call('playerDownloadFinished', '127.0.0.1');
});

When('an update for Player has downloaded', async function () {
  await waitForValue(() => island(this, '127.0.0.1'), (value) => value && value.notice === null, 'no line yet');
  await this.call('playerUpdateReady');
});

Then('the line {string} shows under the Island with {string}', async function (text, action) {
  const state = await waitForValue(() => island(this, '127.0.0.1'), (value) => value?.notice === text, `the line "${text}"`);
  assert.equal(state.noticeAction, action);
});

Then('Player was asked to restart to update', async function () {
  await waitForValue(() => this.call('playerRestartRequests'), (count) => count === 1, 'the restart');
});

// ---- Review fixes (F64-1, F64-8, F64-23) ----

Then("the first site's window has nothing to go back to", async function () {
  assert.equal(await this.call('playerCanGoBack', '127.0.0.1'), false);
});

When('the page opens the second site in a new tab with a script', async function () {
  this.secondUrl = secondSiteUrl('/player/script-tab');
  const page = await playerPage(this, this.sameSiteUrl ?? this.playerUrl);
  await page.evaluate((url) => { window.open(url); }, this.secondUrl);
});

When("I close the first site's window", async function () {
  const list = await waitForValue(() => visibleWindows(this), (all) => all.length === 2, 'two site windows');
  await this.call('playerClose', list.find((entry) => entry.site === '127.0.0.1').id);
});

Then("only the second site's page is still running", async function () {
  const pages = await waitForValue(() => this.call('playerLivePages'), (urls) => Array.isArray(urls) && urls.length === 1, 'one live page');
  assert.equal(pages[0], this.secondUrl);
});
