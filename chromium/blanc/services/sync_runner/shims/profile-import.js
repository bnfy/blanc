// The Electron profile importer's plan builder (spec section 7; plan
// docs/superpowers/plans/2026-11-16-electron-profile-importer.md, task 1).
// It is given the text of an Electron Blanc data folder's stores and returns
// one plan: each profile's stores as the importer will apply them, the
// device's stores, what is left behind and why, and which profile failed.
// Plain data in, plain data out: no file, network, credential or service
// call exists here, and none is needed.
'use strict';

const SCHEMA = 1;
// Oldest Electron release whose stores this reads (spec section 7).
const MINIMUM = [1, 40, 0];
const HISTORY_CAP = 5000;                 // v1.49.1 src/main/history.js
const MAX_STORE_CHARS = 32 * 1024 * 1024; // one store's text
const MAX_WALLPAPER_CHARS = 16 * 1024 * 1024;
const PROFILE_ID = /^[a-zA-Z0-9_-]{1,64}$/; // v1.49.1 src/main/store.js
const PERSONAL = 'default';                 // v1.49.1 local-profile-model.js
// v1.49.1 src/main/permissions.js PROMPTED: the only kinds shipping asks about.
const PROMPTED = new Set(['media', 'geolocation', 'notifications']);
// v1.49.1 src/main/settings.js SYNCED_KEYS: these go to Personal only (owner).
const SYNCED_KEYS = ['searchEngine', 'searchEngineTemplate', 'adblockEnabled', 'homePage', 'theme', 'adblockExceptions',
  'newtabLayout', 'newtabDynamicWallpaper', 'newtabColorWallpaper', 'newtabWallpaperColor', 'newtabWallpaperFill',
  'newtabFollowSpaceColor', 'newtabClockFont', 'newtabClockWeight', 'newtabClockColor', 'newtabClockTone',
  'newtabClockStyle', 'newtabClockHeight', 'bangsEnabled', 'customBangs', 'deviceNames'];
const PROFILE_STORES = ['bookmarks.json', 'favorites-layout.json', 'history.json', 'downloads.json',
  'site-permissions.json', 'site-zoom.json', 'start-page-pins.json', 'archive.json', 'workspaces.json',
  'shared-spaces.json', 'synced-closed.json', 'reader-appearance.json'];
const DEVICE_STORES = ['session.json', 'profiles.json', 'profile-deletions.json', 'sync.json', 'tab-sync.json',
  'tab-icons.json', 'sends.json', 'install.json', 'wallpaper.json', 'adblock-stats.json'];
const DOWNLOADS_CAP = 200; // v1.56.1 src/main/downloads.js

// What happens to each setting is decided in chromium/settings-keys.json; the
// bundle's builder puts those decisions here: SETTINGS_IMPORT (plain copies
// into a preference), SETTINGS_CARRIED (by Sync's own converter, the Start
// Page's hand-over or choices() below) and SETTINGS_LEFT_BEHIND (why not).

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// The Start Page's own settings (layout, clock, wallpaper). The browser sets
// the layout and clock preferences and hands the wallpaper choices to the
// Start Page, which keeps them in its own storage.
function startPage(settings) {
  const out = {};
  const has = key => Object.prototype.hasOwnProperty.call(settings, key);
  if (['billboard', 'ledger', 'shelf', 'tally'].includes(settings.newtabLayout)) out.layout = settings.newtabLayout;
  const clock = {};
  for (const key of ['newtabClockFont', 'newtabClockStyle', 'newtabClockColor']) {
    if (has(key) && typeof settings[key] === 'string' && /^[a-z-]{1,32}$/.test(settings[key])) clock[key] = settings[key];
  }
  for (const key of ['newtabClockWeight', 'newtabClockTone', 'newtabClockHeight']) {
    if (has(key) && Number.isInteger(settings[key]) && settings[key] >= 0 && settings[key] <= 1000) clock[key] = settings[key];
  }
  if (Object.keys(clock).length) out.clock = clock;
  const wallpaper = {};
  for (const [key, name] of [['newtabDynamicWallpaper', 'dynamic'], ['newtabColorWallpaper', 'color'], ['newtabCustomWallpaper', 'custom']]) {
    if (has(key) && typeof settings[key] === 'boolean') wallpaper[name] = settings[key];
  }
  if (typeof settings.newtabWallpaperColor === 'string' && /^[a-z]{1,32}$/.test(settings.newtabWallpaperColor)) wallpaper.preset = settings.newtabWallpaperColor;
  if (['soft', 'solid', 'gradient'].includes(settings.newtabWallpaperFill)) wallpaper.fill = settings.newtabWallpaperFill;
  if (Number.isInteger(settings.newtabWallpaperWash) && settings.newtabWallpaperWash >= 0 && settings.newtabWallpaperWash <= 100) wallpaper.wash = settings.newtabWallpaperWash;
  if (['auto', 'light', 'dark', 'spotlight'].includes(settings.newtabWallpaperStyle)) wallpaper.style = settings.newtabWallpaperStyle;
  if (Object.keys(wallpaper).length) out.wallpaper = wallpaper;
  return out;
}

