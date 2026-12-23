'use strict';
// Paint the slice of the Start Page above the page viewport. The normal
// Island host and the Mac glass underlay use the same crop, wash, photo
// store and animation clock. Only one paints the reserved strip at a time.
(() => {
  let current = null;
  const bandBackdrop = document.createElement('div');
  bandBackdrop.id = 'bandBackdrop';
  bandBackdrop.hidden = true;
  document.getElementById('headerBackdrop')?.append(bandBackdrop);
  const bandLayers = [0, 1, 2, 3].map(() => bandBackdrop.appendChild(document.createElement('div')));
  // The launch Sunrise's sky (newtab-prototype.css): 2.6s after a 0.15s
  // delay, over the band (not the page-sized, zoomed layers above).
  const bandSunrise = document.createElement('div');
  bandSunrise.id = 'bandSunrise';
  bandSunrise.hidden = true;
  document.getElementById('headerBackdrop')?.append(bandSunrise);
  const SUNRISE_DELAY_MS = 150, SUNRISE_MS = 2600;
  let bandSunriseAt = null;
  function paintBandSunrise(at) {
    if (at === bandSunriseAt) return;
    bandSunriseAt = at;
    const elapsed = Number.isFinite(at) ? Date.now() - at : Infinity;
    if (elapsed >= SUNRISE_DELAY_MS + SUNRISE_MS || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      bandSunrise.hidden = true;
      return;
    }
    // Start the same animation where the page's is now.
    bandSunrise.hidden = true;
    bandSunrise.style.animationDelay = `${(SUNRISE_DELAY_MS - elapsed) / 1000}s`;
    void bandSunrise.offsetWidth;
    bandSunrise.hidden = false;
  }
  const PHOTO = /^blanc-wallpaper:([0-9a-f-]{36})$/;
  const PAGE_IMAGE = /^chrome:\/\/blanc-prototype\/pages\/[\w.-]+$/;
  let photo = { key: null, url: null, loading: null };
  function loadPhoto(key) {
    if (photo.loading === key) return;
    photo.loading = key;
    new Promise((resolve, reject) => {
      const open = indexedDB.open('blanc.prototype.wallpaper.v1', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('images');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const get = db.transaction('images', 'readonly').objectStore('images').get(key);
          get.onsuccess = () => { db.close(); resolve(get.result); };
          get.onerror = () => { db.close(); reject(get.error); };
        } catch (error) { db.close(); reject(error); }
      };
    }).then((blob) => {
      if (photo.loading !== key) return;
      const previous = photo.url;
      // A missing photo is remembered as such, so painting doesn't re-read it.
      photo = { key, url: blob instanceof Blob && blob.type === 'image/jpeg' ? URL.createObjectURL(blob) : null, loading: null };
      if (previous) setTimeout(() => URL.revokeObjectURL(previous), 5000);
      paint(current);
    }, () => { if (photo.loading === key) photo = { key, url: null, loading: null }; });
  }
  // A layer's background-image as this document may draw it, or 'none'.
  function backdropImage(image) {
    if (typeof image !== 'string' || image.length > 4096 || image.includes('\\')) return 'none';
    let key = null;
    for (const [, raw] of image.matchAll(/url\(([^)]*)\)/g)) {
      const href = /^"([^"]*)"$/.exec(raw)?.[1];
      if (href == null) return 'none';
      const match = PHOTO.exec(href);
      if (match) key = match[1];
      else if (!PAGE_IMAGE.test(href)) return 'none';
    }
    if (!key) return image;
    if (photo.key !== key) { loadPhoto(key); return 'none'; }
    return photo.url ? image.replaceAll(`blanc-wallpaper:${key}`, photo.url) : 'none';
  }
  function paint(spec) {
    current = spec;
    const shown = !!spec;
    bandBackdrop.hidden = !shown;
    paintBandSunrise(shown && Number.isFinite(spec.sunriseAt) ? spec.sunriseAt : null);
    if (!shown) return;
    const zoom = Number(spec.zoom) || 1;
    const band = Number(spec.band) || 0;
    const rail = Number(spec.rail) || 0;
    bandBackdrop.style.zoom = String(zoom);
    bandBackdrop.style.width = `${(Number(spec.width) || 0) + rail / zoom}px`;
    bandBackdrop.style.height = `${(Number(spec.height) || 0) + band / zoom}px`;
    bandLayers.forEach((element, index) => {
      const layer = spec.layers[index];
      element.hidden = !layer;
      if (!layer) return;
      element.classList.toggle('fade', layer.fade === true);
      // The two slots follow DOM order, which can put night below day.
      element.classList.toggle('kickturn-fade', layer.fade === true &&
        typeof layer.image === 'string' && layer.image.includes('/start-page-kickturn-night.png') &&
        spec.layers.some(other => typeof other.image === 'string' && other.image.includes('/start-page-kickturn.png')));
      element.style.backgroundColor = typeof layer.color === 'string' ? layer.color : '';
      element.style.backgroundImage = backdropImage(layer.image);
      element.style.backgroundSize = typeof layer.size === 'string' ? layer.size : '';
      element.style.backgroundPosition = typeof layer.position === 'string' ? layer.position : '';
      element.style.backgroundRepeat = typeof layer.repeat === 'string' ? layer.repeat : '';
      element.style.opacity = String(Math.min(1, Math.max(0, Number(layer.opacity) || 0)));
    });
  }
  window.BlancBandBackdrop = Object.freeze({ paint });
})();
