'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const shieldModel = require('../../src/main/shield-model');
const { englishT: t } = require('../support/english-t');
const { connectionState, connectionFor, committedUrlOf, activeConnection } = shieldModel;
// The text builders take the interface translator; these tests read English.
const shieldChipState = (input) => shieldModel.shieldChipState({ ...input, t });
const shieldPopoverModel = (input) => shieldModel.shieldPopoverModel({ ...input, t });
const shieldProviderModel = (status, privateTab = false) => shieldModel.shieldProviderModel(status, privateTab, t);

const HTTP = 'https://www.theverge.com/article';

test('chip is hidden without a blockable host', () => {
  for (const url of ['blanc://newtab/', 'view-source:https://a.com/', '', null, 'devtools://x']) {
    assert.equal(shieldChipState({ url, blockedCount: 5, excepted: false, adblockEnabled: true }).mode, 'hidden');
  }
});

test('chip is quiet at zero blocked while protected', () => {
  const s = shieldChipState({ url: HTTP, blockedCount: 0, excepted: false, adblockEnabled: true });
  assert.deepEqual(s, { mode: 'quiet', count: 0, title: 'Blanc Blocker — protected, nothing blocked yet — click for site controls' });
});

test('chip counts while protected, singular at 1', () => {
  const many = shieldChipState({ url: HTTP, blockedCount: 12, excepted: false, adblockEnabled: true });
  assert.equal(many.mode, 'count');
  assert.equal(many.count, 12);
  assert.equal(many.title, 'Blanc Blocker — 12 ads & trackers blocked here — click for site controls');
  const one = shieldChipState({ url: HTTP, blockedCount: 1, excepted: false, adblockEnabled: true });
  assert.equal(one.title, 'Blanc Blocker — 1 ad or tracker blocked here — click for site controls');
});

test('chip is off when the site is excepted — site tooltip wins over global', () => {
  for (const adblockEnabled of [true, false]) {
    const s = shieldChipState({ url: HTTP, blockedCount: 0, excepted: true, adblockEnabled });
    assert.deepEqual(s, { mode: 'off', count: 0, title: 'Blanc Blocker off for this site — click for site controls' });
  }
});

test('chip is off with the global tooltip when blocking is off everywhere', () => {
  const s = shieldChipState({ url: HTTP, blockedCount: 0, excepted: false, adblockEnabled: false });
  assert.deepEqual(s, { mode: 'off', count: 0, title: 'Blanc Blocker is off everywhere — click for details' });
});

test('popover is null without a blockable host', () => {
  assert.equal(shieldPopoverModel({ url: 'blanc://settings/', blockedCount: 0, excepted: false, adblockEnabled: true }), null);
});

test('popover site variant, protection on, count lines', () => {
  const zero = shieldPopoverModel({ url: HTTP, blockedCount: 0, excepted: false, adblockEnabled: true });
  assert.deepEqual(zero, { variant: 'site', host: 'theverge.com', on: true, countLine: 'Nothing blocked on this page yet', connection: null });
  const one = shieldPopoverModel({ url: HTTP, blockedCount: 1, excepted: false, adblockEnabled: true });
  assert.equal(one.countLine, '1 ad or tracker blocked on this page');
  const many = shieldPopoverModel({ url: HTTP, blockedCount: 12, excepted: false, adblockEnabled: true });
  assert.equal(many.countLine, '12 ads & trackers blocked on this page');
});

test('popover site variant when excepted — even with global blocking off', () => {
  for (const adblockEnabled of [true, false]) {
    const v = shieldPopoverModel({ url: HTTP, blockedCount: 0, excepted: true, adblockEnabled });
    assert.deepEqual(v, { variant: 'site', host: 'theverge.com', on: false, countLine: 'Ads allowed on this site', connection: null });
  }
});

test('popover global-off variant when not excepted and blocking is off', () => {
  const v = shieldPopoverModel({ url: HTTP, blockedCount: 0, excepted: false, adblockEnabled: false });
  assert.deepEqual(v, { variant: 'global-off', host: 'theverge.com', on: false, countLine: 'Ad blocking is off everywhere', connection: null });
});

