// Exercise the fork renderer with a measured slot budget instead of a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import TabSections from '../blanc/island/tab-sections.js';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const source = read('blanc/island/renderer.js');
function section(start, end) {
  const from = source.indexOf(start), to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
}

function element() {
  const el = {
    className: '', children: [], dataset: {},
    style: {setProperty(key, value) { this[key] = value; }, getPropertyValue() { return ''; }},
    classList: {
      contains: name => el.className.split(' ').includes(name),
      add: name => { el.className += ' ' + name; },
      remove: name => { el.className = el.className.split(' ').filter(n => n !== name).join(' '); },
    },
    setAttribute(name, value) { this[name] = value; },
    addEventListener(name, callback) { this[name] = callback; },
    append(...nodes) { this.children.push(...nodes); },
    appendChild(node) { this.append(node); },
    replaceChildren(...nodes) { this.children = nodes; },
  };
  return el;
}

function render(tabs, activeTabId, islandTabIcons) {
  const row = element(), pill = element(), events = [];
  const state = {tabs, activeTabId, islandTabIcons, groups: [{id: 'work', color: '#aabbcc'}]};
  const buttons = () => row.children.flatMap(c => c.children);
  const context = vm.createContext({
    state, URL, TabSections, floatSurface: false, stripEl: element(),
    pillDots: row, islandPill: pill, pillShortcuts: element(), pillActions: element(), pillDomain: element(),
    document: {createElement: element, documentElement: element()},
    window: {innerWidth: 1200, browserAPI: {switchTab: id => events.push(id), openIsland: () => events.push('open')}},
    blancI18n: {t: (key, args) => key + ' ' + (args.title ?? args.count)},
    addressTruncated: () => false,
    pillOverflows: () => buttons().length > context.window.slots,
  });
  vm.runInContext([
    section('  function activeTab()', '  function glanceTab()'),
    section('  function faviconFallbackLabel', '  /** True when the pill'),
    section('  function fitIslandDots()', '  // Loading the interface fonts'),
    section('  const DOT_CAP =', '  // ---- Blanc Spaces mark'),
  ].join('\n'), context);
  const fit = (slots = 8) => {
    context.window.slots = slots;
    context.window.innerWidth = 500 + slots * 22;
    context.fitIslandDots();
  };
  fit();
  return {fit, row, pill, state, events, buttons};
}
const tab = (id, props) => ({id, url: 'https://example.test/', title: 'Tab ' + id, ...props});

test('the retired setting has no native reader, Settings control or renderer branch', () => {
  const patch = read('patches/0023-blanc-settings-remaining.patch');
  const native = read('blanc/browser/ui/blanc_prototype_ui.cc');
  assert.doesNotMatch(patch + native, /blanc\.island\.tab_icons|blancIslandTabIcons|kIslandTabIconsPref/);
  assert.match(native, /\.Set\("islandTabIcons", true\)/);
  assert.doesNotMatch(source, /islandTabIcons/);
});

for (const saved of [undefined, false, true]) {
  test('one pin well followed by open icons with legacy setting ' + saved, () => {
    const tabs = [tab('1', {pinned: true, private: true, favicon: 'data:image/png;base64,AA'}),
      tab('2', {groupId: 'work', isLoading: true}), tab('3', {groupId: 'work'})];
    const {fit, row, buttons, state, events} = render(tabs, '2', saved);
    assert.deepEqual(row.children.map(c => c.className), ['pin-dock-well', 'loose-tabs']);
    const [pin, loading, open] = buttons();
    assert.ok(pin.classList.contains('mini-pin-tile') && pin.classList.contains('private'));
    assert.equal(pin.children[0].style.backgroundImage, 'url("data:image/png;base64,AA")');
    assert.ok(loading.classList.contains('active') && loading.children[0].classList.contains('loading'));
    assert.equal(open.children[0].textContent, 'E');
    for (const button of buttons()) {
      assert.equal(button.style['--group-color'], button === pin ? undefined : '#aabbcc');
      assert.equal(button.children.length, 1);
      assert.ok(button.children[0].classList.contains('dot-peek'));
      assert.equal(button['aria-label'], 'dot.switchTo ' + button.dataset.tooltip);
    }
    pin.click({stopPropagation() { events.push('stop'); }});
    assert.deepEqual(events, ['stop', '1']);
    state.activeTabId = '1';
    fit();
    assert.ok(buttons()[0].classList.contains('active'));
    assert.equal(buttons().length, 3);
    const before = buttons()[0];
    tabs[0].blockedCount = 42;
    tabs[0].quiet = true;
    fit();
    assert.equal(buttons()[0], before, 'a quiet or shield update preserves the focused button');
  });
}

test('a pin in a group stays with its group, never a tile (V41)', () => {
  const tabs = [tab('p', {pinned: true}), tab('w1', {groupId: 'work'}), tab('wp', {pinned: true, groupId: 'work'}), tab('a'), tab('b')];
  const {fit, row, buttons, state} = render(tabs, 'a');
  const clusters = () => row.children.map(c => c.className.split(' ')[0] === 'pill-overflow' ? c.textContent
    : [c.className, ...c.children.map(b => b.dataset.tabId)]);
  // Its group isn't active: it is behind +N with the rest of the group.
  assert.deepEqual(clusters(), [['pin-dock-well', 'p'], ['loose-tabs', 'a', 'b'], '+2']);
  for (const active of ['w1', 'wp']) {
    state.activeTabId = active;
    fit();
    assert.deepEqual(clusters(), [['pin-dock-well', 'p'], ['loose-tabs', 'wp', 'w1'], '+2']);
    assert.ok(buttons()[1].classList.contains('loose-fav-btn') && !buttons()[1].classList.contains('mini-pin-tile'));
    assert.equal(buttons()[1].style['--group-color'], '#aabbcc');
  }
  // The tile keeps the section the person came from, whose last tab was a grouped pin.
  state.activeTabId = 'p';
  fit();
  assert.deepEqual(clusters(), [['pin-dock-well', 'p'], ['loose-tabs', 'wp', 'w1'], '+2']);
  // With no ungrouped pin there are no tiles at all.
  tabs.shift();
  state.activeTabId = 'wp';
  fit();
  assert.deepEqual(clusters(), [['loose-tabs', 'wp', 'w1'], '+2']);
});