// Device settings as fork preferences. SETTINGS_IMPORT is put in the bundle
// by its builder from chromium/settings-keys.json: [{key, pref, type,
// values?, min?, max?}]. A value the fork would not accept is skipped.
function settingsPrefs(settings) {
  const prefs = {};
  const skipped = [];
  const ruled = new Set(SETTINGS_IMPORT.map(rule => rule.key));
  for (const rule of SETTINGS_IMPORT) {
    if (!Object.prototype.hasOwnProperty.call(settings, rule.key)) continue;
    const value = settings[rule.key];
    const fine = rule.type === 'Boolean' ? typeof value === 'boolean'
      : rule.type === 'String' ? typeof value === 'string' && value.length <= 256 && (!rule.values || rule.values.includes(value))
      : rule.type === 'Integer' ? Number.isInteger(value) && (rule.min === undefined || value >= rule.min) && (rule.max === undefined || value <= rule.max)
      : rule.type === 'Double' ? typeof value === 'number' && Number.isFinite(value) && value >= 0
      : false;
    if (fine) prefs[rule.pref] = value;
    else skipped.push({key: rule.key, reason: 'invalid-value'});
  }
  // A setting newer than this importer has no decision; it is named, never
  // guessed at.
  const notCarried = Object.keys(settings).filter(key => !ruled.has(key) && !SETTINGS_CARRIED.includes(key) &&
    !Object.prototype.hasOwnProperty.call(SETTINGS_LEFT_BEHIND, key)).sort();
  return {prefs, skipped, notCarried};
}

// The settings that need more than a plain copy, each checked as shipping
// checks it and named for the browser, which applies them one by one
// (profile_import.inc ApplyImportedChoices). A value shipping would not have
// kept is skipped and named.
const GESTURES = ['back', 'forward', 'reload', 'newTab', 'closeTab', 'reopenTab', 'previousTab', 'nextTab', 'island'];
const WIDGET_CARDS = ['favorites', 'devices', 'sent'];
const WIDGET_SIZES = [240, 360, 480, 600, 720];
// These hold a licence key, which appears in choices() and nowhere else.
const PATRON_KEYS = ['patron', 'supporter'];
const PATRON_GRACE_MS = 30 * 24 * 60 * 60 * 1000; // v1.56.1 src/main/patron-model.js
const text = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max;
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const time = value => Number.isFinite(value) && value > 0;

function widgetsOf(value) {
  const place = {left: [], right: []};
  const seen = new Set();
  for (const side of ['left', 'right']) {
    for (const name of Array.isArray(value.place?.[side]) ? value.place[side] : []) {
      if (!WIDGET_CARDS.includes(name) || seen.has(name)) continue;
      seen.add(name);
      place[side].push(name);
    }
  }
  for (const name of WIDGET_CARDS) if (!seen.has(name)) place[name === 'sent' ? 'right' : 'left'].push(name);
  const sizes = {};
  for (const card of ['favorites', 'devices']) if (WIDGET_SIZES.includes(value.sizes?.[card])) sizes[card] = value.sizes[card];
  return {favorites: value.favorites === true, devices: value.devices === true,
    shortcutCount: integer(value.shortcutCount, 1, 12) ? value.shortcutCount : 6, place, sizes};
}

