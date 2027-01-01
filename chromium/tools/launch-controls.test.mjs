// Use the real desktop documents. Only the profile and native window are test doubles.
import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const assets = new URL('../blanc/island/', import.meta.url);
const origin = 'https://island.test';
let browser;
after(() => browser?.close());

async function open(t, path, {clockRead = {}, platform = null, desktop = 'MacIntel',
    firstRun, release = false, launchSunrise = false, motion = 'reduce', beforeLoad} = {}) {
  browser ??= await chromium.launch({chromiumSandbox: true, ...(fs.existsSync(chromium.executablePath())
    ? {executablePath: chromium.executablePath()} : {channel: 'chrome'})});
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, colorScheme: 'light', reducedMotion: motion});
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin && url.pathname === '/ui-language.js')
      return route.fulfill({contentType: 'text/javascript', body: "document.documentElement.dataset.visualTheme='golden'" +
        (release ? ";document.documentElement.dataset.defaultKickturn='carve'" : '') +
        (platform ? `;document.documentElement.dataset.platform='${platform}'` : '')});
    // The native SurfaceStylesheet appends the desktop-only tour styles.
    if (url.origin === origin && url.pathname === '/pages/pages.css' && !platform) {
      const css = ['pages/pages.css', 'pages/onboarding.css'].map(f => fs.readFileSync(new URL(f, assets), 'utf8'));
      return route.fulfill({contentType: 'text/css', body: css.join('\n')});
    }
    if (platform && url.origin === origin && /^\/pages\/start-page-kickturn(-night)?\.png$/.test(url.pathname)) {
      const image = new URL('../blanc/android/pages/start/' + url.pathname.split('/').pop(), import.meta.url);
      return route.fulfill({path: fileURLToPath(image)});
    }
    const file = new URL(url.pathname.slice(1), assets);
    return url.origin === origin && file.href.startsWith(assets.href) && fs.existsSync(file)
      ? route.fulfill({path: fileURLToPath(file)}) : route.abort();
  });
  await page.addInitScript(({clockRead, desktop, firstRun, launchSunrise}) => {
    Object.defineProperty(navigator, 'platform', {value: desktop});
    window.chrome ??= {};
    const tab = {id: '1', url: 'https://example.test/', title: 'Example', bookmarked: false};
    const icon = document.createElement('canvas');
    icon.width = icon.height = 16;
    icon.getContext('2d').fillRect(2, 2, 12, 12);
    const sites = Array.from({length: 12}, (_, i) => ({
      key: i + '.test', title: 'Site ' + i, url: 'https://' + i + '.test/', favicon: i ? null : icon.toDataURL(),
    }));
    window.chrome.send = (kind, [id, method, args]) => {
      if (window.sharingActions && ['respondPermission', 'captureStop', 'stopDisplayShare', 'switchTab'].includes(method))
        window.sharingActions.push([method, ...args]);
      if (window.desktopFixture && (method === 'toggleAdblock' || method === 'allowAdsOnActiveSite' ||
          (method === 'settingsSheet' && args[0] === 'show')))
        (window.protectionActions ??= []).push([method, ...args.slice(0, 2)]);
      if (kind === 'blancNewTab') {
        (window.startRequests ??= []).push(method);
        if (method === 'clockWrite') Object.assign(clockRead, args[0]);
        const values = {firstRun, launchSunrise, defaultBrowser: {canSet: true}, completePrivacy: {completed: !window.failSave},
          pinsList: {pins: sites.slice(0, 3), max: 12}, bookmarks: [],
          groupsRead: [{id: 'g1', name: 'Projects', color: '#6757a3', count: 5}],
          topSites: sites, layoutRead: 'billboard', widgetsRead: {shortcutCount: 12}, clockRead,
          sentItems: [], remoteDevices: []};
        queueMicrotask(() => window.blancNewTabReply(id, true, values[method] ?? null));
        return;
      }
      if (method === 'toggleBookmark') tab.bookmarked = !tab.bookmarked;
      const values = {snapshot: {activeTabId: tab.id, groups: [], splits: [], closed: [], extensionsWidth: 0,
        tabs: [{...tab}], ...structuredClone(window.desktopFixture)},
        syncSurface: [], toggleBookmark: true, spaceMeta: {meta: {}, elsewhere: [], held: []},
        ...structuredClone(window.spaceReplies)};
      if (window.spaceActions && method === 'spaceOpenInProfile') window.spaceActions.push(args);
      if (method === 'glassSurfaces') window.glassRects = args[0];
      if (window.libraryFixture) {
        const {visits, archive, downloads, calls} = window.libraryFixture;
        if (method === 'sheetHistory') values[method] = visits;
        if (method === 'archiveList') values[method] = archive;
        if (method === 'sheetDownloads') values[method] = downloads;
        if (['archiveRestore', 'archiveForget', 'archiveClear', 'sheetDownload', 'sheetDownloadsClear'].includes(method))
          calls.push([method, ...args]);
      }
      if (window.extensionFixture) {
        const fixture = window.extensionFixture;
        if (method === 'extensionsList') values[method] = {tabId: tab.id, navigation: 'first', items: fixture.items};
        if (method === 'extensionDetail') values[method] = fixture.details[args[0]];
        if (method === 'storeSearch') values[method] = {items: fixture.results};
        if (method === 'storeIcon') values[method] = fixture.icons[args[0]];
        if (['storeSearch', 'createTab', 'setExtensionSiteAccess'].includes(method)) fixture.calls.push([method, ...args]);
      }
      queueMicrotask(() => window.blancPrototypeReply(id, true, values[method] ?? null));
    };
    if (['/index.html', '/overlay.html', '/permission.html'].includes(location.pathname))
      window.browserAPI = parent.BlancPrototypeHost.apiForDocument(document);
    window.BlancBrowserApi = {invoke: async () => null};
  }, {clockRead, desktop, firstRun, launchSunrise});
  await beforeLoad?.(page);
  await page.goto(origin + path);
  return page;
}

async function openLibrary(t, name, {width = 1024, height = 740, mode = 'light', language = 'en', desktop = 'MacIntel',
    visits = [], archive = [], downloads = [], children = []} = {}) {
  const favorites = name === 'bookmarks';
  const page = await open(t, favorites ? '/pages/bookmarks.html' : '/host.html', {
    desktop,
    beforeLoad: page => page.addInitScript(({language, children, fixture}) => {
      window.__blancUiLanguage = language;
      if (location.pathname === '/pages/bookmarks.html') {
        window.bowserPages = {
          bookmarks: {
            capabilities: async () => ({tree: true, editable: true, export: true}),
            tree: async () => ({path: null, children}),
          },
          pins: {list: async () => ({pins: [], max: 12}), onChanged() {}},
        };
      } else if (window === top) window.libraryFixture = fixture;
    }, {language, children, fixture: {visits, archive, downloads, calls: []}}),
  });
  await page.setViewportSize({width, height});
  await page.emulateMedia({colorScheme: mode});
  if (!favorites) {
    await page.frameLocator('#strip').locator('#islandPill').waitFor();
    await page.evaluate(async name => {
      window.blancPrototypeEvent('nativeGlass', true);
      await window.BlancPrototypeHost.openSheet(name);
    }, name);
  }
  const panel = (favorites ? page : page.frameLocator('#sheet')).locator('.page');
  const ready = favorites ? '.fav-list > *' : name === 'shortcuts' ? '.shortcut-row' : '#list > *';
  await panel.locator(ready).first().waitFor();
  return {page, panel};
}

async function checkGlassAbove(page, panel) {
  const strip = page.frameLocator('#strip').locator('#islandPill[data-native-glass="on"]');
  assert.equal(await strip.evaluate(el => getComputedStyle(el, '::after').backgroundColor), 'rgba(0, 0, 0, 0)');
  const {y} = await panel.boundingBox();
  await page.waitForFunction(top => window.glassRects?.length &&
    window.glassRects.every(rect => rect.y + rect.height <= top), y);
}

async function checkLibraryGlass(page, panel) {
  await checkGlassAbove(page, panel);
  assert.match(await panel.locator('h1').evaluate(el => getComputedStyle(el, '::before').backgroundImage),
    /icons\/blanc-2\.svg/);
}

async function playerNotice(t, state, {width = 900, height = 640, language = 'en', mode = 'light'} = {}) {
  const page = await open(t, '/host.html', {beforeLoad: p => p.addInitScript(language => {
    window.__blancUiLanguage = language;
  }, language)});
  await page.setViewportSize({width, height});
  await page.emulateMedia({colorScheme: mode});
  await page.frameLocator('#strip').locator('#islandPill').waitFor();
  await page.evaluate(() => {
    window.blancPrototypeEvent('nativeGlass', true);
    window.playerActions = [];
    const send = window.chrome.send;
    window.chrome.send = (kind, payload) => {
      if (payload[1].startsWith('protectedMedia')) window.playerActions.push(payload[1]);
      send(kind, payload);
    };
  });
  const show = next => page.evaluate(async value => {
    window.desktopFixture = {protectedMedia: {mode: 'player', ...value}};
    await window.BlancPrototypeHost.refresh();
  }, next);
  await show(state);
  const frame = page.locator('#protectedNotice');
  const panel = page.frameLocator('#protectedNotice').locator('#protectedNotice');
  await panel.locator('#protectedLater').waitFor();
  return {page, panel, frame, show};
}

async function openHandoff(t, data, {width = 1040, height = 760, mode = 'light', language = 'en'} = {}) {
  const page = await open(t, '/host.html', {beforeLoad: p => p.addInitScript(language => {
    window.__blancUiLanguage = language;
  }, language)});
  await page.setViewportSize({width, height});
  await page.emulateMedia({colorScheme: mode});
  await page.frameLocator('#strip').locator('#islandPill').waitFor();
  await page.evaluate(async data => {
    window.blancPrototypeEvent('nativeGlass', true);
    window.spaceReplies = {tabHandoffGet: data, tabHandoffAccept: {ok: true}};
    window.handoffActions = [];
    const send = window.chrome.send;
    window.chrome.send = (kind, payload) => {
      const [, method, args] = payload;
      if (['tabHandoffAccept', 'tabHandoffCancel'].includes(method)) window.handoffActions.push([method, ...args]);
      send(kind, payload);
    };
    await window.BlancPrototypeHost.handoffSheet('show');
  }, data);
  const panel = page.frameLocator('#sheet').locator('.tab-handoff-page');
  await panel.waitFor();
  return {page, panel};
}

test('Tab Handoff keeps glass and previews local text only until the user confirms a destination', async t => {
  const {page, panel} = await openHandoff(t, {
    state: 'ready', profileName: 'Work', sourceBrowser: 'firefox', skippedCount: 1,
    tabs: [{title: '<img src=x>', domain: 'www.example.test'}, {domain: 'docs.test', active: true}],
  });
  await panel.locator('#list').waitFor();
  await checkGlassAbove(page, panel);
  assert.match(await panel.locator('#summary').textContent(), /2 tabs from Firefox.*this Work window/);
  assert.equal(await panel.locator('.title').first().textContent(), '<img src=x>');
  assert.equal(await panel.locator('#list img').count(), 0);
  assert.equal(await panel.locator('.tab-handoff-row:has(.tab-handoff-active) .title').textContent(), 'docs.test');
  assert.match(await panel.locator('#skipped').textContent(), /1 unsupported/);
  await panel.locator('#newWindow').press('Space');
  assert.match(await panel.locator('#summary').textContent(), /a new Work window/);
  assert.equal(await panel.locator('#accept').textContent(), 'Open in new window');
  assert.deepEqual(await page.evaluate(() => window.handoffActions), []);
  await panel.locator('#accept').click();
  await panel.waitFor({state: 'hidden'});
  assert.deepEqual(await page.evaluate(() => window.handoffActions), [['tabHandoffAccept', 'new-window']]);
});

test('Tab Handoff keeps retries usable and clears the preview and destination after a terminal error', async t => {
  const {page, panel} = await openHandoff(t, {state: 'ready', tabs: [{domain: 'news.test'}]});
  await page.evaluate(() => { window.spaceReplies.tabHandoffAccept = {ok: false, retryable: true}; });
  await panel.locator('#accept').click();
  await panel.locator('#error').waitFor();
  assert.match(await panel.locator('#error').textContent(), /Try again/);
  assert.ok(await panel.locator('#newWindow').isEnabled());
  assert.ok(await panel.locator('#list').isVisible());
  await page.evaluate(() => { window.spaceReplies.tabHandoffAccept = {ok: false}; });
  await panel.locator('#accept').click();
  await panel.locator('#list').waitFor({state: 'hidden'});
  assert.equal(await panel.locator('#summary').textContent(), 'The tab handoff is unavailable.');
  assert.ok(await panel.locator('#accept').isDisabled());
  assert.equal(await panel.locator('.tab-handoff-row').count(), 0);
  await panel.locator('#cancel').click();
  await panel.waitFor({state: 'hidden'});
  assert.deepEqual(await page.evaluate(() => window.handoffActions), [
    ['tabHandoffAccept', 'current-window'], ['tabHandoffAccept', 'current-window'], ['tabHandoffCancel'],
  ]);
});

test('Tab Handoff explains an expired link and Escape discards it without opening tabs', async t => {
  const {page, panel} = await openHandoff(t, {state: 'error', error: 'invalid-expiry'});
  await panel.locator('#error').waitFor();
  assert.match(await panel.locator('#error').textContent(), /expired/);
  assert.ok(await panel.locator('#accept').isHidden());
  assert.equal(await panel.locator('#cancel').textContent(), 'Close');
  await panel.locator('#cancel').press('Escape');
  await panel.waitFor({state: 'hidden'});
  assert.deepEqual(await page.evaluate(() => window.handoffActions), [['tabHandoffCancel']]);
});

test('Tab Handoff handles loading and a long translated list at narrow widths without losing dismissal', async t => {
  const {page, panel} = await openHandoff(t, {state: 'loading'},
    {width: 480, height: 540, mode: 'dark', language: 'de'});
  assert.ok(await panel.locator('#accept').isDisabled());
  assert.ok(await panel.locator('#newWindow').isHidden());
  await page.evaluate(async () => {
    window.spaceReplies.tabHandoffGet = {state: 'ready', tabs: Array.from({length: 100}, (_, i) => ({
      title: 'X'.repeat(400), domain: i + '.test', active: i === 99,
    }))};
    await window.BlancPrototypeHost.handoffSheet('show');
  });
  await panel.locator('.tab-handoff-active').scrollIntoViewIfNeeded();
  assert.equal(await panel.locator('.tab-handoff-row').count(), 100);
  assert.notEqual(await panel.locator('#accept').textContent(), 'Open in this window');
  assert.ok(await panel.locator('#list').evaluate(el => el.scrollTop > 0 && el.scrollWidth === el.clientWidth));
  assert.ok(await panel.evaluate(el => el.scrollWidth === el.clientWidth));
  await page.setViewportSize({width: 640, height: 480});
  await panel.evaluate(el => { el.scrollTop = 0; });
  for (const control of ['#newWindow', '#accept']) {
    assert.ok(await panel.locator(control).evaluate(el => {
      const box = el.getBoundingClientRect();
      return el.ownerDocument.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === el;
    }), control);
  }
  await panel.locator('#newWindow').click();
  await panel.locator('.sheet-close').click();
  await panel.waitFor({state: 'hidden'});
  assert.deepEqual(await page.evaluate(() => window.handoffActions), [['tabHandoffCancel']]);
});

test('Player notice sits under native glass without taking focus and keeps the installed actions distinct', async t => {
  const {page, panel, frame, show} = await playerNotice(t, {
    playerInstalled: true, alwaysOffered: true, site: 'netflix.com',
  });
  await checkGlassAbove(page, panel);
  assert.equal(await frame.evaluate(el => document.activeElement === el), false);
  const actions = panel.locator('button');
  assert.deepEqual(await actions.allTextContents(), ['Not now', 'Always for netflix.com', 'Open in Blanc Player']);
  await panel.evaluate(el => el.ownerDocument.fonts.ready);
  assert.equal(await actions.evaluateAll(nodes => new Set(nodes.map(b => b.offsetTop)).size), 1);
  assert.match(await panel.locator('.protected-message').evaluate(el =>
    getComputedStyle(el, '::after').backgroundImage), /player-popcorn\.webp/);
  await panel.locator('#protectedAlways').click();
  await panel.locator('#protectedOpen').press('Enter');
  await show({playerInstalled: true, privateTab: true});
  await panel.getByText("Protected video doesn't play in private tabs.").waitFor();
  assert.deepEqual(await actions.allTextContents(), ['Not now']);
  assert.equal(await panel.evaluate(el => el.classList.contains('player-notice')), false);
  await panel.locator('#protectedLater').click();
  assert.deepEqual(await page.evaluate(() => window.playerActions),
    ['protectedMediaAlways', 'protectedMediaOpen', 'protectedMediaDismiss']);
  await show({mode: 'beta', blancInstalled: true});
  await panel.getByText('Open in released Blanc').waitFor();
  assert.deepEqual(await actions.allTextContents(), ['Not now', 'Open in released Blanc']);
  assert.equal(await panel.evaluate(el => el.classList.contains('player-notice')), false);
});

test('Player notice keeps Cancel focused through progress changes and preserves retry and download actions', async t => {
  const {page, panel, show} = await playerNotice(t, {installOffered: true}, {mode: 'dark'});
  await panel.getByText('Install Blanc Player').click();
  const progress = percent => show({installOffered: true, install: {stage: 'working', percent}});
  await progress(-1);
  const bar = panel.getByRole('progressbar', {name: 'Installing Blanc Player…'});
  await bar.waitFor();
  const cancel = panel.getByText('Cancel');
  await cancel.focus();
  for (const percent of [0, 62, -1, 100]) {
    await progress(percent);
    assert.equal(await bar.getAttribute('value'), percent < 0 ? null : String(percent));
    assert.equal(await panel.locator('.protected-progress').textContent(), percent < 0 ? '' : percent + '%');
    assert.equal(await cancel.evaluate(el => el.ownerDocument.activeElement === el), true);
  }
  await cancel.press('Enter');
  await show({installOffered: true, install: {stage: 'failed'}});
  await panel.getByText('Try again').click();
  await panel.getByText('Get it from blanc.day').click();
  await show({playerInstalled: false});
  await panel.getByText('Get Blanc Player').click();
  assert.deepEqual(await page.evaluate(() => window.playerActions), ['protectedMediaInstall',
    'protectedMediaCancelInstall', 'protectedMediaInstall', 'protectedMediaOpen', 'protectedMediaOpen']);
});

test('Player notice wraps the full site and keeps actions reachable in short translated windows', async t => {
  const site = 'streaming.' + 'a'.repeat(60) + '.example.org';
  const {page, panel, frame} = await playerNotice(t, {playerInstalled: true, alwaysOffered: true, site},
    {width: 396, height: 244, language: 'de'});
  assert.ok((await panel.locator('#protectedAlways').textContent()).endsWith(site));
  assert.equal(await panel.evaluate(el => el.ownerDocument.documentElement.lang), 'de');
  await panel.evaluate(el => el.ownerDocument.fonts.ready);
  assert.ok(await frame.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
  assert.ok(await panel.evaluate(el => [...el.querySelectorAll('button'), el].every(node =>
    node.scrollWidth <= node.clientWidth + 1)));
  await panel.locator('#protectedOpen').click();
  assert.deepEqual(await page.evaluate(() => window.playerActions), ['protectedMediaOpen']);
  await page.setViewportSize({width: 540, height: 700});
  await page.waitForFunction(() => {
    const frame = document.getElementById('protectedNotice');
    const panel = frame.contentDocument.getElementById('protectedNotice');
    return panel.offsetWidth === 440 && panel.getBoundingClientRect().bottom <= frame.clientHeight;
  });
  await checkGlassAbove(page, panel);
});

test('Shortcuts sheet follows the Mac table, filters keycaps and clears before Escape dismisses', async t => {
  const {page, panel} = await openLibrary(t, 'shortcuts');
  await checkLibraryGlass(page, panel);
  const search = panel.getByRole('searchbox');
  const visible = panel.locator('.shortcut-row:visible');
  const bindings = await panel.evaluate(async el =>
    (await el.ownerDocument.defaultView.bowserPages.shortcuts.list()).rows);
  assert.deepEqual(await panel.locator('.shortcut-keys').allTextContents(), bindings.map(row => row.keys));
  assert.equal(await search.evaluate(el => el === el.ownerDocument.activeElement), true);
  for (const query of ['cmd shift t', '⌘⇧T', 'Command + Shift + T', 'reopen closed']) {
    await search.fill(query);
    assert.deepEqual(await visible.locator('.shortcut-key').allTextContents(), ['⇧', '⌘', 'T']);
  }
  await search.fill('no-such-shortcut');
  assert.equal(await visible.count(), 0);
  assert.equal(await panel.getByRole('status').textContent(), 'No matches in this group');
  await page.keyboard.press('Escape');
  assert.equal(await search.inputValue(), '');
  assert.equal(await panel.locator('.shortcut-keys:visible').count(), bindings.length);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.BlancPrototypeHost.sheetState().visible);
});

