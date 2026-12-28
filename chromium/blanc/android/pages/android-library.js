// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// The Island moves between the top and bottom of both library tabs.
// Apply the cached position before first paint, then ask the browser.
(() => {
  const ISLAND_KEY = 'blanc.android.island';
  const placeIsland = value => { document.documentElement.dataset.island = value === 'top' ? 'top' : 'bottom'; };
  try { placeIsland(localStorage.getItem(ISLAND_KEY)); } catch { placeIsland('bottom'); }
  window.blancAndroidIsland = value => {
    placeIsland(value);
    try { localStorage.setItem(ISLAND_KEY, document.documentElement.dataset.island); } catch { /* the mark still applies */ }
  };
  window.chrome?.send?.('blancAndroidIsland', []);

  // Retain the visit list's input handler while requesting the Android
  // search keyboard and the platform's clear-text control.
  document.addEventListener('DOMContentLoaded', () => {
    const search = document.getElementById('search');
    if (search) {
      search.type = 'search';
      search.enterKeyHint = 'search';
    }
  });
})();