// A supporter record from before Patron counts as a founding Patron, as
// shipping's migrateSupporter reads it. The key is passed on, never shown.
function patronOf(settings) {
  const record = isObject(settings.patron) ? settings.patron
    : isObject(settings.supporter) ? {kind: 'founding', key: settings.supporter.key,
      activationId: settings.supporter.activationId, activatedAt: settings.supporter.activatedAt} : null;
  if (!record || !['founding', 'lifetime', 'subscription'].includes(record.kind) || !text(record.key, 512)) return null;
  const out = {kind: record.kind, key: record.key};
  for (const name of ['activationId', 'benefitId', 'lastStatus']) if (text(record[name], 128)) out[name] = record[name];
  for (const name of ['activatedAt', 'lastValidatedAt', 'lastAttemptedAt']) if (time(record[name])) out[name] = record[name];
  // How long an unchecked subscription stays active, for the browser.
  if (record.kind === 'subscription') out.graceMs = PATRON_GRACE_MS;
  return out;
}

function choices(settings) {
  const out = {};
  const skipped = [];
  const has = key => Object.prototype.hasOwnProperty.call(settings, key);
  const take = (key, name, fine, value) => {
    if (!has(key)) return;
    if (fine(settings[key])) out[name] = value ? value(settings[key]) : settings[key];
    else skipped.push({key, reason: 'invalid-value'});
  };
  const bool = value => typeof value === 'boolean';

  take('tabLayout', 'verticalTabs', value => ['island', 'vertical'].includes(value), value => value === 'vertical');
  take('verticalTabsWidth', 'verticalTabsWidth', value => integer(value, 200, 360));
  // '' (and blanc://newtab/) is the built-in Start Page: nothing to carry.
  if (has('homePage') && settings.homePage !== '' && !/^blanc:\/\/newtab\//.test(settings.homePage)) {
    take('homePage', 'homePage', value => text(value, 8192) && /^https?:\/\/[^\s]+$/.test(value));
  }
  take('askWhereToSave', 'askWhereToSave', bool);
  if (has('downloadFolder') && settings.downloadFolder !== '') {
    take('downloadFolder', 'downloadFolder', value => text(value, 4096) && !value.includes('\0') &&
      /^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(value));
  }
  take('secureDns', 'secureDns', value => ['auto', 'off', 'cloudflare', 'quad9', 'mullvad'].includes(value) ||
    (value === 'custom' && text(settings.secureDnsTemplate, 2048) && /^https:\/\/[^\s]+$/.test(settings.secureDnsTemplate)),
    value => value === 'custom' ? {provider: value, template: settings.secureDnsTemplate} : {provider: value});
  take('webrtcPolicy', 'webrtcPolicy', value => ['standard', 'compatibility', 'strict'].includes(value));
  // Each rule still names shipping's profile and Space; the browser maps them
  // to the ones the import made and drops a rule whose place did not come.
  take('linkRoutes', 'linkRoutes', value => Array.isArray(value), value => value.slice(0, 50).filter(rule =>
    isObject(rule) && text(rule.id, 64) && isObject(rule.match) && isObject(rule.destination)));
  take('mouseGestureMapping', 'gestures', value => isObject(value) && Object.keys(value).length <= 16 &&
    Object.entries(value).every(([pattern, action]) => /^[UDLR]{1,3}$/.test(pattern) && !/(UU|DD|LL|RR)/.test(pattern) && GESTURES.includes(action)));
  if (isObject(settings.newtabWidgets)) out.widgets = widgetsOf(settings.newtabWidgets);
  take('recentBangs', 'recentBangs', value => Array.isArray(value), value => value.filter(code => text(code, 64)).slice(0, 10));
  if (settings.glanceFrame !== null) {
    take('glanceFrame', 'glanceFrame', value => isObject(value) && ['x', 'y', 'width', 'height'].every(side =>
      Number.isFinite(value[side]) && value[side] >= 0 && value[side] <= 1) && value.width > 0 && value.height > 0,
      ({x, y, width, height}) => ({x, y, width, height}));
  }
  const checklist = {};
  for (const [key, name] of [['syncMigrationCompleted', 'sync'], ['tabImportCompleted', 'tabs'],
    ['spaceMigrationCompleted', 'space'], ['iphoneMigrationCompleted', 'iphone']]) {
    if (settings[key] === true) checklist[name] = true;
  }
  if (Object.keys(checklist).length) out.checklist = checklist;
  const whatsNew = {};
  for (const key of ['lastRunVersion', 'whatsNewVersion', 'whatsNewPageVersion', 'whatsNewTabRelease']) {
    if (text(settings[key], 32) && /^[0-9A-Za-z.+-]+$/.test(settings[key])) whatsNew[key] = settings[key];
  }
  if (time(settings.whatsNewSince)) whatsNew.whatsNewSince = settings.whatsNewSince;
  if (Object.keys(whatsNew).length) out.whatsNew = whatsNew;
  if (time(settings.patronCalloutDismissedAt)) out.patronCalloutDismissedAt = settings.patronCalloutDismissedAt;
  const patron = patronOf(settings);
  if (patron) out.patron = patron;
  take('hardwareVideoDecoding', 'hardwareVideoDecoding', bool);
  return {choices: out, skipped};
}