test('Shortcuts sheet groups desktop commands, keeps optional arguments and intrinsic pill widths', async t => {
  const {page, panel} = await openLibrary(t, 'shortcuts', {mode: 'dark'});
  const filters = panel.locator('.shortcut-filter');
  await filters.first().press('ArrowDown');
  const commands = panel.getByRole('button', {name: 'Slash Commands'});
  assert.equal(await commands.getAttribute('aria-pressed'), 'true');
  const tokens = panel.locator('.shortcut-token:visible');
  const overlay = fs.readFileSync(new URL('overlay.js', assets), 'utf8');
  const available = Array.from(overlay.matchAll(/\bcmd: '(\/[\w-]+)'/g), m => m[1])
    .filter(key => !['/1password', '/dark-site', '/patron'].includes(key));
  assert.deepEqual((await tokens.allTextContents()).sort(), available.sort());
  const widths = await tokens.evaluateAll(nodes => Object.fromEntries(nodes.map(el => [el.textContent, el.offsetWidth])));
  assert.ok(widths['/pin'] < widths['/downloads']);
  const search = panel.getByRole('searchbox');
  for (const [query, syntax] of [['/send', '/send [device]'], ['/glance', '/glance [text]'],
    ['/workspace', '/space [name]']]) {
    await search.fill(query);
    assert.deepEqual(await panel.locator('.shortcut-command:visible').allTextContents(), [syntax]);
  }
  await panel.getByRole('button', {name: 'Clear search'}).click();
  assert.equal(await tokens.count(), available.length);
  await commands.press('End');
  assert.deepEqual(await tokens.allTextContents(), ['!code']);
  await filters.last().press('Home');
  assert.equal(await filters.first().getAttribute('aria-pressed'), 'true');
  await checkLibraryGlass(page, panel);
});

test('Shortcuts sheet keeps Windows and Linux alternatives distinct and fits translated narrow sheets', async t => {
  for (const [desktop, language] of [['Win32', 'en'], ['Linux x86_64', 'de'], ['Win32', 'fr'],
    ['Linux x86_64', 'it'], ['Win32', 'es'], ['Linux x86_64', 'pt-BR']]) {
    const {page, panel} = await openLibrary(t, 'shortcuts', {desktop, language, width: 480, height: 530});
    assert.equal(await panel.evaluate(el => el.ownerDocument.documentElement.lang), language);
    const search = panel.getByRole('searchbox');
    for (const [query, key] of [['Ctrl++', '+'], ['Ctrl+/', '/'], ['F5', 'F5']]) {
      await search.fill(query);
      const keys = panel.locator('.shortcut-keys:visible');
      assert.equal(await keys.count(), 1, language + ' ' + query);
      assert.equal(await keys.locator('.shortcut-key').last().textContent(), key);
    }
    await search.fill('Ctrl+F5');
    assert.equal(await panel.locator('.shortcut-row:visible').count(), 0);
    if (language === 'fr') {
      await search.fill('prive');
      assert.equal(await panel.locator('.shortcut-token:visible').textContent(), '/private');
    }
    await search.fill('');
    assert.deepEqual(await panel.evaluate(el => [el, ...el.querySelectorAll('#sections, .shortcut-row')]
      .filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.className)), [], language);
    await panel.locator('.shortcut-filter').first().press('End');
    assert.equal(await panel.locator('.shortcut-filter').last().evaluate(el => {
      const bounds = el.parentElement.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      return rect.left >= bounds.left && rect.right <= bounds.right + 1;
    }), true);
    await page.close();
  }
});

test('Favorites keeps folder navigation, selection and live search in its own tab', async t => {
  const item = {id: 7, key: 'b:7', title: 'Studio notes', url: 'https://example.test/notes'};
  const child = {kind: 'favorite', key: item.key, item};
  const folder = {name: 'Work', path: 'Work', children: [child]};
  const {page, panel} = await openLibrary(t, 'bookmarks', {children: [{kind: 'folder', key: 'f:work', folder}]});
  const current = panel.locator('.fav-tree-row.current');
  const heart = current.locator('.fav-glyph-heart');
  assert.match(await heart.evaluate(el => getComputedStyle(el).backgroundImage), /favorite-marker\.svg/);
  await panel.locator('.fav-tree-row[data-path="Work"]').click();
  assert.equal(await current.getAttribute('data-path'), 'Work');
  await panel.locator('.fav-row').click();
  assert.equal(await panel.locator('.fav-top h1').isVisible(), false);
  await panel.locator('.fav-selection-clear').click();
  await panel.locator('.fav-top h1').waitFor();
  await page.setViewportSize({width: 640, height: 480});
  await panel.locator('.fav-folder-select').waitFor();
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth));
  await panel.locator('.fav-search').fill('absent');
  const empty = panel.locator('.fav-empty');
  assert.equal(await empty.evaluate(el => getComputedStyle(el, '::before').content), 'none');
  await panel.locator('.fav-search').fill('notes');
  assert.equal(await panel.locator('.fav-row .title').textContent(), item.title);
});

test('History filters visits, keeps navigation visible and restores archived tabs below the glass', async t => {
  const visit = {url: 'https://example.test/', title: 'A saved article', visitedAt: Date.now()};
  const {page, panel} = await openLibrary(t, 'history', {mode: 'dark', width: 640, height: 480,
    visits: Array.from({length: 20}, (_, i) => ({...visit, visitedAt: visit.visitedAt - i * 1000})),
    archive: [{...visit, archivedAt: visit.visitedAt, id: '37', spaceName: 'Work'.repeat(40)}]});
  await checkLibraryGlass(page, panel);
  assert.ok(await panel.evaluate(el => {
    const nav = el.querySelector('.page-nav');
    const before = nav.getBoundingClientRect().top;
    el.scrollTop = el.scrollHeight;
    return el.scrollTop > 0 && nav.getBoundingClientRect().top === before;
  }));
  await panel.locator('#search').fill('absent');
  const empty = panel.locator('#list .empty');
  await empty.waitFor();
  assert.equal(await empty.evaluate(el => getComputedStyle(el, '::before').content), 'none');
  await panel.locator('#search').fill('');
  await panel.locator('#list .row').first().waitFor();
  await panel.locator('#viewArchived').click();
  const restore = panel.locator('.archived-restore');
  await restore.focus();
  assert.equal(await panel.locator('#viewArchived').getAttribute('aria-pressed'), 'true');
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth));
  await restore.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.libraryFixture.calls), [['archiveRestore', '37']]);
});

async function openDevices(t, {privateTab = false, glass = true} = {}) {
  const page = await open(t, '/host.html', {beforeLoad: p => p.addInitScript(privateTab => {
    if (window !== top) return;
    const now = Date.now();
    window.desktopFixture = {tabs: [
      {id: '1', title: 'Blanc Browser', url: 'https://blanc.day/features', canSend: !privateTab, private: privateTab},
      {id: '2', title: 'Design systems for small teams', url: 'https://linear.app/'},
      {id: '3', title: 'Type specimens', url: 'https://fonts.google.com/'},
    ]};
    const phone = {name: 'iPhone 16 Pro', platform: 'ios'};
    const mac = {name: 'MacBook Air', platform: 'darwin'};
    window.deviceFixture = {
      calls: [],
      devices: [
        {...phone, deviceId: 'phone', updatedAt: now - 300000, groups: [{id: 'g', name: 'Travel'}],
          tabs: [{title: 'Weekend in Montréal', url: 'https://lonelyplanet.com/', groupId: 'g'},
            {title: 'Old Port of Montréal', url: 'https://maps.apple.com/', groupId: 'g', pinned: true}]},
        {...mac, deviceId: 'mac', updatedAt: now - 7200000, groups: [],
          tabs: [{title: 'Photos', url: 'https://photos.google.com/'}]},
      ],
      inbox: [{id: 's1', title: 'A field guide to typography', url: 'https://typography.com/',
        fromName: mac.name, sentAt: now - 480000}],
      targets: [{...phone, id: 'phone'}, {...mac, id: 'mac'}, {name: 'Pixel 9', id: 'pixel', platform: 'android'}],
    };
    window.spaceReplies = {listFavorites: [], listHistory: []};
    window.BlancBrowserApi.invoke = async method => method === 'bangs' ? {enabled: false} : null;
    const send = window.chrome.send;
    window.chrome.send = (kind, payload) => {
      const [, method, args] = payload;
      const f = window.deviceFixture;
      if (method === 'syncSurface') {
        const [op, values] = args;
        window.spaceReplies.syncSurface = {listRemoteDevices: f.devices, listSentToThisDevice: f.inbox,
          listSendTargets: f.targets}[op] ?? [];
        if (op === 'hideSentItem') {
          f.calls.push([op, ...values]);
          window.spaceReplies.syncSurface = f.inbox.find(item => item.id === values[0]);
          f.inbox = f.inbox.filter(item => item.id !== values[0]);
        }
      }
      if (method === 'sendTabToDevice') window.spaceReplies.sendTabToDevice = {status: 'sent'};
      if (['sendTabToDevice', 'createTab'].includes(method)) f.calls.push([method, ...args]);
      send(kind, payload);
    };
  }, privateTab)});
  await page.frameLocator('#strip').locator('#islandPill').waitFor();
  await page.evaluate(glass => {
    if (glass) window.blancPrototypeEvent('nativeGlass', true);
    return window.BlancPrototypeHost.api.openIsland();
  }, glass);
  const panel = page.frameLocator('#overlay').locator('#islandPanel');
  await panel.locator('#footerDevices').click();
  await panel.locator('.sent-row').waitFor();
  return {page, panel};
}

test('Other devices keeps glass, inbox actions, grouped pins and keyboard focus at narrow widths', async t => {
  const {page, panel} = await openDevices(t);
  const count = panel.locator('#footerDevicesCount');
  assert.equal(await count.innerText(), '1');
  assert.match(await panel.locator('.sent-row .row-sub').innerText(), /^From MacBook Air · /);
  await panel.locator('.sent-dismiss').press('Enter');
  await panel.locator('.sent-row').waitFor({state: 'detached'});
  assert.ok(await panel.locator('#footerDevices').evaluate(el => el === document.activeElement));
  assert.equal(await count.innerText(), '2');
  assert.deepEqual(await page.evaluate(() => window.deviceFixture.calls), [['hideSentItem', 's1']]);
  const header = panel.locator('[data-device-id="phone"]');
  await header.press('Space');
  assert.equal(await header.getAttribute('aria-expanded'), 'true');
  assert.ok(await header.evaluate(el => el === document.activeElement));
  assert.equal(await header.locator('[data-icon="smartphone"]').count(), 1);
  assert.equal(await panel.locator('[data-device-id="mac"] [data-icon="laptop"]').count(), 1);
  const first = panel.locator('.remote-row').first();
  assert.equal(await first.locator('.row-tag').innerText(), 'Travel');
  assert.equal(await first.locator('.row-remote-pin').count(), 1);
  await page.setViewportSize({width: 1024, height: 384});
  assert.ok(await panel.evaluate(el => el.querySelector('#islandList').clientHeight >= 64 &&
    el.querySelector('#islandFooter').getBoundingClientRect().bottom <= innerHeight));
  await page.setViewportSize({width: 420, height: 680});
  assert.ok(await panel.evaluate(el => document.documentElement.dataset.nativeGlass === 'on' &&
    getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' &&
    [el, el.querySelector('#islandDrawer')].every(node => node.scrollWidth <= node.clientWidth)));
  await first.press('Enter');
  await page.waitForFunction(() => window.deviceFixture.calls.length === 2);
  assert.deepEqual(await page.evaluate(() => window.deviceFixture.calls[1].slice(0, 2)),
    ['createTab', 'https://maps.apple.com/']);
});

test('Other devices opens an incoming page once without triggering dismissal twice', async t => {
  const {page, panel} = await openDevices(t);
  await panel.locator('.sent-row .row-primary').press('Enter');
  await page.waitForFunction(() => window.deviceFixture.calls.length === 2);
  assert.deepEqual(await page.evaluate(() => window.deviceFixture.calls),
    [['hideSentItem', 's1'], ['createTab', 'https://typography.com/']]);
});

test('Send Tab includes send-only devices, requires a choice and keeps the exact name shortcut', async t => {
  const {page, panel} = await openDevices(t);
  const input = panel.locator('#addressInput');
  await panel.locator('.send-tab').click();
  await panel.locator('.send-target').first().waitFor();
  assert.equal(await panel.locator('.send-target').count(), 3);
  assert.equal(await panel.locator('.send-site').innerText(), 'blanc.day');
  await input.fill('/send pix');
  await input.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.deviceFixture.calls), []);
  await input.press('ArrowDown');
  assert.equal(await panel.locator('.send-target.active').innerText(), 'Pixel 9');
  await input.press('Enter');
  await panel.getByText('Sent to Pixel 9.', {exact: true}).waitFor();
  await input.fill('/send macbook AIR');
  await input.press('Enter');
  await panel.getByText('Sent to MacBook Air.', {exact: true}).waitFor();
  await input.fill('/send');
  await input.press('Enter');
  await panel.locator('.send-target').first().click();
  await panel.getByText('Sent to iPhone 16 Pro.', {exact: true}).waitFor();
  assert.deepEqual(await page.evaluate(() => window.deviceFixture.calls),
    [['sendTabToDevice', 1, 'pixel'], ['sendTabToDevice', 1, 'mac'], ['sendTabToDevice', 1, 'phone']]);
});

test('Send Tab never guesses between same-name devices or exposes private tabs', async t => {
  const {page, panel} = await openDevices(t);
  const input = panel.locator('#addressInput');
  await page.evaluate(() => { window.deviceFixture.targets[2].name = 'MacBook Air'; });
  await input.fill('/send MacBook Air');
  await panel.locator('.send-target').last().waitFor();
  await input.press('Enter');
  assert.equal(await panel.locator('.send-target').count(), 2);
  await panel.locator('.send-back').click();
  await panel.locator('.send-tab').waitFor();
  await input.fill('/send ');
  await panel.locator('.send-target').first().waitFor();
  await input.press('Escape');
  await panel.locator('.send-tab').waitFor();
  await page.evaluate(() => { window.deviceFixture.targets = []; });
  await input.fill('/send ');
  await panel.getByText('No other devices', {exact: true}).waitFor();
  assert.deepEqual(await page.evaluate(() => window.deviceFixture.calls), []);
  const {panel: privatePanel} = await openDevices(t, {privateTab: true});
  assert.equal(await privatePanel.locator('.send-tab').count(), 0);
  await privatePanel.locator('#addressInput').fill('/send ');
  assert.equal(await privatePanel.locator('.send-picker, .command-row').count(), 0);
});

test('Send Tab ignores late replies when the user changes their query', async t => {
  const {page, panel} = await openDevices(t);
  const input = panel.locator('#addressInput');
  await page.evaluate(() => {
    const send = window.chrome.send;
    window.chrome.send = (kind, payload) => {
      if (payload[1] === 'syncSurface' && payload[2][0] === 'listSendTargets') {
        window.finishTargets = () => send(kind, payload);
      } else send(kind, payload);
    };
  });
  await input.fill('/send Pixel 9');
  await input.press('Enter');
  await input.fill('/history');
  await page.evaluate(() => window.finishTargets());
  await panel.locator('.command-row.active').waitFor();
  assert.equal(await input.inputValue(), '/history');
  assert.deepEqual(await page.evaluate(() => window.deviceFixture.calls), []);
});

test('Other devices and incoming pages fit the Start Page cards with long names', async t => {
  const page = await open(t, '/pages/newtab.html', {beforeLoad: p => p.addInitScript(() => {
    const name = 'Studio MacBook Pro '.repeat(6);
    const tab = {title: 'Notes on typography '.repeat(12), url: 'https://fonts.google.com/'};
    const send = window.chrome.send;
    window.chrome.send = (kind, payload) => {
      const [id, method] = payload;
      const overrides = {
        widgetsRead: {devices: true},
        sentItems: [{id: 'page', ...tab, fromName: name, sentAt: Date.now()}],
        remoteDevices: [{deviceId: 'book', name, tabs: [tab]}],
      };
      if (kind === 'blancNewTab' && method in overrides)
        return queueMicrotask(() => window.blancNewTabReply(id, true, overrides[method]));
      send(kind, payload);
    };
  })});
  for (const row of ['.sent-item', '.remote-device']) {
    const card = page.locator(row);
    await card.waitFor();
    assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth));
  }
  assert.equal(await page.locator('.sent-dismiss').evaluate(el => getComputedStyle(el).opacity), '1');
  assert.equal(await page.locator('.remote-device-glyph').evaluate(el => el.getBoundingClientRect().width), 26);
});

test('Send Tab from the tab menu uses the clicked page and the recipient ID', async t => {
  const {page, row, menu} = await openTabActions(t);
  await page.evaluate(() => {
    const send = window.chrome.send;
    window.chrome.send = (kind, payload) => {
      const [, method, args] = payload;
      if (method === 'syncSurface') window.spaceReplies.syncSurface = args[0] === 'listSendTargets'
        ? [{id: 'phone', name: 'Travel phone', platform: 'ios'}] : [];
      if (method === 'sendTabToDevice') {
        window.sentTab = args;
        window.spaceReplies.sendTabToDevice = {status: 'sent'};
      }
      send(kind, payload);
    };
  });
  await row.click({button: 'right'});
  await menu.getByText('Send to Device').click();
  assert.equal(await menu.locator('.prototype-tab-menu-header').innerText(), 'studio.test');
  await menu.locator('button:has([data-icon="smartphone"])').press('Enter');
  await page.waitForFunction(() => window.sentTab);
  assert.deepEqual(await page.evaluate(() => window.sentTab), [2, 'phone']);
});

async function openRecovery(t, {privateTab = false} = {}) {
  const page = await open(t, '/host.html', {beforeLoad: p => p.addInitScript(privateTab => {
    if (window !== top) return;
    const site = {title: 'Field notes', url: 'https://example.test/' + 'notes/'.repeat(40)};
    window.desktopFixture = {
      tabs: [{id: '1', title: 'Start Page', url: 'blanc://newtab/', private: privateTab}],
      closed: [
        {id: '3', title: 'Reading '.repeat(30), window: true, tabCount: 12, closedAt: Date.now() - 5000},
        {...site, id: '4', closedAt: Date.now()},
      ],
    };
    window.spaceReplies = {listFavorites: [], listHistory: [], archiveNotice: {count: 2},
      archiveList: [{...site, id: '8', archivedAt: Date.now()}]};
    window.BlancBrowserApi.invoke = async method => method === 'bangs' ? {enabled: false} : null;
    window.recoveryCalls = [];
    const send = window.chrome.send;
    window.chrome.send = (kind, payload) => {
      const [, method, args] = payload;
      if (['archiveNoticeDone', 'archiveRestore', 'forgetClosedEntry', 'reopenClosedEntry', 'clearClosedEntries'].includes(method))
        window.recoveryCalls.push([method, ...args]);
      if (method === 'forgetClosedEntry')
        window.desktopFixture.closed = window.desktopFixture.closed.filter(e => e.id !== args[0]);
      if (method === 'clearClosedEntries') window.desktopFixture.closed = [];
      send(kind, payload);
    };
  }, privateTab)});
  await page.setViewportSize({width: 520, height: 680});
  await page.frameLocator('#strip').locator('#islandPill').waitFor();
  await page.evaluate(() => {
    window.blancPrototypeEvent('nativeGlass', true);
    return window.BlancPrototypeHost.api.openIsland();
  });
  const panel = page.frameLocator('#overlay').locator('#islandPanel');
  await panel.locator('.archive-notice').waitFor();
  return {page, panel};
}

