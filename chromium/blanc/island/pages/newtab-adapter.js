'use strict';
(() => {
  const key = 'blanc.prototype.start.preferences.v1';
  const layouts = ['ledger', 'billboard', 'shelf', 'tally'];
  const read = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '{}');
      return saved && typeof saved === 'object' ? saved : {};
    } catch { return {}; }
  };
  const paint = window.BlancStartPaint;
  const isDesktop = !['android', 'ios'].includes(document.documentElement.dataset.platform);
  const isPrivatePage = new URLSearchParams(location.search).has('private');
  // Keep the user's re-encoded photo in profile-local Chromium storage, not
  // in the small settings value. Each page receives its own opaque blob URL.
  const imageStore = 'blanc.prototype.wallpaper.v1';
  let imageKey = null, imageUrl = null, imageGeneration = 0;
  async function imageTransaction(mode, action) {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open(imageStore, 1);
      open.onupgradeneeded = () => open.result.createObjectStore('images');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => resolve(open.result);
    });
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction('images', mode);
        const operation = action(transaction.objectStore('images'));
        transaction.oncomplete = () => resolve(operation.result);
        transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error('Wallpaper storage failed'));
      });
    } finally { db.close(); }
  }
  function setImage(key, blob) {
    const oldUrl = imageUrl;
    imageKey = key;
    imageUrl = blob ? URL.createObjectURL(blob) : null;
    // The outgoing layer may still be fading when a wallpaper is replaced.
    if (oldUrl) setTimeout(() => URL.revokeObjectURL(oldUrl), 5000);
  }
  async function refreshImage() {
    const generation = ++imageGeneration;
    const id = !isPrivatePage && read().wallpaper?.imageKey;
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) {
      if (generation === imageGeneration) setImage(null, null);
      return;
    }
    if (imageKey === id && imageUrl) return;
    const blob = await imageTransaction('readonly', store => store.get(id));
    if (generation !== imageGeneration || read().wallpaper?.imageKey !== id) return;
    setImage(id, blob instanceof Blob && blob.type === 'image/jpeg' ? blob : null);
  }
  async function storeImage(blob) {
    if (!navigator.locks) throw new Error('Wallpaper storage unavailable');
    return navigator.locks.request(imageStore, async () => {
      const previous = read().wallpaper?.imageKey;
      const id = crypto.randomUUID();
      await imageTransaction('readwrite', store => store.put(blob, id));
      try {
        ++imageGeneration;
        setImage(id, blob);
        const result = saveWallpaper({ source: 'custom', image: null, imageKey: id }, disableStoreTheme());
        if (previous && previous !== id) await imageTransaction('readwrite', store => store.delete(previous)).catch(() => {});
        return result;
      } catch (error) {
        setImage(null, null);
        await imageTransaction('readwrite', store => store.delete(id)).catch(() => {});
        await refreshImage().catch(() => {});
        throw error;
      }
    });
  }
  let installedTheme = {};
  const usesStoreTheme = saved => !!installedTheme.id &&
    !(saved.storeThemeWallpaper?.id === installedTheme.id && saved.storeThemeWallpaper.enabled === false);
  function wallpaper(saved) {
    const value = saved.wallpaper || {};
    const image = !isPrivatePage && value.imageKey === imageKey && imageUrl ? imageUrl
      : !isPrivatePage && typeof value.image === 'string' && value.image.startsWith('data:image/jpeg;base64,') ? value.image : null;
    // Sunrise and time-of-day share one base choice. The independently
    // persisted dynamic switch is authoritative for both, including reloads.
    // Absence is different from an explicit static Sunrise preference.
    const fresh = !saved.wallpaper && saved.dynamicWallpaperEnabled === undefined;
    const source = isDesktop && !isPrivatePage && (fresh || value.source === 'kickturn') ? 'kickturn'
      : value.source === 'custom' || value.source === 'color' ? value.source
      : saved.dynamicWallpaperEnabled ? 'time-of-day' : 'sunrise';
    const preset = paint.normalizePreset(value.color?.preset) || paint.DEFAULT_PRESET;
    const fill = paint.normalizeFill(value.color?.paint?.fill) || paint.DEFAULT_FILL;
    return { source: source === 'custom' && !image ? (saved.dynamicWallpaperEnabled ? 'time-of-day' : 'sunrise') : source, image, hasImage: !!image,
      hour24: typeof value.hour24 === 'boolean' ? value.hour24 : undefined,
      shortcuts: value.shortcuts !== false, strokes: value.strokes !== false,
      kickturnMode: ['light', 'dark'].includes(value.kickturnMode) ? value.kickturnMode : 'auto',
      style: ['auto', 'light', 'dark', 'spotlight'].includes(value.style) ? value.style : 'auto',
      wash: Number.isInteger(value.wash) && value.wash >= 0 && value.wash <= 100 ? value.wash : 100,
      color: { presets: window.SpaceIdentity.PRESETS, preset, followSpace: false, inSpace: false,
        paint: paint.colorWallpaper({ preset, fill, followSpace: false, surface: surfaceStyle() }) } };
  }
  function saveWallpaper(patch, otherPreferences = {}) {
    const current = read().wallpaper || {};
    return save({ ...otherPreferences, wallpaper: { ...current, ...patch } }).wallpaper;
  }
  // The wallpaper choices the Electron profile importer left for this
  // profile's Start Page (blanc/browser/ui/start_page_import.inc). The page
  // stores them as its own, image included, then tells the browser, once.
  // Asked for only when the browser's firstRun answer says some are waiting.
  let importTaken = null;
  const takeImport = () => importTaken ??= (async () => {
    if (isPrivatePage || !navigator.locks) return;
    await navigator.locks.request(imageStore, async () => {
      const waiting = await request('importRead', [], 30000);
      if (!waiting || typeof waiting !== 'object') return;
      const wanted = waiting.wallpaper && typeof waiting.wallpaper === 'object' ? waiting.wallpaper : {};
      const current = read().wallpaper || {};
      let id = null;
      if (wanted.custom === true && typeof waiting.image === 'string') {
        const blob = new Blob([Uint8Array.from(atob(waiting.image), c => c.charCodeAt(0))], { type: 'image/jpeg' });
        id = crypto.randomUUID();
        await imageTransaction('readwrite', store => store.put(blob, id));
        ++imageGeneration;
        setImage(id, blob);
      }
      const dynamic = typeof wanted.dynamic === 'boolean' ? wanted.dynamic : read().dynamicWallpaperEnabled === true;
      const next = { ...current, image: null,
        source: id ? 'custom' : wanted.color === true ? 'color' : dynamic ? 'time-of-day' : 'sunrise' };
      if (id) next.imageKey = id;
      if (['auto', 'light', 'dark', 'spotlight'].includes(wanted.style)) next.style = wanted.style;
      if (Number.isInteger(wanted.wash) && wanted.wash >= 0 && wanted.wash <= 100) next.wash = wanted.wash;
      const preset = paint.normalizePreset(wanted.preset), fill = paint.normalizeFill(wanted.fill);
      if (preset || fill) next.color = { ...current.color, ...(preset ? { preset } : {}),
        paint: { ...current.color?.paint, ...(fill ? { fill } : {}) } };
      save({ ...disableStoreTheme(), dynamicWallpaperEnabled: dynamic, wallpaper: next });
      if (id && current.imageKey && current.imageKey !== id)
        await imageTransaction('readwrite', store => store.delete(current.imageKey)).catch(() => {});
      await request('importDone');
    });
  })().catch(error => console.warn('Start Page import failed', error));
  const disableStoreTheme = () => installedTheme.id
    ? { storeThemeWallpaper: { id: installedTheme.id, enabled: false } }
    : {};
  async function chooseWallpaper() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png';
    const file = await new Promise(resolve => {
      input.addEventListener('change', () => resolve(input.files[0] || null), { once: true });
      input.addEventListener('cancel', () => resolve(null), { once: true });
      input.click();
    });
    if (!file) return { cancelled: true, wallpaper: preferences().wallpaper };
    if (file.size > 25 * 1024 * 1024) return { error: 'too-large', wallpaper: preferences().wallpaper };
    if (!['image/jpeg', 'image/png'].includes(file.type)) return { error: 'unsupported', wallpaper: preferences().wallpaper };
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 3840 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      // Re-encode at shipping quality and drop original camera metadata.
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
      if (!blob || blob.type !== 'image/jpeg') return { error: 'unreadable', wallpaper: preferences().wallpaper };
      await refreshTheme();
      return { ok: true, wallpaper: await storeImage(blob) };
    } catch { return { error: 'unreadable', wallpaper: preferences().wallpaper }; }
    finally { bitmap?.close(); }
  }
  let clockValue = null;
  let sharedLayout = null;
  // The optional widgets (V24, fork only): none until Blanc answers.
  const WIDGETS = ['favorites', 'devices', 'shortcuts'];
  let sharedWidgets = null, widgetsEpoch = 0;
  const CARDS = ['favorites', 'devices', 'sent'];
  // The heights a scrolling card snaps to (CSS pixels); 0 fits its column.
  const CARD_SIZES = [240, 360, 480, 600, 720];
  const SIZABLE = card => card === 'favorites' || card === 'devices';
  const DEFAULT_PLACE = {left: ['favorites', 'devices'], right: ['sent']};
  const placeOf = value => {
    const side = list => Array.isArray(list) ? list.filter(name => CARDS.includes(name)) : [];
    const place = {left: side(value?.left), right: side(value?.right)};
    return place.left.length + place.right.length ? place : DEFAULT_PLACE;
  };
  const widgetsOf = value => ({...Object.fromEntries(WIDGETS.map(name => [name, value?.[name] === true])), place: placeOf(value?.place),
    shortcutCount: Number.isInteger(value?.shortcutCount) && value.shortcutCount >= 1 && value.shortcutCount <= 12
      ? value.shortcutCount : (value?.shortcuts === true ? 12 : 6),
    sizes: Object.fromEntries(Object.entries(value?.sizes && typeof value.sizes === 'object' ? value.sizes : {})
      .filter(([card, size]) => SIZABLE(card) && CARD_SIZES.includes(size)))});
  const noWidgets = () => widgetsOf(null);
  let clockEpoch = 0, layoutEpoch = 0;
  let groupEpoch = 0;
  function validateGroupSnapshot(snapshot) {
    if (!Array.isArray(snapshot) || snapshot.some(g => !g || typeof g.id !== 'string' ||
      typeof g.name !== 'string' || typeof g.color !== 'string' ||
      !Number.isSafeInteger(g.count) || g.count < 1)) throw new Error('Invalid group snapshot');
    return snapshot;
  }

  // The Patron pill's state rides on every status publish, as in shipping's
  // single status payload. Until Blanc has answered it keeps the pill hidden:
  // an early publish (the surface style applying) must not flash the pill.
  let patronStatus = { patronActive: false, patronCalloutSnoozedUntil: Infinity };
  // The Blancmail card (F35-20/21) likewise: no key until Blanc has answered,
  // and none at all where it has no card (a private page, or a host that
  // answers null), so the page never shows it there.
  let blancmailPromoStatus = {};
  const blancmailPromoState = answer => answer && typeof answer === 'object' && typeof answer.minimized === 'boolean'
    ? { blancmailPromoMinimized: answer.minimized } : {};
  const preferences = () => {
    const saved = read();
    return { ...patronStatus, ...blancmailPromoStatus, ...(clockValue ? { clock: clockValue } : {}), layout: 'billboard', widgets: sharedWidgets ?? noWidgets(),
      dynamicWallpaperEnabled: saved.dynamicWallpaperEnabled === true,
      wallpaper: usesStoreTheme(saved) ? { ...wallpaper(saved), source: 'web-store',
        image: installedTheme.image || null, hasImage: !!installedTheme.image, themeAvailable: true }
        : { ...wallpaper(saved), themeAvailable: !!installedTheme.id } };
  };
  const listeners = new Set();
  // Shipping's Surface style (S1.7) arrives in pages.css itself; a change
  // restyles the page in place and then repaints what depends on it.
  function surfaceStyle() {
    return getComputedStyle(document.documentElement).getPropertyValue('--blanc-surface-style').trim() === 'neutral'
      ? 'neutral' : 'sunrise';
  }
  window.addEventListener('blanc-surface-changed', () => publish());
  function publish() {
    for (const fn of listeners) {
      try { fn(preferences()); } catch (error) { console.warn('Start Page listener failed', error); }
    }
  }
  function save(patch) {
    const next = { ...read(), ...patch };
    localStorage.setItem(key, JSON.stringify(next));
    publish();
    try { paintStoreTheme(); } catch (error) { console.warn('Theme display failed', error); }
    return preferences();
  }
  window.addEventListener('storage', (event) => {
    if (event.key === key) refreshImage().catch(() => {}).finally(() => { publish(); paintStoreTheme(); });
  });
  let nextId = 0;
  const pending = new Map();
  window.blancNewTabReply = (id, success, value) => {
    const task = pending.get(id);
    if (!task) return;
    clearTimeout(task.timer);
    pending.delete(id);
    if (success) task.resolve(value); else task.reject(new Error(value));
  };
  function request(method, args = [], timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const id = String(++nextId);
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('New tab request timed out')); }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      chrome.send('blancNewTab', [id, method, args]);
    });
  }
  // Native profile preferences are shared by Start Pages; unlike this page's
  // local wallpaper storage, the clock is available to the sync path later.
  const clockAdapter = window.BlancBillboardClock?.create({
    read: async () => {
      const settings = await request('clockRead');
      // Only the solid Allo face gets the new default. Keep explicit
      // weights and the Glass and Flex defaults, including on style changes.
      if (!isDesktop || !settings || isPrivatePage || settings.newtabClockStyle === 'glass' ||
          settings.newtabClockFont === 'flex') return settings;
      return { newtabClockWeight: 870, ...settings };
    },
    save: patch => request('clockWrite', [patch]),
    model: window.BlancClockStyle,
  });
  async function refreshClock({ propagateError = false } = {}) {
    if (!clockAdapter) return;
    const epoch = clockEpoch;
    try {
      const value = await clockAdapter.data();
      if (epoch !== clockEpoch) return false;
      clockValue = value;
      document.dispatchEvent(new Event('blancClockReadSuccess'));
      return true;
    } catch (error) {
      if (epoch !== clockEpoch) return false;
      document.dispatchEvent(new Event('blancClockReadFailure'));
      console.warn('Clock settings unavailable; retaining last value', error);
      if (propagateError) throw error;
      return false;
    }
  }
  async function refreshWidgets() {
    const epoch = widgetsEpoch;
    try {
      const value = await request('widgetsRead');
      if (epoch !== widgetsEpoch || !value || typeof value !== 'object') return false;
      sharedWidgets = widgetsOf(value);
      return true;
    } catch (error) {
      if (epoch === widgetsEpoch) console.warn('Start Page widgets unavailable', error);
      return false;
    }
  }
  async function refreshLayout({ propagateError = false } = {}) {
    const epoch = layoutEpoch;
    try {
      let value = await request('layoutRead');
      const oldLayout = read().layout;
      if (!value && !isPrivatePage && layouts.includes(oldLayout))
        value = await request('layoutInitialize', [oldLayout]);
      if (epoch !== layoutEpoch) return false;
      sharedLayout = layouts.includes(value) ? value : 'billboard';
      return true;
    } catch (error) {
      if (epoch !== layoutEpoch) return false;
      console.warn('Shared Start Page layout unavailable', error);
      if (propagateError) throw error;
      if (!sharedLayout) sharedLayout = isPrivatePage ? 'billboard' :
        (layouts.includes(read().layout) ? read().layout : 'billboard');
      return false;
    }
  }
  function paintStoreTheme() {
    const enabled = usesStoreTheme(read());
    const picker = document.getElementById('storeThemeWallpaperPick');
    if (picker) {
      picker.hidden = !installedTheme.id;
      picker.setAttribute('aria-pressed', String(enabled));
    }
    // Images go through Blanc's existing wash/style pipeline. Only color-only
    // themes need a native palette overlay on the start page.
    window.BlancInstalledTheme.apply(document, enabled && !installedTheme.image ? installedTheme : {}, true);
    if (document.body) {
      document.body.toggleAttribute('data-store-wallpaper', enabled && !!installedTheme.image);
      const position = /^(left|center|right) (top|center|bottom)$/.test(installedTheme.position) ? installedTheme.position : 'center bottom';
      const repeat = ['repeat', 'repeat-x', 'repeat-y'].includes(installedTheme.repeat) ? installedTheme.repeat : 'no-repeat';
      document.body.style.setProperty('--store-wallpaper-position', position);
      document.body.style.setProperty('--store-wallpaper-repeat', repeat);
      document.getElementById('storeThemeAttribution')?.remove();
      if (enabled && /^chrome:\/\/blanc-prototype\/theme-attribution\.png\?[a-p]{32}$/.test(installedTheme.attribution)) {
        const image = document.createElement('img'); image.id = 'storeThemeAttribution';
        image.alt = 'Theme attribution'; image.src = installedTheme.attribution; document.body.append(image);
      }
    }
  }
  let themeId = '__initial__', themePending = null;
  function refreshTheme() {
    if (themePending) return themePending;
    themePending = (async () => {
      const theme = await request('installedTheme', [themeId]);
      if (theme !== null) {
        themeId = theme.id || '';
        installedTheme = theme;
        publish();
        paintStoreTheme();
      }
    })().finally(() => { themePending = null; });
    return themePending;
  }
  const refreshThemeInBackground = () => refreshTheme().catch(error => console.warn('Theme refresh failed', error));
  window.addEventListener('DOMContentLoaded', refreshThemeInBackground, { once: true });
  window.addEventListener('pageshow', refreshThemeInBackground);
  setInterval(() => { if (!document.hidden) refreshThemeInBackground(); }, 1000);
  const pinListeners = new Set();
  // Invalidate any projected ranking when history changes; keep pins intact.
  let topSitesEpoch = 0, pinIconsEpoch = 0;
  function topSitesStatus(unavailable) {
    const el = document.getElementById('rankedSitesUnavailable');
    if (!el) return;
    el.hidden = !unavailable;
    if (unavailable) el.textContent = window.blancStrings?.messages?.['start.topSites.unavailable'] || 'Recent sites are temporarily unavailable.';
    const retry = document.getElementById('retryRankedSites');
    if (retry) { retry.hidden = !unavailable; retry.textContent = window.blancStrings?.messages?.['settings.sync.tryAgain'] || 'Try again'; }
  }
  function suppressRankedSites() {
    topSitesStatus(true);
    // The event can arrive while the page is still initializing. Its queued
    // refresh runs after start-data readiness; no renderer globals are assumed.
    try {
      if (typeof state !== 'object') return;
      state.topSites = [];
      topSitesReady = false;
      topSitesOffset = 0;
      topSitesExhausted = true;
      if (typeof invalidate === 'function') invalidate();
      // Hidden Billboard DOM must not retain a removed site until selected.
      if (typeof renderBillboard === 'function') renderBillboard();
      if (typeof applyLayout === 'function') applyLayout(state.layout);
    } catch (error) { console.warn('Recent sites invalidation deferred', error); }
  }
  function pinIconsStatus(unavailable) {
    const el = document.getElementById('pinIconsUnavailable');
    if (!el) return;
    el.hidden = !unavailable;
    if (unavailable) el.textContent = window.blancStrings?.messages?.['start.pins.unavailable'] || 'Pinned sites could not be refreshed.';
    const retry = document.getElementById('retryPinnedSites');
    if (retry) { retry.hidden = !unavailable; retry.textContent = window.blancStrings?.messages?.['settings.sync.tryAgain'] || 'Try again'; }
  }
  function suppressPinIcons() {
    pinIconsStatus(true);
    try {
      if (typeof state !== 'object' || !Array.isArray(state.pins)) return;
      state.pins = state.pins.map(({favicon, ...pin}) => pin);
      if (typeof renderPinnedLayouts === 'function') renderPinnedLayouts();
      // Inactive layouts must also discard old icon elements.
      if (typeof renderBillboard === 'function') renderBillboard();
      if (typeof renderShelf === 'function') renderShelf();
      if (typeof renderTally === 'function') renderTally();
    } catch (error) { console.warn('Pin icon invalidation deferred', error); }
  }
  window.blancPinIconsEpoch = () => pinIconsEpoch;
  window.blancPinIconsSnapshotCurrent = epoch => epoch === pinIconsEpoch;
  window.blancPinIconsUnavailable = suppressPinIcons;
  window.blancPinIconsAvailable = () => pinIconsStatus(false);
  window.blancTopSitesSnapshotCurrent = epoch => epoch === topSitesEpoch;
  window.blancTopSitesUnavailable = suppressRankedSites;
  const utilityListeners = new Set();
  const sentListeners = new Set();
  window.blancUtilitySheetVisibility = visible => { for (const fn of utilityListeners) fn(visible); };
  window.bowserPages = {
    appVersion: async () => 'Chromium prototype',
    pins: {
      list: () => request('pinsList'),
      pin: (url, title) => request('pinsPin', [url, typeof title === 'string' ? title : '']),
      unpin: url => request('pinsUnpin', [url]),
      onChanged: callback => { pinListeners.add(callback); return () => pinListeners.delete(callback); },
    },
    bookmarks: { list: async () => {
      for (let attempt = 0; attempt < 40; attempt++) {
        const items = await request('bookmarks');
        if (items !== null) return items;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      throw new Error('Bookmarks are still loading');
    },
    // Favorites import (F30): detected browsers only when asked, and a
    // bookmarks file the person picks.
    browserSources: () => request('browserSources', [], 30000),
    importBrowser: id => request('importBrowser', [String(id ?? '')], 60000),
    import: async () => {
      const picked = await window.BlancBookmarkFile.pick();
      return picked.entries ? request('importEntries', [picked.entries], 60000) : picked;
    } },
    start: {
      openTabImport: () => request('openSheet', ['tab-import']),
      data: async () => {
        const epoch = topSitesEpoch;
        const results = await Promise.allSettled([refreshClock({ propagateError: true }), refreshLayout({ propagateError: true }), refreshWidgets(), refreshImage().catch(() => {})]);
        const failed = results.find(result => result.status === 'rejected');
        if (failed) throw failed.reason;
        let topSites = [], available = isPrivatePage;
        if (!isPrivatePage) {
          try {
            const items = await request('topSites');
            if (!Array.isArray(items) || epoch !== topSitesEpoch) throw new Error('Top Sites unavailable or changed');
            topSites = items;
            available = true;
            topSitesStatus(false);
          } catch (error) { if (epoch === topSitesEpoch) suppressRankedSites(); console.warn(error.message); }
        }
        // Group reads run independently after Start Page data is ready.
        let week = null;
        if (!isPrivatePage) week = await request('blockedWeek').catch(error => { console.warn(error.message); return null; });
        const days = Array.isArray(week?.days) && week.days.length === 7 ? week.days : [0, 0, 0, 0, 0, 0, 0];
        const heights = Array.isArray(week?.barHeights) && week.barHeights.length === 7 ? week.barHeights : [0, 0, 0, 0, 0, 0, 0];
        // First run: the privacy gate and the walkthrough's saved values.
        const firstRun = isPrivatePage ? null : await request('firstRun').catch(error => { console.warn(error.message); return null; });
        // Only the desktop browser, after an import, says wallpaper choices are waiting.
        if (firstRun?.startPageImport === true) await takeImport();
        const patron = isPrivatePage ? null : await request('patronCallout').catch(() => null);
        if (patron) patronStatus = { patronActive: patron.active === true, patronCalloutSnoozedUntil: Number(patron.snoozedUntil) || 0 };
        if (!isPrivatePage) blancmailPromoStatus = blancmailPromoState(await request('blancmailPromo').catch(() => null));
        const launchSunrise = isPrivatePage ? false : await request('launchSunrise').catch(() => false);
        const migrationChecklist = isPrivatePage ? null : await request('checklist').catch(() => null);
        // What's New (F51): nothing until a release build reports a version.
        const release = isPrivatePage ? null : await request('whatsNew').catch(() => null);
        const whatsNew = release?.version
          ? window.BlancWhatsNew.whatsNewState(release.state, { version: release.version, now: Date.now() }) : null;
        return { ...preferences(), sentItems: isPrivatePage ? [] : await request('sentItems').catch(() => []),
          remoteDevices: isPrivatePage ? [] : await request('remoteDevices').catch(() => []), privacy: firstRun?.privacy, onboarding: firstRun?.onboarding ?? null,
          migrationChecklist, whatsNew, ...patronStatus, ...blancmailPromoStatus, launchSunrise: launchSunrise === true,
          blockedThisWeek: Number.isInteger(week?.blocked) ? week.blocked : 0,
          blockerStatisticsAvailable: Number.isInteger(week?.blocked),
          blockedByDay: days, blockedBarHeights: heights,
          topSites, __topSitesAvailable: available, __topSitesEpoch: epoch, wallpaperVisible: !document.hidden };
      },
      focusGroup: async id => {
        if (isPrivatePage || typeof id !== 'string' || !id) return false;
        ++groupEpoch;
        try { return (await request('focusGroup', [id])) === true; }
        catch (error) { console.warn('Start Page group unavailable', error); return false; }
        finally { ++groupEpoch; }
      },
      setClock: async partial => {
        if (!clockAdapter) throw new Error('Clock controls unavailable');
        const epoch = ++clockEpoch;
        const value = await clockAdapter.setClock(partial);
        if (epoch === clockEpoch) { clockValue = value; document.dispatchEvent(new Event('blancClockReadSuccess')); publish(); }
        return value;
      },
      topSites: async ({offset = 0, limit = 48} = {}) => {
        if (isPrivatePage) return [];
        const epoch = topSitesEpoch;
        const items = await request('topSites', [offset, limit]);
        if (!Array.isArray(items) || epoch !== topSitesEpoch) throw new Error('Top Sites unavailable or changed');
        return items;
      },
      setLayout: async (layout) => {
        if (!layouts.includes(layout)) throw new Error('Unknown start-page layout');
        ++layoutEpoch;
        try {
          const value = await request('layoutWrite', [layout]);
          ++layoutEpoch;
          if (!layouts.includes(value)) throw new Error('Layout confirmation unavailable');
          sharedLayout = value;
          publish();
          return value;
        } catch (error) { ++layoutEpoch; throw error; }
      },
      setWidget: async (name, on) => {
        if (!WIDGETS.includes(name)) throw new Error('Unknown Start Page widget');
        ++widgetsEpoch;
        try {
          const value = await request('widgetsWrite', [name, on === true]);
          ++widgetsEpoch;
          if (!value || typeof value !== 'object') throw new Error('Widget confirmation unavailable');
          sharedWidgets = widgetsOf(value);
          publish();
          return sharedWidgets;
        } catch (error) { ++widgetsEpoch; throw error; }
      },
      // How many shortcut tiles Billboard shows, 1 to 12.
      setShortcutCount: async (count) => {
        if (!Number.isInteger(count) || count < 1 || count > 12) throw new Error('Shortcuts are 1 to 12');
        ++widgetsEpoch;
        try {
          const value = await request('widgetsShortcuts', [count]);
          ++widgetsEpoch;
          if (!value || typeof value !== 'object') throw new Error('Shortcut count unavailable');
          sharedWidgets = widgetsOf(value);
          publish();
          return sharedWidgets;
        } catch (error) { ++widgetsEpoch; throw error; }
      },
      // A scrolling card's height, one of CARD_SIZES, or 0 to fit its column.
      setWidgetSize: async (card, size) => {
        if (!SIZABLE(card) || !(size === 0 || CARD_SIZES.includes(size)))
          throw new Error('Unknown card size');
        ++widgetsEpoch;
        try {
          const value = await request('widgetsSize', [card, size]);
          ++widgetsEpoch;
          if (!value || typeof value !== 'object') throw new Error('Widget size unavailable');
          sharedWidgets = widgetsOf(value);
          publish();
          return sharedWidgets;
        } catch (error) { ++widgetsEpoch; throw error; }
      },
      cardSizes: CARD_SIZES,
      // Where the cards sit: the left and right columns, top to bottom.
      setWidgetPlace: async (left, right) => {
        ++widgetsEpoch;
        try {
          const value = await request('widgetsPlace', [left.map(String), right.map(String)]);
          ++widgetsEpoch;
          if (!value || typeof value !== 'object') throw new Error('Widget placement unavailable');
          sharedWidgets = widgetsOf(value);
          publish();
          return sharedWidgets;
        } catch (error) { ++widgetsEpoch; throw error; }
      },
      chooseWallpaper,
      setWallpaper: async source => {
        await refreshTheme();
        if (source === 'web-store') {
          if (!installedTheme.id) throw new Error('No Web Store theme installed');
          return save({ storeThemeWallpaper: { id: installedTheme.id, enabled: true } }).wallpaper;
        }
        if (!['kickturn', 'sunrise', 'time-of-day', 'custom', 'color'].includes(source)) throw new Error('Unknown wallpaper');
        if (source === 'sunrise' || source === 'time-of-day')
          return saveWallpaper({ source }, { ...disableStoreTheme(), dynamicWallpaperEnabled: source === 'time-of-day' });
        return saveWallpaper({ source }, disableStoreTheme());
      },
      removeWallpaper: async () => {
        if (!navigator.locks) throw new Error('Wallpaper storage unavailable');
        return navigator.locks.request(imageStore, async () => {
          const previous = read().wallpaper?.imageKey;
          const result = saveWallpaper({ image: null, imageKey: null, source: preferences().dynamicWallpaperEnabled ? 'time-of-day' : 'sunrise' });
          ++imageGeneration;
          setImage(null, null);
          if (previous) await imageTransaction('readwrite', store => store.delete(previous)).catch(() => {});
          return result;
        });
      },
      setKickturnOption: async (key, value) => {
        if (!['hour24', 'shortcuts', 'strokes'].includes(key) || typeof value !== 'boolean')
          throw new Error('Unknown Kickturn option');
        return saveWallpaper({ source: 'kickturn', [key]: value });
      },
      setKickturnMode: async kickturnMode => {
        if (!['auto', 'light', 'dark'].includes(kickturnMode)) throw new Error('Unknown Kickturn mode');
        return saveWallpaper({ source: 'kickturn', kickturnMode });
      },
      setWallpaperStyle: async style => {
        if (!['auto', 'light', 'dark', 'spotlight'].includes(style)) throw new Error('Unknown wash style');
        return saveWallpaper({ style });
      },
      setWallpaperWash: async wash => {
        if (!Number.isInteger(wash) || wash < 0 || wash > 100) throw new Error('Invalid wash');
        return saveWallpaper({ wash });
      },
      setWallpaperColor: async preset => {
        if (!paint.normalizePreset(preset)) throw new Error('Unknown color');
        return saveWallpaper({ color: { ...preferences().wallpaper.color, preset } });
      },
      setWallpaperFill: async fill => {
        if (!paint.normalizeFill(fill)) throw new Error('Unknown fill');
        const color = preferences().wallpaper.color;
        return saveWallpaper({ color: { ...color, paint: { ...color.paint, fill } } });
      },
      setWallpaperFollowSpace: async () => { throw new Error('Spaces are not available in this prototype.'); },
      setDynamicWallpaper: async (enabled) => save({ dynamicWallpaperEnabled: enabled === true }).dynamicWallpaperEnabled,
      openSettings: section => request('openSettings', [section]),
      openSpaces: () => request('openIsland', ['/space ']),
      dismissMigrationChecklist: () => request('checklistDismiss'),
      dismissPatronCallout: () => request('patronCalloutDismiss'),
      setBlancmailPromoMinimized: minimized => isPrivatePage ? Promise.resolve(false)
        : request('blancmailPromoMinimize', [minimized === true]),
      dismissWhatsNew: () => request('whatsNewDismiss'),
      // First run (F36). The walkthrough's guard wants all of these real.
      onboardingReady: true,
      onboardingSet: partial => request('onboardingSet', [partial ?? {}]),
      // Shipping's status push after first run says privacy is settled, which
      // lets the Blancmail card in on this page without a reload.
      completePrivacy: async choices => {
        const result = await request('completePrivacy', [choices ?? {}]);
        if (result?.completed === true) {
          for (const fn of listeners) {
            try { fn({ privacy: { required: false } }); } catch (error) { console.warn('Start Page listener failed', error); }
          }
        }
        return result;
      },
      defaultBrowser: () => request('defaultBrowser'),
      setDefaultBrowser: () => request('setDefaultBrowser', [], 60000),
      // The preview channel sends no telemetry (F21).
      layoutUsed: name => request('layoutUsed', [String(name)]),
      onStatus: callback => { listeners.add(callback); return () => listeners.delete(callback); },
      onVisibility: callback => {
        const update = () => callback(!document.hidden);
        document.addEventListener('visibilitychange', update);
        return () => document.removeEventListener('visibilitychange', update);
      },
      onRemoteTabs: listener => {
        let reading = false;
        const timer = setInterval(async () => {
          if (reading || isPrivatePage || document.hidden) return;
          reading = true;
          try { listener(await request('remoteDevices')); } catch {} finally { reading = false; }
        }, 5000);
        window.addEventListener('pagehide', () => clearInterval(timer), {once: true});
      },
      onSentItems: listener => { sentListeners.add(listener); return () => sentListeners.delete(listener); },
      openSent: id => isPrivatePage ? Promise.resolve(false) : request('openSent', [String(id)]),
      dismissSent: id => isPrivatePage ? Promise.resolve(false) : request('dismissSent', [String(id)]),
      onUtilitySheetVisibility: fn => { utilityListeners.add(fn); return () => utilityListeners.delete(fn); },
      openIsland: text => request('openIsland', [text]),
      openMahjong: background => request('openMahjong', [background === true]),
      openPaint: background => request('openPaint', [background === true]),
    },
  };
  // The native handler reports bookmark-model changes (Island heart, /save,
  // Chromium's manager, a favicon arriving) and TopSites changes (history
  // visits, /clear). Bursts coalesce per kind into one re-fetch, which
  // re-renders through the copied page's own globals once it is ready.
  const refreshers = {
    // Sync pushes must reach background Start Pages too. Their visible-page
    // poll is only a fallback; no hidden page needs to poll to stay current.
    remoteTabs: async () => {
      if (!isPrivatePage && typeof renderRemote === 'function') renderRemote(await request('remoteDevices'));
    },
    sentItems: async () => {
      const items = isPrivatePage ? [] : await request('sentItems');
      for (const listener of sentListeners) listener(items);
    },
    // The Patron pill's status, as shipping broadcasts it after a close.
    patronCallout: async () => {
      if (isPrivatePage) return;
      const patron = await request('patronCallout');
      patronStatus = { patronActive: patron?.active === true, patronCalloutSnoozedUntil: Number(patron?.snoozedUntil) || 0 };
      publish();
    },
    // The Blancmail card, minimized or opened on another Start Page.
    blancmailPromo: async () => {
      if (isPrivatePage) return;
      blancmailPromoStatus = blancmailPromoState(await request('blancmailPromo'));
      publish();
    },
    // The moving-in checklist (N11): a status push, as shipping's.
    checklist: async () => {
      if (isPrivatePage) return;
      const migrationChecklist = await request('checklist');
      for (const fn of listeners) fn({ migrationChecklist });
    },
    startData: async () => { applyStartData(await window.bowserPages.start.data()); },
    pins: async () => { await Promise.all([...pinListeners].map(fn => fn())); },
    clock: async () => { if (await refreshClock()) publish(); },
    layout: async () => { if (await refreshLayout()) publish(); },
    widgets: async () => { if (await refreshWidgets()) publish(); },
    bookmarks: async () => {
      const items = await window.bowserPages.bookmarks.list();
      if (typeof renderLedgerFavorites !== 'function') return;
      state.favorites = items;
      renderLedgerFavorites(items);
    },
    topSites: async () => {
      // Replace the first page and let the existing Billboard pager fill
      // past locally hidden sites when the refreshed layout needs more.
      const epoch = topSitesEpoch;
      let items;
      try {
        items = isPrivatePage ? [] : await request('topSites');
        if (!Array.isArray(items) || epoch !== topSitesEpoch) throw new Error('Top Sites unavailable or changed');
      } catch (error) { if (!isPrivatePage && epoch === topSitesEpoch) suppressRankedSites(); throw error; }
      if (!isPrivatePage) topSitesStatus(false);
      state.topSites = items;
      topSitesReady = true;
      topSitesOffset = items.length;
      topSitesExhausted = isPrivatePage || items.length < TOP_SITES_PAGE_SIZE;
    },
  };
  // One ordered queue prevents an older response from overwriting a newer
  // notification. An event during its own refresh marks that kind dirty and
  // causes a fresh read after the outstanding one completes.
  const pendingRefresh = new Set();
  let startDataReady = false, refreshTimer = null, refreshRunning = false;
  async function drainRefresh() {
    refreshTimer = null;
    if (!startDataReady || refreshRunning) return;
    refreshRunning = true;
    try {
      while (pendingRefresh.size) {
        const kind = pendingRefresh.values().next().value;
        pendingRefresh.delete(kind);
        try {
          if (typeof state !== 'object' || typeof invalidate !== 'function' || typeof applyLayout !== 'function') continue;
          await refreshers[kind]();
          invalidate();
          applyLayout(state.layout);
        } catch (error) { console.warn(error.message); }
      }
    } finally { refreshRunning = false; }
  }
  // Optional group reads never occupy the other Start Page refresh queue.
  // One in-flight request at a time; hidden/private pages send none.
  let groupReadInFlight = false;
  async function queueGroups() {
    if (isPrivatePage || document.hidden || !startDataReady || groupReadInFlight) return;
    groupReadInFlight = true;
    const epoch = groupEpoch;
    try {
      const groups = validateGroupSnapshot(await request('groupsRead', [], 1500));
      if (epoch === groupEpoch && !document.hidden) window.blancApplyStartGroups?.(groups, false);
    } catch (error) {
      if (epoch === groupEpoch && !document.hidden) window.blancApplyStartGroups?.([], true);
      console.warn('Start Page groups unavailable', error);
    } finally { groupReadInFlight = false; }
  }
  window.blancRetryStartGroups = queueGroups;
  document.addEventListener('visibilitychange', queueGroups);
  document.addEventListener('blancStartDataReady', queueGroups);
  setInterval(queueGroups, 1000);
  function scheduleRefresh() {
    if (startDataReady && !refreshRunning && refreshTimer === null && pendingRefresh.size)
      refreshTimer = setTimeout(drainRefresh, 80);
  }
  document.addEventListener('blancStartDataReady', () => {
    startDataReady = true;
    queueGroups();
    scheduleRefresh();
  }, { once: true });
  window.blancNewTabEvent = (kind) => {
    if (kind === 'pinIconsInvalidated') {
      ++pinIconsEpoch;
      if (!isPrivatePage) suppressPinIcons();
      kind = 'pins';
    } else if (kind === 'pins') {
      ++pinIconsEpoch;
    }
    if (kind === 'topSitesInvalidated') {
      ++topSitesEpoch;
      if (!isPrivatePage) suppressRankedSites();
      kind = 'topSites';
    } else if (kind === 'topSites') {
      ++topSitesEpoch;
    }
    if (!refreshers[kind]) return;
    pendingRefresh.add(kind);
    scheduleRefresh();
  };
  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('retryRankedSites')?.addEventListener('click', () => window.blancNewTabEvent('topSites'));
    document.getElementById('retryPinnedSites')?.addEventListener('click', () => window.blancNewTabEvent('pins'));
    // The Favorites heading opens the utility sheet, as shipping's
    // blanc://bookmarks/ link does; the page itself never navigates there.
    for (const link of document.querySelectorAll('a[href="blanc://bookmarks/"], a[href="blanc://tab-import/"]')) {
      link.addEventListener('click', (event) => {
        event.preventDefault();
        request('openSheet', [link.getAttribute('href').includes('tab-import') ? 'tab-import' : 'bookmarks']).catch((error) => console.warn(error.message));
      });
    }
    document.querySelector('#patronCallout a')?.addEventListener('click', (event) => {
      event.preventDefault();
      request('openSheet', ['patron']).catch((error) => console.warn(error.message));
    });
  });

  // The Island's band continues this page's wallpaper (owner, 2026-11-13).
  // Native answers with the band above this page and the vertical-tab rail
  // beside it (both 0 where the band does not continue it: Match site colors
  // off, auto-hide, a split, full screen); the page lays its wallpaper out
  // from the window's corner (newtab-prototype.css), and the Island host
  // paints the band's slice of the same layers from what this sends. Your
  // photo goes by its storage key; the host reads it from the same storage.
  // A private page sends only built-in artwork: it never shows your photo.
  {
    const root = document.documentElement;
    let band = -1, rail = -1, sent = '', timer = 0, busy = false, again = false, forceNext = false;
    const zoom = () => parseFloat(getComputedStyle(root).getPropertyValue('--blanc-page-zoom')) || 1;
    const painter = (style, opacity, fade) => {
      let image = style.backgroundImage;
      if (imageUrl && imageKey) image = image.split(imageUrl).join(`blanc-wallpaper:${imageKey}`);
      return { color: style.backgroundColor, image, size: style.backgroundSize,
        position: style.backgroundPosition, repeat: style.backgroundRepeat, opacity, fade };
    };
    // The body's background (Sunrise's own image, a Color fill), then the
    // wallpaper layers over it, in the order they paint.
    const spec = () => {
      const layers = [painter(getComputedStyle(document.body), 1, false)];
      for (const layer of document.querySelectorAll('.start-wallpaper-layer')) {
        const style = getComputedStyle(layer);
        if (style.display === 'none') continue;
        layers.push(painter(style, layer.classList.contains('is-visible') ? 1 : 0, layer.classList.contains('is-fading')));
      }
      const out = { zoom: zoom(), width: innerWidth, height: innerHeight, layers: layers.slice(0, 4) };
      // The launch Sunrise's sky covers this page; the band plays it too.
      const sunriseAt = Number(document.body.dataset.launchSunriseAt);
      if (Number.isInteger(sunriseAt) && sunriseAt > 0) out.sunriseAt = sunriseAt;
      return out;
    };
    async function publish(force) {
      if (busy) { again = true; forceNext ||= force; return; }
      busy = true;
      try {
        const next = spec();
        const text = JSON.stringify(next);
        if (!force && text === sent) return;
        const reply = await request('islandBackdrop', [next]);
        sent = text;
        const nextBand = Math.max(0, Number(reply?.band) || 0);
        const nextRail = Math.max(0, Number(reply?.rail) || 0);
        if (nextBand !== band || nextRail !== rail) {
          band = nextBand;
          rail = nextRail;
          root.style.setProperty('--island-band-h', `${band / zoom()}px`);
          root.style.setProperty('--island-rail-w', `${rail / zoom()}px`);
          root.toggleAttribute('data-island-band', band > 0);
        }
      } catch {
        // Native unavailable: the band keeps its sampled color.
      } finally {
        busy = false;
        if (again) { again = false; const force = forceNext; forceNext = false; schedule(force); }
      }
    }
    function schedule(force = false) {
      forceNext ||= force;
      clearTimeout(timer);
      const flush = () => { const now = forceNext; forceNext = false; publish(now); };
      // The band starts its own compositor transition. Send the target
      // before this frame paints instead of debouncing it like a resize.
      if (document.body?.hasAttribute('data-kickturn-swap')) flush();
      else timer = setTimeout(flush, 40);
    }
    // Native calls this when Match site colors changes.
    window.blancIslandBackdropRefresh = () => schedule(true);
    const start = () => {
      const observer = new MutationObserver(() => schedule());
      const watchLayers = () => {
        for (const layer of document.querySelectorAll('.start-wallpaper-layer'))
          observer.observe(layer, { attributes: true, attributeFilter: ['class', 'style', 'data-wallpaper-phase'] });
      };
      observer.observe(document.body, { attributes: true });
      observer.observe(root, { attributes: true, attributeFilter: ['data-store-theme', 'data-theme', 'data-visual-theme', 'data-store-wallpaper'] });
      new MutationObserver(() => { watchLayers(); schedule(); }).observe(document.body, { childList: true });
      watchLayers();
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => schedule());
      // A tab switch, a new window size or Island size, or another page's
      // change re-asks: native knows the band only for this moment.
      window.addEventListener('resize', () => schedule(true));
      document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(true); });
      schedule(true);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }
})();

