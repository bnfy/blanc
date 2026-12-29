import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {EnvironmentStop} from '../tests/lib/render-guard.mjs';

const read = file => fs.readFileSync(new URL('../blanc/island/' + file, import.meta.url), 'utf8');
const source = read('extensions.js');
const html = read('host.html').split('<section id="extensionsPanel"')[1].split('<section id="splitHeaders"')[0];
const messages = JSON.parse(read('../fork-strings.json'));
const tick = () => new Promise(resolve => setImmediate(resolve));
const caps = {canToggle: true, canRemove: true, canAllowPrivate: true, canChangeSiteAccess: true};
const entry = (name, extra = {}) => ({id: name.toLowerCase(), name, on: true, status: 'on', runnable: true,
  capabilities: caps, source: 'unpacked', icon: '', ...extra});
const attention = (name, reason) => entry(name, {reason, status: 'attention', on: false, runnable: false});
const info = (description, extra = {}) => ({version: '1', warnings: [], description, privateAllowed: false,
  siteAccess: null, capabilities: caps, ...extra});

// Only the DOM operations the controller uses. Clicks bubble from the actual
// generated buttons, so dispatching on a row exercises a different path.
class Element {
  constructor(tag, document) {
    this.tag = tag;
    this.document = document;
    this.dataset = {};
    this.attributes = {};
    this.listeners = {};
    this.children = [];
    const classes = new Set();
    this.classList = {contains: key => classes.has(key),
      toggle: (key, on) => on ? classes.add(key) : classes.delete(key)};
  }
  get textContent() { return this.children.map(c => typeof c === 'string' ? c : c.textContent).join(''); }
  set textContent(text) { this.replaceChildren(String(text)); }
  append(...children) {
    for (const child of children) {
      if (typeof child !== 'string') child.parent = this;
      this.children.push(child);
    }
  }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  getAttribute(name) { return this.attributes[name]; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  focus() { this.document.activeElement = this; this.fire('focusin'); }
  scrollIntoView(options) { this.scrolled = options; }
  fire(type, init = {}) {
    const event = {target: this, preventDefault() {}, stopPropagation() { this.stop = true; }, ...init};
    for (let el = this; el && !event.stop; el = el.parent) el.listeners[type]?.(event);
  }
  matches(selector) {
    if (selector === '[data-extension-id]') return !!this.dataset.extensionId;
    if (selector.startsWith('.')) return this.className?.split(' ').includes(selector.slice(1));
    if (selector.startsWith('[data-control=')) return this.dataset.control === selector.split('"')[1];
    if (selector.startsWith('button:enabled')) return this.tag === 'button' && !this.disabled;
    return false;
  }
  closest(selector) { return this.matches(selector) ? this : this.parent?.closest(selector); }
  querySelectorAll(selector) {
    return this.children.filter(c => typeof c !== 'string').flatMap(child =>
      [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0]; }
  contains(target) { return target === this || this.children.some(c => typeof c !== 'string' && c.contains(target)); }
}

function harness(items, {narrow = false, respond, language = 'en'} = {}) {
  const calls = [], timers = new Map(), frames = [];
  const elements = new Map();
  const document = {createElement: tag => new Element(tag, document),
    getElementById: id => elements.get(id) || panel.list.querySelectorAll('[data-extension-id]').find(el => el.id === id)};
  for (const [, tag, id] of ('<section id="extensionsPanel"' + html).matchAll(/<([a-z0-9]+) [^>]*?\bid="([^"]+)"/g)) {
    const el = document.createElement(tag);
    el.id = id;
    elements.set(id, el);
  }
  const window = {};
  vm.runInNewContext(source, {window, document, URL,
    matchMedia: () => ({matches: narrow, addEventListener() {}}),
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; }, clearTimeout(fn) { timers.delete(fn); },
    requestAnimationFrame(fn) { frames.push(fn); }});
  const state = {tabId: 7, navigation: 'first', items};
  const request = async (method, args = []) => {
    calls.push([method, ...args]);
    const result = respond?.(method, args);
    if (result !== undefined) return result;
    if (method === 'extensionsList') return {...state, items: [...state.items]};
    if (method === 'extensionDetail') return info('Details for ' + args[0]);
    return {done: true};
  };
  const t = (key, values) => messages[key][language].replace(/\{(\w+)\}/g, (_, name) => values[name]);
  const panel = new window.BlancExtensions({request, refreshGeometry() {}, back(mode) { calls.push(['back', mode]); },
    close: async focus => { calls.push(['close', focus]); panel.hide(); },
    i18n: () => ({t, applyDocument() {}})});
  panel.panel.append(panel.panelBack, panel.listBack, panel.search, panel.list, panel.detail);
  panel.detail.append(panel.content);
  const key = (key, args) => panel.search.fire('keydown', {key, ...args});
  const rows = () => panel.list.querySelectorAll('[data-extension-id]');
  const control = name => panel.content.querySelector('[data-control="' + name + '"]');
  return {panel, state, calls, rows, key, control, document, frames, timers,
    input(value) { panel.search.value = value; panel.search.fire('input'); },
    async debounce() {
      assert.equal(timers.size, 1);
      const [[fn, ms]] = timers;
      assert.equal(ms, 350);
      timers.delete(fn);
      await fn();
    }};
}