test('failed Blanc filtering shows recovery instead of a site switch or stale successful count', () => {
  for (const readiness of ['failed', 'unsupported']) {
    for (const excepted of [true, false]) {
      const model = shieldPopoverModel({
        url: HTTP, provider: 'blanc', readiness, excepted,
        blockedCount: 23, adblockEnabled: true, connection: 'https',
      });
      assert.equal(model.variant, 'recovery');
      assert.equal(model.on, false);
      assert.equal(model.connection, 'https');
      assert.match(model.countLine, /needs attention/i);
      assert.match(model.countLine, /settings.*recover/i);
      assert.doesNotMatch(model.countLine, /23|Ads allowed/);
      const disabled = shieldPopoverModel({
        url: HTTP, provider: 'blanc', readiness, excepted, adblockEnabled: false,
      });
      assert.equal(disabled.variant, 'recovery');
      assert.equal(disabled.on, false);
      assert.equal(disabled.countLine, 'Ad blocking is off everywhere');
    }
  }
});

test('uBO chip and popover count blocked requests without applying Blanc site exceptions', () => {
  for (const [blockedCount, noun] of [[0, 'requests'], [1, 'request'], [12, 'requests']]) {
    const input = { url: HTTP, blockedCount, adblockEnabled: true, provider: 'ublock-origin', connection: 'https' };
    const chip = shieldChipState({ ...input, excepted: true });
    const popover = shieldPopoverModel({ ...input, excepted: true });
    assert.deepEqual(chip, shieldChipState({ ...input, excepted: false }));
    assert.deepEqual(popover, shieldPopoverModel({ ...input, excepted: false }));
    assert.equal(chip.count, blockedCount);
    assert.equal(chip.mode, blockedCount ? 'count' : 'quiet');
    assert.match(chip.title, new RegExp(`${blockedCount} ${noun} blocked`));
    assert.equal(popover.variant, 'ublock');
    assert.equal(popover.countLine, `${blockedCount} ${noun} blocked on this page`);
    assert.equal(popover.connection, 'https');
  }
});

test('uBO popover distinguishes unavailable filtering and global disable from an empty block count', () => {
  const input = { url: HTTP, blockedCount: 17, excepted: true, provider: 'ublock-origin' };
  for (const readiness of ['initializing', 'failed', 'unsupported']) {
    const popover = shieldPopoverModel({ ...input, adblockEnabled: true, readiness });
    assert.equal(popover.variant, 'ublock');
    assert.match(popover.countLine, /needs attention/i);
    assert.doesNotMatch(popover.countLine, /17|Ads allowed/);
  }
  const disabled = shieldPopoverModel({ ...input, adblockEnabled: false, readiness: 'failed' });
  assert.equal(disabled.on, false);
  assert.equal(disabled.countLine, 'Ad blocking is off everywhere');
});

test('uBO still withholds site controls on internal pages', () => {
  assert.equal(shieldPopoverModel({ url: 'blanc://newtab/', provider: 'ublock-origin', adblockEnabled: true }), null);
  assert.equal(shieldChipState({ url: 'blanc://newtab/', provider: 'ublock-origin', adblockEnabled: true }).mode, 'hidden');
});

test('provider selection remains separate from the active blocker until restart in either direction', () => {
  for (const [active, selected, activeLabel, selectedLabel] of [
    ['blanc', 'ublock-origin', 'Blanc Blocker', 'uBlock Origin'],
    ['ublock-origin', 'blanc', 'uBlock Origin', 'Blanc Blocker'],
  ]) {
    const model = shieldProviderModel({ active, selected, restartPending: true, phase: 'ready', enabled: true, supported: true });
    assert.equal(model.active, active);
    assert.equal(model.selected, selected);
    assert.equal(model.disabled, false);
    assert.equal(model.ublockAvailable, true);
    assert.equal(model.canOpenUblock, active === 'ublock-origin');
    assert.match(model.detail, new RegExp(`${selectedLabel} selected`));
    assert.match(model.detail, /Restart Blanc to apply/);
    assert.match(model.detail, new RegExp(`${activeLabel} is still active`));
  }
});