'use strict';
(() => {
  if (location.origin !== 'chrome://blanc-prototype') return;
  document.addEventListener('DOMContentLoaded', () => {
    const marker = document.querySelector('meta[name="blanc-preview-build"]');
    if (!marker) return;
    let info;
    try { info = JSON.parse(marker.content); } catch { return; }
    const statusUrl = 'https://github.com/bnfy/blanc/pull/1304';
    const supportUrl = 'mailto:support@blanc.day?subject=Blanc%20Chromium%20Preview';
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(info.version) ||
        !['not-released', 'withdrawn'].includes(info.status) ||
        info.statusUrl !== statusUrl || info.supportUrl !== supportUrl ||
        !/^(?:[a-f0-9]{40}|development)$/.test(info.revision)) return;
    const dialog = document.getElementById('previewNotice');
    if (dialog) {
      for (const el of dialog.querySelectorAll('[data-preview-field]')) {
        const key = el.dataset.previewField;
        el.textContent = key === 'revision' ? info.revision.slice(0, 12) : String(info[key] ?? '');
      }
      const status = document.getElementById('previewNoticeStatus');
      status.textContent = info.status === 'withdrawn'
        ? 'Withdrawn — quit this preview and use shipping Blanc'
        : 'Not released — evaluation only';
      dialog.dataset.status = info.status;
      document.getElementById('previewLiveStatus').href = statusUrl;
      document.getElementById('previewSupport').href = supportUrl;
      document.getElementById('previewNoticeClose').addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => dialog.removeAttribute('aria-modal'));
      // Settings → About opens the Start Page with this exact query.
      if (location.search === '?preview=1') { dialog.setAttribute('aria-modal', 'true'); dialog.showModal(); }
    }
    const island = document.getElementById('previewStatusLink');
    if (island) {
      island.textContent = `Preview ${info.version} · Security & updates ↗`;
      island.hidden = false;
      island.addEventListener('click', async () => {
        await window.browserAPI.createTab(statusUrl);
        await window.browserAPI.closeOverlay();
      });
    }
  });
})();

