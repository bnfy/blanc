// Copyright 2026 Bananify Creative. MIT; see LICENSE.

// Text wrap: after someone zooms into a page, its text wraps to the width they can see, so reading
// takes no sideways scrolling. The browser runs this in a world of its own in the page (Android:
// text_wrap.cc) and calls blancTextWrap.run(true) once a zoom has settled, or run(false) to put the
// page back. Nothing here is Android's: it needs only the visual viewport and constructed
// stylesheets, so Blanc for iPhone can run the same file.
//
// Only text wider than the screen changes, through one stylesheet and an attribute, so zooming out
// leaves the page as its site made it. It doesn't reach into frames or shadow roots.
(function () {
  'use strict';

  const ATTRIBUTE = 'data-blanc-text-wrap';
  // Clear space at each side of the text, as a share of the screen.
  const MARGIN = 0.02;
  // Text never gets narrower than this many CSS pixels, however far the page is zoomed.
  const MIN_WIDTH = 96;

  // ---- Rules, without a page: chromium/tools/text-wrap.test.mjs ----

  /** Zoomed in enough for wrapping to help: some of the page is off the sides of the screen. */
  function zoomedIn(visible, full) {
    return visible > 0 && full > 0 && visible < full * 0.95;
  }

  /** The left edge the text lines up on: the column's, when the anchor is indented in it. */
  function columnLeft(anchorLeft, lefts, visible) {
    return Math.min(anchorLeft, ...lefts.filter(left => left <= anchorLeft && left >= anchorLeft - visible / 4));
  }

  /**
   * How much less than the screen a block may take: its padding when its width leaves that out, and
   * its indent in the column, so an indented list ends where the paragraphs do.
   */
  function insetFor(left, column, extra, visible) {
    const indent = left - column;
    return Math.round(extra + (indent > 0 && indent < visible / 2 ? indent : 0));
  }

  function widthFor(visible) {
    return Math.max(MIN_WIDTH, Math.floor(visible * (1 - 2 * MARGIN)));
  }

  function cssFor(width, insets) {
    return [...new Set(insets)].map(inset =>
      `[${ATTRIBUTE}="${inset}"]{max-width:${Math.max(MIN_WIDTH, width - inset)}px!important;overflow-wrap:break-word!important}`).join('\n');
  }

  /**
   * Where a block that already fits should start, across the screen: moved only as far as it takes to
   * show all of it. Null leaves the view alone: it's in view, or too wide to be.
   */
  function nudge(left, width, visible) {
    const margin = visible * MARGIN;
    if (width > visible - 2 * margin || (left >= 0 && left + width <= visible)) return null;
    return left < 0 ? margin : visible - margin - width;
  }

  const rules = {zoomedIn, columnLeft, insetFor, widthFor, cssFor, nudge, MIN_WIDTH};
  if (typeof module === 'object' && module.exports) { module.exports = rules; return; }
  if (globalThis.blancTextWrap) return;

  // ---- The page ----

  // Menus, tab rows and controls keep their own layout, and so does text someone is typing.
  const LEFT_ALONE = 'nav,button,select,textarea,input,svg,math,[role=navigation],[role=menu],[role=menubar],'
    + '[role=tablist],[role=toolbar],[role=button],[role=application],[contenteditable]:not([contenteditable=false])';

  let sheet = null, wrapped = 0, column = 0, watcher = null, pending = null, fullWidth = 0;

  const styleOf = element => getComputedStyle(element);
  const isInline = element => /^(inline|ruby|contents)/.test(styleOf(element).display);

  /** The block whose lines a node's text is on. */
  function blockOf(node) {
    let element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    while (element && element !== document.body && styleOf(element).display !== 'inline-block' && isInline(element)) element = element.parentElement;
    return element;
  }

  /** Every block under `root` with text of its own. */
  function textBlocks(root) {
    const blocks = new Set(), known = new Map();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!/\S/.test(node.data)) continue;
      const parent = node.parentElement;
      if (!parent || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TITLE|OPTION)$/.test(parent.tagName)) continue;
      if (!known.has(parent)) known.set(parent, blockOf(node));
      const block = known.get(parent);
      if (block && block !== document.body && block !== document.documentElement) blocks.add(block);
    }
    return blocks;
  }

  function pinned(element) {
    for (let e = element; e && e !== document.body; e = e.parentElement) if (/^(fixed|sticky)$/.test(styleOf(e).position)) return true;
    return false;
  }

  /** The blocks too wide for the screen that may wrap, with where they start and their padding. */
  function wideBlocks(root, width) {
    const wide = [];
    for (const element of textBlocks(root)) {
      const box = element.getBoundingClientRect();
      if (box.width <= width || !box.height) continue;
      const style = styleOf(element);
      if (/^(pre|nowrap)$/.test(style.whiteSpace) || style.writingMode !== 'horizontal-tb') continue;
      if (element.closest(LEFT_ALONE) || pinned(element)) continue;
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const border = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
      wide.push({element, left: box.left + parseFloat(style.paddingLeft),
        extra: style.boxSizing === 'border-box' ? 0 : padding + border});
    }
    return wide;
  }

  /** What's nearest the middle of the screen, to keep it there: a character of text if there's any. */
  function findAnchor() {
    const view = visualViewport;
    const points = [];
    for (const y of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82])
      for (const x of [0.5, 0.25, 0.75]) points.push([view.offsetLeft + view.width * x, view.offsetTop + view.height * y]);
    for (const [x, y] of points) {
      const caret = document.caretRangeFromPoint(x, y);
      const node = caret && caret.startContainer;
      if (!node || node.nodeType !== Node.TEXT_NODE || !node.length || pinned(node.parentElement)) continue;
      const range = document.createRange();
      const at = Math.min(caret.startOffset, node.length - 1);
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      const box = range.getBoundingClientRect();
      // The nearest text can be far from the point: only text that's on screen will do.
      if (!box.height || box.bottom < view.offsetTop || box.top > view.offsetTop + view.height) continue;
      return {block: blockOf(node), text: true, top: () => range.getBoundingClientRect().top};
    }
    const inView = element => {
      const box = element.getBoundingClientRect();
      return box.height > 0 && box.bottom > view.offsetTop && box.top < view.offsetTop + view.height && !pinned(element);
    };
    // No text (a picture), or something covers it (a cookie notice): the element there, or the first one behind.
    const middle = document.elementFromPoint(...points[0]);
    const element = middle && middle !== document.body && middle !== document.documentElement && !pinned(middle)
      ? middle : [...document.querySelectorAll('p,li,td,h1,h2,h3')].find(inView);
    return element ? {block: element, text: false, top: () => element.getBoundingClientRect().top} : null;
  }

  function nearestOnScreen(wide) {
    const view = visualViewport, middle = view.offsetTop + view.height / 2;
    let best = null, distance = Infinity;
    for (const w of wide) {
      const box = w.element.getBoundingClientRect();
      if (box.bottom <= view.offsetTop || box.top >= view.offsetTop + view.height) continue;
      if (box.right <= view.offsetLeft || box.left >= view.offsetLeft + view.width) continue;
      const away = Math.max(box.top - middle, middle - box.bottom, 0);
      if (away < distance) { best = w; distance = away; }
    }
    return best;
  }

  /**
   * Scrolls so the anchor is `offset` below the top of the screen and its block starts `sideways` from
   * the left (null: where it is). scrollIntoView moves the zoomed view as well as the page, before
   * anything is drawn.
   */
  function keep(anchor, offset, sideways) {
    const block = anchor.block, box = block.getBoundingClientRect(), view = visualViewport;
    const page = styleOf(document.documentElement);
    const pad = value => parseFloat(value) || 0;
    const inside = [];
    for (let e = block.parentElement; e && e !== document.scrollingElement; e = e.parentElement) inside.push([e, e.scrollLeft, e.scrollTop]);
    const previous = ['scroll-margin-top', 'scroll-margin-left'].map(name => [name, block.style.getPropertyValue(name), block.style.getPropertyPriority(name)]);
    const left = sideways === null ? box.left - view.offsetLeft : sideways;
    block.style.setProperty('scroll-margin-left', `${left - pad(page.scrollPaddingLeft)}px`, 'important');
    let margin = offset - (anchor.top() - box.top) - pad(page.scrollPaddingTop);
    // Twice: a site's header can change size as the page moves.
    for (let turn = 0; turn < 2; turn++) {
      block.style.setProperty('scroll-margin-top', `${margin}px`, 'important');
      block.scrollIntoView({block: 'start', inline: 'start', behavior: 'instant'});
      const off = anchor.top() - view.offsetTop - offset;
      if (Math.abs(off) < 1) break;
      margin -= off;
    }
    for (const [name, value, priority] of previous) block.style.setProperty(name, value, priority);
    if (!block.getAttribute('style')) block.removeAttribute('style');
    for (const [e, x, y] of inside) if (e.scrollLeft !== x || e.scrollTop !== y) { e.scrollLeft = x; e.scrollTop = y; }
  }

  function clear() {
    if (watcher) watcher.disconnect();
    watcher = null;
    clearTimeout(pending);
    if (sheet) document.adoptedStyleSheets = [...document.adoptedStyleSheets].filter(s => s !== sheet);
    sheet = null;
    wrapped = 0;
    for (const element of document.querySelectorAll(`[${ATTRIBUTE}]`)) element.removeAttribute(ATTRIBUTE);
  }

  function mark(wide) {
    for (const {element, left, extra} of wide) element.setAttribute(ATTRIBUTE, insetFor(left, column, extra, visualViewport.width));
    const insets = [...document.querySelectorAll(`[${ATTRIBUTE}]`)].map(e => Number(e.getAttribute(ATTRIBUTE)));
    if (!sheet) sheet = new CSSStyleSheet();
    sheet.replaceSync(cssFor(wrapped, insets));
    if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }

  /** Text the site adds while the page is wrapped (more comments, the next article) wraps too. */
  function watch() {
    const added = new Set();
    watcher = new MutationObserver(changes => {
      for (const change of changes) for (const node of change.addedNodes) if (node.nodeType === Node.ELEMENT_NODE) added.add(node);
      if (!added.size) return;
      clearTimeout(pending);
      pending = setTimeout(() => {
        const wide = [...added].filter(node => node.isConnected).flatMap(node => wideBlocks(node, wrapped));
        added.clear();
        if (wide.length) mark(wide);
      }, 300);
    });
    watcher.observe(document.body, {childList: true, subtree: true});
  }

  function run(on) {
    const view = globalThis.visualViewport;
    if (!view || !document.body) return;
    fullWidth = document.documentElement.clientWidth;
    const width = widthFor(view.width);
    const wrap = on && zoomedIn(view.width, fullWidth);
    if (wrap ? width === wrapped : !wrapped) return;

    // Measure the page as the site lays it out. Nothing is drawn until this returns.
    const anchor = findAnchor();
    const offset = anchor && anchor.top() - view.offsetTop;
    clear();
    const wide = wrap ? wideBlocks(document.body, width) : [];
    // The text the screen lines up on: the anchor's own, or the wide text nearest it on screen.
    const guide = (anchor && wide.find(w => w.element === anchor.block)) || nearestOnScreen(wide);
    if (wide.length) {
      const lefts = wide.map(w => w.left);
      column = guide ? columnLeft(guide.left, lefts, view.width) : Math.min(...lefts);
      wrapped = width;
      mark(wide);
      watch();
    }
    if (!anchor) return;
    const box = anchor.block.getBoundingClientRect();
    let sideways = null;
    if (guide) {
      // Where the column is now: a site can centre its text again once it's narrower.
      const start = guide.element.getBoundingClientRect().left + parseFloat(styleOf(guide.element).paddingLeft);
      sideways = box.left - (start - (guide.left - column)) + view.width * MARGIN;
      // Not if that would push what the person was looking at off the screen.
      if (guide.element !== anchor.block && (sideways < 0 || sideways + Math.min(box.width, view.width / 2) > view.width)) sideways = null;
    } else if (wrap && anchor.text) {
      sideways = nudge(box.left - view.offsetLeft, box.width, view.width);
    }
    keep(anchor, offset, sideways);
  }

  // Turning the phone changes the width without a zoom.
  let turning = null;
  addEventListener('resize', () => {
    if (!wrapped || document.documentElement.clientWidth === fullWidth) return;
    clearTimeout(turning);
    turning = setTimeout(() => run(true), 250);
  });

  globalThis.blancTextWrap = {run};
})();