test('pending restart preserves the running provider failure, disable, or startup state', () => {
  for (const [active, selected] of [['blanc', 'ublock-origin'], ['ublock-origin', 'blanc']]) {
    for (const [phase, enabled, expected] of [
      ['failed', true, /unavailable.*settings.*recover/i],
      ['unsupported', true, /unavailable.*settings.*recover/i],
      ['failed', false, /unavailable.*Blocking is off/],
      ['ready', false, /Blocking is off/],
      ['disabled', true, /Blocking is off/],
      ['initializing', true, /starting/],
    ]) {
      const model = shieldProviderModel({ active, selected, restartPending: true, supported: true, phase, enabled });
      assert.equal(model.active, active);
      assert.equal(model.selected, selected);
      assert.match(model.detail, /selected.*Restart Blanc to apply/);
      assert.match(model.detail, expected);
      assert.doesNotMatch(model.detail, /is (still )?active|protected/i);
    }
  }
});

test('unsupported uBO stays unavailable while the Blanc selection remains usable', () => {
  const model = shieldProviderModel({ active: 'blanc', selected: 'blanc', phase: 'ready', enabled: true, supported: false });
  assert.equal(model.disabled, false);
  assert.equal(model.ublockAvailable, false);
  assert.equal(model.canOpenUblock, false);
  assert.match(model.availability, /uBlock Origin is unavailable/);
  assert.equal(model.detail, 'Active');
  assert.match(model.scope, /Private tabs use Blanc Blocker/);
  assert.match(model.scope, /Each blocker keeps its own site settings/);
});

test('private shield stays with Blanc and cannot open or select the ordinary uBO provider', () => {
  for (const phase of ['ready', 'failed', 'unsupported']) {
    const model = shieldProviderModel({
      active: 'ublock-origin', selected: 'ublock-origin', supported: true,
      phase, enabled: true, restartPending: true,
    }, true);
    assert.equal(model.active, 'blanc');
    assert.equal(model.selected, 'blanc');
    assert.equal(model.disabled, true);
    assert.equal(model.ublockAvailable, false);
    assert.equal(model.canOpenUblock, false);
    assert.match(model.detail, /can’t load uBO in temporary private sessions/);
    assert.match(model.detail, /Blanc Blocker protects this tab/);
    assert.equal(model.availability, '');
    assert.equal(model.scope, '');
  }
});

test('original uBO controls require a ready provider but remain reachable when global blocking is off', () => {
  const status = { active: 'ublock-origin', selected: 'ublock-origin', supported: true, enabled: false };
  const disabled = shieldProviderModel({ ...status, phase: 'ready' });
  assert.equal(disabled.canOpenUblock, true);
  assert.match(disabled.detail, /Blocking is off/);
  for (const phase of ['initializing', 'failed', 'unsupported']) {
    assert.equal(shieldProviderModel({ ...status, phase }).canOpenUblock, false);
  }
  assert.match(shieldProviderModel({ ...status, enabled: true, phase: 'initializing' }).detail, /starting/);
  assert.match(shieldProviderModel({ ...status, phase: 'failed' }).detail, /unavailable/);
});

test('a failed uBO offers its restart only while blocking is on, never in a private tab', () => {
  const status = { active: 'ublock-origin', selected: 'ublock-origin', supported: true, enabled: true };
  assert.equal(shieldProviderModel({ ...status, phase: 'failed' }).canRestartUblock, true);
  for (const phase of ['ready', 'initializing', 'recovering', 'unsupported']) {
    assert.equal(shieldProviderModel({ ...status, phase }).canRestartUblock, false, phase);
  }
  assert.equal(shieldProviderModel({ ...status, enabled: false, phase: 'failed' }).canRestartUblock, false);
  assert.equal(shieldProviderModel({ ...status, active: 'blanc', phase: 'failed' }).canRestartUblock, false);
  assert.equal(shieldProviderModel({ ...status, phase: 'failed' }, true).canRestartUblock, false);
  assert.equal(shieldProviderModel(null).canRestartUblock, false);
});