test('Recently closed keeps the glass panel, complete counts and separate keyboard actions', async t => {
  const {page, panel} = await openRecovery(t);
  const toggle = panel.locator('.closed-band .ghead-toggle');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await toggle.press('Space');
  await page.setViewportSize({width: 420, height: 680});
  const count = panel.locator('.closed-count');
  assert.equal(await count.innerText(), '12 tabs');
  assert.ok(await count.evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.ok(await toggle.locator('.ghead-name').evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.ok(await panel.evaluate(el => document.documentElement.dataset.nativeGlass === 'on' &&
    getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' && el.scrollWidth <= el.clientWidth));
  const row = panel.locator('.closed-row').first();
  assert.equal(await row.locator('.row-title').innerText(), 'Field notes');
  assert.equal(await row.getByRole('button').count(), 2);
  await row.locator('.closed-forget').press('Enter');
  await panel.locator('.closed-band .ghead-n').getByText('1', {exact: true}).or(
    panel.locator('.closed-band .ghead-n', {hasText: /^1$/})).first().waitFor();
  assert.match(await row.locator('.closed-forget').getAttribute('aria-label'), /12 tabs/);
  await row.locator('.row-primary').press('Enter');
  await page.waitForFunction(() => window.recoveryCalls.length === 2);
  assert.deepEqual(await page.evaluate(() => window.recoveryCalls),
    [['forgetClosedEntry', '4'], ['reopenClosedEntry', '3']]);
});

test('Clearing closed tabs leaves the archive available through the one-time notice', async t => {
  const {page, panel} = await openRecovery(t);
  await panel.locator('.closed-band .ghead-toggle').click();
  await panel.locator('.closed-clear').click();
  await panel.locator('.closed-band').waitFor({state: 'detached'});
  await panel.locator('.archive-notice-view').click();
  const sheet = page.frameLocator('#sheet').locator('.page');
  await sheet.locator('#viewArchived[aria-pressed="true"]').waitFor();
  await sheet.locator('.archived-restore').waitFor();
  await checkLibraryGlass(page, sheet);
  assert.deepEqual(await page.evaluate(() => window.recoveryCalls), [['clearClosedEntries'], ['archiveNoticeDone']]);
});

test('Archived search hits retain their source for long URLs and stay out of private search', async t => {
  for (const privateTab of [false, true]) {
    const {page, panel} = await openRecovery(t, {privateTab});
    await panel.locator('.archive-notice-dismiss').click();
    await panel.locator('.archive-notice').waitFor({state: 'detached'});
    await panel.locator('#addressInput').fill('Field notes');
    const result = panel.locator('[data-result-kind="archived"]');
    await panel.locator('[data-result-kind]').first().waitFor();
    if (privateTab) {
      assert.equal(await result.count(), 0);
    } else {
      assert.equal(await result.locator('.row-tag').innerText(), 'Archived');
      await result.click();
      await page.waitForFunction(() => window.recoveryCalls.some(([method]) => method === 'archiveRestore'));
      assert.deepEqual(await page.evaluate(() => window.recoveryCalls), [['archiveNoticeDone'], ['archiveRestore', '8']]);
    }
  }
});

test('Archive keeps Restore and time visible, with no bulk clear on a filtered or empty list', async t => {
  const entry = {id: '19', title: 'A long title '.repeat(14), url: 'https://example.test/',
    spaceName: 'Space'.repeat(50), archivedAt: Date.now()};
  const {page, panel} = await openLibrary(t, 'history', {width: 590, height: 560, archive: [entry]});
  await panel.locator('#viewArchived').click();
  const row = panel.locator('.archived-row');
  assert.equal(await panel.locator('.archive-count').innerText(), '1');
  assert.ok(await row.evaluate(el => {
    const actions = el.querySelector('.actions');
    const time = el.querySelector('.meta > span');
    return getComputedStyle(actions).opacity === '1' && getComputedStyle(time).visibility === 'visible' &&
      time.scrollWidth <= time.clientWidth && time.getBoundingClientRect().right < actions.getBoundingClientRect().left &&
      el.scrollWidth <= el.clientWidth;
  }));
  await panel.locator('#search').fill('title');
  await panel.locator('#clearArchive').waitFor({state: 'hidden'});
  await row.locator('.danger').click();
  await panel.locator('#search').fill('');
  await panel.locator('#clearArchive').waitFor();
  await page.evaluate(() => { window.libraryFixture.archive = []; });
  await panel.locator('#clearArchive').click();
  assert.match(await panel.locator('.archive-hint').innerText(), /Settings → Appearance/);
  assert.ok(await panel.locator('#clearArchive').isHidden());
  assert.deepEqual(await page.evaluate(() => window.libraryFixture.calls), [['archiveForget', '19'], ['archiveClear']]);
});

test('Downloads keeps progress, filename suffix, keyboard focus and file actions at compact widths', async t => {
  const download = {id: '8', url: 'https://example.test/file', state: 'progressing',
    filename: 'Portfolio'.repeat(22) + '.pdf', receivedBytes: 13, totalBytes: 100};
  const {page, panel} = await openLibrary(t, 'downloads', {width: 640, height: 480, language: 'fr',
    downloads: [download, {...download, id: '9', state: 'completed', filename: 'README'}]});
  await checkLibraryGlass(page, panel);
  const first = panel.locator('.row').first();
  assert.equal(await first.locator('.file-type').textContent(), 'PDF');
  assert.equal(await first.locator('.ext').textContent(), '.pdf');
  assert.ok(await first.locator('.ext').evaluate(el =>
    el.getBoundingClientRect().right <= el.parentNode.getBoundingClientRect().right + 1));
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth));
  const show = panel.locator('[data-action-key="9:show"]');
  await show.focus();
  await page.evaluate(() => { window.libraryFixture.downloads[0].receivedBytes = 64; });
  await first.locator('[role="progressbar"][aria-valuenow="64"]').waitFor();
  assert.ok(await show.evaluate(el => el === document.activeElement));
  await show.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.libraryFixture.calls), [['sheetDownload', '9', 'show']]);
  await page.evaluate(() => { window.libraryFixture.downloads = []; });
  const empty = panel.locator('#list .empty');
  await empty.waitFor();
  assert.match(await empty.evaluate(el => getComputedStyle(el, '::before').backgroundImage), /welcome-sync-flight/);
  assert.ok(await panel.locator('#clearFinished').evaluate(el => el === document.activeElement));
});

async function openExtensions(t, {empty = false, glass = true, width = 1200, height = 760,
    mode = 'light', language = 'en', theme = 'golden', fixture} = {}) {
  const capabilities = {canToggle: true, canRemove: true, canAllowPrivate: true, canChangeSiteAccess: true};
  const item = {id: 'a'.repeat(32), name: 'Reading List', source: 'store', status: 'on', on: true, runnable: true};
  const detail = {version: '1.0', description: 'Save pages to read later.', warnings: [], capabilities,
    siteAccess: {current: 'click', options: ['click', 'site', 'all'], site: 'example.test', origin: 'https://example.test'}};
  const page = await open(t, '/host.html', {beforeLoad: page => page.addInitScript(({fixture, theme, language}) => {
    window.desktopFixture = {visualTheme: theme};
    window.__blancUiLanguage = language;
    window.extensionFixture = fixture;
  }, {theme, language, fixture: {items: empty ? [] : [item], details: {[item.id]: detail},
    results: [{id: 'b'.repeat(32), name: 'Color Picker', description: 'Pick a color.'}], icons: {}, calls: [], ...fixture}})});
  await page.setViewportSize({width, height});
  await page.emulateMedia({colorScheme: mode});
  await page.frameLocator('#strip').locator('#islandPill').waitFor();
  await page.evaluate(async glass => {
    window.blancPrototypeEvent('nativeGlass', glass);
    await window.BlancPrototypeHost.extensions();
  }, glass);
  const panel = page.locator('#extensionsPanel');
  await panel.waitFor();
  return {page, panel};
}

async function openSpaces(t, {single = false, width = 1000, height = 760, mode = 'light', glass = true} = {}) {
  const page = await open(t, '/host.html', {beforeLoad: page => page.addInitScript(single => {
    window.desktopFixture = {spaceName: 'home'};
    window.spaceActions = [];
    window.spaceReplies = {
      spaceMeta: {meta: {order: ['home', 'reading', 'music'], items: {
        home: {name: 'Home', tabCount: 2, color: '#426c4c', symbol: 'house'},
        reading: {name: 'Reading list', tabCount: 12, color: '#376694', symbol: 'book'},
        music: {name: 'Playlists', tabCount: 4, color: '#9b4761', symbol: 'music'},
      }}, elsewhere: [], held: []},
      spaceOtherProfiles: single ? {} : {profileId: 'p1', profileName: 'Personal', others: [
        {id: 'p2', name: 'Studio', status: 'saved', items: [
          {id: 'home', name: 'Projects', tabCount: 7, color: '#6757a3', symbol: 'briefcase'},
          {id: 'code', name: 'Development', tabCount: 3, color: '#3a3a3a', symbol: 'code'},
        ]},
      ]},
      spaceOpenInProfile: {ok: true, action: 'focus'},
    };
  }, single)});
  await page.setViewportSize({width, height});
  await page.emulateMedia({colorScheme: mode});
  await page.frameLocator('#strip').locator('#islandPill').waitFor();
  await page.evaluate(glass => {
    window.blancPrototypeEvent('nativeGlass', glass);
    window.BlancPrototypeHost.api.openSpacesMenu();
  }, glass);
  const menu = page.frameLocator('#overlay').locator('#workspaceSwitcher');
  await menu.locator('.ws-row-main.on').waitFor();
  return {page, menu};
}

async function expectGlassBounds(page, surface) {
  const bounds = await surface.boundingBox();
  await page.waitForFunction(rect => window.glassRects?.some(surface =>
    surface.radius > 0 && ['x', 'y', 'width', 'height'].every(key => Math.abs(surface[key] - rect[key]) < 1)), bounds);
}

test('Extensions fits the Mac glass surface, including after a resize, and respects Reduce Transparency', async t => {
  const {page, panel} = await openExtensions(t, {mode: 'dark'});
  const search = panel.locator('#extensionSearch');
  await expectGlassBounds(page, panel);
  assert.equal(await panel.locator('.extension-hero h2').textContent(), 'Reading List');
  assert.equal(await panel.locator('.extension-cover').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 193, 89)');
  assert.equal(await panel.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
  await search.fill('no match');
  assert.equal(await panel.locator('#extensionEmpty').textContent(), 'No matching extensions');
  assert.equal(await panel.locator('#extensionStart').isVisible(), false);
  assert.deepEqual(await page.evaluate(() => window.extensionFixture.calls), []);
  await search.fill('');
  await page.setViewportSize({width: 375, height: 540});
  // The native window buttons move the panel below them on the resize frame.
  await page.locator('#extensionsPanel.below-controls').waitFor();
  await expectGlassBounds(page, panel);
  await search.press('Tab');
  const open = panel.locator('[data-control="open"]');
  assert.equal(await open.evaluate(el => document.activeElement === el), true);
  await page.evaluate(() => window.blancPrototypeEvent('nativeGlass', false));
  assert.notEqual(await panel.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
  const site = panel.locator('.extension-access');
  await site.selectOption('site');
  assert.deepEqual(await page.evaluate(() => window.extensionFixture.calls),
    [['setExtensionSiteAccess', 'a'.repeat(32), 'site', '1', 'https://example.test']]);
  await panel.locator('[data-control="remove"]').focus();
  assert.ok(await panel.locator('[data-control="remove"]').evaluate(el => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }));
  await page.keyboard.press('Escape');
  assert.equal(await panel.locator('.extension-catalog').isVisible(), true);
  await page.keyboard.press('Escape');
  await panel.waitFor({state: 'hidden'});
});

test('empty Installed opens localized Discover and leaves store search and installation to explicit actions', async t => {
  const {page, panel} = await openExtensions(t, {empty: true, language: 'fr', width: 365, height: 524, glass: false});
  const search = panel.locator('#extensionSearch');
  await panel.locator('#extensionStart').click();
  assert.equal(await panel.locator('#extensionEmpty h2').textContent(), 'Blanc à votre image.');
  assert.equal(await search.evaluate(el => document.activeElement === el), true);
  assert.equal(await panel.locator('.extension-catalog').evaluate(el =>
    el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight), true);
  assert.equal(await panel.locator('#extensionEmpty .extension-link').isVisible(), true);
  assert.deepEqual(await page.evaluate(() => window.extensionFixture.calls), []);
  await search.fill('color');
  await panel.locator('.extension-row').click();
  assert.equal(await panel.locator('#extensionName').textContent(), 'Color Picker');
  assert.equal(await panel.locator('.extension-setting').count(), 0);
  assert.deepEqual(await page.evaluate(() => window.extensionFixture.calls), [['storeSearch', 'color']]);
  await panel.locator('[data-control="store"]').click();
  await page.waitForFunction(() => window.extensionFixture.calls.length === 2);
  assert.deepEqual(await page.evaluate(() => window.extensionFixture.calls[1]),
    ['createTab', 'https://chromewebstore.google.com/detail/' + 'b'.repeat(32)]);
});

test('Blanc 2 Spaces keeps native glass, profile grouping and profile-specific switching', async t => {
  const {page, menu} = await openSpaces(t, {mode: 'dark'});
  await expectGlassBounds(page, menu);
  await menu.locator('.ws-heading img').evaluate(img => img.decode());
  assert.equal(await menu.locator('.ws-heading h2').textContent(), 'Spaces');
  assert.deepEqual(await menu.locator('.ws-profile-heading').allTextContents(), ['Personal', 'Studio']);
  assert.deepEqual(await menu.locator('.ws-profile-badge[aria-hidden="true"]').allTextContents(), ['P', 'S']);
  assert.equal(await menu.locator('.ws-row-elsewhere .ws-row-more').count(), 0);
  for (const glass of [true, false]) {
    await page.evaluate(on => window.blancPrototypeEvent('nativeGlass', on), glass);
    assert.equal(await menu.evaluate(el => getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)'), glass);
  }
  const current = menu.locator('[data-current="true"]');
  assert.equal(await current.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 193, 89)');
  // The other profile has the same Space id. The heading must not take focus
  // or let the action fall back to opening the current profile's Space.
  await menu.locator('[data-focus-key="edit:music"]').press('ArrowDown');
  const next = menu.locator('.ws-row-elsewhere .ws-row-main').first();
  assert.equal(await next.evaluate(el => el === el.ownerDocument.activeElement), true);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.spaceActions.length > 0);
  assert.deepEqual(await page.evaluate(() => window.spaceActions), [['p2', 'home']]);
});

async function openVerticalTabs(t, {desktop = 'MacIntel', width = 248, language = 'en'} = {}) {
  const page = await open(t, '/host.html', {desktop, beforeLoad: p => p.addInitScript(({width, language}) => {
    window.__blancUiLanguage = language;
    localStorage.setItem('blanc.prototype.tabLayout', 'vertical');
    window.spaceReplies = {rail: width};
    const icon = document.createElement('canvas');
    icon.width = icon.height = 16;
    const ctx = icon.getContext('2d');
    const pins = ['1', '2', '3', '4', '5'].map(id => {
      ctx.fillStyle = id === '1' || id === '4' ? '#111' : '#f60';
      ctx.fillRect(2, 2, 12, 12);
      return {id, title: 'Pin ' + id, url: 'https://' + id + '.example/', pinned: true, favicon: icon.toDataURL()};
    });
    window.desktopFixture = {
      tabLayout: 'vertical', verticalTabsWidth: width, verticalTabsTextSize: width === 200 ? 'extra-large' : 'default',
      activeTabId: '1', groups: [{id: 'g', name: 'A group with a very long title', color: '#6757a3'}],
      tabs: [...pins, {id: '6', url: 'blanc://newtab/', title: 'Start Page', groupId: 'g', audible: true},
        {id: '7', url: 'https://example.org/', title: 'Private', private: true}],
    };
  }, {width, language})});
  const strip = page.frameLocator('#strip');
  const rail = strip.locator('#verticalTabsRail');
  await rail.locator('[data-tiles] .active .favicon.monochrome').waitFor();
  return {page, strip, rail};
}

test('internal pages share the orange 2 in Vertical Tabs, with no legacy mask', async t => {
  const {page, rail} = await openVerticalTabs(t);
  await page.evaluate(async () => {
    window.desktopFixture.tabs.push({id: '8', url: 'blanc://shortcuts/', title: 'Shortcuts'});
    await window.BlancPrototypeHost.refresh();
  });
  const icon = rail.locator('.favicon.internal');
  await icon.waitFor();
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({colorScheme});
    const paint = await icon.evaluate(el => {
      const s = getComputedStyle(el);
      return [s.backgroundImage, s.maskImage, s.borderRadius];
    });
    assert.deepEqual(paint, ['url("' + origin + '/icons/blanc-2.svg")', 'none', '0px']);
  }
});

test('Vertical Tabs share Island pins, keep keyboard actions and stay solid under Mac glass', async t => {
  const {page, strip, rail} = await openVerticalTabs(t);
  const pins = rail.locator('[data-tiles] .vertical-tab-row');
  const boxes = await pins.evaluateAll(rows => rows.map(row => row.getBoundingClientRect().toJSON()));
  assert.equal(boxes.length, 5);
  assert.ok(boxes.every(({height}, i) => height === 48 && (i < 4 ? boxes[0].y === boxes[i].y : boxes[i].y > boxes[0].y)));
  assert.equal(await rail.locator('.vertical-tabs-group-count').textContent(), '1');
  assert.equal(await rail.locator('.vertical-tab-private').textContent(), 'Private');
  assert.match(await rail.locator('.favicon.start-page').evaluate(e => getComputedStyle(e).backgroundImage), /blanc-2\.svg/);
  const pin = pins.first().locator('.vertical-tab-primary');
  await pin.press('ArrowRight');
  await pins.first().locator('.vertical-tab-close:focus-visible').waitFor();
  await page.emulateMedia({colorScheme: 'dark'});
  const icon = pins.first().locator('.favicon');
  assert.equal(await icon.evaluate(e => getComputedStyle(e).filter), 'invert(1)');
  assert.equal(await pins.nth(1).locator('.favicon').evaluate(e => getComputedStyle(e).filter), 'none');
  await pins.nth(3).locator('.vertical-tab-primary').hover();
  const preview = page.locator('.rail-card-picture.shown .rail-card-placeholder img.monochrome');
  await preview.waitFor();
  assert.equal(await preview.evaluate(e => getComputedStyle(e).filter), 'invert(1)');
  await page.mouse.move(600, 500);
  await preview.waitFor({state: 'hidden'});
  const canvas = await rail.evaluate(e => getComputedStyle(e).backgroundColor);
  assert.match(canvas, /^rgb\(/);
  await page.evaluate(() => window.blancPrototypeEvent('nativeGlass', true));
  await strip.locator('#islandPill[data-native-glass="on"]').waitFor();
  assert.equal(await rail.evaluate(e => getComputedStyle(e).backgroundColor), canvas);
  await page.evaluate(() => window.BlancPrototypeHost.api.openIsland());
  const panel = page.frameLocator('#overlay').locator('#islandPanel');
  await panel.locator('[data-tiles] .active .monochrome').waitFor();
  await expectGlassBounds(page, panel);
  assert.equal(await panel.evaluate(e => getComputedStyle(e).backgroundColor), 'rgba(0, 0, 0, 0)');
  assert.deepEqual(await panel.locator('[data-tiles] .active .monochrome').evaluate(e =>
    [e.offsetWidth, getComputedStyle(e).filter]), await icon.evaluate(e => [e.offsetWidth, getComputedStyle(e).filter]));
});

async function openFind(t, language = 'en') {
  const page = await open(t, '/host.html', {beforeLoad: p => p.addInitScript(language => {
    window.__blancUiLanguage = language;
    const send = window.chrome.send;
    window.findCalls = [];
    window.chrome.send = (kind, [id, method, args]) => {
      if (method === 'find' || method === 'stopFind') window.findCalls.push([method, ...args]);
      send(kind, [id, method, args]);
    };
  }, language)});
  await page.frameLocator('#strip').locator('#islandPill').waitFor();
  await page.evaluate(() => {
    window.blancPrototypeEvent('nativeGlass', true);
    return window.BlancPrototypeHost.api.openFindBar();
  });
  const bar = page.frameLocator('#overlay').locator('#findBar');
  await bar.waitFor();
  const result = (...args) => page.evaluate(args => window.BlancPrototypeHost.findResult(1, ...args), args);
  return {page, bar, result, input: bar.getByRole('searchbox'), count: bar.locator('#findCount'),
    prev: bar.locator('#findPrevBtn'), next: bar.locator('#findNextBtn'), status: bar.getByRole('status')};
}

test('Find in Page distinguishes a final miss from a pending search and clears stale feedback', async t => {
  const {page, bar, input, count, result, prev, next, status} = await openFind(t);
  assert.ok(await input.evaluate(el => el.matches(':focus')));
  assert.ok(await next.isDisabled() && await prev.isDisabled());
  const bounds = await bar.boundingBox();
  await input.fill('island');
  await result(0, 0, false);
  assert.equal(await count.textContent(), '');
  await result(1, 2, false);
  assert.equal(await status.textContent(), '');
  await result(1, 3, true);
  assert.equal(await count.textContent(), '1/3');
  assert.equal((await count.boundingBox()).height, 24);
  assert.equal(await status.textContent(), 'Match 1 of 3');
  await input.press('Enter');
  await input.press('Shift+Enter');
  await next.click();
  await prev.click();
  assert.ok(await input.evaluate(el => el.matches(':focus')));
  await input.press('Tab');
  assert.ok(await prev.evaluate(el => el.matches(':focus')));
  assert.deepEqual(await page.evaluate(() => window.findCalls), [
    ['find', 1, 'island', true, true],
    ...[true, false, true, false].map(forward => ['find', 1, 'island', forward, false]),
  ]);
  await input.fill('islands');
  assert.equal(await count.textContent(), '');
  await result(0, 0, true);
  assert.equal(await count.textContent(), 'No matches');
  assert.equal(await status.textContent(), 'No matches');
  assert.ok(await next.isDisabled() && await prev.isDisabled());
  assert.deepEqual(await bar.boundingBox(), bounds);
  await input.fill('');
  await result(1, 2, true);
  assert.equal(await status.textContent(), '');
  assert.equal(await count.textContent(), '');
  assert.deepEqual(await page.evaluate(() => window.findCalls.at(-1)), ['stopFind', 1]);
  await input.press('Escape');
  await bar.waitFor({state: 'hidden'});
});

test('Find in Page fits a narrow window, preserves the glass Island and resets on close', async t => {
  const {page, bar, input, count, result, next} = await openFind(t, 'it');
  await page.setViewportSize({width: 320, height: 440});
  await input.fill('blanc');
  await result(0, 0, true);
  assert.equal(await count.textContent(), 'Nessun risultato');
  assert.ok(await count.evaluate(el => el.scrollWidth <= el.clientWidth));
  for (const control of [input, next, bar.locator('#findCloseBtn')]) {
    const box = await control.boundingBox();
    assert.ok(box.width >= 28 && box.x >= 0 && box.x + box.width <= 320);
  }
  await checkGlassAbove(page, bar);
  assert.notEqual(await bar.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
  await bar.locator('#findCloseBtn').click();
  await bar.waitFor({state: 'hidden'});
  await page.evaluate(() => window.BlancPrototypeHost.api.openFindBar());
  await bar.waitFor();
  assert.equal(await input.inputValue(), '');
  assert.equal(await count.textContent(), '');
  assert.ok(await next.isDisabled());
});

async function openRailPreviews(t) {
  const page = await open(t, '/host.html', {beforeLoad: p => p.addInitScript(() => {
    localStorage.setItem('blanc.prototype.tabLayout', 'vertical');
    window.spaceReplies = {rail: 248};
    window.desktopFixture = {
      tabLayout: 'vertical', verticalTabsWidth: 248, activeTabId: '1',
      groups: [{id: 'g', name: 'Reading '.repeat(12), color: '#6757a3', collapsed: true}],
      tabs: [
        {id: '1', title: 'Current', url: 'https://active.test/'},
        {id: '2', title: 'Quiet', asleep: true, url: 'https://quiet.test/'},
        {id: '3', title: 'Private', private: true, url: 'https://private.test/'},
        {id: '4', title: 'Start Page', url: 'blanc://newtab/'},
        {id: '5', title: 'Left', splitId: 's', url: 'https://left.test/'},
        {id: '6', title: 'Right', splitId: 's', url: 'https://right.test/'},
        ...Array.from({length: 16}, (_, i) => ({
          id: String(i + 7), groupId: 'g', title: 'Reading ' + i, url: 'https://www.site' + i + '.test/',
        })),
      ],
      splits: [{id: 's', tabIds: ['5', '6'], layout: {widths: [.5, .5]}, focusedIndex: 0}],
    };
    const send = window.chrome.send;
    window.previewCalls = [];
    window.chrome.send = (kind, [id, method, args]) => {
      if (['tabThumbnail', 'watchThumbnail', 'switchTab', 'toggleGroupCollapsed'].includes(method))
        window.previewCalls.push([method, ...args]);
      send(kind, [id, method, args]);
    };
  })});
  const rail = page.frameLocator('#strip').locator('#verticalTabsRail');
  await rail.waitFor();
  await page.evaluate(() => window.blancPrototypeEvent('nativeGlass', true));
  return {page, rail, list: page.locator('.rail-card-list.shown'), picture: page.locator('.rail-card-picture.shown')};
}

test('A direct hover on a group row shows its preview, keeps the list usable and activates the tab', async t => {
  const {page, rail, list, picture} = await openRailPreviews(t);
  await page.setViewportSize({width: 740, height: 360});
  await rail.locator('[data-drag-header]').hover();
  const rows = list.locator('.rail-card-row');
  assert.equal(await list.locator('.rail-card-count').textContent(), '16');
  assert.equal(await rows.count(), 16);
  assert.ok(await list.locator('.rail-card-rows').evaluate(el => el.clientHeight < el.scrollHeight));
  const box = await list.boundingBox();
  assert.ok(box.y >= 8 && box.y + box.height <= 352);
  await rows.first().hover();
  await picture.getByText('Reading 0', {exact: true}).waitFor();
  const before = await picture.boundingBox();
  assert.ok(before.x >= box.x + box.width && before.x + before.width <= 732);
  assert.equal(await picture.locator('.rail-card-placeholder').getAttribute('data-initial'), 'S');
  await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 160; canvas.height = 640;
    window.BlancPrototypeHost.tabThumbnail(7, canvas.toDataURL('image/jpeg'));
  });
  await picture.locator('.rail-card-image > img').evaluate(img => img.decode());
  assert.deepEqual(await picture.boundingBox(), before);
  await rows.nth(1).hover();
  await picture.getByText('Reading 1', {exact: true}).waitFor();
  assert.equal(await picture.locator('.rail-card-image > img').count(), 0);
  await rows.nth(1).click();
  await page.waitForFunction(() => window.previewCalls.some(([method]) => method === 'switchTab'));
  assert.deepEqual(await page.evaluate(() => window.previewCalls.slice(-2)), [['toggleGroupCollapsed', 'g'], ['switchTab', 8]]);
});

