// F58 Reader Mode on Android: the Island menu's Enter Reader Mode and Exit Reader Mode, as on the iPhone.
// The article stays open underneath, so its own page is read through its address.
import {Given, When, Then} from '@cucumber/cucumber';
import assert from 'node:assert/strict';
import {sleep} from '../support/device.mjs';

const PLACE = '({marker: window.marker, y: Math.round(scrollY)})';

// The menu offers the reader once the page has loaded and been looked at.
async function choose(device, entry) {
  await device.waitFor(async () => {
    device.tap({id: 'blanc_island_menu'});
    if (device.has({text: entry})) return true;
    device.back();
    return false;
  }, `the menu to offer ${entry}`, 10);
  device.tap({text: entry});
}

Given('a Reader Mode test article is open', async function () {
  await this.open('letters', '/article');
  await this.device.waitFor(async () => (await this.device.page('document.readyState')) === 'complete', 'the article to load');
  await this.device.page("window.marker = 'the same page'; scrollTo(0, 600)");
  this.before = await this.device.page(PLACE);
  assert.deepEqual(this.before, {marker: 'the same page', y: 600});
});

When('I enter Reader Mode for the test article', async function () {
  await choose(this.device, 'Enter Reader Mode');
  await this.device.waitFor(async () => (await this.device.reader("document.getElementById('title').textContent")) === 'Letters from a lighthouse',
    'the reader to show the article');
});

When('I exit Reader Mode for the test article', async function () {
  await choose(this.device, 'Exit Reader Mode');
  await this.device.waitFor(async () => (await this.device.reader()) === null, 'the reader to close');
});

When('I choose sepia Reader Mode with large sans-serif text', async function () {
  for (const [id, value] of [['theme', 'sepia'], ['font', 'sans'], ['size', '24']]) {
    await this.device.reader(`(() => { const c = document.getElementById('${id}'); c.value = '${value}'; c.dispatchEvent(new Event('change')); })()`);
  }
  sleep(1);
});

Then('the reader contains the article without hidden content or page scripts', async function () {
  const seen = await this.device.reader(`({text: document.getElementById('article').textContent, ran: window.ran ?? null,
    scripts: document.querySelectorAll('#article script, #article [onclick], #article [onerror]').length})`);
  assert.match(seen.text, /ships that passed/);
  assert.doesNotMatch(seen.text, /HIDDEN WORDS/);
  assert.equal(seen.ran, null);
  assert.equal(seen.scripts, 0);
});

Then('the original Reader Mode test document and scroll position are unchanged', async function () {
  assert.deepEqual(await this.device.page(PLACE), this.before);
});

Then('the reader remembers the chosen appearance', async function () {
  assert.deepEqual(await this.device.reader(`(() => { const {theme, font} = document.documentElement.dataset;
    return {theme, font, size: getComputedStyle(document.documentElement).getPropertyValue('--size').trim()}; })()`),
  {theme: 'sepia', font: 'sans', size: '24px'});
});
