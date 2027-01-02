// What's New pages: one highlight at a time, after Chrome's What's New tab.
// The page opens on the release cover with the tile row
// below and nothing selected; Explore, a tile or the → arrow opens a highlight,
// and ← from the first one returns to the intro. Without this script the
// intro and every highlight show in order and the tile row stays hidden.
// Tiles, Next and the arrow keys (in the tile row) move between highlights
// and wrap. The URL hash follows the highlight shown, and a hash on arrival
// selects it. Clips play only when the visitor
// allows motion; under reduced motion they wait on their poster.
import { visitorPlatform } from '../lib/visitor-platform.mjs';

const root = document.querySelector('.wn');
if (root) {
  // A highlight for other platforms only (data-platforms) isn't shown to this
  // visitor, nor its tile. Unknown platforms see everything.
  const platform = visitorPlatform({
    search: location.search,
    userAgentData: navigator.userAgentData,
    platform: navigator.platform,
    userAgent: navigator.userAgent,
  });
  if (platform) {
    for (const el of root.querySelectorAll('.wn-highlight[data-platforms], .wn-tile[data-platforms]')) {
      if (!el.dataset.platforms.split(' ').includes(platform)) el.remove();
    }
  }
  const sections = [...root.querySelectorAll('.wn-highlight')];
  const tiles = [...root.querySelectorAll('.wn-tile')];
  const tileRow = root.querySelector('.wn-tiles');
  const intro = root.querySelector('.wn-intro');
  const INTRO = -1;
  const motionQuery = window.matchMedia('(prefers-reduced-motion: no-preference)');
  let current = -1;

  function hashIndex() {
    try {
      const id = decodeURIComponent(location.hash.slice(1));
      return sections.findIndex((section) => section.id === id);
    } catch {
      return INTRO;
    }
  }
  const wrap = (index) => (index + sections.length) % sections.length;

  function settleVideos() {
    sections.forEach((section, index) => {
      const video = section.querySelector('video');
      if (!video) return;
      const replay = section.querySelector('.wn-replay');
      if (index !== current) {
        video.pause();
        return;
      }
      if (replay) replay.hidden = false;
      if (motionQuery.matches) video.play().catch(() => {});
    });
  }

  // Scroll the tile row sideways to the current tile, never the page; the
  // row's own scroll-behavior makes it glide unless motion is reduced.
  function revealTile(tile) {
    if (!tile || !tileRow) return;
    const row = tileRow.getBoundingClientRect();
    const item = tile.getBoundingClientRect();
    if (item.left < row.left || item.right > row.right) {
      tileRow.scrollLeft += item.left - row.left - tileRow.clientLeft;
    }
  }

  function show(index, { updateHash = true } = {}) {
    current = index === INTRO ? INTRO : wrap(index);
    // Every view stays laid out in one stacked cell, so the tile row never
    // moves; the shown one carries data-current, the rest are inert.
    [intro, ...sections].forEach((view, i) => {
      if (!view) return;
      const shown = i - 1 === current;
      view.toggleAttribute('data-current', shown);
      view.inert = !shown;
    });
    tiles.forEach((tile, i) => tile.setAttribute('aria-current', i === current ? 'true' : 'false'));
    revealTile(tiles[current]);
    if (updateHash) {
      history.replaceState(null, '', current === INTRO ? location.pathname + location.search : `#${sections[current].id}`);
      // After tapping the rail below a long mobile view, start at the new
      // headline. Keep keyboard users at the controls they are navigating.
      if (root.getBoundingClientRect().top < 0 && !root.querySelector(':focus-visible')) window.scrollTo(0, 0);
    }
    settleVideos();
  }

  root.classList.add('is-enhanced');
  show(hashIndex(), { updateHash: false });
  // A hash names a highlight, not a place to scroll: the page opens at its
  // top, header in view, as it does without one.
  // The browser's own jump to the fragment can land after this script runs,
  // so undo it again once the page has loaded.
  if (location.hash) {
    window.scrollTo(0, 0);
    window.addEventListener('load', () => requestAnimationFrame(() => window.scrollTo(0, 0)), { once: true });
  }

  tiles.forEach((tile, index) => {
    tile.addEventListener('click', () => show(index));
    tile.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      // Navigate relative to the focused tile, even before the first selection.
      show(wrap(index + (event.key === 'ArrowRight' ? 1 : -1)));
      tiles[current].focus({ preventScroll: true });
    });
  });
  // The arrows run intro → first … last → first; ‹ on the first returns to
  // the intro, and on the intro goes to the last.
  root.querySelector('.wn-arrow--next')?.addEventListener('click', () => show(current + 1));
  root.querySelector('.wn-arrow--prev')?.addEventListener('click', () => {
    show(current === 0 ? INTRO : current === INTRO ? sections.length - 1 : current - 1);
  });
  for (const next of root.querySelectorAll('.wn-next')) {
    next.addEventListener('click', () => {
      show(next.hasAttribute('data-replay') ? INTRO : current + 1);
      const view = current === INTRO ? intro : sections[current];
      view.querySelector('.wn-next')?.focus({ preventScroll: true });
    });
  }
  for (const replay of root.querySelectorAll('.wn-replay')) {
    replay.addEventListener('click', () => {
      const video = replay.parentElement.querySelector('video');
      video.currentTime = 0;
      video.play().catch(() => {});
    });
  }
  // Keep the original file links usable without script and on modified clicks.
  const viewer = root.querySelector('.wn-viewer');
  if (viewer?.showModal) {
    const frame = viewer.querySelector('.wn-viewer-frame');
    for (const link of root.querySelectorAll('.wn-zoom')) {
      link.setAttribute('aria-haspopup', 'dialog');
      link.addEventListener('click', (event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        const image = link.querySelector('img').cloneNode();
        image.loading = 'eager';
        frame.replaceChildren(image);
        viewer.showModal();
        frame.scrollTo(0, 0);
      });
    }
    viewer.addEventListener('click', () => viewer.close());
  }
  window.addEventListener('hashchange', () => {
    const index = hashIndex();
    if (index < 0) return;
    if (index !== current) show(index, { updateHash: false });
    // The browser also jumps to the fragment; keep the page where it opens.
    window.scrollTo(0, 0);
  });
}
