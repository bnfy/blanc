import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {checkMarkup} from './trusted-markup.mjs';

const island = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../blanc/island');
const read = file => fs.readFileSync(path.join(island, file), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

function load(file) {
  const window = {};
  vm.runInNewContext(read(file), {window, URL}, {filename: file});
  return window;
}

test('the host loads its frozen helpers before host.js', () => {
  const html = read('host.html');
  const start = html.indexOf('<script src="host.js" defer>');
  assert.ok(start > 0);
  const beforeHost = html.slice(0, start);
  for (const [file, name] of Object.entries({
    'island-hover-open': 'IslandHoverOpen', 'island-proximity': 'IslandProximity',
    'island-autohide': 'IslandAutoHide', 'glance-card': 'GlanceCard', 'whats-new': 'WhatsNew',
    'clean-link': 'CleanLink', 'invite-friend': 'InviteFriend', 'site-security': 'SiteSecurity',
    'tab-switcher': 'TabSwitcher',
  })) {
    assert.ok(beforeHost.includes(`<script src="${file}.js" defer>`), file);
    const helper = load(file + '.js')['Blanc' + name];
    assert.ok(helper && Object.isFrozen(helper), name);
  }
});

test('the Island and its sheets load their bridge and language before the catalog', () => {
  const scripts = file => [...read(file).matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  for (const page of ['index', 'overlay', 'permission'])
    assert.deepEqual(scripts(page + '.html').slice(0, 3), ['adapter.js', 'ui-language.js', 'strings.js'], page);
  for (const page of ['history', 'downloads', 'tab-import', 'tab-handoff', 'shortcuts'])
    assert.deepEqual(scripts(`pages/${page}.html`).slice(0, 3), ['sheet-adapter.js', '../ui-language.js', 'strings.js'], page);
});

test('hardened scripts accept only their packaged static markup', () => {
  for (const file of ['overlay.js', 'renderer.js', 'vertical-tabs.js']) {
    const source = read(file);
    const allowed = checkMarkup(source);
    let rule;
    const stop = Error('captured');
    assert.throws(() => vm.runInNewContext(source, {trustedTypes: {createPolicy(name, rules) {
      assert.equal(name, 'blanc-static-' + file.slice(0, -3));
      rule = rules.createHTML;
      throw stop;
    }}}), e => e === stop);
    for (const markup of allowed) assert.equal(rule(markup), markup, file);
    for (const bad of ['<img src=x onerror=alert(1)>', '<svg onload=alert(1)></svg>', 'page title'])
      assert.throws(() => rule(bad), /Unapproved static markup/, file);
  }
});

test('hover opens only after a deliberate entry and dwell, then rearms on exit', () => {
  const hover = load('island-hover-open.js').BlancIslandHoverOpen;
  assert.equal(hover.HOVER_OPEN_DWELL_MS, 300);
  assert.deepEqual(plain(hover.initialHoverState()), {inside: false, armed: true, dwelling: false});
  const bools = [false, true];
  for (const inside of bools) for (const armed of bools) for (const dwelling of bools) {
    const state = {inside, armed, dwelling};
    const check = (event, next, effect = null) =>
      assert.deepEqual(plain(hover.hoverStep(state, event)), {state: next, effect}, JSON.stringify({state, event}));
    const cancel = dwelling ? 'cancel' : null;
    check({type: 'other'}, state);
    check({type: 'ineligible'}, {inside, armed: false, dwelling: false}, cancel);
    const open = inside && dwelling;
    check({type: 'fired'}, {inside, armed: armed && !open, dwelling: false}, open ? 'open' : null);
    for (const eligible of bools) for (const buttonsDown of bools) for (const sampled of bools) {
      const move = {type: 'move', eligible, buttonsDown, sampled};
      check({...move, inside: false}, {inside: false, armed: true, dwelling: false}, cancel);
      const over = {...move, inside: true};
      const blocked = !eligible || buttonsDown;
      const disarmed = {inside: true, armed: false, dwelling: false};
      if (!inside && armed && !blocked && !sampled)
        check(over, {inside: true, armed: true, dwelling: true}, 'start');
      else if (!inside) check(over, disarmed);
      else if (blocked && dwelling) check(over, disarmed, 'cancel');
      else check(over, state);
    }
  }
  const rect = {x: 0, y: 0, width: 10, height: 10};
  for (const [point, expected] of [[{x: 5, y: 5}, true], [{x: 11, y: 5}, false], [null, false], [{x: 10, y: 10}, true]])
    assert.equal(hover.pointInRect(point, rect), expected);
  assert.equal(hover.pointInRect({x: 0, y: 0}, {...rect, width: 0}), false);
});

test('floating controls follow the pill off macOS and bounds clip to the window', () => {
  const hide = load('island-autohide.js').BlancIslandAutoHide;
  assert.deepEqual([hide.FLOAT_SIDE_PX, hide.FLOAT_BOTTOM_PX, hide.SLIDE_OUT_MS], [20, 24, 200]);
  for (const platform of ['darwin', 'linux', 'win32']) for (const autoHide of [false, true]) {
    const views = pill => ({pill, controls: pill && platform !== 'darwin', menu: pill && platform !== 'darwin'});
    for (const style of ['float', 'push', undefined])
      assert.deepEqual(plain(hide.floatViewsWanted({autoHide, style, platform})), views(autoHide && style === 'float'));
    for (const islandVisible of [false, true])
      assert.deepEqual(plain(hide.floatViewsShown({floating: autoHide, islandVisible, platform})), views(autoHide && islandVisible));
  }
  const pill = {x: 400, y: 12, width: 420, height: 44};
  const wide = {...pill, x: -10, width: 2000};
  for (const [windowWidth, windowHeight] of [[1200, 800], [300, 40]]) {
    const bounds = rect => plain(hide.floatViewBounds(rect, {windowWidth, windowHeight, side: 20, bottom: 24}));
    assert.deepEqual(bounds(pill), windowWidth === 300 ? null : {x: 380, y: 0, width: 460, height: 80});
    assert.deepEqual(bounds(wide), {x: 0, y: 0, width: windowWidth, height: Math.min(windowHeight, 80)});
    for (const invalid of [null, {...pill, width: 0}, {x: NaN, y: 0, width: 1, height: 1}])
      assert.equal(bounds(invalid), null);
  }
});

test('/copy clean removes trackers but preserves other parameters, fragments and non-web addresses', () => {
  const clean = load('clean-link.js').BlancCleanLink;
  assert.deepEqual(Object.keys(clean).sort(), ['cleanLink', 'cleanLinkForCopy']);
  for (const [url, expected] of [
    ['https://example.com/a?utm_source=x&id=1#top', 'https://example.com/a?id=1#top'],
    ['https://example.com/?%75tm_medium=y&fbclid=z', 'https://example.com/'],
    ['http://example.com/p?keep=1&gclid=2', 'http://example.com/p?keep=1'],
    ['https://example.com/#?utm_source=fragment'], ['file:///Users/me/page.html'],
    ['chrome://settings/'], ['not a url'], ['https://example.com/plain'],
  ]) assert.equal(clean.cleanLinkForCopy(url), expected ?? url, url);
});

test('/invite translates the message and encodes a recipient-free mailto with CRLF', () => {
  const invite = load('invite-friend.js').BlancInviteFriend;
  assert.deepEqual(Object.keys(invite).sort(), ['INVITE_URL', 'inviteFriend', 'inviteMailto', 'inviteMessage']);
  assert.equal(invite.INVITE_URL, 'https://blanc.day/?ref=invite');
  const t = (key, values) => `${key}${values ? JSON.stringify(values) : ''}\n&?é`;
  const message = invite.inviteMessage(t);
  assert.deepEqual(plain(message), {
    subject: t('invite.email.subject'),
    body: [t('invite.email.greeting'), t('invite.email.pitch'), t('invite.email.link', {url: invite.INVITE_URL})].join('\n\n'),
  });
  const encode = value => encodeURIComponent(value).replaceAll('%0A', '%0D%0A');
  assert.equal(invite.inviteMailto(message), `mailto:?subject=${encode(message.subject)}&body=${encode(message.body)}`);
});

// Rail hover previews (fork): while the host shows hover cards, rail rows
// leave their tooltip to the card, so the system tooltip and the card never
// show together. The host sets data-rail-previews="on" on the strip's root.
test('rail rows drop their tooltip while hover previews are on', () => {
  const rail = read('vertical-tabs.js');
  const guard = "document.documentElement.dataset.railPreviews !== 'on'";
  assert.ok(rail.includes(`if (${guard}) primary.title = tab.pageTitle || title;`));
  assert.ok(rail.includes(`if (primary && !primary.hasAttribute('title') && ${guard}) {`));
  // A renamed pin tile (#1915) only extends a tooltip already set, so it adds
  // none while previews are on.
  assert.ok(rail.includes('if (primary.title && tab.pinned && !tab.groupId && tab.pageTitle && tab.pageTitle !== title) primary.title = '));
  assert.equal(rail.match(/primary\.title = /g)?.length, 3, 'no other assignment');
});

test('a finished download clears by itself after a short hold (owner, 2026-12-14)', () => {
  const js = read('renderer.js');
  // Held full for the check and a few seconds more, then a short fade.
  assert.match(js, /const DL_CHECK_MS = 3000;\n {2}const DL_HOLD_MS = 8000;\n {2}const DL_FADE_MS = 240;/);
  // The hold starts once per held state, fades, then acknowledges the
  // downloads as opening them would; anything else (a new download, a click)
  // cancels it.
  assert.match(js, /if \(heldFull && !holdTimer\) \{\n\s+holdTimer = setTimeout\(\(\) => \{\n\s+downloadsBtn\.classList\.add\('dl-leaving'\);\n\s+holdTimer = setTimeout\(\(\) => window\.browserAPI\.acknowledgeDownloads\(\), DL_FADE_MS\);\n\s+\}, DL_HOLD_MS\);\n\s+\} else if \(!heldFull\) \{\n\s+clearTimeout\(holdTimer\);\n\s+holdTimer = null;\n\s+downloadsBtn\.classList\.remove\('dl-leaving'\);/);
  const css = read('styles.css');
  assert.match(css, /\.pill-download\.dl-leaving \{ opacity: 0; transition: opacity 240ms ease; \}/);
  const reduced = css.slice(css.indexOf('.pill-download .dl-wave { animation: none; }'));
  assert.match(reduced.slice(0, 200), /\.pill-download\.dl-leaving \{ transition: none; \}/);
});