test('the Island uses the orange 2 only on the Start Page and refreshes on same-title navigation', () => {
  const active = tab(1, {url: 'blanc://newtab/'});
  const {buttons, fit} = render([active], 1);
  const icon = () => buttons()[0].children[0];
  assert.ok(icon().classList.contains('start-page'));
  active.url = 'blanc://history/';
  fit();
  assert.ok(icon().classList.contains('internal'));
  active.url = 'blanc://newtab/';
  fit();
  assert.ok(icon().classList.contains('start-page'));
  active.isLoading = true;
  fit();
  assert.ok(icon().classList.contains('loading'));
  assert.ok(!icon().classList.contains('start-page'));
  Object.assign(active, {isLoading: false, url: 'https://example.test/', favicon: 'data:image/png;base64,AA'});
  fit();
  assert.equal(icon().style.backgroundImage, 'url("data:image/png;base64,AA")');
  assert.ok(!icon().classList.contains('start-page'));
});

test('the cap and slim fit retain the active tab and +N, then restore the full row', () => {
  const tabs = Array.from({length: 12}, (_, i) => tab(i, {pinned: i < 3}));
  const {fit, row, pill, buttons, events, state} = render(tabs, 11);
  const ids = () => buttons().map(b => b.dataset.tabId);
  assert.deepEqual(ids(), [0, 1, 2, 7, 8, 9, 10, 11]);
  assert.equal(row.children.at(-1).textContent, '+4');
  fit(2);
  assert.deepEqual(ids(), [0, 11]);
  assert.equal(row.children.at(-1)['aria-label'], 'pill.moreTabs 10');
  row.children.at(-1).click({stopPropagation() { events.push('stop'); }});
  assert.deepEqual(events, ['stop', 'open']);
  fit(0);
  assert.ok(pill.classList.contains('slim'));
  assert.deepEqual(ids(), [11]);
  assert.equal(row.children[0].className, 'loose-tabs');
  state.activeTabId = 2;
  fit(1);
  assert.deepEqual(ids(), [2]);
  assert.equal(row.children[0].className, 'pin-dock-well');
  fit();
  assert.equal(buttons().length, 8);
  assert.equal(pill.classList.contains('slim'), false);
});

test('the tab icons setting caps the row, and Off hides it with no +N', () => {
  const tabs = Array.from({length: 12}, (_, i) => tab(i, {pinned: i < 3}));
  const {fit, row, pill, buttons, state} = render(tabs, 11);
  const ids = () => buttons().map(b => b.dataset.tabId);
  state.islandTabIndicators = 3;
  fit();
  assert.deepEqual(ids(), [0, 1, 11]);
  assert.equal(row.children.at(-1).textContent, '+9');
  state.islandTabIndicators = 1;
  fit();
  assert.deepEqual(ids(), [11]);
  assert.equal(row.children.at(-1).textContent, '+11');
  state.islandTabIndicators = 0;
  fit();
  assert.deepEqual(row.children, [], 'no pin well, no icons and no +N');
  for (const saved of [undefined, null, 9, -1, 2.5, '4']) {
    state.islandTabIndicators = saved;
    fit();
    assert.equal(buttons().length, 8, String(saved));
    assert.equal(pill.classList.contains('slim'), false);
  }
  state.islandTabIndicators = 8;
  fit();
  assert.deepEqual(ids(), [0, 1, 2, 7, 8, 9, 10, 11]);
});

test('a pinned active tab keeps its slot under a small cap', () => {
  const tabs = Array.from({length: 6}, (_, i) => tab(i, {pinned: i < 2}));
  const {fit, row, buttons, state} = render(tabs, 1);
  state.islandTabIndicators = 1;
  fit();
  assert.deepEqual(buttons().map(b => b.dataset.tabId), [1]);
  assert.equal(row.children[0].className, 'pin-dock-well');
  assert.equal(row.children.at(-1).textContent, '+5');
});

test('Settings, the pref and the Island share one tab icons setting', () => {
  const patch = read('patches/0144-blanc-island-tab-indicators.patch');
  const native = read('blanc/browser/ui/blanc_prototype_ui.cc');
  assert.match(patch, /RegisterIntegerPref\("blanc\.island\.tab_indicators", 8\)/);
  assert.match(patch, /\+\s+\{"blanc\.island\.tab_indicators", settings_api::PrefType::kNumber\},/);
  assert.match(patch, /pref-key="blanc\.island\.tab_indicators"/);
  assert.match(patch, /\[1, 2, 3, 4, 5, 6, 7, 8\]/);
  assert.match(native, /\.Set\("islandTabIndicators", IslandTabIndicators\(browser->GetProfile\(\)\)\)/);
  assert.match(native, /kAppIconPref,\s+kIslandTabIndicatorsPref\}\)/, 'a change reaches open Islands at once');
  assert.match(native, /count >= 0 && count <= 8 \? count : 8/);
  assert.match(source, /const DOT_CAP = 8;/);
});