test('Rail previews respect quiet, private and visible tabs and lay out both split panes', async t => {
  const {page, rail, picture} = await openRailPreviews(t);
  const hover = id => rail.locator(`.vertical-tab-primary[data-tab-id="${id}"]`).hover();
  await hover(1);
  await picture.getByText('Current').waitFor();
  assert.equal(await picture.locator('.rail-card-image').count(), 0);
  assert.equal(await picture.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
  await hover(2);
  await picture.locator('.rail-card-state').waitFor();
  assert.equal(await picture.locator('.rail-card-host').textContent(), 'quiet.test · quiet');
  await hover(3);
  await page.locator('.rail-card-picture[data-private="true"]').waitFor();
  assert.equal(await picture.locator('.rail-card-host').textContent(), 'private.test · Private');
  assert.equal(await picture.locator('.rail-card-image, img').count(), 0);
  await hover(4);
  await picture.locator('.rail-card-placeholder img[src="icons/blanc-2.svg"]').waitFor();
  assert.deepEqual(await page.evaluate(() => window.previewCalls), [['tabThumbnail', 2]]);
  await rail.locator('.vertical-split-row').hover();
  await picture.locator('.rail-card-panes').waitFor();
  assert.deepEqual(await picture.locator('.rail-card-image').evaluateAll(items => items.map(el => el.dataset.tabId)), ['5', '6']);
  await page.mouse.move(900, 600);
  await picture.waitFor({state: 'hidden'});
});

test('Vertical Tabs badges give up the trailing edge only to visible actions', async t => {
  const {page, rail} = await openVerticalTabs(t);
  const away = () => page.mouse.move(640, 550);
  await away();
  for (const badge of ['.vertical-tabs-group-count', '.vertical-tab-audio', '.vertical-tab-private']) {
    const marker = rail.locator(badge);
    const row = marker.locator('xpath=../..');
    const action = row.locator('.vertical-tabs-group-more, .vertical-tab-close');
    const inset = () => marker.evaluate(el =>
      el.parentElement.parentElement.getBoundingClientRect().right - el.getBoundingClientRect().right);
    const opacity = () => action.evaluate(el => getComputedStyle(el).opacity);
    const resting = await inset();
    assert.ok(resting >= 6 && resting <= 10, badge + ' inset ' + resting);
    assert.equal(await opacity(), '0');
    await row.hover();
    assert.equal(await opacity(), '1');
    assert.ok(await inset() >= resting + 20);
    await away();
    assert.equal(await inset(), resting);
    await action.focus();
    assert.equal(await opacity(), '1');
    assert.ok(await inset() >= resting + 20);
    await action.blur();
    assert.equal(await inset(), resting);
  }
  const group = rail.locator('.vertical-tabs-group-row');
  await group.hover();
  await group.locator('.vertical-tabs-group-more').click();
  await away();
  assert.ok(await group.evaluate(el => el.classList.contains('menu-open')));
  assert.ok(await group.evaluate(el =>
    el.querySelector('.vertical-tabs-group-count').getBoundingClientRect().right <
    el.querySelector('.vertical-tabs-group-more').getBoundingClientRect().left));
});

test('narrow Vertical Tabs leave space for translated actions, counts and the group menu', async t => {
  const {rail} = await openVerticalTabs(t, {desktop: 'Win32', width: 200, language: 'de'});
  assert.equal(await rail.locator('#verticalTabsNewShortcut').isVisible(), false);
  assert.equal(await rail.locator('#verticalTabsNew span').evaluate(e => e.scrollWidth <= e.clientWidth), true);
  for (const selector of ['.vertical-tabs-toolbar', '.vertical-tabs-group-row', '.vertical-tabs-footer']) {
    assert.ok(await rail.locator(selector).evaluate(e => e.scrollWidth <= e.clientWidth), selector);
  }
  await rail.locator('.vertical-tabs-group-header').press('ArrowDown');
  await rail.locator('.vertical-tabs-group .vertical-tab-primary:focus-visible').waitFor();
});

test('the Island footer anchors Spaces and resizes the Mac glass surface for the editor', async t => {
  const {page, menu} = await openSpaces(t);
  await menu.locator('.ws-row-main.on').press('Escape');
  await menu.waitFor({state: 'hidden'});
  await page.evaluate(() => window.BlancPrototypeHost.api.openIsland());
  const panel = page.frameLocator('#overlay').locator('#islandPanel');
  await panel.locator('#footerWorkspace').click();
  await menu.locator('.ws-profile-group').first().waitFor();
  await expectGlassBounds(page, menu);
  const rect = await menu.boundingBox();
  const anchor = await panel.boundingBox();
  assert.ok(rect.y >= anchor.y + anchor.height || rect.y + rect.height <= anchor.y);
  await menu.locator('[data-focus-key="new"]').click();
  await menu.locator('#workspaceName').waitFor();
  await expectGlassBounds(page, menu);
});

test('Spaces keeps the profile destination, editor and pinned command usable in a narrow window', async t => {
  const {page, menu} = await openSpaces(t, {width: 320, height: 400});
  const bounds = await menu.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 320 && bounds.y + bounds.height <= 400);
  const list = menu.locator('#workspaceSwitcherList');
  assert.equal(await list.evaluate(el => el.scrollHeight > el.clientHeight), true);
  const add = menu.locator('[data-focus-key="new"]');
  const y = (await add.boundingBox()).y;
  await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
  assert.equal((await add.boundingBox()).y, y);
  await add.click();
  await menu.locator('#workspaceProfile').selectOption('p2');
  assert.equal(await menu.locator('#workspaceProfile').inputValue(), 'p2');
  assert.equal(await list.evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await menu.locator('#workspaceName').press('Escape');
  await add.waitFor();
  assert.deepEqual(await page.evaluate(() => window.spaceActions), []);
});

test('Spaces omits the profile chrome when only one profile is present', async t => {
  const {menu} = await openSpaces(t, {single: true, glass: false});
  assert.equal(await menu.locator('.ws-profile-group').count(), 0);
  await menu.locator('[data-focus-key="new"]').click();
  await menu.locator('#workspaceName').waitFor();
  assert.equal(await menu.locator('#workspaceProfile').count(), 0);
});

// First visit, before anyone opens Customize. Exercise the same renderer on
// all desktop platform paths, with no saved clock or wallpaper preferences.
test('Blanc 2 starts with the Kickturn clock and matching controls on desktop', async t => {
  for (const desktop of ['MacIntel', 'Win32', 'Linux x86_64']) {
    const page = await open(t, '/pages/newtab.html', {desktop});
    await page.waitForSelector('[data-kickturn] #bbClock[data-font="allo"][data-style="solid"] .bb-colon');
    const defaults = await page.evaluate(async () => {
      const $ = s => document.querySelector(s);
      const on = s => $(s)?.getAttribute('aria-pressed') === 'true';
      const clock = $('#bbClock');
      await document.fonts.ready;
      const style = getComputedStyle(clock);
      const rays = getComputedStyle(clock, '::after');
      const colon = getComputedStyle($('.bb-colon'));
      return {
        wallpaper: on('#kickturnWallpaperPick'), auto: on('[data-kickturn-mode="auto"]'),
        strokes: on('[data-kickturn-option="strokes"]'), shortcuts: on('[data-kickturn-option="shortcuts"]'),
        font: on('[data-clock-font-pick="allo"]'), solid: on('[data-clock-style-pick="solid"]'),
        automatic: on('[data-clock-color-pick="auto"]'), slider: $('#clockWeight').value,
        weight: style.fontWeight, roundness: style.fontVariationSettings,
        angle: Math.round(Math.atan(new DOMMatrix(style.transform).c) * 180 / Math.PI),
        painted: rays.maskImage !== 'none' && colon.maskImage !== 'none' &&
          rays.backgroundColor === colon.backgroundColor && rays.display !== 'none',
        date: clock.closest('.bb-clock-row').nextElementSibling.id,
      };
    });
    assert.deepEqual(defaults, {
      wallpaper: true, auto: true, strokes: true, shortcuts: true,
      font: true, solid: true, automatic: true, slider: '870', weight: '870',
      roundness: '"ROND" 10', angle: -5, painted: true, date: 'startDate',
    }, desktop);
  }
});

test('Billboard keeps two rows of six, accessible titles and pin controls on compact tiles', async t => {
  const page = await open(t, '/pages/newtab.html');
  await page.waitForSelector('#bbFavorites .bb-site:nth-child(12)');
  const link = page.locator('#bbFavorites .bb-fav').first();
  await link.locator('.tile.monochrome').waitFor();
  assert.equal(await link.getAttribute('title'), 'Site 0');
  assert.match(await link.getAttribute('aria-label'), /Site 0/);
  assert.equal(await link.locator('.label').isVisible(), false);
  const boxes = await page.locator('#bbFavorites .bb-fav').evaluateAll(links =>
    links.map(el => el.getBoundingClientRect().toJSON()));
  assert.ok(Math.abs(boxes[0].width - 61.2) < .1 && boxes[0].height === boxes[0].width);
  assert.equal(boxes[5].top, boxes[0].top);
  assert.ok(boxes[6].top > boxes[0].bottom);
  const pin = page.locator('#bbFavorites .bb-site-pin').first();
  assert.equal(await pin.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
  await link.focus();
  assert.equal(await pin.evaluate(el => getComputedStyle(el).pointerEvents), 'auto');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  // A focused tile follows Blanc's muted surface. Champagne keeps its original warm fill.
  assert.equal(await link.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(48, 45, 39)');
  assert.equal(await link.locator('.tile').evaluate(el => getComputedStyle(el).filter), 'invert(1)');
  await page.evaluate(() => { document.documentElement.dataset.visualTheme = 'champagne'; });
  assert.equal(await link.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(47, 39, 32)');
  assert.equal(await link.locator('.tile').evaluate(el => getComputedStyle(el).filter), 'invert(1)');
});

test('closed Island has round ends at each size with or without native glass', async t => {
  const page = await open(t, '/host.html');
  const pill = page.frameLocator('#strip').locator('#islandPill');
  await pill.waitFor();
  for (const glass of [false, true]) {
    await page.evaluate(enabled => window.blancPrototypeEvent('nativeGlass', enabled), glass);
    for (const [size, height] of [['default', 44], ['large', 50], ['extra-large', 56]]) {
      const result = await pill.evaluate((el, size) => {
        el.ownerDocument.documentElement.dataset.islandSize = size;
        const style = getComputedStyle(el);
        return {height: parseFloat(style.height) * el.currentCSSZoom,
          radius: parseFloat(style.borderTopLeftRadius) * el.currentCSSZoom,
          shape: style.cornerTopLeftShape, face: getComputedStyle(el, '::after').cornerTopRightShape};
      }, size);
      assert.ok(Math.abs(result.height - height) < .05, JSON.stringify(result));
      assert.ok(Math.abs(result.radius - height / 2) < .05, JSON.stringify(result));
      assert.match(result.shape, /^(?:round|superellipse\(1\))$/);
      assert.equal(result.face, result.shape);
    }
  }
});

async function openDesktop(t, state = {}, locale = 'en') {
  const page = await open(t, '/host.html', {beforeLoad: p => p.addInitScript(({state, locale}) => {
    window.__blancUiLanguage = locale;
    window.desktopFixture = state;
    window.sharingActions = [];
  }, {state, locale})});
  await page.frameLocator('#strip').locator('#islandPill').waitFor();
  await page.evaluate(() => window.blancPrototypeEvent('nativeGlass', true));
  return page;
}

test('Ctrl+Tab keeps the active tile in view and preserves the Mac glass surface', async t => {
  const tabs = Array.from({length: 12}, (_, i) => ({
    id: String(i + 1), title: i ? 'Long title '.repeat(20) + i : 'Start Page',
    url: i ? 'https://www.site' + i + '.test/article' : 'blanc://newtab/',
  }));
  const page = await openDesktop(t, {tabs});
  await page.evaluate(() => { window.spaceReplies = {tabActivationOrder: [1, 3, 2]}; });
  const switchTab = (action, direction = 1) =>
    page.evaluate(([action, direction]) => window.BlancPrototypeHost.tabSwitch(action, direction), [action, direction]);
  const card = page.frameLocator('#overlay').locator('#switcherCard');
  const tiles = card.getByRole('option');
  const selected = card.getByRole('option', {selected: true});
  const count = card.locator('#switcherCount');
  await switchTab('step');
  await card.waitFor();
  await expectGlassBounds(page, card);
  const full = await card.boundingBox();
  assert.equal(full.width, 528);
  assert.equal(full.height, 124);
  assert.equal(await card.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
  assert.equal(await tiles.count(), 12);
  assert.equal(await count.textContent(), '2 / 12');
  assert.equal(await card.locator('#switcherHost').textContent(), 'site2.test');
  assert.equal(await card.locator('#switcherTitle').evaluate(el => el.scrollWidth > el.clientWidth), true);
  assert.equal(await tiles.first().locator('.favicon.start-page').count(), 1);
  const original = await tiles.first().elementHandle();
  await switchTab('step', -1);
  assert.equal(await original.getAttribute('aria-selected'), 'true');
  assert.equal(await count.textContent(), '1 / 12');
  await switchTab('step', -1);
  assert.equal(await count.textContent(), '12 / 12');
  assert.equal(await selected.getAttribute('id'), await card.getByRole('listbox').getAttribute('aria-activedescendant'));
  const inView = () => selected.evaluate(el => {
    const tile = el.getBoundingClientRect(), row = el.parentElement.getBoundingClientRect();
    return tile.left >= row.left && tile.right <= row.right;
  });
  assert.ok(await inView());
  await page.setViewportSize({width: 380, height: 480});
  await expectGlassBounds(page, card);
  assert.ok(await inView());
  await switchTab('step');
  assert.ok(await inView());
  assert.equal(await selected.getAttribute('aria-label'), 'Start Page');
  await switchTab('cancel');
  await card.waitFor({state: 'hidden'});
  assert.deepEqual(await page.evaluate(() => window.sharingActions), []);

  await page.evaluate(() => {
    window.desktopFixture.tabs.length = 3;
    window.blancPrototypeEvent('nativeGlass', false);
  });
  await switchTab('step');
  await card.waitFor();
  const compact = await card.boundingBox();
  assert.equal(compact.width, 272);
  assert.equal(compact.x + compact.width / 2, 190);
  assert.notEqual(await card.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
  await tiles.last().click();
  await card.waitFor({state: 'hidden'});
  assert.deepEqual(await page.evaluate(() => window.sharingActions), [['switchTab', 2]]);
});

test('Ctrl+Tab follows dark glass over a dark Start Page even in light mode', async t => {
  const page = await openDesktop(t, {tabs: [
    {id: '1', title: 'Start Page', url: 'blanc://newtab/'},
    {id: '2', title: 'Notes', url: 'https://notes.test/'},
  ]});
  await page.evaluate(async () => {
    const icon = document.createElement('canvas');
    icon.width = icon.height = 16;
    icon.getContext('2d').fillRect(2, 2, 12, 12);
    window.desktopFixture.tabs[1].favicon = icon.toDataURL();
    window.spaceReplies = {tabActivationOrder: []};
    await window.BlancPrototypeHost.tabSwitch('step');
  });
  const overlay = page.frameLocator('#overlay');
  const icon = overlay.locator('#switcherCard .favicon.monochrome');
  await icon.waitFor();
  assert.equal(await icon.evaluate(el => getComputedStyle(el).filter), 'none');
  await page.evaluate(() => window.BlancPrototypeHost.pageBackdrop(1, {layers: [{color: 'rgb(18, 14, 8)'}]}));
  await overlay.locator('#switcherCard[data-glass-dark]').waitFor();
  assert.equal(await icon.evaluate(el => getComputedStyle(el).filter), 'invert(1)');
  await page.evaluate(() => window.BlancPrototypeHost.tabSwitch('release'));
  await overlay.locator('#switcherCard').waitFor({state: 'hidden'});
  assert.deepEqual(await page.evaluate(() => window.sharingActions), [['switchTab', 2]]);
});

async function openGroupEditor(t, {rail = false, mode = 'light', locale = 'en', width = 1060, height = 620, spaces = true} = {}) {
  const page = await open(t, '/host.html', {beforeLoad: async page => {
    await page.emulateMedia({colorScheme: mode});
    await page.setViewportSize({width, height});
    await page.addInitScript(({rail, locale, spaces}) => {
      window.__blancUiLanguage = locale;
      if (rail) localStorage.setItem('blanc.prototype.tabLayout', 'vertical');
      window.desktopFixture = {
        ...(rail && {tabLayout: 'vertical', verticalTabsWidth: 248}), spaceName: spaces ? 'home' : null,
        groups: [{id: 'g', name: 'Design inspiration', color: '#6757a3'}, {id: 'h', name: 'Weekend', collapsed: true}],
        tabs: [
          {id: '1', title: 'Start Page', url: 'blanc://newtab/'},
          {id: '2', title: 'Design notes', url: 'https://studio.test/', groupId: 'g'},
          {id: '3', title: 'Photography', url: 'https://photos.test/', groupId: 'g'},
          {id: '4', title: 'Architecture', url: 'https://architecture.test/', groupId: 'g'},
          {id: '5', title: 'Weekend plans', url: 'https://weekend.test/', groupId: 'h'},
        ],
      };
      window.spaceReplies = {rail: 248, ...(spaces && {
        spaceMeta: {meta: {order: ['home', 'reading'], items: {
          home: {name: 'Home', tabCount: 5}, reading: {name: 'Reading list', tabCount: 7},
        }}, elsewhere: [], held: []},
      })};
    }, {rail, locale, spaces});
  }});
  await page.evaluate(() => {
    const send = window.chrome.send;
    window.groupCalls = [];
    window.chrome.send = (kind, [id, method, args]) => {
      if (method === 'geometry') window.groupBounds = args.slice(4, 8);
      if (['setGroupColor', 'renameGroup', 'closeGroup', 'spaceMoveTabs', 'ungroupGroup'].includes(method))
        window.groupCalls.push([method, ...args]);
      const group = window.desktopFixture.groups[0];
      if (method === 'setGroupColor') group.color = args[1];
      if (method === 'renameGroup') {
        const duplicate = args[1] === 'Weekend';
        window.spaceReplies.renameGroup = duplicate ? {ok: false, error: 'duplicate'} : {ok: true};
        if (!duplicate) group.name = args[1];
      }
      if (method === 'spaceMoveTabs') window.spaceReplies.spaceMoveTabs = {ok: true, movedCount: 3};
      send(kind, [id, method, args]);
    };
  });
  const strip = page.frameLocator('#strip');
  const overlay = page.frameLocator('#overlay');
  await strip.locator('#islandPill').waitFor();
  await page.evaluate(() => window.blancPrototypeEvent('nativeGlass', true));
  if (!rail) await page.evaluate(() => window.BlancPrototypeHost.api.openIsland());
  const trigger = rail ? strip.locator('.vertical-tabs-group[data-group-id="g"] .vertical-tabs-group-more')
    : overlay.locator('.island-ghead[data-group-id="g"] .ghead-more');
  const menu = overlay.locator('#groupMenu');
  await trigger.waitFor();
  return {page, overlay, trigger, menu};
}

test('Group editor keeps native Island glass, extends hit bounds and applies color from the keyboard', async t => {
  const {page, overlay, trigger, menu} = await openGroupEditor(t);
  const panel = overlay.locator('#islandPanel');
  const name = menu.getByRole('textbox');
  await trigger.locator('..').click({button: 'right'});
  await name.waitFor();
  await expectGlassBounds(page, panel);
  assert.equal(await panel.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
  const box = await menu.boundingBox();
  await page.waitForFunction(bottom => window.groupBounds?.[1] + window.groupBounds?.[3] >= bottom - 1, box.y + box.height);
  assert.equal(await name.inputValue(), 'Design inspiration');
  assert.equal(await menu.getByRole('radio').count(), 9);
  await page.keyboard.press('Tab');
  await menu.getByRole('button', {name: 'Done'}).and(menu.locator(':focus')).waitFor();
  await page.keyboard.press('Tab');
  await menu.locator('[aria-checked="true"]:focus').waitFor();
  await page.keyboard.press('ArrowRight');
  await menu.getByRole('radio', {name: 'Rose', checked: true}).waitFor();
  await menu.getByRole('radio', {name: 'No color'}).click();
  await name.fill('Sketches');
  await menu.getByRole('button', {name: 'Done'}).click();
  await menu.waitFor({state: 'hidden'});
  assert.deepEqual(await page.evaluate(() => window.groupCalls), [
    ['setGroupColor', 'g', '#9b4761'], ['setGroupColor', 'g', null], ['renameGroup', 'g', 'Sketches'],
  ]);
  await trigger.locator('..').filter({hasText: 'Sketches'}).waitFor();
  await page.evaluate(() => window.blancPrototypeEvent('nativeGlass', false));
  assert.notEqual(await panel.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
});

test('Group editor blocks destructive actions on duplicate names and Escape discards a draft', async t => {
  const {page, trigger, menu} = await openGroupEditor(t, {spaces: false});
  await trigger.click();
  const name = menu.getByRole('textbox');
  await name.fill('Weekend');
  await menu.getByText('Close Group', {exact: true}).click();
  await menu.getByRole('status').waitFor();
  assert.equal(await name.getAttribute('aria-invalid'), 'true');
  assert.equal(await menu.getByText('Move Group to Space').isVisible(), false);
  await name.fill('Unfinished');
  assert.equal(await menu.getByRole('status').isVisible(), false);
  await page.keyboard.press('Escape');
  await menu.waitFor({state: 'hidden'});
  assert.ok(await trigger.evaluate(el => el === document.activeElement));
  assert.deepEqual(await page.evaluate(() => window.groupCalls), [['renameGroup', 'g', 'Weekend']]);
});

test('Group menu on a fresh rail anchors at its edge and moves the whole group to the chosen Space', async t => {
  const {page, trigger, menu} = await openGroupEditor(t, {rail: true, mode: 'dark'});
  await trigger.locator('..').hover();
  await trigger.click();
  const move = menu.getByText('Move Group to Space', {exact: true});
  await move.waitFor();
  const edge = await page.locator('#overlay').boundingBox();
  assert.equal((await menu.boundingBox()).x, edge.x + 8);
  await move.click();
  assert.ok(await menu.getByRole('button', {name: 'Home'}).isDisabled());
  await page.keyboard.press('Escape');
  await move.waitFor();
  await move.click();
  await menu.getByRole('button', {name: 'Back'}).click();
  assert.ok(await move.evaluate(el => el === document.activeElement));
  await move.click();
  await menu.getByRole('button', {name: 'Reading list'}).click();
  await page.waitForFunction(() => window.groupCalls.length > 0);
  assert.deepEqual(await page.evaluate(() => window.groupCalls), [['spaceMoveTabs', [2, 3, 4], 'reading', false, 'g']]);
});

test('Group editor fits translated commands after resize and opens the group-bound New Space editor', async t => {
  const {page, overlay, trigger, menu} = await openGroupEditor(t, {locale: 'de', width: 760, height: 490});
  await trigger.click();
  await menu.waitFor();
  await page.setViewportSize({width: 365, height: 232});
  await page.waitForFunction(() => {
    const el = document.getElementById('overlay').contentDocument.getElementById('groupMenu');
    const rect = el.getBoundingClientRect();
    return rect.x >= 0 && rect.right <= 365 && rect.bottom <= 232 && el.scrollWidth <= el.clientWidth;
  });
  await menu.getByText('Gruppe in Space verschieben').click();
  await menu.getByText('Neuer Space…').click();
  await overlay.locator('#workspaceName').waitFor();
  assert.match(await overlay.locator('#workspaceSwitcher').innerText(), /Design inspiration/);
});

async function openTabActions(t, {locale = 'en', mode = 'light', width = 1120, height = 680, rail = false,
    resting = false, fixture = {}, rules = {}} = {}) {
  const page = await open(t, '/host.html', {beforeLoad: async page => {
    await page.emulateMedia({colorScheme: mode});
    await page.setViewportSize({width, height});
    // Serve the real adapter in our isolated test origin. Production permits
    // only the embedded chrome://blanc-prototype documents.
    const adapter = fs.readFileSync(new URL('adapter.js', assets), 'utf8');
    await page.route(origin + '/adapter.js', route => route.fulfill({contentType: 'text/javascript',
      body: adapter.replace("location.origin === 'chrome://blanc-prototype'", "location.origin === '" + origin + "'")}));
    await page.addInitScript(({locale, rail, fixture, rules}) => {
      window.__blancUiLanguage = locale;
      if (rail) localStorage.setItem('blanc.prototype.tabLayout', 'vertical');
      window.desktopFixture = {...(rail && {tabLayout: 'vertical', verticalTabsWidth: 248}), spaceName: 'home', tabs: [
        {id: '1', title: 'Start Page', url: 'blanc://newtab/'},
        {id: '2', title: 'Design notes', url: 'https://studio.test/work?private=value', siteMuted: false, canSend: true},
        {id: '3', title: 'Photography', url: 'https://photos.test/'},
      ], ...fixture};
      window.spaceReplies = {
        rail: 248,
        batchTabsMenuState: {canMove: true, canPlace: true, canGroup: true, canCopy: true, canReload: true, canMutate: true, canQuiet: false, ...rules},
        startPinMenuState: {enabled: true, url: window.desktopFixture.tabs[1].url},
        spaceMeta: {meta: {order: ['home', 'reading'], items: {
          home: {name: 'Home', tabCount: 3}, reading: {name: 'Reading list', tabCount: 7},
        }}, elsewhere: [], held: []},
      };
    }, {locale, rail, fixture, rules});
  }});
  await page.frameLocator('#strip').locator('#islandPill').waitFor();
  await page.evaluate(() => window.blancPrototypeEvent('nativeGlass', true));
  if (!rail && !resting) await page.evaluate(() => window.BlancPrototypeHost.api.openIsland());
  const overlay = page.frameLocator('#overlay');
  const row = rail ? page.frameLocator('#strip').locator('.vertical-tab-primary[data-tab-id="2"]')
    : overlay.locator('#islandList .tab-row[data-tab-id="2"]');
  const menu = overlay.locator('body > .prototype-tab-menu');
  if (!resting) await row.waitFor();
  return {page, overlay, row, menu};
}

test('Tab menu keeps Island glass, restores its place from submenus and acts on the clicked tab', async t => {
  const {page, row, overlay, menu} = await openTabActions(t);
  const panel = overlay.locator('#islandPanel');
  await page.evaluate(() => {
    const send = window.chrome.send;
    window.tabMenuCalls = [];
    window.chrome.send = (kind, [id, method, args]) => {
      if (method === 'createSplit') window.tabMenuCalls.push([method, ...args]);
      send(kind, [id, method, args]);
    };
  });
  await row.click({button: 'right'});
  await menu.waitFor();
  await expectGlassBounds(page, panel);
  assert.equal(await panel.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
  assert.equal(await menu.locator('.prototype-tab-menu-header').textContent(), 'studio.test');
  assert.equal(await menu.locator('button:not(:has(svg[aria-hidden=true]))').count(), 0);
  const spaces = menu.getByRole('menuitem', {name: 'Move to Space'});
  await spaces.press('ArrowRight');
  await menu.getByRole('menuitemradio', {name: 'Home', checked: true}).waitFor();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await spaces.evaluate(el => el === document.activeElement), true);
  await menu.getByText('Send to Device').click();
  await menu.locator('button:disabled').waitFor();
  await menu.getByRole('menuitem', {name: 'Back'}).click();
  await menu.locator('button:focus').filter({hasText: 'Send to Device'}).waitFor();
  await menu.getByRole('menuitem', {name: 'Split with'}).click();
  await menu.locator('button[data-tab-id="3"]').click();
  await menu.waitFor({state: 'hidden'});
  await page.waitForFunction(() => window.tabMenuCalls.length === 1);
  assert.deepEqual(await page.evaluate(() => window.tabMenuCalls), [['createSplit', 2, 3]]);
});

test('Tab menu handles a short translated window and keeps the multiple selection on Escape', async t => {
  const {page, row, menu} = await openTabActions(t, {locale: 'de', mode: 'dark', width: 394, height: 420});
  await row.click({button: 'right'});
  await menu.waitFor();
  const box = await menu.boundingBox();
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 394 && box.y + box.height <= 420);
  assert.ok(await menu.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight > el.clientHeight));
  await page.keyboard.press('End');
  await menu.locator('button:last-child:focus').waitFor();
  assert.ok(await menu.evaluate(el => el.scrollTop > 0));
  await page.keyboard.press('Escape');
  await menu.waitFor({state: 'hidden'});
  await page.evaluate(() => window.BlancPrototypeHost.api.selectTab('2', 'toggle'));
  await row.click({button: 'right'});
  await menu.locator('[data-action="batch-space"]').click();
  assert.equal(await menu.locator('[aria-checked="true"]').isDisabled(), true);
  await page.keyboard.press('Escape');
  await menu.locator('[data-action="batch-space"]:focus').waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor({state: 'hidden'});
  assert.deepEqual(await page.evaluate(async () => (await window.BlancPrototypeHost.api.getAllTabs()).selectedTabIds), ['1', '2']);
});

test('Tab menu follows the Vertical Tabs target into the overlay', async t => {
  const {page, row, menu} = await openTabActions(t, {rail: true, height: 900});
  const box = await row.boundingBox();
  await row.click({button: 'right', position: {x: 90, y: 12}});
  await menu.waitFor();
  assert.equal(await menu.locator('.prototype-tab-menu-header').textContent(), 'studio.test');
  // The overlay starts at the end of the rail. The menu stays inside
  // this frame, level with the point where the row was clicked.
  const overlay = await page.locator('#overlay').boundingBox();
  const bounds = await menu.boundingBox();
  assert.equal(bounds.x, overlay.x + 8);
  assert.ok(Math.abs(bounds.y - (box.y + 12)) < 2);
  await menu.getByRole('menuitem', {name: 'Open in Glance'}).waitFor();
});

// A window whose closed Island shows a pinned tile beside its folded group.
const groupedTabs = {
  activeTabId: '2',
  groups: [{id: 'work', name: 'Work', collapsed: true, color: null}, {id: 'trip', name: 'Lisbon trip', collapsed: false, color: null}],
  tabs: [
    {id: '1', title: 'Mail', url: 'https://mail.test/', pinned: true},
    {id: '2', title: 'Design notes', url: 'https://studio.test/work', groupId: 'work'},
    {id: '3', title: 'Photography', url: 'https://photos.test/', groupId: 'work'},
    {id: '4', title: 'Flights', url: 'https://flights.test/', groupId: 'trip'},
  ],
};
async function recordGroupCalls(page) {
  await page.evaluate(() => {
    const send = window.chrome.send;
    window.groupCalls = [];
    window.chrome.send = (kind, [id, method, args]) => {
      if (method === 'setTabGroup') window.groupCalls.push(args);
      send(kind, [id, method, args]);
    };
  });
}

test('A closed Island icon opens the menu of its own tab, with or without a row in the panel', async t => {
  const split = {...groupedTabs, groups: [], splits: [{id: 's', tabIds: ['2', '3'], focusedIndex: 0}],
    tabs: groupedTabs.tabs.map(({groupId, ...tab}) => ['2', '3'].includes(tab.id) ? {...tab, splitId: 's'} : tab)};
  for (const [name, fixture, id, site] of [
    ['a pinned tile', groupedTabs, '1', 'mail.test'],
    ['a tab in a folded group', groupedTabs, '3', 'photos.test'],
    ['a split\'s second pane', split, '3', 'photos.test'],
    ['an open tab', split, '4', 'flights.test'],
  ]) await t.test(name, async t => {
    const {page, menu} = await openTabActions(t, {resting: true, fixture});
    await page.frameLocator('#strip').locator(`#islandPill .island-dot[data-tab-id="${id}"]`).click({button: 'right'});
    await menu.waitFor();
    assert.equal(await menu.locator('.prototype-tab-menu-header').first().textContent(), site);
  });
});

test('The rest of the closed Island still opens the current tab\'s menu', async t => {
  const {page, menu} = await openTabActions(t, {resting: true, fixture: groupedTabs});
  await page.frameLocator('#strip').locator('#islandPill .pill-overflow').click({button: 'right'});
  await menu.waitFor();
  assert.equal(await menu.locator('.prototype-tab-menu-header').first().textContent(), 'studio.test');
});

test('Move to Group lists the window\'s groups and moves the clicked tab', async t => {
  const {page, row, menu} = await openTabActions(t, {fixture: {...groupedTabs,
    groups: groupedTabs.groups.map(group => ({...group, collapsed: false}))}});
  await recordGroupCalls(page);
  const openGroups = async () => {
    await row.click({button: 'right'});
    await menu.getByRole('menuitem', {name: 'Move to Group'}).click();
  };
  await openGroups();
  assert.deepEqual(await menu.getByRole('menuitemradio').evaluateAll(rows =>
    rows.map(row => [row.textContent, row.getAttribute('aria-checked'), row.disabled])),
  [['Work', 'true', false], ['Lisbon trip', 'false', false]]);
  await menu.getByRole('menuitem', {name: 'New Group…'}).waitFor();
  await menu.getByRole('menuitemradio', {name: 'Lisbon trip'}).click();
  await page.waitForFunction(() => window.groupCalls.length === 1);
  await openGroups();
  await menu.getByRole('menuitem', {name: 'Remove from Group'}).click();
  await page.waitForFunction(() => window.groupCalls.length === 2);
  assert.deepEqual(await page.evaluate(() => window.groupCalls), [[2, 'trip'], [2, null]]);
  await openGroups();
  await menu.getByRole('menuitem', {name: 'New Group…'}).click();
  await page.waitForFunction(() => document.getElementById('overlay').contentDocument
    .getElementById('addressInput').value.startsWith('/group'));
});

test('A pinned tile can join a group or start one, and a tab Blanc can\'t move cannot', async t => {
  await t.test('pinned', async t => {
    // Native answers canGroup: false for any pin, but groups one and keeps its pin.
    const {page, menu} = await openTabActions(t, {resting: true, fixture: groupedTabs, rules: {canGroup: false}});
    await recordGroupCalls(page);
    await page.frameLocator('#strip').locator('#islandPill .mini-pin-tile').click({button: 'right'});
    await menu.getByRole('menuitem', {name: 'Move to Group'}).click();
    assert.equal(await menu.getByRole('menuitem', {name: 'Remove from Group'}).count(), 0);
    assert.equal(await menu.getByRole('menuitem', {name: 'New Group…'}).isDisabled(), false);
    await menu.getByRole('menuitemradio', {name: 'Work'}).click();
    await page.waitForFunction(() => window.groupCalls.length === 1);
    assert.deepEqual(await page.evaluate(() => window.groupCalls), [[1, 'work']]);
  });
  await t.test('private or recording', async t => {
    const {menu, row} = await openTabActions(t, {fixture: {...groupedTabs, groups: [groupedTabs.groups[1]],
      tabs: groupedTabs.tabs.map(tab => tab.groupId === 'work' ? {...tab, groupId: null, private: true} : tab)},
      rules: {canGroup: false, canMove: false}});
    await row.click({button: 'right'});
    assert.equal(await menu.getByRole('menuitem', {name: 'Move to Group'}).isDisabled(), true);
  });
  await t.test('pinned with no groups yet', async t => {
    const {page, menu, row} = await openTabActions(t, {fixture: {tabs: [
      {id: '1', title: 'Start Page', url: 'blanc://newtab/'},
      {id: '2', title: 'Mail', url: 'https://mail.test/', pinned: true}]}, rules: {canGroup: false}});
    await row.click({button: 'right'});
    await menu.getByRole('menuitem', {name: 'Move to Group'}).click();
    assert.equal(await menu.getByRole('menuitemradio').count(), 0);
    await menu.getByRole('menuitem', {name: 'New Group…'}).click();
    await page.waitForFunction(() => document.getElementById('overlay').contentDocument
      .getElementById('addressInput').value.startsWith('/group'));
  });
});

// Match the two native pane layouts, including the 7px non-interactive
// fillets around the 30 × 29 focused corner and the measured site corner.
function splitFixture(stacked = false) {
  const frame = (x, y, width, height) => ({x, y, width, height});
  const frames = stacked ? [frame(8, 76, 504, 222), frame(8, 306, 504, 222)] :
    [frame(8, 76, 708, 816), frame(724, 76, 708, 816)];
  return {
    tabs: [{id: '1', title: 'Notes', url: 'https://notes.test/', splitId: 's', pinned: stacked},
      {id: '2', title: 'Studio', url: 'https://studio.test/', splitId: 's', pinned: stacked}],
    activeTabId: '1', focusedTabId: '1',
    splits: [{id: 's', tabIds: ['1', '2'], layout: {widths: [.5, .5]}, focusedIndex: 0}],
    splitGeometry: {frames, mode: stacked ? 'rows' : 'columns', originX: 8, usableWidth: 1416,
      divider: stacked ? frame(8, 298, 504, 8) : frame(716, 76, 8, 816),
      headers: frames.map(({x, y, width, height}, i) => {
        const w = i ? 156 : 37;
        return frame(x + width - w, y + height - 36, w, 36);
      })},
  };
}

test('Split View keeps native corners and glass, and targets the correct pane and pair', async t => {
  const page = await openDesktop(t, splitFixture());
  await page.evaluate(() => {
    const send = window.chrome.send;
    window.splitActions = [];
    window.spaceReplies = {resizeSplit: true};
    window.chrome.send = (kind, [id, method, args]) => {
      if (['togglePinned', 'switchTab', 'removeFromSplit', 'resizeSplit'].includes(method))
        window.splitActions.push([method, ...args]);
      send(kind, [id, method, args]);
    };
  });
  const current = page.locator('.split-pane-header[data-active="true"]');
  assert.equal(await current.locator('.split-pane-title').isVisible(), false);
  assert.deepEqual(await current.locator('.split-corner-tab').boundingBox(), {x: 686, y: 863, width: 30, height: 29});
  const title = page.locator('.split-pane-title:visible');
  assert.equal(await title.textContent(), 'studio.test');
  const divider = page.locator('#splitDivider');
  await divider.press('ArrowRight');
  await divider.press('Enter');
  await title.click({button: 'right'});
  const menu = page.locator('#splitPaneMenu');
  await menu.waitFor();
  assert.equal(await menu.locator('.split-site').textContent(), 'studio.test');
  const box = await menu.boundingBox();
  assert.ok(box.y + box.height <= (await title.boundingBox()).y - 8);
  await menu.getByRole('menuitem', {name: 'Pin Split'}).click();
  await menu.waitFor({state: 'hidden'});
  await title.click();
  await current.locator('.split-corner-close').click();
  assert.deepEqual(await page.evaluate(() => window.splitActions), [
    ['resizeSplit', 1, 2, .52], ['resizeSplit', 1, 2, .5], ['togglePinned', 2], ['switchTab', 2], ['removeFromSplit', 1],
  ]);
  await page.frameLocator('#strip').locator('#islandPill[data-native-glass="on"]').waitFor();
  await page.evaluate(() => window.BlancPrototypeHost.api.openIsland());
  const panel = page.frameLocator('#overlay').locator('#islandPanel');
  const row = panel.locator('.split-row');
  await row.waitFor();
  const icons = await row.locator('.split-row-icons .favicon').evaluateAll(els => els.map(e => e.getBoundingClientRect()));
  assert.equal(icons.length, 2);
  assert.ok(icons[0].right < icons[1].left);
  await row.locator('.split-row-disclosure').click();
  await panel.locator('.in-split').last().waitFor();
  assert.equal(await panel.locator('.in-split').count(), 2);
});

test('Split View measures both sites before focus moves and caps long labels', async t => {
  const page = await openDesktop(t, splitFixture());
  const sizes = await page.evaluate(async () => {
    const send = window.chrome.send;
    let measured;
    window.chrome.send = (kind, [id, method, args]) => {
      if (method === 'geometry') measured = args.slice(8, 10);
      send(kind, [id, method, args]);
    };
    const s = window.desktopFixture;
    s.tabs[0].url = 'https://skate.test/';
    s.tabs[1].url = 'https://a-very-long-site-address-that-must-be-truncated.test/';
    await window.BlancPrototypeHost.refresh();
    return measured;
  });
  assert.ok(sizes[0] > 37 && sizes[0] < 240);
  assert.equal(sizes[1], 240);
  await page.evaluate(async widths => {
    const s = window.desktopFixture;
    s.focusedTabId = s.activeTabId = '2';
    s.splits[0].focusedIndex = 1;
    s.splitGeometry.headers.forEach((rect, i) => {
      const width = i ? 37 : widths[i];
      rect.x += rect.width - width;
      rect.width = width;
    });
    await window.BlancPrototypeHost.refresh();
  }, sizes);
  const label = page.locator('.split-pane-title:visible span');
  assert.equal(await label.textContent(), 'skate.test');
  assert.equal(await label.evaluate(e => e.scrollWidth <= e.clientWidth), true);
});

test('Stacked Split View fits translated actions and returns keyboard focus to the corner', async t => {
  const page = await openDesktop(t, splitFixture(true), 'de');
  await page.setViewportSize({width: 520, height: 536});
  await page.emulateMedia({colorScheme: 'dark'});
  assert.equal(await page.locator('#splitDivider').isVisible(), false);
  const trigger = page.locator('.split-pane-header[data-active="true"] .split-corner-close');
  await trigger.press('Shift+F10');
  const menu = page.locator('#splitPaneMenu');
  await menu.waitFor();
  const box = await menu.boundingBox();
  const corner = await trigger.boundingBox();
  assert.ok(box.y > corner.y + corner.height && box.y + box.height <= 528);
  assert.equal(await menu.evaluate(m => m.scrollWidth <= m.clientWidth), true);
  await menu.getByRole('menuitem', {name: 'Geteilte Ansicht lösen'}).waitFor();
  await page.keyboard.press('End');
  assert.equal(await menu.locator('button:last-child:focus').count(), 1);
  await page.keyboard.press('Escape');
  await page.locator('.split-corner-close:focus').waitFor();
});

test('Glance follows the Change control, keeps keyboard focus and leaves Island glass intact', async t => {
  const page = await openDesktop(t, {
    tabs: [
      {id: '1', title: 'Main', url: 'https://main.test/'},
      {id: '2', title: 'Reference', url: 'https://reference.test/'},
      {id: '3', title: 'Notes', url: 'https://notes.test/', private: true},
      {id: '4', title: 'Favorites', url: 'blanc://bookmarks/'},
    ],
    glanceTabId: '2', focusedTabId: '2', glanceArea: {x: 0, y: 68, width: 1440, height: 832},
  });
  const card = page.frameLocator('#glanceCardFrame');
  const change = card.locator('#glanceChange');
  const overlay = page.frameLocator('#overlay');
  const picker = overlay.locator('#glancePicker');
  const input = picker.locator('#glancePickerInput');
  const glass = page.frameLocator('#strip').locator('#islandPill[data-native-glass="on"]');
  await glass.waitFor();
  await change.click();
  await picker.waitFor();
  const button = await change.boundingBox();
  const menu = await picker.boundingBox();
  assert.ok(Math.abs(menu.y - button.y - button.height - 10) < 1);
  assert.ok(Math.abs(menu.x + menu.width / 2 - button.x - button.width / 2) < 1);
  assert.equal(await input.getAttribute('aria-activedescendant'), 'glance-picker-option-3');
  await input.press('ArrowDown');
  assert.equal(await input.getAttribute('aria-activedescendant'), 'glance-picker-option-4');
  const internal = picker.locator('[aria-selected="true"] .favicon.internal');
  assert.match(await internal.evaluate(e => getComputedStyle(e).backgroundImage), /blanc-2\.svg/);
  assert.equal(await internal.evaluate(e => getComputedStyle(e).maskImage), 'none');
  await input.fill('absent');
  await picker.locator('#glancePickerState').waitFor();
  assert.equal(await input.getAttribute('aria-activedescendant'), null);
  await input.fill('notes');
  await picker.locator('[aria-selected="true"] .row-private').waitFor();
  await input.press('Escape');
  await picker.waitFor({state: 'hidden'});
  await card.locator('#glanceChange:focus').waitFor();

  // Move a minimum-width private card against the bottom and right edges.
  await page.emulateMedia({colorScheme: 'dark'});
  await page.evaluate(async () => {
    const icon = document.createElement('canvas');
    icon.width = icon.height = 16;
    icon.getContext('2d').fillRect(2, 2, 12, 12);
    for (const tab of window.desktopFixture.tabs) tab.favicon = icon.toDataURL();
    Object.assign(window.desktopFixture, {glanceTabId: '3', focusedTabId: '3',
      glanceFrame: {x: .75, y: .65, width: .25, height: .35}});
    await window.BlancPrototypeHost.refresh();
  });
  await card.locator('#glanceHeader.compact-actions #glancePrivate').waitFor();
  const ink = e => getComputedStyle(e).filter;
  assert.equal(await card.locator('#glanceFavicon.monochrome').evaluate(ink), 'invert(1)');
  const badge = await card.locator('#glancePrivate').boundingBox();
  const moved = await change.boundingBox();
  assert.ok(badge.x + badge.width < moved.x);
  await change.click();
  await picker.waitFor();
  const above = await picker.boundingBox();
  assert.ok(Math.abs(moved.y - above.y - above.height - 10) < 1);
  assert.ok(above.x + above.width <= page.viewportSize().width - 12);
  assert.equal(await picker.locator('.favicon.monochrome').first().evaluate(ink), 'invert(1)');
  await picker.locator('#glancePickerClose').click();
  await card.locator('#glanceChange:focus').waitFor();
  await glass.waitFor();
});

test('Site permissions keep the domain, queue, explicit decisions and Mac Island glass', async t => {
  const page = await openDesktop(t, {}, 'de');
  const frame = page.frameLocator('#permission');
  const prompt = frame.locator('#permissionBar');
  const request = (id, permission, mediaTypes = [], origin = 'https://studio.example.test') =>
    page.evaluate(data => window.BlancPrototypeHost.permissionPrompt(data), {id, permission, mediaTypes, origin});
  const host = 'accounts.example.com.very.long.subdomain.test:8080';
  await page.setViewportSize({width: 360, height: 540});
  await request(1, 'media', ['audio', 'video'], 'https://' + host);
  await request(1, 'media', ['audio', 'video']);
  await request(2, 'geolocation');
  await request(3, 'notifications');
  await prompt.waitFor();
  assert.equal(await prompt.locator('.permission-host').getAttribute('title'), host);
  assert.ok((await prompt.locator('.permission-host').textContent()).endsWith('subdomain.test:8080'));
  assert.equal(await prompt.locator('#permissionGlyphs svg:visible').count(), 2);
  await page.waitForFunction(() => {
    const doc = document.getElementById('permission').contentDocument;
    const bar = doc.getElementById('permissionBar');
    return bar.getBoundingClientRect().top >= 0 && bar.scrollWidth <= bar.clientWidth &&
      doc.documentElement.scrollHeight <= doc.documentElement.clientHeight;
  });
  assert.equal(await page.evaluate(() => document.activeElement.id === 'permission'), false);
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.sharingActions), []);
  await prompt.locator('#permBlockBtn').click();
  await prompt.locator('#permGlyphLocation').waitFor();
  assert.equal(await prompt.locator('#permissionGlyphs svg:visible').count(), 1);
  await page.setViewportSize({width: 900, height: 700});
  await prompt.locator('#permAllowBtn').click();
  await prompt.locator('#permGlyphNotifications').waitFor();
  await page.evaluate(() => window.BlancPrototypeHost.permissionGone(3));
  await page.locator('#permission').waitFor({state: 'hidden'});
  assert.deepEqual(await page.evaluate(() => window.sharingActions), [
    ['respondPermission', 1, false], ['respondPermission', 2, true],
  ]);
  assert.equal(await page.frameLocator('#strip').locator('#islandPill').getAttribute('data-native-glass'), 'on');
});

test('Sharing controls distinguish the receiving site, tab, window and screen and stop only the selected session', async t => {
  const share = {origin: 'https://meet.example.test:8443', shareId: '2', tabId: '2', surfaceKind: 'tab',
    surfaceLabel: null, computerAudio: false};
  const page = await openDesktop(t, {captureChip: {audio: true, video: true}, displayShares: [share],
    capturePopover: {rows: [{surfaceId: '1', audio: true, video: true, host: 'studio.example.test'}]}});
  const strip = page.frameLocator('#strip');
  const pop = page.frameLocator('#overlay').locator('#capturePop');
  const update = state => page.evaluate(async data => {
    Object.assign(window.desktopFixture, data);
    await window.BlancPrototypeHost.refresh();
  }, state);
  const display = strip.locator('#pillDisplayShare');
  await display.click();
  await pop.waitFor();
  assert.equal(await pop.locator('.display-share-go .host').textContent(), 'meet.example.test:8443');
  assert.equal(await pop.locator('.capture-pop-title').textContent(), 'Camera & microphone');
  assert.equal(await pop.locator('.display-share-title').textContent(), 'Sharing a tab');
  assert.doesNotMatch(await pop.innerText(), /Computer audio/);
  assert.equal(await pop.locator('.display-share-stop:focus').count(), 1);
  for (const surfaceKind of ['window', 'screen']) {
    await update({displayShares: [{...share, surfaceKind}]});
    assert.equal(await pop.locator('.display-share-title').textContent(), 'Sharing a ' + surfaceKind);
    assert.match(await display.getAttribute('aria-label'), new RegExp(surfaceKind));
    assert.equal(await pop.locator('.display-share-stop:focus').count(), 1);
  }
  await page.keyboard.press('Escape');
  await pop.waitFor({state: 'hidden'});
  await strip.locator('#pillDisplayShare:focus').waitFor();
  await strip.locator('#pillCapture').click();
  await pop.locator('.capture-pop-stop:focus').waitFor();
  await pop.locator('.capture-pop-stop').click();
  await update({captureChip: {audio: false, video: false}, capturePopover: {rows: []}});
  assert.equal(await pop.locator('.capture-pop-row').count(), 0);
  assert.equal(await pop.locator('.display-share-row').count(), 1);
  await pop.locator('.display-share-stop').click();
  await update({displayShares: []});
  await pop.waitFor({state: 'hidden'});
  assert.deepEqual(await page.evaluate(() => window.sharingActions), [['captureStop', 1], ['stopDisplayShare', 2]]);
});

test('A narrow sharing panel scrolls long lists and can return to the sharing tab without stopping it', async t => {
  const page = await openDesktop(t, {displayShares: Array.from({length: 7}, (_, i) => ({
    shareId: String(i + 2), tabId: String(i + 2), origin: 'https://studio.example.test', surfaceKind: 'window',
  }))}, 'fr');
  await page.setViewportSize({width: 350, height: 480});
  await page.frameLocator('#strip').locator('#pillDisplayShare').click();
  const pop = page.frameLocator('#overlay').locator('#capturePop');
  await pop.waitFor();
  assert.equal(await pop.locator('.display-share-title').first().textContent(), 'Partage d’une fenêtre');
  assert.equal(await pop.locator('#capturePopRows').evaluate(el =>
    el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth), true);
  await pop.locator('.display-share-go').last().click();
  await pop.waitFor({state: 'hidden'});
  assert.deepEqual(await page.evaluate(() => window.sharingActions), [['switchTab', 8]]);
});

async function openProtection(t, snapshot = {}) {
  const url = 'https://example.test/';
  const page = await open(t, '/host.html', {beforeLoad: p => p.addInitScript(state => {
    window.desktopFixture = state;
  }, {adblockEnabled: true, blockerHealth: 'ready', linkRoute: {scope: 'space', on: false},
    tabs: [{id: '1', url, committedUrl: url, title: 'Example', blockedCount: 24}], ...snapshot})});
  await page.frameLocator('#strip').locator('#islandPill').waitFor();
  await page.evaluate(() => window.BlancPrototypeHost.api.openShieldPopover({trigger: 'shield'}));
  const pop = page.frameLocator('#overlay').locator('#shieldPop');
  await pop.waitFor();
  const update = (state, tab = {}) => page.evaluate(async ({state, tab}) => {
    Object.assign(window.desktopFixture, state);
    Object.assign(window.desktopFixture.tabs[0], tab);
    await window.BlancPrototypeHost.refresh();
  }, {state, tab});
  return {page, pop, update};
}

test('Site protection keeps the Mac glass rim, solid fallback and per-site controls', async t => {
  const {page, pop, update} = await openProtection(t);
  const toggle = pop.locator('#shieldPopToggle');
  assert.equal(await pop.locator('#shieldPopHost').textContent(), 'example.test');
  assert.equal(await pop.locator('#shieldPopCount').textContent(), '24 ads & trackers blocked on this page');
  assert.equal(await pop.locator('#shieldPopConnectionValue').textContent(), 'Uses HTTPS');
  assert.equal(await pop.locator('#shieldPopRoute').isVisible(), true);
  await pop.locator('.shield-pop-art').evaluate(img => img.decode());
  for (const glass of [true, false]) {
    await page.evaluate(on => window.blancPrototypeEvent('nativeGlass', on), glass);
    const panel = await pop.evaluate(el => ({
      transparent: getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)',
      scrolls: el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight,
    }));
    assert.deepEqual(panel, {transparent: glass, scrolls: false});
  }
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');
  await toggle.click();
  await update({}, {adblockExcepted: true, private: true});
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  assert.equal(await pop.locator('#shieldPopCount').textContent(), 'Ads allowed on this site');
  assert.equal(await pop.locator('#shieldPopProviderStatus').isVisible(), false);
  await toggle.click();
  await update({}, {adblockExcepted: false, blockedCount: 1});
  assert.equal(await pop.locator('#shieldPopCount').textContent(), '1 ad or tracker blocked on this page');
  assert.match(await pop.locator('#shieldPopProviderStatus').textContent(), /protects this private tab/);
  assert.deepEqual(await page.evaluate(() => window.protectionActions), [
    ['allowAdsOnActiveSite', 'https://example.test/'], ['toggleAdblock', 'https://example.test/'],
  ]);
  await pop.locator('#shieldPopSettings').click();
  await page.waitForFunction(() => window.protectionActions.some(([name]) => name === 'settingsSheet'));
  assert.deepEqual(await page.evaluate(() => window.protectionActions.at(-1)), ['settingsSheet', 'show', 'blocking']);
});

test('Site protection reports startup, failure and global off without a site switch or stale counts', async t => {
  const {page, pop, update} = await openProtection(t, {linkRoute: null});
  for (const [state, message] of [
    [{blockerHealth: 'starting'}, /starting/i],
    [{blockerHealth: 'unavailable'}, /unavailable/i],
    [{adblockEnabled: false}, /off everywhere/],
  ]) {
    await update(state);
    assert.equal(await pop.getAttribute('data-blocking'), 'false');
    assert.equal(await pop.locator('#shieldPopToggle').isVisible(), false);
    assert.equal(await pop.locator('#shieldPopProviderStatus').isVisible(), false);
    assert.match(await pop.locator('#shieldPopCount').textContent(), message);
  }
  // A saved exception is still editable while blocking is off everywhere.
  await update({}, {adblockExcepted: true});
  assert.equal(await pop.locator('#shieldPopToggle').getAttribute('aria-checked'), 'false');
  assert.equal(await pop.locator('#shieldPopCount').textContent(), 'Ads allowed on this site');
  assert.equal(await pop.locator('#shieldPopProviderStatus').isVisible(), true);
  const url = 'http://next.test/';
  await update({adblockEnabled: true, blockerHealth: 'ready'}, {isLoading: true, url, adblockExcepted: false});
  assert.equal(await pop.locator('#shieldPopCount').textContent(), 'Loading…');
  assert.equal(await pop.locator('#shieldPopConnection').isVisible(), false);
  assert.equal(await pop.locator('#shieldPopToggle').isVisible(), false);
  await page.setViewportSize({width: 360, height: 600});
  await update({}, {committedUrl: url, blockedCount: 0, isLoading: false});
  assert.equal(await pop.locator('#shieldPopCount').textContent(), 'Nothing blocked on this page yet');
  assert.equal(await pop.locator('#shieldPopConnection.insecure').isVisible(), true);
  assert.equal(await pop.locator('#shieldPopToggle').isVisible(), true);
  assert.equal(await pop.evaluate(el => el.scrollWidth > el.clientWidth), false);
  await page.keyboard.press('Escape');
  await pop.waitFor({state: 'hidden'});
});

test('the same marker follows the saved state in both Islands without covering the Mac glass', async t => {
  const page = await open(t, '/host.html');
  const strip = page.frameLocator('#strip'), panel = page.frameLocator('#overlay');
  const heart = strip.locator('#pillHeart');
  await heart.waitFor();
  await page.evaluate(() => window.blancPrototypeEvent('nativeGlass', true));
  const glass = strip.locator('#islandPill[data-native-glass="on"]');
  assert.equal(await glass.evaluate(el => getComputedStyle(el, '::after').backgroundColor), 'rgba(0, 0, 0, 0)');
  const glyph = button => button.locator('svg').evaluate(el => {
    const s = getComputedStyle(el);
    return [s.maskImage.includes('favorite-marker.svg'), s.maskPosition, s.backgroundColor];
  });
  assert.equal((await glyph(heart))[1], '50% 0%');
  await heart.click();
  await strip.locator('#pillHeart.on').waitFor();
  const saved = [true, '50% 100%', 'rgb(240, 74, 10)'];
  assert.deepEqual(await glyph(heart), saved);
  await page.evaluate(() => window.BlancPrototypeHost.api.openIsland());
  const openHeart = panel.locator('#heartBtn');
  await panel.locator('#heartBtn.favorited').waitFor();
  assert.deepEqual(await glyph(openHeart), saved);
  await openHeart.click();
  await panel.locator('#heartBtn:not(.favorited)').waitFor();
  assert.equal((await glyph(openHeart))[1], '50% 0%');
});

test('stable starts with Carve and remembers the chosen 4K design across modes and sources', async t => {
  const ui = fs.readFileSync(new URL('../blanc/browser/ui/blanc_prototype_ui.cc', import.meta.url), 'utf8');
  assert.match(ui, /#if BUILDFLAG\(BLANC_RELEASE_CHANNEL\)\s+script \+= "document.documentElement.dataset.defaultKickturn='carve'/);
  const page = await open(t, '/pages/newtab.html', {release: true,
    beforeLoad: p => p.clock.setFixedTime(new Date(2027, 0, 28, 12))});
  const check = async (art, night = false) => {
    const name = 'start-page-kickturn' + (art === 'carve' ? '-carve' : '') + (night ? '-night' : '') + '.webp';
    const layer = page.locator('.start-wallpaper-layer.is-visible[data-wallpaper-image="' + name + '"]');
    await layer.waitFor();
    assert.equal(await page.locator('[data-kickturn-art="' + art + '"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await layer.evaluate(el => getComputedStyle(el, '::after').content === 'none'), art === 'carve');
    assert.deepEqual(await layer.evaluate(async el => {
      const img = new Image();
      img.src = el.dataset.wallpaperImage;
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }), [3840, 2160]);
  };
  await check('carve');
  await page.click('#customizeButton');
  await page.click('[data-kickturn-mode="dark"]');
  await check('carve', true);
  await page.click('[data-kickturn-art="original"]');
  await check('original', true);
  await page.reload();
  await check('original', true);
  await page.setViewportSize({width: 600, height: 900});
  assert.deepEqual(await page.locator('.start-wallpaper-layer.is-visible').evaluate(el =>
    [getComputedStyle(el).backgroundColor, getComputedStyle(el, '::after').backgroundColor]),
    ['rgb(9, 4, 5)', 'rgb(255, 191, 86)']);
  await page.setViewportSize({width: 1440, height: 900});
  await page.click('#customizeButton');
  await page.click('[data-kickturn-mode="light"]');
  await check('original');
  await page.click('[data-kickturn-art="carve"]');
  await check('carve');
  await page.click('#sunriseWallpaperPick');
  await page.reload();
  await page.click('#customizeButton');
  assert.equal(await page.locator('#kickturnArtwork').isVisible(), false);
  assert.equal(await page.locator('#customWallpaperCover').isVisible(), true);
  await page.click('#kickturnWallpaperPick');
  await check('carve');
});

test('stable preserves a saved Kickturn from before the artwork picker', async t => {
  const page = await open(t, '/pages/newtab.html', {release: true, beforeLoad: p => p.addInitScript(() => {
    localStorage.setItem('blanc.prototype.start.preferences.v1', JSON.stringify({
      wallpaper: {source: 'kickturn', kickturnMode: 'dark', shortcuts: false},
    }));
  })});
  await page.waitForSelector('body[data-hide-shortcuts] .is-visible[data-wallpaper-image="start-page-kickturn-night.webp"]');
  await page.click('#customizeButton');
  await page.click('#sunriseWallpaperPick');
  await page.click('#kickturnWallpaperPick');
  assert.equal(await page.locator('[data-kickturn-art="original"]').getAttribute('aria-pressed'), 'true');
});

for (const release of [false, true]) test((release ? 'Carve' : 'Kickturn') +
    ' fades night over day on both the page and the glass band, including a quick reversal', async t => {
  const page = await open(t, '/pages/newtab.html', {release});
  await page.waitForSelector('[data-kickturn] #bbFavorites .bb-fav');
  await page.evaluate(() => window.bowserPages.start.setKickturnMode('light'));
  const settled = 'body[data-wallpaper-phase="kickturn"]:not([data-kickturn-swap])';
  await page.waitForSelector(settled);
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await page.evaluate(() => {
    const send = window.chrome.send;
    window.chrome.send = (kind, args) => {
      if (args[1] === 'islandBackdrop' && args[2][0].layers.some(layer => layer.fade)) {
        const night = document.querySelector('.start-wallpaper-layer.is-fading');
        window.swap ??= {spec: args[2][0], duration: getComputedStyle(night).transitionDuration,
          tile: getComputedStyle(document.querySelector('#bbFavorites .bb-fav')).transitionProperty,
          mail: getComputedStyle(document.querySelector('#blancmailPromoPill')).transitionProperty,
          phase: document.body.dataset.wallpaperPhase, top: getComputedStyle(night).zIndex};
      }
      send(kind, args);
    };
  });
  await page.click('#kickturnSwap');
  await page.waitForFunction(() => window.swap);
  const {spec, duration, phase, top, tile, mail} = await page.evaluate(() => window.swap);
  assert.equal(tile, 'transform');
  assert.equal(mail, 'opacity, transform, filter');
  assert.equal(duration, '0.32s');
  assert.equal(phase, 'kickturn');
  assert.equal(top, '-1');
  assert.equal(spec.layers.filter(layer => layer.fade).length, 1);
  const prefix = release ? 'start-page-kickturn-carve' : 'start-page-kickturn';
  assert.ok(spec.layers.find(layer => layer.fade).image.includes(prefix + '-night.webp'));
  assert.equal(spec.layers.find(layer => layer.image.includes(prefix + '.webp')).opacity, 1);
  await page.locator('#kickturnSwap').evaluate(button => button.click());
  await page.waitForSelector(settled);
  assert.equal(await page.locator('.start-wallpaper-layer.is-visible').count(), 1);
  // A complete round trip must leave just the target wallpaper and ink.
  for (const [sky, ink] of [['kickturn-night', 'dark'], ['kickturn', 'light']]) {
    await page.click('#kickturnSwap');
    await page.waitForSelector('body[data-wallpaper-phase="' + sky + '"]:not([data-kickturn-swap])');
    assert.equal(await page.locator('.start-wallpaper-layer.is-visible').getAttribute('data-wallpaper-phase'), sky);
    assert.equal(await page.locator('html').getAttribute('data-theme'), ink);
  }
  const band = await open(t, '/glass-band.html');
  await band.emulateMedia({reducedMotion: 'no-preference'});
  await band.evaluate(spec => window.BlancBandBackdrop.paint(spec), spec);
  const layer = band.locator('#bandBackdrop .fade');
  assert.deepEqual(await layer.evaluate(el => [getComputedStyle(el).transitionDuration, getComputedStyle(el).zIndex]),
    [duration, '1']);
  await band.emulateMedia({reducedMotion: 'reduce'});
  assert.equal(await layer.evaluate(el => getComputedStyle(el).transitionDuration), '0s');
});

test('Kickturn follows all desktop themes with both skies and leaves the selected theme in place', async t => {
  const page = await open(t, '/pages/newtab.html');
  await page.waitForSelector('[data-kickturn] #bbClock .bb-colon');
  const themes = Object.keys(JSON.parse(fs.readFileSync(new URL('../../tokens/tokens.json', import.meta.url))).visualThemes);
  for (const mode of ['light', 'dark']) {
    await page.evaluate(value => window.bowserPages.start.setKickturnMode(value), mode);
    const phase = mode === 'dark' ? 'kickturn-night' : 'kickturn';
    await page.waitForSelector('body[data-wallpaper-phase="' + phase + '"]');
    for (const theme of themes) {
      const colors = await page.evaluate(id => {
        const root = document.documentElement;
        root.dataset.visualTheme = id;
        window.dispatchEvent(new Event('blanc-surface-changed'));
        const style = selector => getComputedStyle(document.querySelector(selector));
        const token = key => {
          const probe = document.createElement('span');
          probe.style.color = 'var(--' + key + ')';
          document.body.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        };
        return {theme: root.dataset.visualTheme, mode: root.dataset.theme,
          ink: token('ink'), paper: token('paper'), accent: token('accent'), surface: token('surface'),
          clock: style('#bbClock').color, paint: style('.bb-colon').backgroundColor,
          tile: style('.bb-fav').backgroundColor, extras: style('#startExtras').backgroundColor,
          button: style('#kickturnSwap').color, date: style('#startDate').color};
      }, theme);
      assert.equal(colors.theme, theme);
      assert.equal(colors.mode, mode);
      assert.equal(colors.clock, colors.ink);
      assert.equal(colors.button, colors.ink);
      assert.equal(colors.date, colors.ink);
      if (theme !== 'champagne') {
        assert.equal(colors.extras, colors.paper);
        assert.equal(colors.tile, colors.surface);
      }
      if (theme === 'champagne' || theme === 'golden') {
        assert.equal(colors.paint, mode === 'light' ? 'rgb(240, 74, 10)' : 'rgb(255, 100, 31)');
      } else assert.equal(colors.paint, colors.accent);
    }
  }
});

test('Kickturn controls survive reload, switch back to Sunrise and keep the original shortcuts', async t => {
  const page = await open(t, '/pages/newtab.html');
  await page.waitForSelector('[data-kickturn] .bb-fav');
  await page.clock.setFixedTime(new Date(2027, 0, 28, 21, 42));
  await page.reload();
  await page.waitForSelector('body[data-wallpaper-phase="kickturn-night"]');
  assert.equal(await page.locator('#bbClock').evaluate(el => getComputedStyle(el).fontWeight), '870');
  await page.click('#kickturnSwap');
  await page.waitForSelector('body[data-wallpaper-phase="kickturn"]');
  await page.click('#customizeButton');
  for (const key of ['shortcuts', 'strokes', 'hour24']) {
    const button = page.locator('[data-kickturn-option="' + key + '"]');
    if (key !== 'hour24' || await button.getAttribute('aria-pressed') === 'false') await button.click();
  }
  await page.reload();
  await page.waitForSelector('body[data-wallpaper-phase="kickturn"][data-hide-strokes][data-hide-shortcuts]');
  assert.equal(await page.locator('#bbClock').textContent(), '21:42');
  assert.equal(await page.locator('#bbFavorites').isVisible(), false);
  await page.click('#customizeButton');
  await page.click('#sunriseWallpaperPick');
  await page.reload();
  assert.equal(await page.locator('link[rel=icon]').getAttribute('href'), '../icons/blanc-2.svg');
  assert.ok(await page.locator('.start-brand-mark').evaluate(async el => {
    await el.decode();
    return el.src.endsWith('/kickturn-sun.svg') && el.naturalWidth > 0;
  }));
  await page.waitForSelector('.start-brand #startDate');
  assert.equal(await page.locator('#kickturnSwap').isVisible(), false);
  await page.waitForSelector('.bb-fav');
  assert.equal(await page.locator('.bb-fav').count(), 12);
  await page.click('#customizeButton');
  await page.click('#kickturnWallpaperPick');
  await page.waitForSelector('body[data-wallpaper-phase="kickturn"][data-hide-strokes]');
});

test('collapsed Extras and Blancmail share pixel-aligned edges after resizing and closing', async t => {
  const page = await open(t, '/pages/newtab.html');
  const mail = page.locator('#blancmailPromoPill');
  await mail.evaluate(el => { el.hidden = false; });
  for (const [width, height] of [[1200, 732], [510, 707]]) {
    await page.setViewportSize({width, height});
    await page.click('#extrasToggle');
    await page.keyboard.press('Escape');
    const extras = await page.locator('#startExtras').boundingBox();
    const pill = await mail.boundingBox();
    assert.equal(pill.height, 46);
    assert.equal(extras.height, pill.height);
    assert.equal(extras.y, pill.y);
    assert.equal(extras.y, Math.round(extras.y));
  }
});

test('Extras keeps both real destinations and dismisses by keyboard and outside click', async t => {
  const page = await open(t, '/pages/newtab.html');
  const toggle = page.locator('#extrasToggle');
  for (const [id, name] of [['paintLink', 'canvas'], ['mahjongLink', 'mahjong']]) {
    const link = page.locator('#startExtras #' + id);
    assert.ok(await link.isVisible());
    assert.equal(await link.getAttribute('href'), 'blanc://' + name + '/');
    assert.equal(await link.getAttribute('target'), '_blank');
  }
  assert.equal(await page.locator('#startExtras #blancmailPromoPill').count(), 0);
  const ping = page.locator('#blancmailPromoPill .blancmail-promo-pill-ping img');
  assert.equal(await ping.getAttribute('src'), 'blancmail-ping-light.png');
  for (const theme of ['dark', 'light']) {
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    const src = await ping.evaluate(el => getComputedStyle(el).content);
    assert.ok(src.endsWith(`/blancmail-ping-${theme}.png")`));
    // A nonempty URL alone missed the broken icon in the minimized pill.
    await ping.evaluate(async (el, src) => {
      const image = new Image();
      image.src = src.slice(5, -2);
      await Promise.all([image.decode(), el.decode()]);
    }, src);
  }
  await toggle.click();
  await page.waitForSelector('#paintLink .extra-detail');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'paintLink');
  await page.keyboard.press('Escape');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'extrasToggle');
  await toggle.click();
  await page.mouse.click(5, 5);
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
});

// The iPhone and iPad app serves this page too, and marks it as its own before
// the page's scripts run (ios-start.js), as Android's page does.
for (const platform of ['android', 'ios']) test(`the ${platform} Start Page offers Kickturn without desktop Extras`, async t => {
  const page = await open(t, '/pages/newtab.html', {platform});
  await page.waitForSelector('#bbFavorites .bb-site:nth-child(12)');
  assert.deepEqual(await page.evaluate(() => ({
    kickturn: document.body.hasAttribute('data-kickturn'),
    pick: document.getElementById('kickturnWallpaperPick').hidden,
    extras: document.getElementById('extrasToggle').hidden,
    setup: document.getElementById('startExtras').contains(document.getElementById('migrationChecklistShell')),
    label: getComputedStyle(document.querySelector('.bb-fav .label')).display !== 'none',
  })), {kickturn: true, pick: false, extras: true, setup: false, label: false});
  assert.ok(await page.locator('#bbFavorites .bb-fav').first().getAttribute('aria-label'));
  await page.waitForSelector('.is-visible[data-wallpaper-image^="start-page-kickturn"][data-wallpaper-image$=".png"]');
  await page.click('#customizeButton');
  assert.equal(await page.locator('#kickturnArtwork').isVisible(), false);
  await page.click('#sunriseWallpaperPick');
  await page.waitForSelector('body:not([data-kickturn]) .bb-fav .label');
  await page.reload();
  await page.waitForSelector('body:not([data-kickturn]) .bb-fav .label');
  assert.ok(await page.locator('#kickturnSwap').isHidden());
});

// Owner, 2026-12-23: 2.0's Start Page doesn't list tab groups; they stay in the
// Island's panel and the vertical tabs rail.
test('open tab groups neither show on the Start Page nor are asked for', async t => {
  const page = await open(t, '/pages/newtab.html');
  await page.waitForSelector('#bbFavorites .bb-site:nth-child(12)');
  await page.waitForTimeout(1200);
  assert.equal(await page.getByText('Projects').count(), 0);
  const asked = await page.evaluate(() => window.startRequests);
  assert.ok(asked.includes('topSites'));
  assert.equal(asked.includes('groupsRead'), false);
});

test('Finish setup and What’s new are Extras rows, marked by a dot until they are done or hidden', async t => {
  const page = await open(t, '/pages/newtab.html');
  const toggle = page.locator('#extrasToggle');
  const dot = () => toggle.evaluate(el => getComputedStyle(el, '::after').content !== 'none');
  assert.equal(await dot(), false);
  await page.evaluate(() => {
    renderMigrationChecklist({visible: true, completedCount: 1, taskCount: 4, syncComplete: true, tabsComplete: false,
      spaceComplete: false, iphoneAvailable: true, iphoneComplete: false});
    whatsNew = {version: '2.0.0-beta.30', url: 'https://blanc.day/changelog'};
    renderWhatsNew();
  });
  const setup = page.locator('#migrationChecklistCompact'), news = page.locator('#whatsNewLink');
  assert.equal(await setup.isVisible() || await news.isVisible(), false);
  assert.equal(await dot(), true);
  assert.equal(await toggle.getAttribute('aria-description'), 'Finish setup, What’s new in 2.0.0-beta.30');
  await toggle.click();
  assert.equal(await dot(), false);
  assert.equal(await setup.locator('.extra-progress').textContent(), '1/4');
  assert.equal(await news.locator('small').textContent(), '2.0.0-beta.30');
  const rows = await page.locator('#startExtras :is(#extrasToggle, #migrationChecklistCompact, #whatsNewLink, #paintLink, #mahjongLink)')
    .evaluateAll(all => all.map(el => el.getBoundingClientRect().toJSON()));
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].top >= rows[i - 1].bottom - .5, 'rows never overlap');
  // The list replaces the menu in the same corner, and gives focus back.
  await setup.click();
  const list = page.locator('#migrationChecklist');
  await list.locator('#migrationTabsAction').waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  const box = await list.boundingBox(), launcher = await page.locator('#startExtras').boundingBox();
  assert.ok(Math.abs(box.x - launcher.x) <= 1 && box.y + box.height <= launcher.y);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement.id === 'extrasToggle');
  await toggle.click();
  await page.click('#whatsNewHide');
  assert.equal(await news.isVisible(), false);
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(await toggle.getAttribute('aria-description'), 'Finish setup');
  await page.evaluate(() => renderMigrationChecklist(null));
  await page.keyboard.press('Escape');
  assert.equal(await dot(), false);
});

test('Finish setup shows native progress, fits all five actions and keeps keyboard focus on dismissal', async t => {
  const page = await open(t, '/pages/newtab.html');
  const toggle = page.locator('#extrasToggle');
  const list = page.locator('#migrationChecklist');
  await page.evaluate(() => renderMigrationChecklist({visible: true, completedCount: 2, taskCount: 5,
    defaultAvailable: true, iphoneAvailable: true, tabsComplete: true, syncComplete: true, spaceComplete: false}));
  await toggle.click();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await list.waitFor();
  assert.equal(await list.locator('.welcome-brand').isVisible(), true);
  assert.equal(await list.locator('.migration-task:visible').count(), 5);
  assert.equal(await list.locator('.is-complete:visible').count(), 2);
  assert.equal(await list.locator('#setupProgress').textContent(), '2/5');
  const ratio = () => list.locator('.js-migration-progress').evaluate(el =>
    parseFloat(getComputedStyle(el, '::after').width) / parseFloat(getComputedStyle(el, '::before').width));
  assert.ok(Math.abs(await ratio() - .4) < .01);
  await page.setViewportSize({width: 320, height: 400});
  assert.ok(await list.evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth));
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'migrationDefaultAction');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement.id === 'extrasToggle');
  await toggle.click();
  await page.click('#migrationChecklistHide');
  assert.ok(await page.evaluate(() => window.startRequests.includes('checklistDismiss')));
});