test('attention first, then extensions and themes, sorted by name with the first issue selected', async () => {
  const {panel, rows, control} = harness([entry('Zoo'), entry('Cloud', {theme: true, active: true, runnable: false}),
    attention('Files', 'corrupted'), entry('Alpha', {on: false, runnable: false, status: 'off'}),
    attention('Approval', 'permissions'), attention('Harm', 'blocklisted'),
    attention('Legacy', 'unsupported'), attention('Work', 'policy')]);
  await panel.show();
  assert.deepEqual(panel.list.querySelectorAll('.extension-section').map(el => el.textContent),
    ['Needs attention', 'Extensions', 'Themes']);
  assert.deepEqual(rows().map(row => row.dataset.extensionId),
    ['approval', 'files', 'harm', 'legacy', 'work', 'alpha', 'zoo', 'cloud']);
  assert.deepEqual(rows().map(row => row.querySelector('.extension-status').textContent),
    ['Needs approval', 'Needs repair', 'Blocked', 'Unsupported', 'Managed', 'Off', 'On', 'Active']);
  assert.equal(panel.search.getAttribute('aria-activedescendant'), 'extension-approval');
  assert.equal(rows()[0].getAttribute('aria-selected'), 'true');
  assert.equal(control('review').textContent, 'Review…');
  for (const [id, reason] of [['approval','permissions'], ['files','corrupted'], ['harm','blocklisted'],
    ['legacy','unsupported'], ['work','policy']]) {
    await panel.select(id);
    assert.equal(panel.content.querySelector('.extension-banner').textContent.startsWith(messages['extensions.banner.' + reason].en), true);
    assert.equal(!!control('repair'), reason === 'corrupted');
    assert.equal(!!control('review'), reason === 'permissions');
  }
});

test('terminated extensions offer Reload and respect toggle policy in every language', async () => {
  for (const language of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) {
    const t = key => messages['extensions.' + key][language];
    const {panel, rows, control, calls} = harness([attention('Stopped', 'crashed')], {language});
    await panel.show();
    assert.equal(rows()[0].querySelector('.extension-status').textContent, t('status.crashed'));
    assert.equal(panel.content.querySelector('.extension-banner').textContent, t('banner.crashed') + t('reload'));
    assert.equal(control('reload').disabled, false);
    control('reload').fire('click');
    assert.deepEqual(calls.at(-1), ['fixExtension', 'stopped']);
    await tick();
    control('setExtensionEnabled').fire('click');
    assert.deepEqual(calls.at(-1), ['setExtensionEnabled', 'stopped', true]);
    await tick();
    const managed = harness([attention('Locked', 'crashed')], {language,
      respond: method => method === 'extensionDetail' ? info('', {
        capabilities: {...caps, canToggle: false, canToggleReason: 'Your organization manages this setting.'},
      }) : undefined});
    await managed.panel.show();
    assert.equal(managed.control('reload').disabled, true);
    assert.equal(managed.control('reload').title, t('error.managed'));
    assert.equal(managed.control('setExtensionEnabled').disabled, true);
  }
});

test('an unpacked private reload warns first, then offers the developer fix in each language', async () => {
  const id = 'b'.repeat(32);
  for (const language of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) {
    const t = key => messages['extensions.' + key][language];
    const item = entry('Local', {id, warnPrivateReload: true});
    const {panel, rows, control, calls, state} = harness([item], {language});
    await panel.show();
    const described = button => panel.content.querySelectorAll('.extension-footnote')
      .find(node => node.id === button.getAttribute('aria-describedby'))?.textContent;
    assert.equal(described(control('setExtensionPrivate')), t('privateReload'));
    assert.equal(control('setExtensionPrivate').disabled, false);
    state.items = [{...item, warnPrivateReload: false}];
    await panel.update();
    assert.equal(control('setExtensionPrivate').getAttribute('aria-describedby'), undefined);
    state.items = [{...attention('Local', 'developer'), id}];
    await panel.update();
    assert.equal(rows()[0].querySelector('.extension-status').textContent, t('status.developer'));
    assert.equal(panel.content.querySelector('.extension-banner').textContent, t('banner.developer') + t('chrome'));
    control('repair').fire('click');
    await tick();
    assert.deepEqual(calls.at(-1), ['createTab', 'chrome://extensions/?id=' + id]);
  }
});

