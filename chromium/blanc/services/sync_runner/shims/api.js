// The one door in: main calls __call(method, argsJson, done). `method` names a
// module and an export, from this list only.
const MODULES = {sync: 'sync', bookmarks: 'bookmarks', settings: 'settings'};
// Recently closed takes the account's context, and is only there with the Spaces switch on, as on
// desktop: the store it syncs through is one a person has to agree to.
// Clear all needs only Sync, as on the iPhone: what this phone already shared must be able to go.
const closed = (name, off, always) => (...args) => {
  const sync = __require('src/main/sync.js');
  if (!sync.status().enabled || !(always || sync.sharedStatus().enabled)) return off;
  return __require('src/main/synced-closed.js')[name](sync.sharedContext(), ...args);
};
// Forget on a tab this phone closed. Shipping's hide() hides other devices' rows only, so the
// phone's own row stayed in its synced entry, and on every other device, until it expired a day
// later. A device rewrites only its own entry and the newer copy wins the merge, so this hands
// the store the phone's entry without the row. A page closed in a shared Space has one id on
// every device: another device's copy is hidden here too, or it would take the row's place.
// Like Clear all it needs only Sync on.
const forgetClosed = id => {
  const sync = __require('src/main/sync.js');
  if (!sync.status().enabled) return false;
  const store = __require('src/main/synced-closed.js'), ctx = sync.sharedContext();
  const own = store.rebind(ctx.accountId).data.devices[ctx.deviceId];
  if (!own || own.retracted || !(own.items ?? []).some(item => item.id === id)) return false;
  const entry = {...own, updatedAt: Math.max(Date.now(), own.updatedAt + 1), items: own.items.filter(item => item.id !== id)};
  store.mergeFromSync({devices: {[ctx.deviceId]: entry}}, ctx);
  store.hide(ctx, id);
  return true;
};
const spaces = name => (...args) => __require('shim:spaces')[name](...args);
const DESKTOP = Object.fromEntries(['push', 'hold', 'rowDone', 'preview', 'apply', 'metadata', 'reorder', 'armPairing', 'acknowledge', 'status', 'snapshotForTest', 'coldRestore'].map(name => [`desktop.spaces.${name}`, (...args) => __require('shim:desktop-spaces')[name](...args)]));
Object.assign(DESKTOP, {'desktop.closed.inbox': closed('inbox', []),
  'desktop.closed.hide': closed('hide', null), 'desktop.closed.clear': closed('clear', null, true)});
// A favorite saved on the phone, in the folder it has there. saveFavorite's own folder is what a
// person types for /save: it finds a folder of that name anywhere, and reads `>` as a separator.
// A folder that can't be stored saves nothing, never a favorite at the top instead.
const saveFavorite = (url, title, folder) => {
  const bookmarks = __require('src/main/bookmarks.js');
  if (folder != null && __require('src/main/bookmark-validate.js').validFolder(folder) === null) return false;
  bookmarks.saveFavorite(url, title);
  if (folder != null) byAddress('setBookmarkFolder')(url, folder);
  return true;
};
// Shipping removes and moves favorites by id, every one with that id. Two devices that edit one
// favorite's address leave two favorites with one id, so the phone names the address, and the
// favorite it means gets an id of its own first.
const byAddress = name => (url, ...args) => {
  const bookmarks = __require('src/main/bookmarks.js'), items = bookmarks.listBookmarks();
  const item = items.find(each => each.url === url);
  if (!item) return false;
  if (items.some(each => each !== item && each.id === item.id)) item.id = __require('shim:crypto').randomUUID();
  bookmarks[name](item.id, ...args);
  return true;
};
const mirror = name => (...args) => __require('shim:favorites-mirror')[name](...args);
const PHONE = {
  'phone.saveFavorite': saveFavorite,
  'phone.moveFavorite': byAddress('setBookmarkFolder'), 'phone.removeFavorite': byAddress('removeBookmark'),
  'spaces.push': spaces('push'), 'spaces.prepare': spaces('prepare'), 'spaces.hold': spaces('hold'), 'spaces.rowDone': spaces('rowDone'),
  'spaces.preview': spaces('preview'), 'spaces.apply': spaces('apply'), 'spaces.metadata': spaces('metadata'),
  'spaces.reorder': spaces('reorder'), 'spaces.status': spaces('status'), 'spaces.remote': spaces('remote'),
  'spaces.previewSpace': spaces('previewSpace'),
  'closed.add': closed('addOwnItem', false),
  'closed.inbox': closed('inbox', []),
  'closed.hide': closed('hide', null),
  'closed.remove': forgetClosed,
  'closed.clear': closed('clear', null, true),
};
// Every call answers exactly once. The browser holds its whole Sync lane until it does, so a
// failure after the method returned (saving, or a result JSON can't carry) is a failed reply.
const BOTH = {'favorites.mirror': mirror('mirror'), 'favorites.mirrored': mirror('mirrored')};
const failure = error => String(error && error.message || error);
globalThis.__call = (method, argsJson, done) => {
  // Saves every store's pending change now, so what the phone writes down as agreed is on disk.
  // A store goes to the browser as a message and is written there later, on another thread, so
  // this asks the browser once more: it answers when every store it was handed is written, and
  // no when one could not be. A host that can't say has not said yes.
  if (method === 'runner.flush') {
    try { __require('shim:electron').__flush(); } catch (error) { done(false, failure(error)); return; }
    // The answer comes later: a runner that stood still for a slow disk could answer nothing else.
    try { __host.flushStores(saved => { if (saved === true) done(true, 'null'); else done(false, 'not saved'); }); }
    catch (error) { done(false, 'not saved'); }
    return;
  }
  // The phone's tabs, once its tab model has them. Until then the session store stays a no-op, so
  // a background run with no window can't publish an empty list.
  if (method === 'phone.setTabs') {
    const [tabList = [], groups = []] = JSON.parse(argsJson);
    __require('shim:desktop-tabs')(tabList, groups);
    done(true, 'null');
    return;
  }
  const [mod, fn] = String(method).split('.');
  const file = MODULES[mod];
  Promise.resolve().then(() => {
    const target = (method === 'desktop.setTabs' ? __require('shim:desktop-tabs') : null) ?? BOTH[method] ?? DESKTOP[method] ?? PHONE[method] ?? (file && __require(`src/main/${file}.js`)[fn]);
    if (typeof target !== 'function') throw new Error(`no method ${method}`);
    const {watch, note} = __require('shim:favorites-mirror'), before = watch(method);
    const value = target(...JSON.parse(argsJson || '[]'));
    note(before);
    return value;
  }).then(value => {
    // Android can end Blanc at any moment: what a call changed is saved before it answers.
    __require('shim:electron').__flush();
    return JSON.stringify(value === undefined ? null : value);
  }).then(json => done(true, json), error => done(false, failure(error)));
};