test('Finish setup confirms the last task once without opening Extras or a second popover', async t => {
  const page = await open(t, '/pages/newtab.html');
  const list = page.locator('#migrationChecklist');
  const confirmation = page.locator('.setup-confirmation');
  const progress = complete => page.evaluate(done => renderMigrationChecklist({
    visible: !done, completedCount: done ? 4 : 3, taskCount: 4, iphoneAvailable: true,
    iphoneComplete: true, tabsComplete: true, syncComplete: true, spaceComplete: done,
  }), complete);
  await progress(false);
  await page.click('#extrasToggle');
  assert.equal(await page.locator('#migrationChecklistCompact .extra-progress').textContent(), '3/4');
  await page.click('#migrationChecklistCompact');
  await list.waitFor();
  assert.equal(await list.locator('.migration-task:visible').count(), 4);
  await progress(true);
  assert.equal(await list.locator('#setupProgress').textContent(), '4/4');
  assert.equal(await confirmation.isVisible(), false);
  assert.equal(await list.evaluate(el => getComputedStyle(el).animationName), 'none');
  await page.keyboard.press('Escape');
  await confirmation.waitFor();
  assert.equal(await confirmation.textContent(), 'All moved in');
  assert.equal(await page.locator('#extrasToggle').getAttribute('aria-expanded'), 'false');
  await confirmation.waitFor({state: 'hidden'});
  assert.equal(await page.locator('#extrasToggle').getAttribute('aria-description'), '');
});