// The names a person gave synced devices, as the settings store Sync's own
// runner keeps them: staged with Sync's other stores, clock and all.
function deviceNamesStore(settings) {
  const names = isObject(settings.deviceNames) ? settings.deviceNames : {};
  if (!Object.keys(names).length) return null;
  const store = {deviceNames: names};
  if (time(settings._syncMeta?.deviceNames)) store._syncMeta = {deviceNames: settings._syncMeta.deviceNames};
  if (text(settings._syncTieBreakers?.deviceNames, 128)) store._syncTieBreakers = {deviceNames: settings._syncTieBreakers.deviceNames};
  return store;
}

const pointer = segment => String(segment).replaceAll('~', '~0').replaceAll('/', '~1');
class StoreError extends Error {}

// One store's text as JSON, or a StoreError naming what is wrong with it.
function read(files, name) {
  if (!Object.prototype.hasOwnProperty.call(files, name)) return undefined;
  const text = files[name];
  if (typeof text !== 'string') throw new StoreError('invalid-json');
  if (text.length > MAX_STORE_CHARS) throw new StoreError('too-large');
  let value;
  try { value = JSON.parse(text); } catch { throw new StoreError('invalid-json'); }
  if (!isObject(value)) throw new StoreError('invalid-shape');
  return value;
}
const list = (store, field) => {
  if (!Array.isArray(store[field])) throw new StoreError('invalid-shape');
  return store[field];
};

