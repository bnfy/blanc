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

const SWIPE_REPEAT_MS = 500;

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

module.exports = { SWIPE_REPEAT_MS, readSwipePreferences, swipeNavigationAction };