test('missing provider status leaves the selector disabled without claiming uBO availability', () => {
  const model = shieldProviderModel(null);
  assert.equal(model.active, 'blanc');
  assert.equal(model.selected, 'blanc');
  assert.equal(model.disabled, true);
  assert.equal(model.ublockAvailable, false);
  assert.equal(model.canOpenUblock, false);
});

// ---- Connection derivation (design: 2026-08-08-site-info-in-shield-popover) ----

test('connectionState maps schemes, not security properties', () => {
  assert.equal(connectionState('https://example.com/a'), 'https');
  assert.equal(connectionState('https://www.example.com/'), 'https');
  assert.equal(connectionState('http://neverssl.com/'), 'http');
});

test('connectionState treats loopback HTTP as local', () => {
  for (const url of [
    'http://localhost:3000/',
    'http://sub.localhost/',
    'http://127.0.0.1:8080/',
    'http://127.15.2.9/',
    'http://[::1]:5173/',
  ]) {
    assert.equal(connectionState(url), 'local', url);
  }
});

test('connectionState is null where no scheme claim can be made', () => {
  for (const url of ['blanc://newtab/', 'file:///tmp/a.html', 'not a url', '', null, undefined]) {
    assert.equal(connectionState(url), null, String(url));
  }
});

test('connectionFor withholds any claim while loading', () => {
  assert.equal(connectionFor({ url: 'https://example.com/', isLoading: true }), null);
  assert.equal(connectionFor({ url: 'http://neverssl.com/', isLoading: true }), null);
  assert.equal(connectionFor({ url: 'https://example.com/', isLoading: false }), 'https');
  assert.equal(connectionFor({ url: null, isLoading: false }), null);
});

test('popover model carries a supplied connection through unmodified', () => {
  for (const connection of ['https', 'http', 'local', null]) {
    const model = shieldPopoverModel({
      url: 'https://www.example.com/x', blockedCount: 3,
      excepted: false, adblockEnabled: true, connection,
    });
    assert.equal(model.connection, connection, String(connection));
  }
});

test('popover model does not re-derive connection from the url', () => {
  // http url, but main supplied https — the model must not "correct" it.
  const model = shieldPopoverModel({
    url: 'http://neverssl.com/', blockedCount: 0,
    excepted: false, adblockEnabled: true, connection: 'https',
  });
  assert.equal(model.connection, 'https');
});

test('popover model still normalizes the host', () => {
  const model = shieldPopoverModel({
    url: 'https://www.example.com/x', blockedCount: 0,
    excepted: false, adblockEnabled: true, connection: 'https',
  });
  assert.equal(model.host, 'example.com');
});

// A view whose committed url is only readable when it is alive.
const fakeView = (url, { destroyed = false, throws = false } = {}) => ({
  webContents: {
    isDestroyed: () => destroyed,
    getURL() {
      if (throws) throw new Error('view is gone');
      return url;
    },
  },
});

test('committedUrlOf reads a live view and refuses a dead one', () => {
  assert.equal(committedUrlOf(fakeView('https://example.com/x')), 'https://example.com/x');
  assert.equal(committedUrlOf(fakeView('https://example.com/x', { destroyed: true })), null);
  assert.equal(committedUrlOf(fakeView('https://example.com/x', { throws: true })), null);
  assert.equal(committedUrlOf(fakeView('')), null);
  assert.equal(committedUrlOf({}), null);
  assert.equal(committedUrlOf(null), null);
  assert.equal(committedUrlOf(undefined), null);
});

