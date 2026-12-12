// Blanc Canvas v1 local-only IndexedDB gallery, autosave, custom stamps store,
// .blanccanvas.json project validation, and strict Private-tab RAM-only guard.
// Pure helpers (`validateProjectPayload`, `createMemoryStore`) run in Node tests.
(() => {
  'use strict';

  const DB_NAME = 'blanc-paint-v1';
  const DB_VERSION = 2;
  const CHANNEL_NAME = 'blanc-paint-v1-live';
  const MAX_ARTWORKS = 48;
  const MAX_STAMPS = 64;
  const MAX_SONGS = 32;
  const PROJECT_VERSION = 1;
  const VALID_MODES = new Set(['smooth', 'pixel']);
  const DATA_URL_PNG_RE = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
  const HEX_RE = /^#[0-9a-f]{6}$/i;

  // A write the open database refused. Callers tell the person it wasn't saved.
  class PaintSaveError extends Error {
    constructor(cause) {
      super('Blanc Canvas could not save', { cause });
      this.name = 'PaintSaveError';
    }
  }

  function makeId() {
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    return `pt-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  }

  function sanitizeStampPixels(pixels, gridSize = 16) {
    if (!Array.isArray(pixels) || pixels.length !== gridSize * gridSize) return null;
    return pixels.map((v) => (typeof v === 'string' && HEX_RE.test(v) ? v.toLowerCase() : null));
  }

  /** Validate and sanitize a .blanccanvas.json project payload before loading. */
  function validateProjectPayload(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-object' };
    }
    if (raw.format !== 'blanc-canvas' || raw.version !== PROJECT_VERSION) {
      return { ok: false, error: 'unsupported-version' };
    }
    const mode = VALID_MODES.has(raw.mode) ? raw.mode : null;
    if (!mode) return { ok: false, error: 'invalid-mode' };
    if (typeof raw.image !== 'string' || !DATA_URL_PNG_RE.test(raw.image) || raw.image.length > 8 * 1024 * 1024) {
      return { ok: false, error: 'invalid-image' };
    }
    const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 80) : '';
    const coloringId = typeof raw.coloringId === 'string' && /^[a-z0-9-]{1,32}$/.test(raw.coloringId)
      ? raw.coloringId
      : null;
    const customStamps = [];
    if (Array.isArray(raw.customStamps)) {
      for (const s of raw.customStamps.slice(0, MAX_STAMPS)) {
        const pixels = sanitizeStampPixels(s?.pixels, 16);
        if (!pixels) continue;
        // No id from the file: saving gives each imported stamp a new one, so
        // a project can never replace a stamp the person already has.
        customStamps.push({
          name: typeof s.name === 'string' ? s.name.trim().slice(0, 40) : 'Stamp',
          gridSize: 16,
          pixels,
        });
      }
    }
    return {
      ok: true,
      project: { format: 'blanc-canvas', version: PROJECT_VERSION, title, mode, coloringId, image: raw.image, customStamps },
    };
  }

  function buildProjectPayload({ title = '', mode = 'smooth', coloringId = null, image, customStamps = [] }) {
    return {
      format: 'blanc-canvas',
      version: PROJECT_VERSION,
      exportedAt: new Date().toISOString(),
      title: String(title || '').trim().slice(0, 80),
      mode: VALID_MODES.has(mode) ? mode : 'smooth',
      coloringId: coloringId || null,
      image,
      customStamps: customStamps.slice(0, MAX_STAMPS).map((s) => ({
        id: s.id,
        name: s.name || 'Stamp',
        gridSize: 16,
        pixels: s.pixels,
      })),
    };
  }

  /** Strict RAM-only store used in Private tabs and Node tests (zero disk writes). */
  function createMemoryStore() {
    const artworks = new Map();
    const stamps = new Map();
    const songs = new Map();
    const drafts = new Map();
    const listeners = new Set();

    function notify(kind) {
      for (const fn of listeners) {
        try { fn(kind); } catch { /* ignore listener errors */ }
      }
    }

    return {
      isPersistent: false,
      async listArtworks() {
        return [...artworks.values()].sort((a, b) => b.updatedAt - a.updatedAt);
      },
      async saveArtwork(item) {
        const id = item.id || makeId();
        const record = {
          id,
          title: String(item.title || '').trim().slice(0, 80),
          mode: VALID_MODES.has(item.mode) ? item.mode : 'smooth',
          coloringId: item.coloringId || null,
          dataUrl: item.dataUrl,
          thumbUrl: item.thumbUrl || item.dataUrl,
          updatedAt: Date.now(),
        };
        artworks.set(id, record);
        if (artworks.size > MAX_ARTWORKS) {
          const oldest = [...artworks.values()].sort((a, b) => a.updatedAt - b.updatedAt)[0];
          if (oldest) artworks.delete(oldest.id);
        }
        notify('artworks');
        return record;
      },
      async deleteArtwork(id) {
        const removed = artworks.delete(id);
        if (removed) notify('artworks');
        return removed;
      },
      async listCustomStamps() {
        return [...stamps.values()].sort((a, b) => b.updatedAt - a.updatedAt);
      },
      async saveCustomStamp(item) {
        const pixels = sanitizeStampPixels(item?.pixels, 16);
        if (!pixels) throw new TypeError('paint-state: invalid 16x16 stamp pixels');
        const id = item.id || makeId();
        const record = {
          id,
          kind: 'custom',
          name: String(item.name || 'Stamp').trim().slice(0, 40) || 'Stamp',
          gridSize: 16,
          pixels,
          updatedAt: Date.now(),
        };
        stamps.set(id, record);
        if (stamps.size > MAX_STAMPS) {
          const oldest = [...stamps.values()].sort((a, b) => a.updatedAt - b.updatedAt)[0];
          if (oldest) stamps.delete(oldest.id);
        }
        notify('stamps');
        return record;
      },
      async deleteCustomStamp(id) {
        const removed = stamps.delete(id);
        if (removed) notify('stamps');
        return removed;
      },
      async listSongs() {
        return [...songs.values()].sort((a, b) => b.updatedAt - a.updatedAt);
      },
      async saveSong(item) {
        const id = item?.id || makeId();
        const record = {
          id,
          title: String(item?.title || 'Untitled Tune').trim().slice(0, 64) || 'Untitled Tune',
          timeSig: item?.timeSig === '3/4' ? '3/4' : '4/4',
          bpm: Math.max(60, Math.min(200, Math.round(Number(item?.bpm) || 124))),
          measures: Math.max(4, Math.min(96, Math.round(Number(item?.measures) || 16))),
          loop: item?.loop !== false,
          notes: Array.isArray(item?.notes) ? item.notes.slice(0, 1024) : [],
          updatedAt: Date.now(),
        };
        songs.set(id, record);
        if (songs.size > MAX_SONGS) {
          const oldest = [...songs.values()].sort((a, b) => a.updatedAt - b.updatedAt)[0];
          if (oldest) songs.delete(oldest.id);
        }
        notify('songs');
        return record;
      },
      async deleteSong(id) {
        const removed = songs.delete(id);
        if (removed) notify('songs');
        return removed;
      },
      async saveDraft(mode, draft) {
        if (!VALID_MODES.has(mode)) return false;
        drafts.set(mode, { ...draft, mode, updatedAt: Date.now() });
        return true;
      },
      async loadDraft(mode) {
        return drafts.get(mode) || null;
      },
      async getSwatRecord() {
        return drafts.get('swat-record') || { bestScore: 0, bestWave: 1 };
      },
      async saveSwatScore(score, wave) {
        const cur = drafts.get('swat-record') || { bestScore: 0, bestWave: 1 };
        const next = {
          mode: 'swat-record',
          bestScore: Math.max(cur.bestScore || 0, Math.max(0, Math.round(Number(score) || 0))),
          bestWave: Math.max(cur.bestWave || 1, Math.max(1, Math.round(Number(wave) || 1))),
          updatedAt: Date.now(),
        };
        drafts.set('swat-record', next);
        notify('swat');
        return next;
      },
      subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    };
  }

  /** Local-only IndexedDB store for normal tabs, falling back to RAM on error. */
  function createPaintState({ isPrivate = false, indexedDBApi, BroadcastChannelClass } = {}) {
    if (isPrivate) return createMemoryStore();
    const idb = indexedDBApi ?? (typeof indexedDB !== 'undefined' ? indexedDB : null);
    if (!idb) return createMemoryStore();

    const fallback = createMemoryStore();
    const listeners = new Set();
    let dbPromise = null;
    let channel = null;

    const BC = BroadcastChannelClass ?? (typeof BroadcastChannel !== 'undefined' ? BroadcastChannel : null);
    if (BC) {
      try {
        channel = new BC(CHANNEL_NAME);
        channel.onmessage = (event) => {
          const kind = event?.data?.kind;
          if (kind) for (const fn of listeners) try { fn(kind); } catch {}
        };
      } catch { channel = null; }
    }

    function broadcast(kind) {
      for (const fn of listeners) try { fn(kind); } catch {}
      try { channel?.postMessage({ kind }); } catch {}
    }

    function openDb() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise((resolve, reject) => {
        try {
          const req = idb.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('artworks')) db.createObjectStore('artworks', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('stamps')) db.createObjectStore('stamps', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('songs')) db.createObjectStore('songs', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'mode' });
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
        } catch (err) {
          reject(err);
        }
      }).catch(() => null);
      return dbPromise;
    }

    // Resolves to null only when the database can't be opened, the one case
    // that falls back to memory for every read and write alike. A write the
    // open database refuses (a full disk, the quota) rejects, so Paint never
    // calls a picture saved that the Gallery would not show.
    async function runTx(storeName, mode, work) {
      const db = await openDb();
      if (!db) return null;
      return new Promise((resolve, reject) => {
        try {
          const tx = db.transaction(storeName, mode);
          const store = tx.objectStore(storeName);
          const result = work(store);
          tx.oncomplete = () => resolve(result?._value !== undefined ? result._value : result);
          tx.onerror = () => reject(tx.error);
          // A commit that fails (a full disk, the quota) fires only abort.
          tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
        } catch (err) {
          reject(err);
        }
      }).catch((err) => { throw new PaintSaveError(err); });
    }

    async function getAll(storeName) {
      const db = await openDb();
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(storeName, 'readonly');
          const req = tx.objectStore(storeName).getAll();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => resolve(null);
          tx.onabort = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }

    // Keep the newest `max` records, as the memory store does.
    async function trim(storeName, max) {
      const rows = await getAll(storeName);
      if (!rows || rows.length <= max) return;
      const extra = rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(max);
      // Trimming is housekeeping: the record itself is already saved.
      await runTx(storeName, 'readwrite', (store) => { for (const row of extra) store.delete(row.id); return true; })
        .catch(() => {});
    }

    return {
      isPersistent: true,
      async listArtworks() {
        const rows = await getAll('artworks');
        if (!rows) return fallback.listArtworks();
        return rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      },
      async saveArtwork(item) {
        const record = {
          id: item.id || makeId(),
          title: String(item.title || '').trim().slice(0, 80),
          mode: VALID_MODES.has(item.mode) ? item.mode : 'smooth',
          coloringId: item.coloringId || null,
          dataUrl: item.dataUrl,
          thumbUrl: item.thumbUrl || item.dataUrl,
          updatedAt: Date.now(),
        };
        const saved = await runTx('artworks', 'readwrite', (store) => { store.put(record); return record; });
        if (saved === null) return fallback.saveArtwork(record);
        await trim('artworks', MAX_ARTWORKS);
        broadcast('artworks');
        return record;
      },
      async deleteArtwork(id) {
        const ok = await runTx('artworks', 'readwrite', (store) => { store.delete(id); return true; });
        if (ok === null) return fallback.deleteArtwork(id);
        broadcast('artworks');
        return true;
      },
      async listCustomStamps() {
        const rows = await getAll('stamps');
        if (!rows) return fallback.listCustomStamps();
        return rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      },
      async saveCustomStamp(item) {
        const pixels = sanitizeStampPixels(item?.pixels, 16);
        if (!pixels) throw new TypeError('paint-state: invalid 16x16 stamp pixels');
        const record = {
          id: item.id || makeId(),
          kind: 'custom',
          name: String(item.name || 'Stamp').trim().slice(0, 40) || 'Stamp',
          gridSize: 16,
          pixels,
          updatedAt: Date.now(),
        };
        const saved = await runTx('stamps', 'readwrite', (store) => { store.put(record); return record; });
        if (saved === null) return fallback.saveCustomStamp(record);
        await trim('stamps', MAX_STAMPS);
        broadcast('stamps');
        return record;
      },
      async deleteCustomStamp(id) {
        const ok = await runTx('stamps', 'readwrite', (store) => { store.delete(id); return true; });
        if (ok === null) return fallback.deleteCustomStamp(id);
        broadcast('stamps');
        return true;
      },
      async listSongs() {
        const rows = await getAll('songs');
        if (!rows) return fallback.listSongs();
        return rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      },
      async saveSong(item) {
        const record = {
          id: item?.id || makeId(),
          title: String(item?.title || 'Untitled Tune').trim().slice(0, 64) || 'Untitled Tune',
          timeSig: item?.timeSig === '3/4' ? '3/4' : '4/4',
          bpm: Math.max(60, Math.min(200, Math.round(Number(item?.bpm) || 124))),
          measures: Math.max(4, Math.min(96, Math.round(Number(item?.measures) || 16))),
          loop: item?.loop !== false,
          notes: Array.isArray(item?.notes) ? item.notes.slice(0, 1024) : [],
          updatedAt: Date.now(),
        };
        const saved = await runTx('songs', 'readwrite', (store) => { store.put(record); return record; });
        if (saved === null) return fallback.saveSong(record);
        await trim('songs', MAX_SONGS);
        broadcast('songs');
        return record;
      },
      async deleteSong(id) {
        const ok = await runTx('songs', 'readwrite', (store) => { store.delete(id); return true; });
        if (ok === null) return fallback.deleteSong(id);
        broadcast('songs');
        return true;
      },
      async saveDraft(mode, draft) {
        if (!VALID_MODES.has(mode)) return false;
        const record = { ...draft, mode, updatedAt: Date.now() };
        const ok = await runTx('drafts', 'readwrite', (store) => { store.put(record); return true; });
        return ok === null ? fallback.saveDraft(mode, draft) : true;
      },
      async loadDraft(mode) {
        const db = await openDb();
        if (!db) return fallback.loadDraft(mode);
        return new Promise((resolve) => {
          try {
            const tx = db.transaction('drafts', 'readonly');
            const req = tx.objectStore('drafts').get(mode);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
            tx.onabort = () => resolve(null);
          } catch {
            resolve(null);
          }
        });
      },
      async getSwatRecord() {
        const rec = await this.loadDraft('swat-record');
        return rec ? { bestScore: rec.bestScore || 0, bestWave: rec.bestWave || 1 } : { bestScore: 0, bestWave: 1 };
      },
      async saveSwatScore(score, wave) {
        const cur = await this.getSwatRecord();
        const next = {
          mode: 'swat-record',
          bestScore: Math.max(cur.bestScore || 0, Math.max(0, Math.round(Number(score) || 0))),
          bestWave: Math.max(cur.bestWave || 1, Math.max(1, Math.round(Number(wave) || 1))),
          updatedAt: Date.now(),
        };
        const ok = await runTx('drafts', 'readwrite', (store) => { store.put(next); return true; });
        if (ok === null) return fallback.saveSwatScore(score, wave);
        broadcast('swat');
        return next;
      },
      subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    };
  }

  const exports = {
    DB_NAME,
    CHANNEL_NAME,
    PROJECT_VERSION,
    PaintSaveError,
    sanitizeStampPixels,
    validateProjectPayload,
    buildProjectPayload,
    createMemoryStore,
    createPaintState,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = exports;
  else window.PaintState = exports;
})();
