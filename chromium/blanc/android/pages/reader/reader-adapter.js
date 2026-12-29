// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// Gives the shared reading page (reader.js) the readerAPI of browser-api/reader.json, answered by
// blanc/android/browser/reader_ui.cc, and keeps the article clear of the Island.
'use strict';
(() => {
  const waiting = new Map();
  let last = 0;

  function call(method, ...args) {
    return new Promise(resolve => {
      const id = ++last;
      waiting.set(id, resolve);
      chrome.send('blancReader', [id, method, args]);
    });
  }

  function placeIsland({edge, inset}) {
    const root = document.documentElement.style;
    root.setProperty('--island-top', `${edge === 'top' ? inset : 0}px`);
    root.setProperty('--island-bottom', `${edge === 'top' ? 0 : inset}px`);
  }

  window.__blancReaderResolve = (id, ok, value) => {
    const resolve = waiting.get(id);
    waiting.delete(id);
    if (resolve) resolve(ok ? value : null);
  };
  window.__blancReaderIsland = placeIsland;

  window.readerAPI = Object.freeze({
    async initialize() {
      const data = await call('initialize');
      if (data) placeIsland(data.island);
      return data;
    },
    exit: () => call('exit'),
    appearance: value => call('appearance', value),
    openLink: (url, disposition) => call('openLink', url, disposition),
  });
})();
