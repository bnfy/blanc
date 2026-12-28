'use strict';

(() => {
  // A black cutout can vanish on a dark tile, tab or preview. Sample only the local PNG
  // already on the tab. Share work between renders without retaining closed
  // tabs, and leave the normal icon untouched on decode failure.
  const cache = new WeakMap();
  function checkFaviconContrast(el, tab) {
    const src = tab.favicon;
    if (typeof src !== 'string' || !src.startsWith('data:image/png;base64,')) return;
    let check = cache.get(tab);
    if (check?.src !== src) {
      const image = el instanceof HTMLImageElement ? el : new Image();
      if (image !== el) image.src = src;
      const dark = image.decode().then(() => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 12;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(image, 0, 0, 12, 12);
        const { data } = ctx.getImageData(0, 0, 12, 12);
        let ink = 0, visible = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 32) continue;
          const high = Math.max(data[i], data[i + 1], data[i + 2]);
          if (high - Math.min(data[i], data[i + 1], data[i + 2]) > 24) return false;
          if (high < 100) ink++;
          visible++;
        }
        return visible < data.length / 4 && ink > visible / 3;
      }).catch(() => false);
      check = { src, dark };
      cache.set(tab, check);
    }
    // Glance reuses its header icon when changing tabs, even mid-decode.
    const background = el.style.backgroundImage;
    check.dark.then(dark => {
      if (dark && el.style.backgroundImage === background) el.classList.add('monochrome');
    });
  }
  window.checkFaviconContrast = checkFaviconContrast;
})();