test('activeConnection reads the value back out of the serialized list', () => {
  const tabs = [
    { id: 1, connection: 'http' },
    { id: 2, connection: 'https' },
    { id: 3, connection: null },
  ];
  assert.equal(activeConnection(tabs, 2), 'https');
  assert.equal(activeConnection(tabs, 3), null);
  assert.equal(activeConnection(tabs, 99), null);
  assert.equal(activeConnection([], 1), null);
  assert.equal(activeConnection(null, 1), null);
});

test('the active tab and the popover report the same connection', () => {
  // The payload-level invariant: within one broadcast, whatever the active
  // serialized tab claims is exactly what the popover claims. Both loaded and
  // loading, and for a view that cannot be read at all.
  const cases = [
    { view: fakeView('https://www.example.com/x'), isLoading: false, expect: 'https' },
    { view: fakeView('https://www.example.com/x'), isLoading: true, expect: null },
    { view: fakeView('http://neverssl.com/'), isLoading: false, expect: 'http' },
    { view: fakeView('http://localhost:3000/'), isLoading: false, expect: 'local' },
    { view: fakeView('https://www.example.com/x', { destroyed: true }), isLoading: false, expect: null },
    { view: fakeView('https://www.example.com/x', { throws: true }), isLoading: false, expect: null },
  ];
  for (const { view, isLoading, expect } of cases) {
    // What serializeTabs() puts on the payload.
    const serialized = [{ id: 7, connection: connectionFor({ url: committedUrlOf(view), isLoading }) }];
    // What activeShieldPopover() must consume — never a fresh derivation.
    const popover = shieldPopoverModel({
      url: 'https://www.example.com/x',
      blockedCount: 0,
      excepted: false,
      adblockEnabled: true,
      connection: activeConnection(serialized, 7),
    });
    assert.equal(serialized[0].connection, expect);
    assert.equal(popover.connection, serialized[0].connection);
  }
});

for (const fallback of ['manifest-v2-retired', 'ublock-unavailable']) test(`MV2 retirement identifies the effective blocker without a futile restart or loss of the saved choice (${fallback})`, () => {
  const state = { active: 'blanc', selected: 'ublock-origin', phase: 'ready', enabled: true, supported: false, fallback, restartPending: false };
  const model = shieldProviderModel(state);
  assert.equal(model.active, 'blanc'); assert.equal(model.selected, 'ublock-origin');
  assert.equal(model.choice, 'blanc'); assert.equal(model.restartPending, false);
  assert.match(model.detail, /Blanc Blocker is protecting/);
  assert.match(model.detail, /uBO settings are saved/);
  assert.match(model.detail, fallback === 'manifest-v2-retired' ? /engine can’t run/ : /isn’t available in this build/);
  assert.equal(model.canOpenUblock, false); assert.equal(model.ublockAvailable, false);
  for (const update of [{ enabled: false }, { phase: 'initializing' }, { phase: 'failed' }]) {
    assert(!shieldProviderModel({ ...state, ...update }).detail.includes('is protecting'));
  }
  const privateTab = shieldProviderModel(state, true);
  assert.equal(privateTab.choice, 'blanc'); assert(!privateTab.detail.includes('settings are saved'));
});

const RESTARTING = 'uBlock Origin is restarting. New requests are paused.';
test('a restarting uBO has its own chip, popover and chooser state', () => {
  const input = { url: HTTP, blockedCount: 4, adblockEnabled: true, provider: 'ublock-origin', readiness: 'recovering' };
  assert.deepEqual(shieldChipState(input), { mode: 'restarting', count: 0, title: RESTARTING });
  assert.equal(shieldPopoverModel(input).countLine, RESTARTING);
  assert.equal(shieldProviderModel({ active: 'ublock-origin', selected: 'ublock-origin', phase: 'recovering', enabled: true }).detail, RESTARTING);
  // With blocking switched off nothing is paused; the off state stays.
  assert.equal(shieldChipState({ ...input, adblockEnabled: false }).mode, 'off');
  assert.equal(shieldPopoverModel({ ...input, adblockEnabled: false }).countLine, 'Ad blocking is off everywhere');
});
