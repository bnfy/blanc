'use strict';

// Settings can stay open for hours: its Update to Blanc 2 button follows the
// offer instead of what was true when the page opened.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'renderer', 'pages', 'settings.js'), 'utf8');
const start = source.indexOf("const check = document.getElementById('checkForUpdates');");
const end = source.indexOf('// ECS only. Poll while this settings document lives', start);
assert.ok(start > 0 && end > start);
// The block closes one brace more than it opens: the About section around it.
const run = new Function('document', 'window', 't', 'blanc2Offered', 'IntersectionObserver', `{ ${source.slice(start, end)}`);
const settle = async () => { for (let i = 0; i < 10; i += 1) await new Promise(setImmediate); };

function open({ offered = false } = {}) {
  const element = () => ({ hidden: true, disabled: false, textContent: '', listeners: {}, addEventListener(type, listener) { this.listeners[type] = listener; } });
  const row = element();
  const page = { checkForUpdates: element(), updateToBlanc2: element(), updateCheckStatus: element() };
  page.checkForUpdates.parentElement = row;
  const state = { offered, checks: 0, onCheck: () => {}, seen: null, reads: 0 };
  run(
    { getElementById: (id) => page[id] },
    { bowserPages: { settings: {
      get: async () => { state.reads += 1; if (state.offered === 'gone') throw new Error('gone'); return { blanc2Offered: state.offered }; },
      checkForUpdates: async () => { state.checks += 1; state.onCheck(); },
    } } },
    (key) => key,
    offered,
    class { constructor(callback) { state.show = (isIntersecting) => callback([{ isIntersecting }]); } observe(target) { assert.equal(target, row); } },
  );
  return { state, button: page.updateToBlanc2, check: page.checkForUpdates };
}

test('the button appears when the offer arrives after Settings opened', async () => {
  const { state, button } = open();
  assert.equal(button.hidden, true);
  state.offered = true;
  state.show(false);
  await settle();
  assert.equal(button.hidden, true, 'nothing is asked while the row is out of sight');
  state.show(true);
  await settle();
  assert.equal(button.hidden, false);
});

test('the button goes when a check finds the offer paused', async () => {
  const { state, button, check } = open({ offered: true });
  assert.equal(button.hidden, false);
  state.onCheck = () => { state.offered = false; };
  await check.listeners.click();
  assert.equal(state.checks, 1);
  assert.equal(button.hidden, true);
  assert.equal(check.disabled, false);
});

test('a page that is closing changes nothing', async () => {
  const { state, button } = open({ offered: true });
  state.offered = 'gone';
  state.show(true);
  await settle();
  assert.equal(button.hidden, false);
});