// Each profile store as it will be applied. `left` collects what stays behind.
const PROFILE_RULES = {
  'bookmarks.json'(store, source, left) {
    list(store, 'items');
    if (Array.isArray(store.tombstones) && store.tombstones.length) {
      left.push({source: `${source}#/tombstones`, reason: 'Deletion tombstones are dropped; live Favorites keep their order.'});
    }
    return {...store, tombstones: []};
  },
  'history.json'(store, source, left) {
    const entries = list(store, 'entries');
    // A history file from before Blanc kept site icons has no list of them
    // (found on a real profile, 2026-11-16).
    if (store.siteIcons !== undefined) list(store, 'siteIcons');
    if (entries.length > HISTORY_CAP) {
      left.push({source: `${source}#/entries/${HISTORY_CAP}`, reason: 'Visits past the 5,000 shipping keeps are not imported.'});
    }
    return {...store, entries: entries.slice(0, HISTORY_CAP)};
  },
  'site-permissions.json'(store, source, left) {
    if (!isObject(store.decisions)) throw new StoreError('invalid-shape');
    const decisions = {};
    for (const [key, decision] of Object.entries(store.decisions)) {
      const kind = key.split('|')[1];
      if (PROMPTED.has(kind) && (decision === 'allow' || decision === 'deny')) decisions[key] = decision;
      else left.push({source: `${source}#/decisions/${pointer(key)}`, reason: `${kind} is not a permission Blanc asks about, so no answer is carried over.`});
    }
    return {...store, decisions};
  },
  // The downloads list (owner, 2026-12-18; the files themselves stay where
  // they are). Downloads from private tabs were never saved; one that claims
  // to be private is dropped all the same.
  'downloads.json'(store) {
    return {items: list(store, 'items').filter(item => isObject(item) && item.private !== true &&
      typeof item.url === 'string' && /^(?:https?|blob|data|file):/.test(item.url) && text(item.savePath, 4096))
      .slice(0, DOWNLOADS_CAP)};
  },
  // Favorites' order and empty folders: one row for each folder that still
  // exists, named by its whole path (null is the top).
  'favorites-layout.json'(store) {
    const folders = store.layout?.folders;
    if (!isObject(folders)) throw new StoreError('invalid-shape');
    return {folders: Object.entries(folders).filter(([key, entry]) => isObject(entry) && entry.gone !== true &&
      (key === '' || text(entry.path, 100))).map(([key, entry]) => ({path: key === '' ? null : entry.path,
      ...(Array.isArray(entry.order) ? {order: entry.order.filter(child => typeof child === 'string' && /^[fu]:/.test(child))} : {})}))};
  },
  // Zoom a person set for a site. Blanc's own pages kept theirs under
  // blanc://, which Blanc 2.0 does not have.
  'site-zoom.json'(store) {
    if (!isObject(store.sites)) throw new StoreError('invalid-shape');
    return {sites: Object.fromEntries(Object.entries(store.sites).filter(([host, percent]) =>
      !host.includes('://') && host.length > 0 && host.length <= 253 && integer(percent, 25, 500)))};
  },
  'workspaces.json'(store) { list(store, 'workspaces'); return store; },
  'archive.json'(store) { list(store, 'entries'); return store; },
  'start-page-pins.json'(store) { list(store, 'pins'); return store; },
};

function profileStores(files, prefix, source, left) {
  const stores = {};
  for (const name of PROFILE_STORES) {
    let store;
    try { store = read(files, prefix + name); }
    catch (error) { throw Object.assign(error, {store: name}); }
    if (store === undefined) continue;
    try { stores[name] = PROFILE_RULES[name] ? PROFILE_RULES[name](store, `${source}/${name}`, left) : store; }
    catch (error) { throw Object.assign(error, {store: name}); }
  }
  return stores;
}

function versionOf(settings) {
  const text = typeof settings.lastRunVersion === 'string' ? settings.lastRunVersion : '';
  const match = /^(\d{1,4})\.(\d{1,4})\.(\d{1,6})(?:[-+].*)?$/.exec(text);
  if (!match) return {error: 'unknown-version', sourceVersion: text};
  const parts = match.slice(1, 4).map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (parts[i] > MINIMUM[i]) break;
    if (parts[i] < MINIMUM[i]) return {error: 'unsupported-version', sourceVersion: text};
  }
  return {sourceVersion: text};
}

