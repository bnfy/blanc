// The tour and the interactive phone use the same captures and navigation.
// Only the website's guide advances on a timer. A visitor owns the phone
// from their first interaction until they explicitly replay the tour.
function initStories(root) {
  const screen = root.querySelector('.stories-screen');
  const shelf = root.querySelector('.stories-shelf');
  const covers = [...root.querySelectorAll('.cover-hit')];
  const editions = [...root.querySelectorAll('.stories-edition')];
  const layers = [...root.querySelectorAll('[data-layer]')];
  const controls = [...root.querySelectorAll('[data-controls]')];
  const play = root.querySelector('[data-action="play"]');
  const restart = root.querySelector('[data-action="restart"]');
  const status = root.querySelector('[role="status"]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');

  // Each cue ends where the next captured gesture begins.
  const tour = [
    { view: 'shelf', index: 0, ms: 1900 },
    { view: 'shelf', index: 0, ms: 750, cue: 'tap', x: 19, y: 30 },
    { view: 'story', index: 0, ms: 2900 },
    { view: 'story', index: 0, ms: 750, cue: 'tap', x: 92, y: 48 },
    { view: 'story', index: 1, ms: 2800 },
    { view: 'story', index: 1, ms: 850, cue: 'up', x: 50, y: 94 },
    { view: 'email', index: 1, ms: 3600 },
    { view: 'story', index: 1, ms: 1550 },
    { view: 'shelf', index: 1, ms: 900 },
  ];
  let view = 'shelf';
  let index = 0;
  let playback = motion.matches ? 'idle' : 'playing';
  let step = 0;
  let remaining = tour[0].ms;
  let deadline = 0;
  let timer;
  let visible = false;

  function show(nextView, nextIndex, focusTarget) {
    view = nextView;
    index = nextIndex;
    const cover = covers[index];
    screen.style.setProperty('--cover-x', getComputedStyle(cover).getPropertyValue('--cover-x'));
    root.dataset.view = view;
    shelf.setAttribute('aria-hidden', String(view !== 'shelf'));
    for (const layer of layers) {
      layer.inert = layer.dataset.layer !== view;
      layer.setAttribute('aria-hidden', String(layer.inert));
      [...layer.children].forEach((image, i) => {
        image.toggleAttribute('data-current', i === index);
        image.setAttribute('aria-hidden', String(i !== index));
      });
    }
    for (const group of controls) group.inert = group.dataset.controls !== view;
    editions.forEach((button, i) => button.setAttribute('aria-pressed', String(view !== 'shelf' && i === index)));
    root.querySelector('[data-action="previous"]').disabled = index === 0;
    root.querySelector('[data-action="next"]').setAttribute('aria-label', index === covers.length - 1 ? 'Finish Stories' : 'Next Story');
    if (focusTarget) focusTarget.focus({ preventScroll: true });
    if (playback === 'manual') {
      status.textContent = view === 'shelf' ? 'Inbox Stories' : root.querySelector(`[data-layer="${view}"] [data-current]`).alt;
    }
  }

  function refreshPlayback() {
    root.dataset.playback = playback;
    const labels = { idle: 'Play tour', playing: 'Pause', paused: 'Resume', manual: 'Replay tour', ended: 'Replay tour' };
    play.querySelector('[data-play-label]').textContent = labels[playback];
    restart.hidden = playback !== 'playing' && playback !== 'paused';
  }

  function holdClock() {
    if (timer !== undefined) {
      remaining = Math.max(0, deadline - performance.now());
      clearTimeout(timer);
      timer = undefined;
    }
    delete root.dataset.cue;
  }

  function schedule() {
    holdClock();
    if (playback !== 'playing' || !visible || document.hidden || !root.hasAttribute('data-ready')) return;
    const frame = tour[step];
    if (frame.cue && !motion.matches) {
      screen.style.setProperty('--cue-x', frame.x + '%');
      screen.style.setProperty('--cue-y', frame.y + '%');
      root.dataset.cue = frame.cue;
    }
    deadline = performance.now() + remaining;
    timer = setTimeout(() => {
      timer = undefined;
      delete root.dataset.cue;
      if (step === tour.length - 1) {
        playback = 'ended';
        refreshPlayback();
        return;
      }
      step++;
      const next = tour[step];
      remaining = next.ms;
      show(next.view, next.index);
      schedule();
    }, remaining);
  }

  function takeOver() {
    holdClock();
    playback = 'manual';
    refreshPlayback();
  }

  function replay() {
    holdClock();
    step = 0;
    remaining = tour[0].ms;
    playback = 'playing';
    show('shelf', 0);
    refreshPlayback();
    schedule();
  }

  function navigate(action, selected) {
    const insidePhone = screen.contains(document.activeElement) || document.activeElement === root.querySelector('.stories-return');
    takeOver();
    if (selected !== undefined) {
      show('story', selected, insidePhone && root.querySelector('.read-hit'));
    } else if (action === 'read' && view === 'story') {
      show('email', index, insidePhone && root.querySelector('.sheet-hit'));
    } else if (action === 'back' && view === 'email') {
      show('story', index, insidePhone && root.querySelector('.read-hit'));
    } else if (view === 'story') {
      if (action === 'close' || (action === 'next' && index === covers.length - 1)) {
        show('shelf', index, insidePhone && covers[index]);
      } else if (action === 'next' || action === 'previous') {
        const next = Math.max(0, index + (action === 'next' ? 1 : -1));
        show('story', next, insidePhone && next === 0 && root.querySelector('.next-hit'));
      }
    }
  }

  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button === restart) { replay(); return; }
    if (button === play) {
      if (playback === 'playing' || playback === 'paused') {
        playback = playback === 'playing' ? 'paused' : 'playing';
        refreshPlayback();
        schedule();
      } else replay();
      return;
    }
    navigate(button.dataset.action, button.hasAttribute('data-select') ? Number(button.dataset.select) : undefined);
  });
  root.addEventListener('focusin', event => {
    if (playback === 'playing' && (screen.contains(event.target) || event.target.closest('.stories-edition'))) takeOver();
  });
  let gesture;
  // A touch may only be the start of a page scroll, which ends in pointercancel,
  // so the visitor takes over on a tap or a finished swipe, not on pointerdown.
  screen.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    gesture = { x: event.clientX, y: event.clientY, id: event.pointerId };
  });
  screen.addEventListener('pointercancel', () => { gesture = undefined; });
  screen.addEventListener('pointerup', event => {
    const start = gesture;
    gesture = undefined;
    if (!start || start.id !== event.pointerId || view === 'shelf') return;
    const dy = event.clientY - start.y;
    if (Math.abs(dy) < 32 || Math.abs(dy) < Math.abs(event.clientX - start.x) * 1.4) return;
    // Suppress only the click synthesized for this drag, never the next tap.
    const swallow = click => { click.preventDefault(); click.stopImmediatePropagation(); };
    root.addEventListener('click', swallow, { once: true, capture: true });
    setTimeout(() => root.removeEventListener('click', swallow, true), 0);
    if (view === 'email' && dy > 0) navigate('back');
    else if (view === 'story') navigate(dy < 0 ? 'read' : 'close');
  });
  root.addEventListener('keydown', event => {
    if (!root.hasAttribute('data-ready') || event.metaKey || event.ctrlKey || event.altKey) return;
    // Keep the page's normal arrow scrolling outside the interactive phone.
    if (!screen.contains(event.target) && !event.target.closest('.stories-edition')) return;
    const actions = view === 'story'
      ? { ArrowLeft: 'previous', ArrowRight: 'next', ArrowUp: 'read', Escape: 'close' }
      : view === 'email' ? { Escape: 'back', ArrowDown: 'back' } : {};
    const action = actions[event.key];
    if (action) { event.preventDefault(); navigate(action); }
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= .32;
    schedule();
  }, { threshold: [0, .32] }).observe(screen);
  document.addEventListener('visibilitychange', schedule);
  motion.addEventListener('change', () => {
    if (motion.matches && playback === 'playing') {
      playback = 'paused';
      refreshPlayback();
      schedule();
    }
  });

  const loaded = img => new Promise((resolve, reject) => {
    if (img.complete && img.currentSrc) return img.naturalWidth ? resolve() : reject(new Error(`${img.currentSrc} did not load`));
    img.addEventListener('load', resolve, { once: true });
    img.addEventListener('error', () => reject(new Error(`${img.src} did not load`)), { once: true });
  });

  const loader = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting) return;
    loader.disconnect();
    const images = [...root.querySelectorAll('img[data-src]')];
    // The shelf is lazy until the chapter is near; then every capture loads now.
    shelf.loading = 'eager';
    for (const img of images) img.src = img.dataset.src;
    try {
      // Wait for each capture to load rather than relying on decode() alone,
      // which Chromium can reject for an image it has not started loading.
      await Promise.all([shelf, ...images].map(loaded));
      await Promise.all([shelf, ...images].map(img => img.decode().catch(() => {})));
      show('shelf', 0);
      root.toggleAttribute('data-ready', true);
      refreshPlayback();
      schedule();
    } catch (error) {
      // Keep the readable shelf and introductory text if a capture is unavailable.
      console.warn('Stories: a capture failed to load, so the tour stays off.', error);
    }
  }, { rootMargin: '480px' });
  loader.observe(root);
}

const chapter = document.getElementById('stories');
if (chapter) initStories(chapter);