test('Font & color holds its position, labels and saved settings across fonts and colors', async t => {
  const page = await open(t, '/pages/newtab.html', {clockRead: {newtabClockHeight: 300, newtabClockTone: 65}});
  await page.waitForSelector('#bbClock[data-font="allo"]');
  await page.evaluate(() => document.fonts.ready);
  await page.locator('#clockStyleOpen').evaluate(button => button.click());
  const panel = page.locator('#clockPopover');
  await panel.waitFor();
  const height = panel.getByRole('slider', {name: 'Height'});
  const tone = panel.getByRole('slider', {name: 'Tone'});
  for (const label of ['Weight', 'Height', 'Tone']) {
    const bounds = await panel.getByText(label, {exact: true}).boundingBox();
    assert.ok(bounds?.width > 20 && bounds.height > 10, label);
  }
  for (const viewport of [{width: 1230, height: 755}, {width: 760, height: 580}]) {
    await page.setViewportSize(viewport);
    const bounds = await panel.boundingBox();
    assert.ok(await height.isDisabled());
    assert.ok(await tone.isDisabled());
    await panel.getByRole('button', {name: 'Roboto Flex'}).click();
    await page.waitForSelector('#clockHeight:enabled');
    assert.equal(await height.inputValue(), '300');
    await page.waitForFunction(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      return rect('.bb-clock-row').top >= 0 && rect('#startDate').bottom < rect('#clockPopover').top;
    });
    assert.deepEqual(await panel.boundingBox(), bounds);
    await panel.locator('[data-clock-color-pick="sky"]').click();
    await page.waitForSelector('#clockTone:enabled');
    assert.equal(await tone.inputValue(), '65');
    assert.deepEqual(await panel.boundingBox(), bounds);
    await panel.getByRole('button', {name: 'Allo'}).click();
    await page.waitForSelector('#clockHeight:disabled');
    await panel.locator('[data-clock-color-pick="auto"]').click();
    await page.waitForSelector('#clockTone:disabled');
    assert.deepEqual(await panel.boundingBox(), bounds);
  }
  await page.keyboard.press('Escape');
  await panel.waitFor({state: 'hidden'});
  assert.equal(await page.locator('.bb-clock-row').evaluate(el => getComputedStyle(el).translate), 'none');
});