// Small text over your image (owner, 2026-11-13): no backing and no wash.
// Blanc looks at the part of your image right behind each piece of small
// text (the date, the blocked line, tile names, group chips), mixes in the
// page's own wash there, and gives that text whichever ink, light or dark,
// stands out more against it, as the iPhone Lock Screen does. Only while your
// image or a theme's image is the wallpaper (body[data-wallpaper-style]).
(() => {
  'use strict';
  const TARGETS = '.start-brand-date, #bbBlocked, .bb-fav .label, .bb-groups .group-chip';
  const INK = {dark: [18, 16, 11], light: [247, 240, 229]};
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const images = new Map();
  function image(url) {
    if (!images.has(url)) images.set(url, new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve(img); img.onerror = () => resolve(null);
      img.src = url;
    }));
    return images.get(url);
  }
  // Where `cover` puts the image in the window, with the layer's own position.
  function placement(img, layer) {
    const W = innerWidth, H = innerHeight;
    const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    const position = getComputedStyle(layer).backgroundPosition.split(',').pop().trim().split(/\s+/);
    const axis = (v, spare, horizontal) => {
      if (v === undefined || v === 'center') return spare / 2;
      if (v === (horizontal ? 'left' : 'top')) return 0;
      if (v === (horizontal ? 'right' : 'bottom')) return spare;
      if (v.endsWith('%')) return spare * parseFloat(v) / 100;
      return parseFloat(v) || 0;
    };
    return {x: axis(position[0], W - w, true), y: axis(position[1] ?? position[0], H - h, false), scale};
  }
  // The page's wash at a point: each gradient of --start-wallpaper-overlay,
  // its stops scaled by the Fade slider, combined as layers over each other.
  function wash(layer, px, py) {
    const css = getComputedStyle(layer).getPropertyValue('--start-wallpaper-overlay');
    const body = getComputedStyle(document.body);
    const fade = Number.parseFloat(body.getPropertyValue('--start-wallpaper-wash'));
    const k = Number.isFinite(fade) ? fade : 1;
    let color = null, through = 1;
    for (const part of css.split(/(?=(?:radial|linear)-gradient\()/)) {
      const stops = [...part.matchAll(/rgba\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*(?:calc\(\s*([\d.]+)\s*\*[^)]*\)|([\d.]+))\s*\)\s*(-?[\d.]+)?(px|%)?/g)]
        .map(m => ({rgb: [+m[1], +m[2], +m[3]], a: (m[4] !== undefined ? +m[4] * k : +m[5]), at: m[6] === undefined ? null : +m[6], unit: m[7]}));
      if (!stops.length) continue;
      color ??= stops[0].rgb;
      let t;
      if (part.startsWith('radial')) {
        const m = /ellipse\s+([\d.]+)%\s+([\d.]+)%\s+at\s+([\d.]+)%\s+([\d.]+)%/.exec(part);
        const [rx, ry, cx, cy] = m ? m.slice(1).map(Number) : [50, 50, 50, 50];
        t = Math.hypot((px / innerWidth * 100 - cx) / rx, (py / innerHeight * 100 - cy) / ry) * 100;
      } else t = null;
      const pos = s => s.at === null ? null : s.unit === 'px' ? (t === null ? s.at / innerHeight * 100 : s.at) : s.at;
      const along = t ?? py / innerHeight * 100;
      stops.forEach((s, i) => { if (s.at === null) s.at = i === 0 ? 0 : i === stops.length - 1 ? 100 : null; s.p = pos(s); });
      let a = stops.at(-1).a;
      for (let i = 0; i < stops.length - 1; i++) {
        const s0 = stops[i], s1 = stops[i + 1];
        if (s0.p === null || s1.p === null) continue;
        if (along <= s0.p) { a = s0.a; break; }
        if (along <= s1.p) { a = s0.a + (s1.a - s0.a) * (along - s0.p) / Math.max(1e-6, s1.p - s0.p); break; }
      }
      through *= 1 - Math.max(0, Math.min(1, a));
    }
    return {color: color ?? [247, 240, 229], alpha: 1 - through};
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  function backdrop(img, at, layer, rect) {
    const sx = (rect.left - at.x) / at.scale, sy = (rect.top - at.y) / at.scale;
    const sw = Math.max(1, rect.width / at.scale), sh = Math.max(1, rect.height / at.scale);
    ctx.clearRect(0, 0, 16, 16);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 16, 16);
    const data = ctx.getImageData(0, 0, 16, 16).data;
    const mean = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) mean[c] += data[i + c];
    for (let c = 0; c < 3; c++) mean[c] /= data.length / 4;
    const w = wash(layer, rect.left + rect.width / 2, rect.top + rect.height / 2);
    return mean.map((v, c) => v * (1 - w.alpha) + w.color[c] * w.alpha);
  }
  let pending = 0;
  async function update() {
    pending = 0;
    const targets = [...document.querySelectorAll(TARGETS)];
    const layer = document.querySelector('.start-wallpaper-layer.is-visible');
    const url = layer?.dataset.wallpaperImage;
    if (!document.body.dataset.wallpaperStyle || !url) { for (const el of targets) delete el.dataset.ink; return; }
    const img = await image(url);
    if (!img || !img.naturalWidth) { for (const el of targets) delete el.dataset.ink; return; }
    const at = placement(img, layer);
    for (const el of targets) {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      try {
        const back = backdrop(img, at, layer, rect);
        el.dataset.ink = contrast(INK.light, back) > contrast(INK.dark, back) ? 'light' : 'dark';
      } catch { delete el.dataset.ink; }
    }
  }
  const schedule = () => { if (!pending) pending = requestAnimationFrame(() => setTimeout(update, 60)); };
  function start() {
    new MutationObserver(schedule).observe(document.body, {attributes: true, attributeFilter: ['data-wallpaper-style', 'style', 'class', 'data-wallpaper-phase'], subtree: false});
    for (const id of ['bbFavorites', 'bbGroups', 'layoutBillboard'])
      { const el = document.getElementById(id); if (el) new MutationObserver(schedule).observe(el, {childList: true, subtree: true}); }
    const watched = new WeakSet();
    const watchLayers = () => document.querySelectorAll('.start-wallpaper-layer').forEach(l => {
      if (watched.has(l)) return; watched.add(l);
      new MutationObserver(schedule).observe(l, {attributes: true, attributeFilter: ['class', 'data-wallpaper-image']});
    });
    watchLayers();
    new MutationObserver(watchLayers).observe(document.body, {childList: true});
    addEventListener('resize', schedule);
    document.addEventListener('blancStartDataReady', schedule);
    schedule();
  }
  // What the chooser sees behind one element (for checks and debugging).
  async function explain(el) {
    const layer = document.querySelector('.start-wallpaper-layer.is-visible');
    const img = await image(layer?.dataset.wallpaperImage);
    if (!img) return null;
    const rect = el.getBoundingClientRect();
    const at = placement(img, layer);
    const w = wash(layer, rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {at, wash: w, back: backdrop(img, at, layer, rect).map(Math.round), ink: el.dataset.ink ?? null};
  }
  window.blancStartInk = {update, explain};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
