'use strict';

// Two-finger swipe Back and Forward (#1638). Electron has neither Chrome's
// macOS history swiper nor its overscroll navigation on Windows and Linux,
// and main sees a wheel event without its deltas, so a tab's top-level page
// recognizes the swipe and tells main which way the page couldn't scroll;
// main (swipe-navigation.js) decides whether that is Back or Forward and
// whether this computer swipes between pages at all.
//
// As in Chrome, a gesture belongs to the page when it starts where the page
// can still scroll that way (a carousel, a wide table, a zoomed-in page), and
// for the whole gesture, so scrolling to an edge never also navigates; a
// page that prevents the wheel's default keeps the gesture too. Only trusted
// pixel-precise wheel events without modifiers count (Ctrl is a pinch, Shift
// turns a mouse wheel sideways, a line or page delta is a mouse wheel).
// Session preloads reach only main frames, so a swipe over an iframe stays
// the iframe's. It sends 'left' or 'right' and nothing else.

const { ipcRenderer } = require('electron');

const SWIPE_CHANNEL = 'swipe-navigation:swipe';
// A pause this long between wheel events ends a gesture.
const GESTURE_GAP_MS = 250;
// Travel before the gesture's axis is decided.
const AXIS_PX = 12;
// Sideways travel past the page's edge that navigates, in at least
// MIN_EVENTS events (a trackpad sends many small ones).
const TRIGGER_PX = 150;
const MIN_EVENTS = 4;
const PAGE_PROTOCOLS = /^(https?|blanc|file):$/;

/** Room left to scroll `el` toward `direction`, in CSS pixels. */
function roomToward(el, direction) {
  const room = el.scrollWidth - el.clientWidth;
  if (!(room >= 1)) return 0;
  const left = el.scrollLeft;
  // In a right-to-left box scrollLeft runs from 0 (start, at the right) to -room.
  const rtl = window.getComputedStyle(el).direction === 'rtl';
  const leftRoom = rtl ? room + left : left;
  const rightRoom = rtl ? -left : room - left;
  return direction === 'left' ? leftRoom : rightRoom;
}

const SCROLLS = /^(auto|scroll|overlay)$/;
const CLIPS = /^(hidden|clip)$/;

/** Whether the page could take a sideways scroll toward `direction` from where
 * the gesture started: a scrollable box under the pointer, the page itself,
 * or a pinch-zoomed view the person can pan. */
function pageCanScroll(event, direction) {
  if ((window.visualViewport?.scale ?? 1) > 1.01) return true;
  const root = document.scrollingElement;
  for (const node of event.composedPath()) {
    if (!(node instanceof Element) || node === root || node === document.body) continue;
    if (SCROLLS.test(window.getComputedStyle(node).overflowX) && roomToward(node, direction) > 0.5) return true;
  }
  if (!root) return false;
  for (const el of [document.documentElement, document.body]) {
    if (el && CLIPS.test(window.getComputedStyle(el).overflowX)) return false;
  }
  return roomToward(root, direction) > 0.5;
}

if (process.isMainFrame && PAGE_PROTOCOLS.test(window.location.protocol)) {
  // state: 'pending' until the axis is known, then 'edge' (ours), or 'page',
  // 'vertical', 'other' or 'done', which ignore the rest of the gesture.
  let gesture = null;

  const send = (current) => {
    // Our listener runs before the page's own window listeners, so whether the
    // page prevented this event's default is known only after its dispatch.
    setTimeout(() => {
      if (gesture !== current || current.state !== 'edge') return;
      if (current.last.defaultPrevented) { current.state = 'page'; return; }
      current.state = 'done';
      ipcRenderer.send(SWIPE_CHANNEL, current.direction);
    }, 0);
  };

  window.addEventListener('wheel', (event) => {
    if (!event.isTrusted) return;
    const now = event.timeStamp;
    if (!gesture || !(now - gesture.lastAt <= GESTURE_GAP_MS)) {
      gesture = { state: 'pending', dx: 0, dy: 0, count: 0, last: null, direction: null, lastAt: now };
    }
    gesture.lastAt = now;
    if (gesture.state !== 'pending' && gesture.state !== 'edge') return;
    if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.deltaMode !== 0) {
      gesture.state = 'other';
      return;
    }
    // The previous event's dispatch has finished: did the page keep it?
    if (gesture.last?.defaultPrevented) { gesture.state = 'page'; return; }
    gesture.dx += event.deltaX;
    gesture.dy += event.deltaY;
    gesture.count += 1;
    gesture.last = event;
    const ax = Math.abs(gesture.dx);
    const ay = Math.abs(gesture.dy);
    if (gesture.state === 'pending') {
      if (ax + ay < AXIS_PX) return;
      if (ax < 2 * ay) { gesture.state = 'vertical'; return; }
      gesture.direction = gesture.dx < 0 ? 'left' : 'right';
      gesture.state = pageCanScroll(event, gesture.direction) ? 'page' : 'edge';
      if (gesture.state === 'page') return;
    }
    const travel = gesture.direction === 'left' ? -gesture.dx : gesture.dx;
    if (travel >= TRIGGER_PX && ax >= 2 * ay && gesture.count >= MIN_EVENTS) send(gesture);
  }, { passive: true });
}