test('a saved Mac Glass clock still sends unmodified localized text and weight after a wallpaper swap', async t => {
  const page = await open(t, '/pages/newtab.html', {clockRead: {newtabClockStyle: 'glass', newtabClockWeight: 625}});
  await page.waitForSelector('#bbClock[data-style="glass"]');
  await page.evaluate(() => {
    window.blancNativeClock = {render: data => { window.lastGlass = data; return !!data; }};
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForFunction(() => window.lastGlass?.weight === 625);
  const phase = await page.locator('body').getAttribute('data-wallpaper-phase');
  await page.evaluate(() => { window.lastGlass = null; });
  await page.click('#kickturnSwap');
  await page.waitForFunction(previous => document.body.dataset.wallpaperPhase !== previous, phase);
  await page.waitForFunction(() => window.lastGlass?.text === document.getElementById('bbClock').textContent);
  assert.equal(await page.locator('#bbClock').evaluate(el => getComputedStyle(el, '::after').content), 'none');
  assert.equal(await page.evaluate(() => window.lastGlass.weight), 625);
});

// The quiet-tab check (blanc_quiet_probe.h) reads a changed control as unsaved
// work, so a saved clock must not keep the page awake.
test('a saved clock and wash leave every Start Page control at its default', async t => {
  for (const clockRead of [{}, {newtabClockWeight: 320, newtabClockTone: 20, newtabClockColor: 'blue'}]) {
    const page = await open(t, '/pages/newtab.html', {clockRead});
    await page.waitForSelector('[data-kickturn] #bbFavorites .bb-fav');
    await page.waitForFunction(weight => document.getElementById('clockWeight').value === weight,
      String(clockRead.newtabClockWeight ?? 870));
    const changed = await page.evaluate(() => [...document.querySelectorAll('input, textarea')]
      .filter(el => el.value !== el.defaultValue || el.checked !== el.defaultChecked).map(el => el.id));
    assert.deepEqual(changed, []);
  }
});

test('private desktop gets the Blanc 2 clock and controls without regular Start Page content', async t => {
  const page = await open(t, '/pages/newtab.html?private=1', {beforeLoad: p => p.addInitScript(() => {
    localStorage.setItem('blanc.prototype.start.preferences.v1', JSON.stringify({
      wallpaper: {source: 'custom', image: 'data:image/jpeg;base64,AA=='},
    }));
  })});
  await page.waitForSelector('[data-private-start] #bbBlocked #startDate');
  await page.evaluate(() => document.fonts.ready);
  const clock = page.locator('#bbClock');
  assert.equal(await clock.evaluate(el => getComputedStyle(el).fontWeight), '870');
  assert.notEqual(await clock.evaluate(el => getComputedStyle(el, '::after').maskImage), 'none');
  assert.notEqual(await clock.locator('.bb-colon').evaluate(el => getComputedStyle(el).maskImage), 'none');
  assert.doesNotMatch(await page.locator('body').evaluate(el => getComputedStyle(el).backgroundImage), /url\(/);
  assert.match(await page.locator('#bbBlocked #footerLeft').innerText(), /Quit Blanc/);
  for (const selector of ['.start-brand-mark', '#kickturnSwap', '#bbFavorites', '#blancmailPromoPill',
                          '.start-wallpaper-layer.is-visible']) {
    assert.equal(await page.locator(selector).first().isVisible(), false, selector);
  }
  const customize = page.locator('#customizeButton');
  assert.equal((await customize.boundingBox()).width, 42);
  await page.setViewportSize({width: 380, height: 590});
  await customize.click();
  await page.waitForSelector('#customizePopover:popover-open');
  await page.waitForFunction(() => document.querySelector('#bbBlocked').getBoundingClientRect().bottom <
      document.querySelector('#customizePopover').getBoundingClientRect().top);
  assert.equal(await page.locator('#wallpaperSourcePicker').isVisible(), false);
});

test('private Mac Start Page honors the selected Glass clock and weight', async t => {
  const page = await open(t, '/pages/newtab.html?private=1', {
    clockRead: {newtabClockStyle: 'glass', newtabClockWeight: 625},
  });
  await page.waitForSelector('#bbClock[data-style="glass"]');
  await page.evaluate(() => {
    window.blancNativeClock = {render: data => { window.lastGlass = data; return !!data; }};
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForFunction(() => window.lastGlass?.weight === 625);
  assert.equal(await page.evaluate(() => window.lastGlass.text), await page.locator('#bbClock').textContent());
  assert.equal(await page.locator('#bbClock').evaluate(el => getComputedStyle(el, '::after').content), 'none');
});

test('Kickturn changes at 19:00 and 05:00, then leaves the private Start Page alone', async t => {
  const page = await open(t, '/pages/newtab.html');
  const phase = name => page.waitForSelector('body[data-wallpaper-phase="' + name + '"]');
  const showAt = async (day, hour, minute) => {
    await page.clock.setFixedTime(new Date(2027, 0, day, hour, minute));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  };
  await showAt(28, 18, 59);
  await phase('kickturn');
  await showAt(28, 19, 0);
  await phase('kickturn-night');
  await showAt(29, 5, 0);
  await phase('kickturn');
  await page.click('#kickturnSwap');
  await phase('kickturn-night');
  await page.goto(origin + '/pages/newtab.html?private=1');
  await page.waitForSelector('html[data-theme="private"] #bbClock');
  assert.equal(await page.locator('[data-kickturn]').count(), 0);
  assert.equal(await page.locator('#kickturnWallpaperPick').isVisible(), false);
  assert.equal(await page.locator('#blancmailPromoPill').isVisible(), false);
});

const freshProfile = {
  privacy: {required: true, searchSuggestions: true, usagePing: true},
  onboarding: {adblockEnabled: true, theme: 'system'},
};

test('the six-step desktop tour fits, keeps choices reachable and closes only after saving', async t => {
  const page = await open(t, '/pages/newtab.html', {firstRun: freshProfile, launchSunrise: true});
  const dialog = page.locator('#onboardDialog');
  await dialog.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.locator('#launchSunrise').waitFor({state: 'detached'});
  assert.match(await dialog.locator('.welcome-signature').evaluate(el => getComputedStyle(el).backgroundImage), /icons\/blanc-2.svg/);
  const photos = new Set();
  for (let i = 0; i < 6; i++) {
    await page.locator('#onboardDialog[data-step="' + i + '"]').waitFor();
    const photo = await dialog.locator('.ob-poster').evaluate(el => getComputedStyle(el, '::after').backgroundImage);
    assert.match(photo, /welcome-.*\.png/);
    photos.add(photo);
    assert.equal(await page.locator('#obContent').evaluate(el => el.scrollHeight > el.clientHeight + 1), false, 'scroll at step ' + i);
    if (i === 2) {
      assert.equal(await page.locator('#obIslandShortcut').textContent(), '⌘L');
      assert.equal(await page.locator('#obArchive').getAttribute('aria-checked'), 'true');
    }
    if (i === 4) {
      await page.setViewportSize({width: 390, height: 470});
      const box = await page.locator('#obNext').boundingBox();
      await page.locator('#obPing').click();
      assert.equal(await page.locator('#obPing').getAttribute('aria-checked'), 'false');
      assert.deepEqual(await page.locator('#obNext').boundingBox(), box);
    }
    if (i === 5) {
      assert.equal(await page.locator('#obContent').evaluate(el => el.scrollTop), 0);
      await page.evaluate(() => { window.failSave = true; });
    }
    assert.equal(await page.evaluate(() => window.startRequests.includes('completePrivacy')), false);
    await page.locator('#obNext').click();
  }
  assert.equal(photos.size, 6);
  const error = page.locator('#obPrivacyError');
  await error.waitFor();
  assert.equal(await dialog.getAttribute('data-step'), '4');
  assert.equal(await page.locator('#obPing').getAttribute('aria-checked'), 'false');
  assert.ok(await error.evaluate(el => el.getBoundingClientRect().bottom <=
    document.getElementById('obContent').getBoundingClientRect().bottom + 1));
  await page.evaluate(() => { window.failSave = false; });
  await page.locator('#obSkip').click();
  await dialog.waitFor({state: 'hidden'});
  assert.equal(await page.evaluate(() => window.startRequests.filter(x => x === 'completePrivacy').length), 2);
});

test('Kickturn hides the relocated date and clock rays until the first layout is ready', async t => {
  const page = await open(t, '/pages/newtab.html');
  await page.locator('body.layout-ready[data-kickturn] .start-content #startDate').waitFor();
  const states = await page.evaluate(() => {
    const clock = document.getElementById('bbClock');
    const date = document.getElementById('startDate');
    const read = () => [getComputedStyle(date).visibility, getComputedStyle(clock, '::after').visibility];
    document.body.classList.remove('layout-ready');
    const before = read();
    document.body.classList.add('layout-ready');
    return [before, read()];
  });
  assert.deepEqual(states, [['hidden', 'hidden'], ['visible', 'visible']]);
});

test('the launch wash reaches the band before paint, including dismissal during a pending reply', async t => {
  const page = await open(t, '/pages/newtab.html', {motion: 'no-preference'});
  await page.locator('body.layout-ready').waitFor();
  const result = await page.evaluate(async () => {
    const send = window.chrome.send;
    const frames = [];
    let pending;
    window.chrome.send = (kind, args) => {
      if (kind !== 'blancNewTab' || args[1] !== 'islandBackdrop') return send(kind, args);
      frames.push(args[2][0].sunriseAt ?? null);
      if (frames.length === 1) pending = args;
      else send(kind, args);
    };
    const start = Date.now();
    document.body.dataset.launchSunriseAt = String(start);
    await Promise.resolve(); // MutationObserver, no timers or animation frames.
    const immediate = frames[0] === start;
    delete document.body.dataset.launchSunriseAt;
    await Promise.resolve();
    const inFlight = frames.length;
    if (pending) send('blancNewTab', pending);
    await Promise.resolve(); // Reply from the bridge.
    await Promise.resolve(); // The queued publish.
    return {immediate, inFlight, cleared: frames.length === 2 && frames[1] === null};
  });
  assert.deepEqual(result, {immediate: true, inFlight: 1, cleared: true});
});

test('launch yields to input, honors private tabs and leaves the Mac glass band transparent', async t => {
  const options = {launchSunrise: true, motion: 'no-preference'};
  const page = await open(t, '/pages/newtab.html', options);
  await page.locator('#launchSunrise .welcome-signature').waitFor();
  await page.mouse.click(8, 8);
  await page.locator('#launchSunrise').waitFor({state: 'detached'});
  assert.equal(await page.locator('body').getAttribute('data-launch-sunrise-at'), null);
  await page.goto(origin + '/pages/newtab.html?private=1');
  await page.locator('body.layout-ready').waitFor();
  assert.equal(await page.evaluate(() => window.startRequests.includes('launchSunrise')), false);
  await page.goto(origin + '/glass-band.html');
  const band = await page.evaluate(() => {
    const paint = window.BlancBandBackdrop.paint;
    const sunriseAt = Date.now() - 300;
    paint({layers: [], sunriseAt});
    const sky = document.getElementById('bandSunrise');
    const starts = sky.getAnimations().map(a => Math.round(a.startTime + performance.timeOrigin));
    const names = sky.getAnimations().map(a => a.animationName);
    paint({layers: []});
    return {starts, sunriseAt, names, hidden: sky.hidden, background: getComputedStyle(sky.parentElement).backgroundColor};
  });
  assert.deepEqual(band.starts, [band.sunriseAt, band.sunriseAt]);
  assert.deepEqual(band.names, ['band-sunrise-sky', 'band-sunrise-out']);
  assert.equal(band.hidden, true);
  assert.equal(band.background, 'rgba(0, 0, 0, 0)');
});

// Use the real Bring Your Tabs sheet. Substitute only the native import
// session and the host, so this never reads a local browser profile.
function openImport(t, options = {}) {
  return open(t, '/pages/tab-import.html', {beforeLoad: page => page.addInitScript(config => {
    window.__blancUiLanguage = config.language || 'en';
    const sources = (config.browsers || ['Google Chrome', 'Microsoft Edge', 'Brave']).map((browser, i) =>
      ({browser, id: String(i), profile: 'Personal', label: browser + ' · Personal'}));
    if (sources.length) sources.push({...sources[0], id: 'work', profile: 'Work', label: sources[0].browser + ' · Work'});
    const candidates = Array.from({length: config.count || 6}, (_, i) => ({
      candidateId: 't' + i, selected: true, sourceWindow: 1, sourceTabOrder: i, hostname: 'site.test', title: 'Tab ' + i,
    }));
    let ids = candidates.map(c => c.candidateId);
    window.bowserPages = {surface: {close() { window.closedSheet = true; }}, tabImport: {
      sources: async () => ({sources, unavailable: config.unavailable}),
      openSource: async (id, {afterQuit}) => config.locked && !afterQuit
        ? {error: 'source-locked', recoverable: true, recoverableTabCount: ids.length}
        : {sessionId: 'session', generation: 1, candidates, windowCount: 1, leftOutCount: config.leftOut},
      setSelection: async (id, selection) => { ids = selection.selectedIds; return {generation: 2}; },
      suggestSourceGroups: async () => ({proposal: {version: 1,
        groups: [{name: 'Design', confidence: 'high', suggestionId: 'g1', candidateIds: ids.slice(0, 2)}],
        ungroupedCandidateIds: ids.slice(2)}}),
      apply: async (id, request) => { window.applied = request; return {ok: true}; },
      cancel: async () => {},
      arcDetect: async () => ({state: 'found'}),
      arcRead: async () => ({sessionId: 'arc', remainingSlots: 4, favoritesCount: 2,
        spaces: [{id: '1', name: 'Studio', tabCount: 8, folderCount: 2}, {id: '2', name: 'Travel', tabCount: 4}]}),
      arcCancel: async () => {},
      arcApply: async (id, request) => { window.arcRequest = request; return {ok: true, created: ['Studio']}; },
    }};
  }, options)});
}

test('Bring Your Tabs keeps the selection, progress and focus through review and back', async t => {
  const page = await openImport(t);
  const progress = page.locator('#tabImportStepProgress');
  const art = () => page.locator('.tab-import-art').evaluate(el => getComputedStyle(el, '::after').backgroundImage);
  assert.equal(await page.locator('.page').getAttribute('role'), 'dialog');
  assert.match(await art(), /welcome-sync-flight/);
  assert.equal(await progress.textContent(), 'Step 1 of 4');
  const first = page.getByRole('radio', {checked: true});
  await first.press('ArrowRight');
  assert.match(await first.textContent(), /Google Chrome/);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.sourceId), '0');
  await page.keyboard.press('Enter');
  const checks = page.locator('.tab-import-row-check');
  await checks.first().waitFor();
  assert.match(await art(), /welcome-goalkeeper/);
  // The new step's heading takes focus a frame after its rows appear; a key pressed before then would
  // lose its row to it.
  await page.waitForFunction(() => document.activeElement.matches('[data-step-panel="tabs"] h2'));
  await checks.last().press('Space');
  await page.waitForFunction(() => document.querySelector('#tabImportSelectedCount').textContent.includes('5 of 6'));
  assert.ok(await checks.last().evaluate(el => document.activeElement === el));
  await page.click('#tabImportContinueToOrganize');
  assert.match(await art(), /welcome-dancer/);
  await page.click('#tabImportContinueToReview');
  assert.match(await art(), /welcome-listener/);
  assert.equal(await progress.textContent(), 'Step 4 of 4');
  await page.click('#tabImportBackToOrganize');
  assert.equal(await progress.textContent(), 'Step 3 of 4');
  await page.click('#tabImportContinueToReview');
  await page.click('#tabImportApplyBtn');
  assert.deepEqual(await page.evaluate(() => window.applied), {
    generation: 2, groups: [{name: 'Design', candidateIds: ['t0', 't1']}], ungroupedCandidateIds: ['t2', 't3', 't4'],
  });
});

test('Bring Your Tabs keeps recovery reachable and the poster and actions in view over 500 tabs', async t => {
  const page = await openImport(t, {count: 500, leftOut: 12, locked: true, language: 'fr', browsers: ['Google Chrome']});
  await page.emulateMedia({colorScheme: 'dark'});
  await page.setViewportSize({width: 880, height: 540});
  await page.locator('.tab-import-source-btn').first().click();
  const retry = page.locator('#tabImportSourceRecovery button');
  assert.ok(await retry.evaluate(el => document.activeElement === el));
  await retry.press('Enter');
  await page.locator('.tab-import-over-limit-note').waitFor();
  assert.equal(await page.locator('.tab-import-preview-row').count(), 500);
  const sheet = page.locator('.tab-import-page');
  const poster = page.locator('.tab-import-header');
  const before = await poster.boundingBox();
  await sheet.evaluate(el => el.scrollTop = el.scrollHeight);
  assert.deepEqual(await poster.boundingBox(), before);
  const actions = await page.locator('.tab-import-panel-actions:visible').boundingBox();
  assert.ok(actions.y + actions.height <= before.y + before.height + 1);
  await page.click('#tabImportContinueToOrganize');
  await page.waitForFunction(() => document.activeElement.id === 'tabImportOrganizeTitle');
  assert.equal(await sheet.evaluate(el => el.scrollTop), 0);
  await page.click('#tabImportContinueToReview');
  await page.setViewportSize({width: 640, height: 480});
  await page.evaluate(() => {
    // Equivalent to the host's UnzoomViewportUnits at 150% page zoom.
    document.documentElement.style.zoom = 1.5;
    document.body.style.height = 'calc(100vh / 1.5)';
  });
  assert.ok(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.ok((await page.locator('#tabImportReviewSummary').boundingBox()).y < 350);
  assert.equal(await page.locator('.tab-import-panel-actions:visible').evaluate(el => getComputedStyle(el).position), 'static');
});

test('Arc preview, return and completion use the compact sheet without a misleading step number', async t => {
  const page = await openImport(t, {language: 'de', unavailable: [{browser: 'Opera', guidance: 'Details'}]});
  await page.setViewportSize({width: 640, height: 480});
  await page.getByRole('radio', {name: /Opera/}).click();
  assert.equal(await page.locator('.tab-import-source-unavailable-hint').textContent(), 'Details');
  const read = page.locator('#arcImportEntry .tab-import-primary');
  const step = page.locator('#tabImportStepProgress');
  const source = await step.textContent();
  await read.click();
  assert.notEqual(await step.textContent(), source);
  assert.equal(await step.evaluate(el => getComputedStyle(el, '::after').content), 'none');
  await page.click('[data-arc-panel="preview"] .tab-import-secondary');
  await page.waitForFunction(() => document.activeElement.id === 'tabImportSourceTitle');
  assert.equal(await page.locator('.page').evaluate(el => el.scrollTop), 0);
  assert.equal(await step.textContent(), source);
  await read.click();
  await page.locator('.arc-import-space input').nth(1).uncheck();
  await page.click('[data-arc-panel="preview"] .tab-import-primary');
  await page.locator('[data-arc-panel="result"] h2').waitFor();
  assert.deepEqual(await page.evaluate(() => window.arcRequest), {spaceIds: ['1'], favorites: true});
  await page.click('[data-arc-panel="result"] button');
  assert.equal(await page.evaluate(() => window.closedSheet), true);
});