// What the phone needs to hear about. Merges count: they're how another device's change arrives.
globalThis.__listen = () => {
  const bookmarks = __require('src/main/bookmarks.js'), settings = __require('src/main/settings.js');
  const sync = __require('src/main/sync.js');
  bookmarks.onChanged(() => __host.emit('favorites', ''));
  bookmarks.onMerged(() => __host.emit('favorites', ''));
  settings.onSettingsChanged(() => __host.emit('settings', ''));
  sync.onAccountChanged(() => __host.emit('account', ''));
  const tabsync = __require('src/main/tabsync.js');
  tabsync.setSnapshotProvider(() => ({tabList: [], groups: []}));
  __require('src/main/tabicons.js').setSnapshotProvider(() => ({tabList: []}));
  tabsync.onRemoteChanged(() => __host.emit('remote', ''));
  sync.onSendsChanged(() => __host.emit('remote', ''));
  __require('src/main/synced-closed.js').onChanged(() => __host.emit('closed', ''));
  const phoneSpaces = __require('shim:spaces');
  sync.setSharedVisibilityProvider(phoneSpaces.visible);
  sync.onAccountChanged(phoneSpaces.accountChanged);
};

// A setting a newer device added stays in the blob, as on the iPhone. Shipping's settings module
// keeps only the keys it knows, so unknown ones ride beside it: newest clock wins, nothing here
// reads their values, and they're never applied.
// Settings merged entry by entry rather than replaced by the newest clock.
const OWN_STORES = ['deviceNames', 'startPagePins', 'favoritesLayout'];
globalThis.__keepUnknownSettings = known => {
  const settings = __require('src/main/settings.js');
  const fs = __require('shim:fs');
  const FILE = '/sync/settings-unknown.json';
  const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } };
  const kept = read();
  const merge = settings.mergeFromSync, exportForSync = settings.exportForSync;
  // Older Android runners kept the palette as an unknown key. Import its
  // original revision, including a possible post-upgrade Champagne choice.
  if (__host.platform === 'android' && known.includes('visualTheme') && kept.visualTheme) {
    const {at, value, tie} = kept.visualTheme;
    merge({values: {visualTheme: value}, meta: {visualTheme: at},
      tieBreakers: {visualTheme: tie}});
  }
  settings.mergeFromSync = remote => {
    let changed = false;
    for (const key of Object.keys(remote.values ?? {})) {
      const at = remote.meta?.[key];
      if (known.includes(key) || !Number.isFinite(at) || at <= (kept[key]?.at ?? 0)) continue;
      kept[key] = {at, value: remote.values[key], tie: remote.tieBreakers?.[key]};
      changed = true;
    }
    const result = merge(remote);
    // A known key with a value this version can't hold: shipping keeps its old value at the new
    // clock, which would overwrite the newer device's. The value it was sent rides here instead.
    const after = exportForSync();
    for (const key of known) {
      const at = remote.meta?.[key], value = remote.values?.[key];
      if (OWN_STORES.includes(key) || value === undefined || !Number.isFinite(at)) continue;
      if (after.meta[key] !== at || JSON.stringify(after.values[key]) === JSON.stringify(value)) continue;
      kept[key] = {at, value, tie: remote.tieBreakers?.[key]};
      changed = true;
    }
    if (changed) fs.writeFileSync(FILE, JSON.stringify(kept));
    return result;
  };
  // A runner from before the Favorites layout had its store kept the value here whole. It moves to
  // that store, and leaves here in the first run that loads it from there: a store's write can fail
  // without the runner hearing of it.
  globalThis.__adoptKeptLayout = () => {
    const {favoritesLayout: entry} = kept, layout = __require('src/main/favorites-layout.js');
    if (!entry) return;
    if ((layout.exportForSync()?.at ?? 0) < entry.at) { layout.mergeFromSync(entry); return; }
    delete kept.favoritesLayout;
    fs.writeFileSync(FILE, JSON.stringify(kept));
  };
  settings.exportForSync = () => {
    const out = exportForSync();
    for (const [key, entry] of Object.entries(kept)) {
      if (known.includes(key) && (OWN_STORES.includes(key) || out.meta[key] !== entry.at)) continue;
      if (__host.platform === 'android' && key === 'visualTheme' && known.includes(key) &&
          (out.tieBreakers[key] ?? '') !== (entry.tie ?? '')) continue;
      out.values[key] = entry.value;
      out.meta[key] = entry.at;
      if (entry.tie) out.tieBreakers[key] = entry.tie;
    }
    return out;
  };
};