test('capability refusals explain the affected control and preserve the checked state', async () => {
  const native = read('../browser/ui/blanc_prototype_ui.cc');
  const english = key => messages['extensions.error.' + key].en;
  for (const language of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) {
    const {panel, control} = harness([entry('A', {on: false, runnable: false, status: 'off'})], {language,
      respond: method => method === 'extensionDetail' ? info('Details', {
        privateAllowed: true, siteAccess: {current: 'click', options: ['click']},
        capabilities: {canToggle: false, canToggleReason: 'Developer mode is off.',
          canRemove: false, canRemoveReason: english('managed'),
          canAllowPrivate: false, canAllowPrivateReason: english('private'),
          canChangeSiteAccess: false, canChangeSiteAccessReason: english('off')},
      }) : undefined});
    await panel.show();
    for (const key of ['managed', 'private', 'off', 'repair', 'unsupported', 'blocked', 'noHosts',
      'fixedAccess', 'siteSetting', 'page', 'setting']) {
      assert.ok(native.includes('"' + english(key) + '"'), key);
      assert.equal(panel.nativeMessage(english(key)), messages['extensions.error.' + key][language]);
    }
    for (const [method, key] of [['setExtensionEnabled', 'status.developer'], ['setExtensionPrivate', 'error.private'],
      ['setExtensionSiteAccess', 'error.off']]) {
      const button = control(method);
      assert.equal(button.disabled, true);
      const note = button.closest('.extension-setting').querySelector('.extension-footnote');
      assert.equal(note.id, button.getAttribute('aria-describedby'));
      assert.equal(note.textContent, messages['extensions.' + key][language]);
    }
    assert.equal(control('setExtensionPrivate').getAttribute('aria-checked'), 'true');
    assert.equal(control('remove').title, messages['extensions.error.managed'][language]);
  }
});

test('the Site access arrow is drawn in the theme ink with the text\'s inset', async () => {
  const css = read('extensions.css');
  const pad = css.match(/#extensionsPanel \.extension-access \{[^}]*appearance: none;[^}]*padding: 5px (\d+)px 5px (\d+)px/);
  assert.ok(pad, 'the select draws no native arrow and pads both sides');
  const arrow = css.match(/\.extension-access-holder::after \{[^}]*right: (\d+)px; width: (\d+)px;[^}]*background: var\(--secondary\)[^}]*mask:/);
  assert.ok(arrow, 'the holder draws the chevron in the secondary ink');
  assert.equal(Number(arrow[1]), Number(pad[2]), 'the arrow sits as far from the right edge as the text from the left');
  assert.ok(Number(pad[1]) >= Number(arrow[1]) + Number(arrow[2]) + 6, 'text never runs under the arrow');
  assert.match(css, /\.extension-access-holder:has\(:disabled\)::after \{ opacity: \.55; \}/);
  assert.match(source, /holder\.append\(select\);\s+setting\(this\.t\('access'\), select, 'canChangeSiteAccess', '', holder\)/);
});

