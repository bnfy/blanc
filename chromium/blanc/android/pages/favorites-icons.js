// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// The Hairline icons the Android Favorites page draws (owner, December 10,
// 2026: the forks draw Hairline). Each is the 20-grid outline drawing from
// chromium/blanc/hairline/icons.json, unchanged (android-favorites-icons.test.mjs keeps them equal).
// Hairline Icons: MIT, Copyright (c) 2026 Hairline UI, https://hairlineui.com.
(function () {
  const DRAWINGS = {
  "arrow-left": "<path d=\"M16.24 10 L4.62 10 M9.48 4.28 L5.23 8.52 C4.41 9.34 4.41 10.65 5.23 11.47 L9.48 15.72\"/>",
  "search": "<circle cx=\"8.59\" cy=\"8.59\" r=\"7.01\"/><path d=\"M13.93 13.93 L17.57 17.57\"/>",
  "list-filter": "<path d=\"M3.25 5 L16.75 5 M5.75 10 L14.25 10 M8.25 15 L11.75 15\"/>",
  "more-vertical": "<circle cx=\"9.72\" cy=\"3.67\" r=\"1.76\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"9.72\" cy=\"10.27\" r=\"1.76\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"9.72\" cy=\"16.87\" r=\"1.76\" fill=\"currentColor\" stroke=\"none\"/>",
  "x": "<path d=\"M4.8 4.8 L15.2 15.2 M15.2 4.8 L4.8 15.2\"/>",
  "folder": "<path d=\"M2 10.99 L2 6.69 C2 4.40 2.37 4 4.66 4 L6.01 4 C7.14 4 7.46 4.14 8.26 5 L8.26 5 C9.06 5.85 9.38 6 10.51 6 L13.6 6 C17.37 6 18 6.54 18 9.94 L18 10.99 C18 15.28 17.29 16 13.04 16 L6.96 16 C2.70 16 2 15.28 2 10.99 Z\"/><path d=\"M12.13 9 L14.8 9\"/>",
  "folder-plus": "<path d=\"M2 11.23 L2 6.76 C2 4.40 2.37 4 4.66 4 L6.01 4 C7.14 4 7.46 4.14 8.26 5 L8.26 5 C9.06 5.85 9.38 6 10.51 6 L13.6 6 C17.37 6 18 6.60 18 10.23 L18 11.23 C18 15.32 17.29 16 13.04 16 L6.96 16 C2.70 16 2 15.32 2 11.23 Z\"/><path d=\"M10 9.07 L10 12.92 M8 11 L12 11\"/>",
  "move": "<path d=\"M10 3.26 L10 16.73 M3.26 10 L16.73 10 M7.92 4.8 L9.06 3.65 C9.58 3.13 10.41 3.13 10.93 3.65 L12.08 4.8 M7.92 15.2 L9.06 16.34 C9.58 16.86 10.41 16.86 10.93 16.34 L12.08 15.2 M4.8 7.92 L3.65 9.06 C3.13 9.58 3.13 10.41 3.65 10.93 L4.8 12.08 M15.2 7.92 L16.34 9.06 C16.86 9.58 16.86 10.41 16.34 10.93 L15.2 12.08\"/>",
  "trash": "<path d=\"M2.3 5 L18.7 5 M8 5 L8 4.25 A1.71 1.71 0 0 1 9.87 2 L11.12 2 A1.71 1.71 0 0 1 13 4.25 L13 5\"/><path d=\"M4.29 5 L5.26 13.86 C5.65 17.41 6.34 18 10.30 18 L10.69 18 C14.65 18 15.34 17.41 15.73 13.86 L16.70 5\"/><path d=\"M8.31 8.79 L8.62 14.20 M12.68 8.79 L12.37 14.20\"/>",
  "check": "<path d=\"M3.5 10.52 L6.18 13.20 C7.00 14.02 8.31 14.02 9.13 13.20 L16.5 5.84\"/>",
  "pencil": "<path d=\"M2.42 15.92 L2.92 13.17 A1.14 1.14 0 0 1 3.23 12.57 L11.32 4.48 A2.73 2.73 0 0 1 15.19 4.48 L15.51 4.80 A2.73 2.73 0 0 1 15.51 8.67 L7.42 16.76 A1.14 1.14 0 0 1 6.82 17.07 L4.08 17.57 A1.42 1.42 0 0 1 2.42 15.92 Z\"/><path d=\"M11.85 6.37 L13.62 8.14\"/>",
  "square-pen": "<path d=\"M9.11 2 L5.55 2 A3.42 3.42 0 0 0 2 5.55 L2 14.44 A3.42 3.42 0 0 0 5.55 18 L14.44 18 A3.42 3.42 0 0 0 18 14.44 L18 10.88\"/><path d=\"M7.93 10.73 L8.22 8.52 A0.91 0.91 0 0 1 8.49 7.98 L13.80 2.67 A2.16 2.16 0 0 1 16.98 2.67 L17.32 3.01 A2.16 2.16 0 0 1 17.32 6.19 L12.01 11.50 A0.91 0.91 0 0 1 11.47 11.77 L9.26 12.06 A1.14 1.14 0 0 1 7.93 10.73 Z\"/>",
  "external-link": "<path d=\"M8.92 3 L5.96 3 C3.42 3 3 3.42 3 5.96 L3 11.99 C3 16.28 3.71 17 8.00 17 L14.03 17 C16.58 17 17 16.58 17 14.03 L17 11.07\"/><path d=\"M12.15 3 L14.84 3 C16.03 3 17 3.96 17 5.15 L17 7.84 M16.36 3.63 L10 10\"/>",
  "list-checks": "<path d=\"M2.46 5.74 L3.46 6.71 C3.91 7.14 4.64 7.14 5.1 6.71 L7.4 4.44 M2.46 13.75 L3.46 14.74 C3.91 15.19 4.64 15.19 5.1 14.74 L7.4 12.5 M10.52 6 L17.54 6 M10.52 14 L17.54 14\"/>",
  "chevron-right": "<path d=\"M7.66 5.32 L10.86 8.52 C11.68 9.34 11.68 10.65 10.86 11.47 L7.66 14.68\"/>"
};
  const NS = 'http://www.w3.org/2000/svg';
  const parser = new DOMParser();
  // A fresh <svg> each time, stroked in the text's color at the forks' weight.
  function icon(name) {
    const doc = parser.parseFromString(`<svg xmlns="${NS}" viewBox="0 0 20 20">${DRAWINGS[name]}</svg>`, 'image/svg+xml');
    const svg = document.importNode(doc.documentElement, true);
    svg.setAttribute('class', 'fav-svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    return svg;
  }
  globalThis.BlancFavoritesIcons = Object.freeze({icon, names: Object.freeze(Object.keys(DRAWINGS))});
})();
