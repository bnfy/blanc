'use strict';

// Two-finger swipe Back and Forward (#1638): which way a swipe goes. Pure, no
// Electron; main passes the platform and the macOS settings it read.
//
// swipe-navigation-preload.js reports the direction of a sideways scroll the
// page couldn't take: 'left' when the page was already at its left edge. As
// in Chrome on Windows and Linux, scrolling past the left edge goes Back and
// past the right edge Forward. On a Mac a swipe follows the fingers whatever
// the scroll direction setting (fingers to the right go Back, as in Safari
// and Chrome), so with Natural scrolling off the scroll runs the other way
// and the mapping flips. macOS also lets people turn two-finger page swipes
// off (System Settings → Trackpad → More Gestures → Swipe between pages: Off
// or three fingers), which the global AppleEnableSwipeNavigateWithScrolls
// records; it is absent until changed, and on by default.

// A pause this long between wheel events ends a gesture; the preload uses the
// same value.
const GESTURE_GAP_MS = 250;

// Main can freeze while a page loads, and the wheel events of that time are
// handled only afterwards. This long after a pause seems over, they have been.
const SETTLE_MS = 30;

/** One navigation per gesture. A Mac keeps scrolling after the fingers lift,
 * and those events reach the page a swipe lands on, which would read them as
 * a new swipe and step again. Main sees that a wheel event came (not its
 * deltas or its own time), so after a swipe navigates, the next one counts
 * only once the wheel has paused for GESTURE_GAP_MS. Timers measure the
 * pause, not the time between two events: when main freezes for longer than
 * the pause, the events that waited come in before the gate opens. */
function createSwipeGate(gapMs = GESTURE_GAP_MS) {
  let open = true;
  let timer = null;
  const openAfterPause = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = setTimeout(() => { open = true; }, SETTLE_MS);
    }, gapMs);
  };
  return {
    wheel() {
      if (!open) openAfterPause();
    },
    /** Whether a swipe may navigate now; taking it closes the gate. */
    take() {
      if (!open) return false;
      open = false;
      openAfterPause();
      return true;
    },
  };
}

/** The macOS settings that bear on a swipe, as `getUserDefault(key,
 * 'string')` reads them: '' when never changed. Other platforms read none. */
function readSwipePreferences(systemPreferences, platform) {
  if (platform !== 'darwin') return { platform };
  const read = (key) => systemPreferences.getUserDefault(key, 'string') || '';
  return {
    platform,
    swipeBetweenPages: read('AppleEnableSwipeNavigateWithScrolls'),
    naturalScrolling: read('com.apple.swipescrolldirection'),
  };
}

/** 'back', 'forward' or null (not a swipe this computer navigates with). */
function swipeNavigationAction(direction, { platform, swipeBetweenPages = '', naturalScrolling = '' } = {}) {
  if (direction !== 'left' && direction !== 'right') return null;
  const mac = platform === 'darwin';
  if (mac && swipeBetweenPages === '0') return null;
  const flip = mac && naturalScrolling === '0';
  return (direction === 'left') !== flip ? 'back' : 'forward';
}

module.exports = { GESTURE_GAP_MS, SETTLE_MS, createSwipeGate, readSwipePreferences, swipeNavigationAction };
