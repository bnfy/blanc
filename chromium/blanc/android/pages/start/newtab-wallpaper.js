/* Shared local-clock policy. The adapter loads bundled artwork, or the
   person's own image (F49) at the address main gives this page. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.blancNewtabWallpaper = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const ARTWORK = Object.freeze({
    dawn: 'start-page-sunrise.jpg', day: 'start-page-day.jpg',
    dusk: 'start-page-dusk.jpg', night: 'start-page-night.jpg',
  });
  function phaseForTime(date) {
    const hour = date.getHours();
    if (hour >= 5 && hour < 8) return 'dawn';
    if (hour >= 8 && hour < 17) return 'day';
    if (hour >= 17 && hour < 19) return 'dusk';
    return 'night';
  }
  function createController({ mobile = false, now = () => new Date(), isVisible, loadImage, render,
    reducedMotion = () => false, schedule = setTimeout, cancel = clearTimeout }) {
    let dynamic = false, custom = null, timer = null, generation = 0, applied = null;
    let kickturn = null, carve = false;
    let receivedPreference = false, animateEnable = false;
    const active = () => custom !== null || kickturn !== null || dynamic;
    const sourceKey = () => kickturn ? `kickturn:${carve}:${kickturn}`
      : custom !== null ? `custom:${custom}` : dynamic ? 'time-of-day' : 'sunrise';
    function stop() {
      if (timer !== null) cancel(timer);
      timer = null;
      generation += 1;
    }
    function refresh() {
      stop();
      if (!active() || !isVisible()) return;
      let phase, image;
      if (custom !== null) {
        // The person's own image does not follow the clock.
        phase = 'custom';
        image = custom;
      } else {
        const date = now();
        // A new local Date on each tick handles timezone and wall-clock changes.
        if (!kickturn || kickturn === 'auto')
          timer = schedule(refresh, 60_000 - (date.getSeconds() * 1000 + date.getMilliseconds()));
        if (kickturn) {
          const night = kickturn === 'dark' || (kickturn === 'auto' && phaseForTime(date) === 'night');
          phase = night ? 'kickturn-night' : 'kickturn';
          image = mobile ? 'start-page-' + phase + '.png'
            : 'start-page-kickturn' + (carve ? '-carve' : '') + (night ? '-night' : '') + '.webp';
        } else {
          phase = phaseForTime(date);
          image = ARTWORK[phase];
        }
      }
      if (image === applied) return;
      const token = generation;
      Promise.resolve().then(() => loadImage(image)).then(() => {
        if (token !== generation || !active() || !isVisible()) return;
        render({ phase, image, animate: (applied !== null || animateEnable) && !reducedMotion() });
        applied = image;
        animateEnable = false;
      }).catch(() => {
        if (token !== generation) return;
        applied = null;
        render(null); // Existing static Sunrise always remains underneath.
      });
    }
    function configure(next) {
      const before = sourceKey();
      kickturn = next.kickturn || null;
      carve = next.kickturnArt === 'carve';
      dynamic = next.dynamic === true;
      custom = typeof next.custom === 'string' && next.custom ? next.custom : null;
      const changed = sourceKey() !== before;
      const animate = receivedPreference && changed && isVisible() && !reducedMotion();
      const first = !receivedPreference;
      receivedPreference = true;
      if (!active()) {
        stop();
        animateEnable = false;
        // Repeated status broadcasts must not interrupt a fade to static.
        if (changed || first) render(null, { animate: animate && applied !== null });
        applied = null;
      } else {
        if (changed) animateEnable = animate;
        refresh();
      }
    }
    return {
      setEnabled(value) { configure({ dynamic: value, custom }); },
      /** `wallpaper` is main's { source, image } projection for this page. */
      setSource(wallpaper) {
        const source = wallpaper?.source;
        configure({
          kickturn: source === 'kickturn' ? wallpaper.kickturnMode || 'auto' : null,
          kickturnArt: wallpaper?.kickturnArt,
          dynamic: source === 'time-of-day',
          custom: source === 'custom' ? wallpaper.image : null,
        });
      },
      refresh,
      suspend: stop,
      visibilityChanged() { if (isVisible()) refresh(); else stop(); },
      dispose() { kickturn = null; dynamic = false; custom = null; stop(); render(null); },
    };
  }
  function mount(doc, win) {
    let viewVisible = false;
    const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
    const layers = [0, 1].map(() => {
      const layer = doc.createElement('div');
      layer.className = 'start-wallpaper-layer';
      layer.setAttribute('aria-hidden', 'true');
      doc.body.prepend(layer);
      return layer;
    });
    let active = null, fadeTimer = null, swapFrame = null;
    function settle() {
      if (swapFrame !== null) win.cancelAnimationFrame(swapFrame);
      swapFrame = null;
      if (doc.body.hasAttribute('data-kickturn-swap')) {
        if (active !== null) doc.body.dataset.wallpaperPhase = layers[active].dataset.wallpaperPhase;
        delete doc.body.dataset.kickturnSwap;
      }
      if (fadeTimer !== null) win.clearTimeout(fadeTimer);
      fadeTimer = null;
      layers.forEach((layer, index) => {
        layer.classList.remove('is-fading');
        if (index !== active) layer.classList.remove('is-visible');
      });
    }
    // Always fade night over an opaque day. Keeping the same top layer
    // lets CSS reverse an in-progress swap without flashing the base art.
    function swapKickturn(frame) {
      const toNight = frame.phase === 'kickturn-night';
      const next = 1 - active;
      const day = layers[toNight ? active : next];
      const night = layers[toNight ? next : active];
      const incoming = layers[next];
      if (swapFrame !== null) win.cancelAnimationFrame(swapFrame);
      if (incoming.dataset.wallpaperImage !== frame.image) {
        incoming.style.setProperty('--wallpaper-image', `url("${frame.image}")`);
        incoming.dataset.wallpaperPhase = frame.phase;
        incoming.dataset.wallpaperImage = frame.image;
      }
      day.style.zIndex = '-2';
      night.style.zIndex = '-1';
      day.classList.remove('is-fading');
      day.classList.add('is-visible');
      doc.body.dataset.kickturnSwap = frame.phase;
      night.classList.add('is-fading');
      night.classList.toggle('is-visible', toNight);
      active = next;
      // Keep the old ink until the artwork crosses halfway. Read the
      // actual opacity so a quick reversal follows the shortened fade too.
      const sync = () => {
        const opacity = Number(win.getComputedStyle(night).opacity);
        if ((opacity >= .5) === toNight && doc.body.dataset.wallpaperPhase !== frame.phase)
          doc.body.dataset.wallpaperPhase = frame.phase;
        if (opacity === Number(toNight)) settle();
        else swapFrame = win.requestAnimationFrame(sync);
      };
      swapFrame = win.requestAnimationFrame(sync);
    }
    const controller = createController({
      mobile: ['android', 'ios'].includes(doc.documentElement.dataset.platform),
      isVisible: () => viewVisible && !doc.hidden,
      reducedMotion: () => motion.matches,
      schedule: (fn, delay) => win.setTimeout(fn, delay),
      cancel: (id) => win.clearTimeout(id),
      loadImage: (file) => new Promise((resolve, reject) => {
        const img = new win.Image();
        // Decode before starting the two compositor fades. On the first
        // switch the full page can otherwise trail the much smaller band.
        if (active !== null && file.startsWith('start-page-kickturn')) {
          img.src = file;
          resolve(img.decode());
          return;
        }
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = file;
      }),
      render(frame, { animate = false } = {}) {
        if (fadeTimer !== null) win.clearTimeout(fadeTimer);
        fadeTimer = null;
        if (frame?.animate && active !== null && frame.phase !== layers[active].dataset.wallpaperPhase &&
            [frame.phase, layers[active].dataset.wallpaperPhase].every(phase => phase === 'kickturn' || phase === 'kickturn-night')) {
          swapKickturn(frame);
          return;
        }
        if (swapFrame !== null) settle();
        if (!frame) {
          layers.forEach((layer) => {
            layer.classList.toggle('is-fading', animate);
            layer.classList.remove('is-visible');
          });
          active = null;
          delete doc.body.dataset.wallpaperPhase;
          if (animate) fadeTimer = win.setTimeout(settle, 2000);
          else settle();
          return;
        }
        // Reuse the same layer when reversing an off fade, so CSS continues
        // from its current opacity instead of flashing the static background.
        const previous = layers.findIndex((layer) => layer.dataset.wallpaperPhase === frame.phase
          && layer.dataset.wallpaperImage === frame.image);
        const next = active === null && previous !== -1 ? previous : active === 0 ? 1 : 0;
        const layer = layers[next];
        const reversing = active === null && previous === next;
        if (!reversing) {
          layer.classList.remove('is-fading', 'is-visible');
          layer.style.setProperty('--wallpaper-image', `url("${frame.image}")`);
          layer.dataset.wallpaperPhase = frame.phase;
          layer.dataset.wallpaperImage = frame.image;
        }
        // Flush the starting opacity before transitioning a freshly loaded layer.
        void layer.offsetWidth;
        if (active !== null) layers[active].style.zIndex = '-2';
        layer.style.zIndex = '-1';
        layer.classList.toggle('is-fading', frame.animate);
        layer.classList.add('is-visible');
        active = next;
        doc.body.dataset.wallpaperPhase = frame.phase;
        if (frame.animate) fadeTimer = win.setTimeout(settle, 2000);
        else settle();
      },
    });
    doc.addEventListener('visibilitychange', () => { settle(); controller.visibilityChanged(); });
    win.addEventListener('pageshow', () => controller.refresh());
    win.addEventListener('focus', () => controller.refresh());
    motion.addEventListener('change', settle);
    win.addEventListener('pagehide', () => { settle(); controller.suspend(); });
    return {
      ...controller,
      setVisible(value) {
        const next = value === true;
        const changed = next !== viewVisible;
        viewVisible = next;
        doc.body.dataset.wallpaperVisible = String(viewVisible);
        if (changed || !viewVisible) settle();
        controller.visibilityChanged();
      },
    };
  }
  return { ARTWORK, phaseForTime, createController, mount };
});