test('fallback letters and switch tracks and knobs use contrasting theme pairs', () => {
  const css = read('extensions.css');
  assert.match(css, /\.extension-hero \.extension-icon \{[^}]*background: var\(--surface\); color: var\(--ink\)/);
  assert.match(css, /:root\[data-store-theme\] #extensionsPanel \{[^}]*--ink: var\(--text\)[^}]*--on-accent: var\(--surface\)/);
  assert.doesNotMatch(css, /button:enabled:hover|:disabled \{[^}]*opacity/);
  assert.match(css, /\[role="switch"\] \{[^}]*background: var\(--secondary\)/);
  assert.match(css, /\[aria-checked="true"\]::after \{[^}]*background: var\(--on-accent\)/);
  const luminance = hex => hex.match(/../g).map(pair => parseInt(pair, 16) / 255)
    .reduce((total, n, i) => total + [.2126, .7152, .0722][i] *
      (n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4), 0);
  let palettes = 0;
  for (const [, block] of read('pages/visual-themes.css').matchAll(/\{([^{}]+)\}/g)) {
    const colors = Object.fromEntries([...block.matchAll(/--([\w-]+): #([a-f\d]{6});/gi)].map(([, k, v]) => [k, v]));
    if (!colors.surface || !colors.ink) continue;
    palettes++;
    for (const [a, b, minimum] of [['ink', 'surface', 4.5], ['secondary', 'surface', 3],
      ['accent', 'on-accent', 3]]) {
      const [lo, hi] = [colors[a], colors[b]].map(luminance).sort((x, y) => x - y);
      assert.ok((hi + .05) / (lo + .05) >= minimum, a + ' and ' + b + ' in ' + colors.surface);
    }
  }
  assert.ok(palettes >= 3);
});

test('Installed filters locally, preserves a resting row and refreshes details on navigation', async () => {
  const {panel, rows, state, calls, input} = harness([entry('Zoo'), entry('Alpha')]);
  await panel.show();
  const first = rows()[0];
  assert.equal(panel.selected, 'alpha');
  await panel.update();
  assert.equal(rows()[0], first);
  assert.equal(calls.filter(c => c[0] === 'extensionDetail').length, 1);
  state.navigation = 'reload';
  await panel.update();
  assert.equal(rows()[0], first);
  assert.equal(calls.filter(c => c[0] === 'extensionDetail').length, 2);
  input('zO');
  assert.equal(panel.selected, 'zoo');
  input('none');
  assert.equal(panel.empty.textContent, 'No matching extensions');
  assert.equal(panel.detail.hidden, true);
  assert.equal(calls.some(c => c[0] === 'storeSearch'), false);
  state.items = [];
  await panel.update();
  assert.equal(panel.empty.textContent, 'No extensions installed.');
});

test('polling refreshes external permission changes only for the selected detail and preserves rows', async () => {
  const items = [entry('A', {detailFingerprint: '0click'}), entry('B', {detailFingerprint: '0site'})];
  const {panel, rows, calls, control} = harness(items, {
    respond: method => method === 'extensionDetail' ? info('Details', {
      privateAllowed: items[0].detailFingerprint.startsWith('1'),
      siteAccess: {current: items[0].detailFingerprint.slice(1), options: ['click', 'site'], site: 'example.org'},
    }) : undefined,
  });
  const reads = () => calls.filter(([method]) => method === 'extensionDetail').length;
  await panel.show();
  const first = rows()[0];
  items[1].detailFingerprint = '1site';
  await panel.update();
  assert.equal(reads(), 1);
  items[0].detailFingerprint = '1click';
  await panel.update();
  assert.equal(control('setExtensionPrivate').getAttribute('aria-checked'), 'true');
  assert.equal(control('setExtensionSiteAccess').value, 'click');
  items[0].detailFingerprint = '1site';
  await panel.update();
  const select = control('setExtensionSiteAccess');
  assert.equal(select.value, 'site');
  await panel.update();
  assert.equal(reads(), 3);
  assert.equal(rows()[0], first);
  assert.equal(control('setExtensionSiteAccess'), select);
});

for (const narrow of [false, true]) {
  test('arrow keys, Enter and Escape in ' + (narrow ? 'one column' : 'two columns'), async () => {
    const {panel, key, calls, frames, rows} = harness([entry('A'), entry('B')], {narrow});
    await panel.show();
    key('ArrowDown');
    await tick();
    assert.equal(panel.selected, 'b');
    assert.match(panel.content.textContent, /Details for b/);
    key('ArrowUp');
    assert.equal(panel.selected, 'a');
    rows()[0].fire('click');
    assert.equal(panel.panel.classList.contains('show-detail'), narrow);
    key('Escape');
    if (narrow) {
      assert.equal(panel.panel.hidden, false);
      assert.equal(panel.panel.classList.contains('show-detail'), false);
      key('Escape');
    }
    assert.equal(panel.panel.hidden, true);
    await panel.show();
    key('Enter');
    await tick();
    assert.deepEqual(calls.at(-1), ['close', false]);
    frames.shift()();
    assert.equal(calls.at(-1)[0], 'close');
    frames.shift()();
    await tick();
    assert.deepEqual(calls.at(-1), ['extensionAction', 'a', 7]);
  });
}

test('narrow detail uses the header to return to the list before returning to the address panel', async () => {
  const {panel, rows, calls, document} = harness([entry('A')], {narrow: true});
  await panel.show('palette');
  assert.equal(panel.panelBack.hidden, false);
  assert.equal(panel.listBack.hidden, true);
  rows()[0].fire('click');
  assert.equal(panel.panelBack.hidden, true);
  assert.equal(panel.listBack.hidden, false);
  assert.equal(document.activeElement, panel.listBack);
  panel.listBack.fire('click');
  assert.equal(document.activeElement, panel.search);
  assert.equal(panel.panelBack.hidden, false);
  assert.equal(panel.listBack.hidden, true);
  panel.panelBack.fire('click');
  assert.deepEqual(calls.at(-1), ['back', 'palette']);
  panel.hide();
  await panel.show();
  assert.equal(panel.panelBack.hidden, true);
  assert.equal(panel.listBack.hidden, true);
});

test('Tab and subsequent detail focus reveal the control in the nearest scroll area', async () => {
  const {panel, key, control, document} = harness([attention('A', 'developer')]);
  await panel.show();
  key('Tab');
  assert.equal(document.activeElement, control('repair'));
  assert.equal(control('repair').scrolled.block, 'nearest');
  const remove = control('remove');
  remove.focus();
  assert.equal(remove.scrolled.block, 'nearest');
  assert.equal(remove.scrolled.container, 'nearest');
});

test('late details cannot replace a newer selection', async () => {
  const pending = Promise.withResolvers();
  const {panel, rows} = harness([entry('A'), entry('B')], {
    respond: (method, [id]) => method === 'extensionDetail' && id === 'a' ? pending.promise : undefined,
  });
  const opening = panel.show();
  await tick();
  rows()[1].fire('click');
  await tick();
  pending.resolve(info('Late'));
  await opening;
  assert.match(panel.content.textContent, /Details for b/);
  assert.doesNotMatch(panel.content.textContent, /Late/);
});

test('row body selects, only runnable actions have a one-click Open button', async () => {
  const {panel, rows, key, calls, frames} = harness([entry('A'), entry('B', {runnable: false})]);
  await panel.show();
  rows()[1].querySelector('.extension-name').fire('click');
  await tick();
  assert.equal(panel.selected, 'b');
  assert.equal(rows()[1].querySelector('.extension-row-open'), undefined);
  key('Enter');
  assert.equal(calls.some(c => c[0] === 'close'), false);
  rows()[0].querySelector('.extension-row-open').fire('click');
  await tick();
  frames.shift()();
  frames.shift()();
  await tick();
  assert.deepEqual(calls.slice(-2), [['close', false], ['extensionAction', 'a', 7]]);
});

test('a native dialog settling after a reopen cannot take focus or release a newer guard', async () => {
  const first = Promise.withResolvers(), next = Promise.withResolvers();
  let count = 0;
  const {panel, control, calls, document} = harness([entry('A')], {
    respond: method => method === 'removeExtension' ? (++count === 1 ? first.promise : next.promise) : undefined,
  });
  await panel.show();
  control('remove').fire('click');
  assert.equal(panel.nativeDialogOpen, true);
  panel.hide();
  await panel.show();
  control('remove').focus();
  control('remove').fire('click');
  const before = calls.length;
  first.resolve({done: true});
  await tick();
  assert.equal(calls.length, before);
  assert.equal(panel.nativeDialogOpen, true);
  assert.equal(document.activeElement, control('remove'));
  assert.equal(panel.message.textContent, '');
  next.resolve({done: false});
  await tick();
  assert.equal(panel.nativeDialogOpen, false);
  assert.equal(document.activeElement, control('remove'));
  assert.equal(calls.at(-1)[0], 'extensionDetail');
});

test('menu key, Shift+F10 and context click preserve the panel and refresh; removal returns to search', async () => {
  const {panel, rows, calls, key, state, document, control} = harness([entry('A'), entry('B')]);
  await panel.show();
  for (const open of [() => key('ContextMenu'), () => key('F10', {shiftKey: true}), () => rows()[0].fire('contextmenu')]) {
    open();
    assert.equal(panel.nativeDialogOpen, true);
    assert.deepEqual(calls.at(-1), ['extensionContextMenu', 'a', 7]);
    await tick();
    assert.equal(panel.nativeDialogOpen, false);
    assert.equal(calls.at(-1)[0], 'extensionDetail');
  }
  state.items = [entry('B')];
  control('remove').focus();
  control('remove').fire('click');
  await tick();
  assert.equal(document.activeElement, panel.search);
  assert.equal(panel.selected, 'b');
});

test('context clicks and both menu keys ignore off, stopped, theme and Store rows', async () => {
  for (const item of [entry('Off', {on: false, runnable: false, status: 'off'}),
    attention('Stopped', 'crashed'), entry('Theme', {theme: true}), entry('Store', {storeId: 'a'.repeat(32)})]) {
    const {panel, rows, calls, key} = harness([item]);
    await panel.show();
    const before = calls.length;
    rows()[0].fire('contextmenu');
    key('ContextMenu');
    key('F10', {shiftKey: true});
    await tick();
    assert.equal(calls.length, before, item.name);
    assert.equal(panel.nativeDialogOpen, false);
  }
});

test('site access uses the rendered tab and origin, independent permissions and translated labels', async () => {
  const {panel, control, state, calls} = harness([entry('A')], {language: 'fr',
    respond: method => method === 'extensionDetail' ? info('Details', {
      capabilities: {...caps, canRemove: false, canRemoveReason: 'Your organization manages this setting.'},
      siteAccess: {current: 'click', options: ['click', 'site'], origin: 'http://127.0.0.1:80', site: '127.0.0.1'},
    }) : undefined});
  await panel.show();
  const select = control('setExtensionSiteAccess');
  assert.equal(select.getAttribute('aria-label'), 'Accès aux sites');
  assert.equal(control('remove').disabled, true);
  assert.equal(control('remove').title, messages['extensions.error.managed'].fr);
  assert.equal(control('setExtensionPrivate').disabled, false);
  state.tabId = 8;
  select.value = 'site';
  select.fire('change');
  assert.deepEqual(calls.at(-1), ['setExtensionSiteAccess', 'a', 'site', 7, 'http://127.0.0.1:80']);
  await tick();
  assert.deepEqual(calls.at(-1), ['extensionDetail', 'a', 8]);
});

test('a reload prompt outlives the site access reply and blocks actions until dismissed', async () => {
  const {panel, calls, key, control} = harness([entry('A')], {
    respond(method) {
      if (method === 'setExtensionSiteAccess') panel.reloadPromptOpen = true;
    },
  });
  await panel.show();
  await panel.mutate('setExtensionSiteAccess', ['a', 'click', 7, 'http://127.0.0.1']);
  assert.equal(panel.busy, false);
  assert.equal(panel.nativeDialogOpen, true);
  const before = calls.length;
  key('Escape');
  key('Enter');
  control('setExtensionPrivate').fire('click');
  assert.equal(panel.panel.hidden, false);
  assert.equal(calls.length, before);
  panel.reloadPromptOpen = false;
  assert.equal(panel.nativeDialogOpen, false);
  control('setExtensionPrivate').fire('click');
  assert.deepEqual(calls.at(-1), ['setExtensionPrivate', 'a', true]);
  await tick();
});

test('the native reload check uses Views and denied window access stops only the uninstall check', async () => {
  const script = fs.readFileSync(new URL('../tests/native-extensions-dialog.mjs', import.meta.url), 'utf8');
  let showing = true, desktopCalls = 0;
  const context = {
    assert, EnvironmentStop, f: {process: {pid: 42}}, result: {checks: []},
    panelOpen: 'open', site: 'site', query: value => value, check() {}, click() {}, control() {},
    w: {
      async native(method, args) {
        assert.equal(method, 'extensionReloadPrompt');
        if (!args) return showing ? {visible: true, active: true} : null;
        if (args[0] === 'watching') return false;
        assert.equal(args[0], 'cancel');
        showing = false;
        return true;
      },
      async waitFor(read, matches) { assert.ok(matches(await read())); },
      hostEval() { return true; },
    },
    execFileSync() {
      if (++desktopCalls === 1) return '[42]';
      throw Error('Command failed');
    },
  };
  vm.runInNewContext(script.slice(script.indexOf('async function cancelReload('),
    script.indexOf('async function captureLayouts(')), context);
  await context.cancelReload();
  assert.equal(showing, false);
  assert.equal(desktopCalls, 0);
  await assert.rejects(context.cancelRemoval(), error =>
    error.code === 'BLANC_ENVIRONMENT_STOP' && /CGWindowList.*Screen Recording.*Accessibility/.test(error.message));
  assert.equal(desktopCalls, 2);
});

function buttonBitmap(theme, dot, x = 17, y = 4) {
  const surface = theme === 'light' ? [255, 255, 255] : [34, 28, 17];
  const pixels = Array(26 * 26).fill([...surface, 255]).flat();
  for (let i = 0; i < 10; ++i) pixels.splice(4 * ((i + 8) * 26 + 9), 4, 130, 130, 130, 255);
  if (dot) {
    for (let i = 0; i < 4; ++i)
      for (let j = 0; j < 4; ++j) pixels.splice(4 * ((y + i) * 26 + x + j), 4, ...dot, 255);
  }
  return {width: 26, height: 26, pixels};
}

test('the native pixel check distinguishes a clear glyph, misplaced dot and low contrast', () => {
  const script = fs.readFileSync(new URL('../tests/native-extensions-dialog.mjs', import.meta.url), 'utf8');
  const context = {};
  vm.runInNewContext(script.slice(script.indexOf('function inspectButton('),
    script.indexOf('async function captureButton(')), context);
  const inspect = context.inspectButton;
  const amber = [230, 154, 18];
  assert.equal(inspect(buttonBitmap('light')).amber, 0);
  assert.equal(inspect(buttonBitmap('light')).glyph, 10);
  assert.equal(inspect(buttonBitmap('dark', amber, 4, 4)).amber, 0);
  assert.equal(inspect(buttonBitmap('dark', amber, 17, 17)).amber, 0);
  assert.equal(inspect(buttonBitmap('light', amber)).contrasting, 0);
  assert.equal(inspect(buttonBitmap('dark', amber)).contrasting, 16);
  assert.equal(inspect(buttonBitmap('light', [190, 125, 16])).contrasting, 16);
});

test('button attention belongs in the description and on a separate tooltip line', () => {
  const script = fs.readFileSync(new URL('../tests/native-extensions-dialog.mjs', import.meta.url), 'utf8');
  const attentionNotices = Object.values(messages['extensions.buttonAttention']);
  const context = {assert, attentionNotices};
  vm.runInNewContext(script.slice(script.indexOf('function checkButtonLabels('),
    script.indexOf('async function captureButton(')), context);
  const clear = {accessibleName: 'Extensions', accessibleDescription: '', tooltip: 'Site access'};
  context.checkButtonLabels(clear, false, 'clear');
  for (const text of attentionNotices) {
    const alert = {...clear, accessibleDescription: text, tooltip: clear.tooltip + '\n' + text};
    context.checkButtonLabels(alert, true, 'attention');
    assert.throws(() => context.checkButtonLabels({...alert, accessibleName: 'Extensions ' + text}, true, 'old name'));
    assert.throws(() => context.checkButtonLabels({...alert, tooltip: clear.tooltip + ' ' + text}, true, 'no newline'));
    assert.throws(() => context.checkButtonLabels({...clear, accessibleDescription: text}, false, 'stale description'));
    assert.throws(() => context.checkButtonLabels({...clear, tooltip: alert.tooltip}, false, 'stale tooltip'));
  }
});

test('a blocked uninstall leaves both profiles and all earlier captures in result.json', async () => {
  const script = fs.readFileSync(new URL('../tests/native-extensions-dialog.mjs', import.meta.url), 'utf8');
  // Run the scenario order and report writer with simulated profiles and no desktop access.
  const scenarios = script.slice(script.indexOf('function inspectButton('), script.indexOf('async function run('));
  const main = script.slice(script.lastIndexOf('\ntry {'));
  const result = {checks: [], shots: []};
  const capture = name => result.shots.push(name + '.png');
  let developer, on, reload, saved, theme, panel;
  const attentionNotices = Object.values(messages['extensions.buttonAttention']);
  await vm.runInNewContext(`(async () => { ${scenarios} ${main} })()`, {
    assert, EnvironmentStop, result, URL, process: {}, console: {log() {}},
    attentionNotices, Buffer, jsLiteral: JSON.stringify,
    extension: 'fixture', artwork: 'icon', manifest: {}, parent: 'tmp', out: 'out',
    path: {join: (...parts) => parts.join('/')},
    fs: {cpSync() {}, copyFileSync() {}, rmSync() {}, writeFileSync(file, data) {
      if (file === 'out/result.json') saved = JSON.parse(data);
    }},
    async run(mode, directory, scenario) { developer = on = mode; reload = true; await scenario(); },
    f: {base: 'http://127.0.0.1:1234', process: {pid: 42}, host: {send() {}},
      targets: () => [{type: 'page', url: 'http://127.0.0.1:1234/extensions-dialog'}],
      connectTarget: () => ({eval: () => true})},
    wait: async read => assert.ok(await read()),
    w: {
      hostEval(expression) {
        if (expression.includes('OffscreenCanvas'))
          return buttonBitmap(theme, on ? null : theme === 'dark' ? [230, 154, 18] : [190, 125, 16]);
        return expression === 'site?.value' ? 'click' : !expression.includes('hasAttribute');
      },
      snapshot: () => ({activeTabId: 7}),
      call: () => ({width: 1000, height: 800}),
      native(method, args) {
        if (method === 'extensionContextMenu' && !on) return Promise.reject(Error('Turn the extension on first.'));
        if (method === 'extensionInstalled') return {enabled: on};
        if (method === 'terminateTestExtension') { on = false; return true; }
        if (method === 'extensionsButtonState') {
          assert.equal(panel, false);
          const notice = on ? '' : attentionNotices[0];
          return {attention: !on, accessibleName: 'Extensions', accessibleDescription: notice,
            tooltip: on ? 'Site access' : 'Site access\n' + notice,
            image: 'data:image/png;base64,iVBORw0KGgo='};
        }
        if (method === 'setExtensionPrivate') return {done: true};
        if (method === 'setExtensionSiteAccess') return args[3] === 'http://127.0.0.1:1234'
          ? {done: true} : Promise.reject(Error('Choose site access again on the active page.'));
        if (args?.[0] === 'watching') return false;
        if (args) { reload = false; return true; }
        return reload ? {visible: true, active: true} : null;
      },
      async waitFor(read, matches) { const value = await read(); assert.ok(matches(value)); return value; },
    },
    enabled: 'toggle', privateSwitch: 'private', site: 'site', id: 'id', row: 'row', panelOpen: 'open',
    control: name => name, query: name => name, translated: key => key,
    appearance(value) { theme = value; }, openFixture() { panel = true; }, closePanel() { panel = false; },
    check() {}, checked() {},
    click(target) { if (target === 'toggle') on = !on; if (target === 'reload') on = true; },
    icons: () => developer ? ['icon', 'icon'] : ['letter', 'letter'],
    capture, expectPopup(name) { capture(name); result.checks.push(name); },
    execFileSync() { throw Error('Desktop access denied'); },
  });
  assert.equal(saved.result, 'blocked-environment', saved.error);
  assert.match(saved.error, /CGWindowList/);
  assert.equal(saved.checks.length, 15);
  assert.deepEqual(saved.shots, ['light-private-warning.png', 'light-developer.png', 'dark-developer.png',
    '01-installed.png', '02-disabled.png', '03-enabled.png', '04-on-click.png', '05-private.png',
    '06-row-open.png', '06-enter.png', ...['light', 'dark'].flatMap(theme =>
      ['installed', 'discover-empty', 'discover-query', 'narrow-detail'].map(name => theme + '-' + name + '.png')),
    '07-crashed.png', 'light-button-attention.png', 'dark-button-attention.png',
    'dark-button-clear.png', 'light-button-clear.png']);
});

test('theme Enter applies once, and removal waits for confirmation', async () => {
  const {panel, key, calls, control} = harness([entry('Sun', {theme: true, active: false, runnable: false})]);
  await panel.show();
  key('Enter');
  assert.deepEqual(calls.at(-1), ['applyTheme', 'sun']);
  await tick();
  assert.equal(control('setExtensionEnabled'), undefined);
  control('remove').fire('click');
  assert.deepEqual(calls.at(-1), ['removeTheme', 'sun']);
  assert.equal(panel.nativeDialogOpen, true);
  await tick();
  assert.equal(panel.nativeDialogOpen, false);
});

test('Discover debounces, filters installed IDs and icons, and Enter opens the selected Store page', async () => {
  const id = 'a'.repeat(32), other = 'b'.repeat(32), icon = 'https://lh3.googleusercontent.com/icon';
  const {panel, calls, rows, input, debounce, timers, key} = harness([entry('Existing', {id})], {
    respond: method => method === 'storeSearch' ? {items: [
      {id, name: 'Existing'}, {id: 'bad', name: 'Invalid'}, {id: other, name: 'Reader', description: 'Reads', icon},
      {id: 'c'.repeat(32), name: 'Writer', icon: 'https://example.org/icon'},
    ]} : undefined,
  });
  await panel.show();
  panel.tabs[0].fire('click');
  assert.match(panel.empty.textContent, /Browse the Chrome Web Store/);
  input('r');
  assert.equal(timers.size, 0);
  assert.match(panel.empty.textContent, /at least two/);
  input('re');
  input('read');
  await debounce();
  assert.equal(rows().length, 2);
  assert.equal(panel.selected, 'store-' + other);
  assert.match(panel.content.textContent, /Reader.*Open in Chrome Web Store.*Reads/);
  assert.deepEqual(calls.filter(c => c[0] === 'storeIcon'), [['storeIcon', icon]]);
  assert.deepEqual(calls.filter(c => c[0] === 'storeSearch'), [['storeSearch', 'read']]);
  key('Enter');
  await tick();
  assert.deepEqual(calls.at(-1), ['createTab', 'https://chromewebstore.google.com/detail/' + other]);
});

test('Discover hides its link during debounce and pending requests until the current search settles', async () => {
  const first = Promise.withResolvers(), second = Promise.withResolvers();
  const {panel, input, debounce} = harness([], {
    respond: (method, [query]) => method === 'storeSearch'
      ? (query === 'one' ? first.promise : second.promise) : undefined,
  });
  const link = () => panel.empty.querySelector('.extension-link');
  const searching = () => {
    assert.equal(panel.empty.textContent, messages['extensions.store.searching'].en);
    assert.equal(link(), undefined);
  };
  await panel.show();
  panel.tabs[0].fire('click');
  assert.equal(link().textContent, messages['extensions.store.browse'].en);
  input('o');
  assert.equal(link().textContent, messages['extensions.store.browse'].en);
  input('one');
  searching();
  const old = debounce();
  searching();
  input('two');
  const current = debounce();
  first.resolve({items: []});
  await old;
  searching();
  second.resolve({items: []});
  await current;
  assert.equal(link().textContent, messages['extensions.store.more'].en);
});

test('Discover ignores stale results and offers the full search after an error', async () => {
  const pending = Promise.withResolvers();
  const {panel, input, debounce, rows, calls} = harness([], {
    respond: (method, [query]) => {
      if (method !== 'storeSearch') return;
      if (query === 'old') return pending.promise;
      throw Error('offline');
    },
  });
  await panel.show();
  panel.tabs[0].fire('click');
  input('old');
  const old = debounce();
  input('a & b');
  await debounce();
  pending.resolve({items: [{id:'c'.repeat(32), name:'Late'}]});
  await old;
  assert.equal(rows().length, 0);
  assert.match(panel.empty.textContent, /Store search unavailable.*See all results/);
  panel.empty.querySelector('.extension-link').fire('click');
  await tick();
  assert.deepEqual(calls.at(-1), ['createTab', 'https://chromewebstore.google.com/search/a%20%26%20b']);
});
