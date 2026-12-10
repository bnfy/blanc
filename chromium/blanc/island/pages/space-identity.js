'use strict';

// Blanc Spaces identity: the preset palette, the 16 symbols, default
// assignment, and how a space's colour is drawn. Pure and DOM-free — the strip
// and overlay documents load it as window.SpaceIdentity; main and Node tests
// require it. A space's tile is filled with exactly the colour chosen, in every
// theme; the symbol and name on it are white or black, whichever reads (spec §2).
// Symbol geometry is Hairline Icons' (MIT; see THIRD-PARTY-NOTICES.md), on Blancmail's
// choices (fork, tools/hairline.mjs).
(function (root) {
  // Drawn exactly as stored, in every theme. tokens/tokens.json mirrors these
  // (space-*).
  const PRESETS = Object.freeze([
    Object.freeze({ id: 'sage', hex: '#426c4c' }),
    Object.freeze({ id: 'sky', hex: '#376694' }),
    Object.freeze({ id: 'iris', hex: '#6757a3' }),
    Object.freeze({ id: 'rose', hex: '#9b4761' }),
    Object.freeze({ id: 'clay', hex: '#974f2a' }),
    Object.freeze({ id: 'sand', hex: '#815c02' }),
    Object.freeze({ id: 'slate', hex: '#576471' }),
    Object.freeze({ id: 'graphite', hex: '#3a3a3a' }),
  ]);

  // Each symbol is a list of SVG elements on a 16×16 grid: [tag, attributes].
  const SYMBOLS = Object.freeze({
    briefcase: [['path', { d: 'M6.37 4.75 L10.12 4.75 C13.83 4.75 14.44 5.37 14.44 9.14 L14.44 9.14 C14.44 12.66 13.83 13.25 10.12 13.25 L6.37 13.25 C2.66 13.25 2.05 12.66 2.05 9.14 L2.05 9.14 C2.05 5.37 2.66 4.75 6.37 4.75 Z' }], ['path', { d: 'M5.75 4.75 L5.75 4.06 A1.64 1.64 0 0 1 7.41 2.25 L9.08 2.25 A1.64 1.64 0 0 1 10.75 4.06 L10.75 4.75' }], ['path', { d: 'M7.20 8.75 L9.29 8.75' }]],
    house: [['path', { d: 'M3.02 5.60 L5.51 3.48 C7.64 1.66 8.35 1.66 10.48 3.48 L12.97 5.60 C14.06 6.54 14.25 6.93 14.25 8.4 L14.25 10.21 C14.25 13.24 13.76 13.75 10.81 13.75 L5.18 13.75 C2.23 13.75 1.75 13.24 1.75 10.21 L1.75 8.4 C1.75 6.93 1.93 6.54 3.02 5.60 Z' }], ['path', { d: 'M6.33 10.75 L9.66 10.75' }]],
    code: [['path', { d: 'M5.50 4.67 L3.35 6.82 C2.70 7.47 2.70 8.52 3.35 9.17 L5.50 11.32 M10.49 4.67 L12.64 6.82 C13.29 7.47 13.29 8.52 12.64 9.17 L10.49 11.32' }]],
    flask: [['path', { d: 'M6.35 1.25 L9.65 1.25 A0.53 0.53 0 0 1 10.25 1.80 L10.25 5.21 A1.57 1.57 0 0 0 10.46 6.03 L13.43 11.29 A2.02 2.02 0 0 1 11.68 14.25 L4.31 14.25 A2.02 2.02 0 0 1 2.56 11.29 L5.53 6.03 A1.57 1.57 0 0 0 5.75 5.21 L5.75 1.80 A0.53 0.53 0 0 1 6.35 1.25 Z' }], ['path', { d: 'M4.62 1.25 L11.37 1.25' }], ['path', { d: 'M2.92 10.75 L13.07 10.75' }]],
    book: [['path', { d: 'M3.25 12.75 L3.25 3.81 A2.27 2.27 0 0 1 5.42 1.75 L11.95 1.75 A0.82 0.82 0 0 1 12.75 2.5 L12.75 11.25 L4.83 11.25 A1.65 1.65 0 0 0 3.25 12.75 Z' }], ['path', { d: 'M12.75 11.25 L12.75 13.5 A0.82 0.82 0 0 1 11.95 14.25 L4.83 14.25 A1.65 1.65 0 0 1 3.25 12.75' }], ['path', { d: 'M6.41 4.75 L9.97 4.75' }]],
    music: [['path', { d: 'M5.25 12.56 L5.25 5.13 C5.25 4.27 5.86 3.53 6.72 3.35 L11.77 2.26 C12.78 2.05 13.75 2.79 13.75 3.80 L13.75 10.73' }], ['circle', { cx: 3.19, cy: 12.56, r: 2.05 }], ['circle', { cx: 11.62, cy: 10.73, r: 2.05 }]],
    camera: [['path', { d: 'M3.50 5.25 L4.80 5.25 A0.8 0.8 0 0 0 5.48 4.79 L5.96 3.82 A1 1 0 0 1 6.81 3.25 L9.18 3.25 A1 1 0 0 1 10.03 3.82 L10.51 4.79 A0.8 0.8 0 0 0 11.19 5.25 L12.49 5.25 C14.00 5.25 14.25 5.5 14.25 7.00 L14.25 9.25 C14.25 12.68 13.68 13.25 10.24 13.25 L5.75 13.25 C2.31 13.25 1.75 12.68 1.75 9.25 L1.75 7.00 C1.75 5.5 2 5.25 3.50 5.25 Z' }], ['circle', { cx: 8, cy: 9.15, r: 2.4 }]],
    plane: [['path', { d: 'M11.62 5.17 L10.22 7.31 A0.54 0.54 0 0 0 10.15 7.74 L11.45 13.10 A0.68 0.68 0 0 1 11.27 13.75 L10.96 14.05 A0.68 0.68 0 0 1 9.94 13.99 L7.44 10.74 A0.36 0.36 0 0 0 6.9 10.71 L5.41 12.19 A0.36 0.36 0 0 0 5.33 12.56 L5.97 14.50 A0.45 0.45 0 0 1 5.86 14.97 L5.65 15.18 A0.45 0.45 0 0 1 4.95 15.11 L3.37 12.75 A0.45 0.45 0 0 0 3.24 12.62 L0.88 11.05 A0.45 0.45 0 0 1 0.81 10.34 L1.03 10.13 A0.45 0.45 0 0 1 1.49 10.02 L3.43 10.66 A0.36 0.36 0 0 0 3.80 10.58 L5.28 9.1 A0.36 0.36 0 0 0 5.25 8.55 L2.00 6.05 A0.68 0.68 0 0 1 1.94 5.03 L2.24 4.72 A0.68 0.68 0 0 1 2.89 4.54 L8.25 5.84 A0.54 0.54 0 0 0 8.68 5.77 L10.82 4.37 A0.58 0.58 0 0 1 11.62 5.17 Z' }]],
    heart: [['path', { d: 'M8 14.17 C7.73 14.17 7.47 14.09 7.25 13.91 C4.11 11.48 1.6 9.28 1.6 6.23 C1.6 4.16 3.18 2.48 5.26 2.48 C6.41 2.48 7.42 3.05 8 3.93 C8.57 3.05 9.58 2.48 10.73 2.48 C12.81 2.48 14.4 4.16 14.4 6.23 C14.4 9.28 11.88 11.48 8.75 13.91 C8.53 14.09 8.26 14.17 8 14.17 Z' }]],
    star: [['path', { d: 'M9.15 3.34 L10.15 5.40 A0.69 0.69 0 0 0 10.68 5.78 L12.95 6.09 A1.28 1.28 0 0 1 13.67 8.30 L12.02 9.88 A0.69 0.69 0 0 0 11.81 10.51 L12.22 12.76 A1.28 1.28 0 0 1 10.34 14.12 L8.32 13.04 A0.69 0.69 0 0 0 7.67 13.04 L5.65 14.12 A1.28 1.28 0 0 1 3.77 12.76 L4.18 10.51 A0.69 0.69 0 0 0 3.98 9.88 L2.32 8.30 A1.28 1.28 0 0 1 3.04 6.09 L5.31 5.78 A0.69 0.69 0 0 0 5.84 5.40 L6.84 3.34 A1.28 1.28 0 0 1 9.15 3.34 Z' }]],
    leaf: [['path', { d: 'M2.83 13.16 C2.38 6.42 7.32 1.71 14.06 1.93 C14.28 8.67 9.57 13.61 2.83 13.16 Z' }], ['path', { d: 'M1.48 14.51 L8.89 7.10' }]],
    coffee: [['path', { d: 'M3.10 5.75 L10.39 5.75 A0.83 0.83 0 0 1 11.25 6.75 L11.25 11.25 A2.93 2.93 0 0 1 8.25 14.25 L5.25 14.25 A2.93 2.93 0 0 1 2.25 11.25 L2.25 6.75 A0.83 0.83 0 0 1 3.10 5.75 Z' }], ['path', { d: 'M11.25 7.25 L12.08 7.25 A2.09 2.09 0 0 1 12.08 11.25 L11.25 11.25' }], ['path', { d: 'M5.25 1.34 L5.25 3.02 M8.25 1.34 L8.25 3.02' }]],
    cap: [['path', { d: 'M8.48 2.22 L13.23 4.55 A1.11 1.11 0 0 1 13.23 6.55 L8.48 8.87 A1.11 1.11 0 0 1 7.51 8.87 L2.7 6.55 A1.11 1.11 0 0 1 2.7 4.55 L7.51 2.22 A1.11 1.11 0 0 1 8.48 2.22 Z' }], ['path', { d: 'M3.75 7.06 L3.75 10.44 C3.75 11.91 5.67 13.11 8 13.11 C10.32 13.11 12.25 11.91 12.25 10.44 L12.25 7.06' }], ['path', { d: 'M14.75 5.77 L14.75 9.78' }]],
    gamepad: [['path', { d: 'M5.15 4.25 L10.75 4.25 C12.91 4.25 14.23 5.97 14.51 8.31 L14.87 11.37 A1.8 1.8 0 0 1 11.91 12.93 L10.15 11.25 L5.75 11.25 L3.99 12.93 A1.8 1.8 0 0 1 1.03 11.37 L1.39 8.31 C1.67 5.97 2.99 4.25 5.15 4.25 Z' }], ['path', { d: 'M4.75 6.51 L4.75 9.06 M3.55 7.75 L5.95 7.75' }], ['circle', { cx: 10.55, cy: 7.13, r: 1, fill: 'currentColor', stroke: 'none' }], ['circle', { cx: 11.75, cy: 8.62, r: 1, fill: 'currentColor', stroke: 'none' }]],
    wallet: [['path', { d: 'M6.27 3.75 L9.72 3.75 C13.60 3.75 14.25 4.42 14.25 8.47 L14.25 9.02 C14.25 13.07 13.60 13.75 9.72 13.75 L6.27 13.75 C2.39 13.75 1.75 13.07 1.75 9.02 L1.75 8.47 C1.75 4.42 2.39 3.75 6.27 3.75 Z' }], ['path', { d: 'M14.25 7.25 L11.54 7.25 A1.49 1.49 0 0 0 11.54 10.25 L14.25 10.25' }]],
    sun: [['circle', { cx: 7.75, cy: 7.75, r: 2.56 }], ['path', { d: 'M12.44 7.75 L14.15 7.75 M11.22 11.22 L12.12 12.12 M7.75 12.44 L7.75 14.15 M4.28 11.22 L3.37 12.12 M3.05 7.75 L1.35 7.75 M4.28 4.28 L3.37 3.37 M7.75 3.05 L7.75 1.35 M11.22 4.28 L12.12 3.37' }]],
  });
  const SYMBOL_IDS = Object.freeze(Object.keys(SYMBOLS));
  // The Spaces glyph itself, not a space's symbol: Hairline's orbit, the
  // glyph Blancmail draws for Spaces. The Island's quiet mark draws it from here.
  const SPACES_GLYPH = Object.freeze([
    ['path', { d: 'M6.94 14.17 A6.26 6.26 0 0 0 13.42 4.84 M9.05 1.82 A6.26 6.26 0 0 0 2.57 11.15' }],
    ['circle', { cx: 8, cy: 8, r: 1.97 }],
    ['circle', { cx: 12.41, cy: 3.58, r: 1.34 }],
    ['circle', { cx: 3.58, cy: 12.41, r: 1.34 }],
  ]);

  // Every surface a space's tile can sit on, per theme (spec §2). A tile whose
  // colour is too close to one of them to stand out gets a hairline edge there.
  // A new fill under a space tile must be added here.
  const SURFACES = Object.freeze({
    light: Object.freeze(['#ffffff', '#f7f7f7', '#f5f5f5']),
    dark: Object.freeze(['#1f1f1f', '#171717', '#282828']),
    private: Object.freeze(['#191919', '#131313', '#222222']),
  });
  const MIN_CONTRAST = 4.5;  // the symbol and name on the colour
  const EDGE_CONTRAST = 3;   // the colour against the surface behind it
  const WHITE = '#ffffff', BLACK = '#000000';
  const WASH = Object.freeze({ light: 0.15, dark: 0.2, private: 0.2 });

  /** `#rrggbb` in lower case, from `#RRGGBB`, `rrggbb` or padded input; else null. */
  function normalizeHex(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim().toLowerCase();
    const hex = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
    return /^#[0-9a-f]{6}$/.test(hex) ? hex : null;
  }
  const isSymbol = (value) => typeof value === 'string' && Object.prototype.hasOwnProperty.call(SYMBOLS, value);

  // ---- WCAG contrast ----
  const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const luminance = (hex) => { const [r, g, b] = channels(hex).map(toLinear); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

  /** How a stored colour is drawn on a theme: `fill` is the colour itself,
   * never adjusted; `on` is the symbol and name on it, white or black,
   * whichever contrasts more (always at least 4.5:1, about 4.58:1 at worst);
   * `edge` is true where the fill is under 3:1 against a surface it sits on. */
  function paint(hex, theme = 'light') {
    const fill = normalizeHex(hex);
    if (!fill || !SURFACES[theme]) return null;
    const on = contrast(fill, WHITE) >= contrast(fill, BLACK) ? WHITE : BLACK;
    const edge = SURFACES[theme].some((surface) => contrast(fill, surface) < EDGE_CONTRAST);
    return { fill, on, edge };
  }
  /** The colour as a faint tint (the dev-only tint switch's band), or null. */
  function wash(hex, theme = 'light') {
    const color = normalizeHex(hex);
    if (!color || !WASH[theme]) return null;
    const [r, g, b] = channels(color).map((v) => Math.round(v * 255));
    return `rgba(${r}, ${g}, ${b}, ${WASH[theme]})`;
  }

  /** The first preset colour and first symbol not used by `existing` records,
   * in list order, cycling once every one is used. */
  function defaultsFor(existing = []) {
    const usedColors = new Set(existing.map((w) => normalizeHex(w?.color)).filter(Boolean));
    const usedSymbols = new Set(existing.map((w) => w?.symbol).filter(isSymbol));
    const color = (PRESETS.find((p) => !usedColors.has(p.hex)) ?? PRESETS[existing.length % PRESETS.length]).hex;
    const symbol = SYMBOL_IDS.find((id) => !usedSymbols.has(id)) ?? SYMBOL_IDS[existing.length % SYMBOL_IDS.length];
    return { color, symbol };
  }

  /** The preset whose stored hex equals `hex`, or null for a custom colour. */
  const presetFor = (hex) => PRESETS.find((p) => p.hex === normalizeHex(hex)) ?? null;

  const api = { PRESETS, SYMBOLS, SYMBOL_IDS, SPACES_GLYPH, SURFACES, MIN_CONTRAST, EDGE_CONTRAST, normalizeHex, isSymbol, paint, wash, defaultsFor, presetFor, contrast };
  if (typeof module !== 'undefined') module.exports = api;
  else root.SpaceIdentity = api;
})(typeof window !== 'undefined' ? window : globalThis);