module.exports = function plan(files) {
  if (!isObject(files)) return {ok: false, error: 'no-source'};
  let settings;
  try { settings = read(files, 'settings.json'); } catch { settings = undefined; }
  if (!settings) return {ok: false, error: 'no-source'};
  const version = versionOf(settings);
  if (version.error) return {ok: false, ...version};

  const notImported = [];
  const errors = [];
  const profiles = {};
  let syncProtectedKey = null;

  // The device's own stores. One that cannot be read fails the device part.
  let device = {};
  try {
    for (const name of DEVICE_STORES) {
      const store = read(files, name);
      if (store !== undefined) device[name] = store;
    }
    device['settings.json'] = Object.fromEntries(Object.entries(settings)
      .filter(([key]) => !SYNCED_KEYS.includes(key) && !PATRON_KEYS.includes(key) &&
        !Object.prototype.hasOwnProperty.call(SETTINGS_LEFT_BEHIND, key)));
    for (const [key, reason] of Object.entries(SETTINGS_LEFT_BEHIND)) {
      if (Object.prototype.hasOwnProperty.call(settings, key)) notImported.push({source: `userData/settings.json#/${key}`, reason});
    }
    // The Sync keys are re-protected by the browser, never carried in a plan.
    if (device['sync.json']) {
      const {key, protectedKey, ...rest} = device['sync.json'];
      device['sync.json'] = rest;
      // The protected key is ciphertext only Electron's Keychain item opens;
      // it is passed on for the browser to re-protect. A legacy plain key is
      // dropped: shipping itself refuses to keep one.
      if (typeof protectedKey === 'string' && protectedKey.length > 0 && protectedKey.length <= 4096 &&
          /^[A-Za-z0-9+/]+={0,2}$/.test(protectedKey)) syncProtectedKey = protectedKey;
    }
    const wallpaper = files['wallpaper/current.jpg'];
    if (typeof wallpaper === 'string' && wallpaper.length <= MAX_WALLPAPER_CHARS) device['wallpaper/current.jpg'] = wallpaper;
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    errors.push({profile: 'device', store: 'device', reason: error.message});
    device = null;
  }

  // The profiles the registry still lists; a deletion left half done is
  // finished here by never importing that profile.
  const registry = device && device['profiles.json'] && Array.isArray(device['profiles.json'].profiles)
    ? device['profiles.json'].profiles : [{id: PERSONAL, name: 'Personal', createdAt: 0}];
  const deleting = new Set(device && device['profile-deletions.json'] && Array.isArray(device['profile-deletions.json'].profileIds)
    ? device['profile-deletions.json'].profileIds : []);
  const listed = [];
  registry.forEach((entry, index) => {
    if (!isObject(entry) || typeof entry.id !== 'string' || !PROFILE_ID.test(entry.id)) return;
    if (deleting.has(entry.id)) {
      notImported.push({source: `userData/profiles.json#/profiles/${index}`, reason: 'This profile was being deleted; the deletion is finished by not importing it.'});
      return;
    }
    listed.push(entry);
  });
  if (device && device['profiles.json']) device['profiles.json'] = {...device['profiles.json'], profiles: listed};
  if (device && device['profile-deletions.json']) {
    [...deleting].forEach((id, index) => notImported.push({source: `userData/profile-deletions.json#/profileIds/${index}`, reason: 'A finished deletion leaves no pending marker.'}));
    device['profile-deletions.json'] = {...device['profile-deletions.json'], profileIds: []};
  }
  if (!listed.some(entry => entry.id === PERSONAL)) listed.unshift({id: PERSONAL, name: 'Personal', createdAt: 0});

  for (const entry of listed) {
    const personal = entry.id === PERSONAL;
    const key = personal ? 'personal' : entry.id;
    const left = [];
    try {
      const stores = profileStores(files, personal ? '' : `profiles/${entry.id}/`,
        personal ? 'userData' : `userData/profiles/${entry.id}`, left);
      if (personal) stores['settings.json'] = Object.fromEntries(SYNCED_KEYS.filter(name =>
        Object.prototype.hasOwnProperty.call(settings, name)).map(name => [name, settings[name]]));
      profiles[key] = {id: entry.id, name: typeof entry.name === 'string' ? entry.name.slice(0, 64) : '', stores};
      notImported.push(...left);
    } catch (error) {
      if (!(error instanceof StoreError)) throw error;
      // The name lets the result say which profile was left out.
      errors.push({profile: key, name: typeof entry.name === 'string' ? entry.name.slice(0, 64) : '', store: error.store, reason: error.message});
    }
  }
  const copied = settingsPrefs(settings);
  const chosen = choices(settings);
  copied.skipped.push(...chosen.skipped);
  return {ok: true, schema: SCHEMA, sourceVersion: version.sourceVersion, profiles, device, notImported, errors,
    settingsPrefs: copied, choices: chosen.choices, startPage: startPage(settings), syncProtectedKey,
    syncSettings: deviceNamesStore(settings)};
};
