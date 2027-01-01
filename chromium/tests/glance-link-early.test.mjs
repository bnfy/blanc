// Open Link in Glance from a Glance whose card has not been laid out yet. The
// host then knows the main page only from the native snapshot; the card's own
// record of it is still empty, and switching to that failed with "Tab no longer
// exists in this window." (Mac night 20261231-0700, glance.feature:378).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const host = fs.readFileSync(new URL('../blanc/island/host.js', import.meta.url), 'utf8');
function section(start, end) {
  const from = host.indexOf(start);
  assert.notEqual(from, -1, start);
  const to = host.indexOf(end, from);
  assert.notEqual(to, -1, end);
  return host.slice(from, to);
}

function harness({ area }) {
  const ctx = { calls: [], area, setTimeout() {} };
  vm.createContext(ctx);
  vm.runInContext(`
    var snapshot = { glanceTabId: '12', activeTabId: '11', tabs: [{ id: '11' }, { id: '12' }] };
    var glance = { nativeTabId: null, nativeMainId: null, tabId: null, mainId: null, generation: 0, closing: false };
    function glanceArea() { return area ? { x: 0, y: 0, width: 800, height: 600 } : null; }
    function glanceSay() {}
    function glanceTitle() { return ''; }
    function flushGlanceSave() {}
    function publishGlance() {}
    function refresh() {}
    async function request(method, args) {
      calls.push([method, ...(args ?? [])]);
      return method === 'createTab' ? { tabId: 13 } : true;
    }
  ` + section('  function nativeId(id) {', '\n\n') + section('  function syncGlance() {', '  function changeGlanceCard(') + `
    var api = {
      async setGlanceTab(id) { calls.push(['setGlanceTab', id]); return true; },
      ` + section('openLinkInGlance: async url => {', '    openGlanceAsTab:') + `
    };
    globalThis.run = () => { syncGlance(); return api.openLinkInGlance('https://example.test/'); };`, ctx);
  return ctx;
}

for (const area of [false, true]) {
  test(`a link opened from a Glance goes back to its main page ${area ? 'once the card is laid out' : 'before the card is laid out'}`, async () => {
    const ctx = harness({ area });
    assert.equal(await ctx.run(), true);
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.calls)), [
      ['closeGlance'], ['createTab', 'https://example.test/', false], ['switchTab', 11], ['setGlanceTab', '13'],
    ]);
  });
}
