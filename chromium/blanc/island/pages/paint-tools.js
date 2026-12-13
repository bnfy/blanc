// Pure Blanc Canvas raster, 48-pattern procedural engine, scanline flood fill,
// spray stipple, geometric shapes, selection pixel transforms, viewport math,
// and memory-bounded dirty-rect Undo/Redo stack. Zero DOM dependencies so
// Node unit tests can exercise every algorithm deterministically.
(() => {
  'use strict';

  const PAPER_COLOR = '#fffdf9';
  const PAPER_RGB = Object.freeze([255, 253, 249]);

  const CANVAS_MODES = Object.freeze({
    smooth: Object.freeze({ id: 'smooth', width: 1280, height: 800, minZoom: 0.35, maxZoom: 8, pixelated: false }),
    pixel: Object.freeze({ id: 'pixel', width: 320, height: 200, minZoom: 1, maxZoom: 16, pixelated: true }),
  });

  // 25 curated studio pigments (5x5 ceramic wells, matching approved Mockup 1).
  const CURATED_PALETTE = Object.freeze([
    '#2c2a26', '#161411', '#f7f1e3', '#e04f33', '#d93829',
    '#e86a42', '#c05834', '#ba662b', '#c6812c', '#df9b30',
    '#e8b93c', '#f2da6d', '#84a37b', '#3f7d58', '#225842',
    '#2f8187', '#2f6b97', '#45356b', '#bf517b', '#bfa582',
    '#878e50', '#6d7f8c', '#9da6ad', '#d4d7da', '#ffffff',
  ]);

  // 48 procedural seamless tactile patterns (first 8 are featured in the right tray 2x4 grid).
  const PATTERNS = Object.freeze([
    { id: 'risograph-dots', name: 'Risograph Dots', tile: 8 },
    { id: 'terrazzo', name: 'Terrazzo', tile: 16 },
    { id: 'seigaiha', name: 'Seigaiha Waves', tile: 16 },
    { id: 'brick', name: 'Brickwork', tile: 16 },
    { id: 'diag-stripes', name: 'Diagonal Stripes', tile: 8 },
    { id: 'checker-md', name: 'Checkerboard', tile: 8 },
    { id: 'woven-linen', name: 'Woven Linen', tile: 8 },
    { id: 'bayer-50', name: 'Pixel Dither 50%', tile: 4 },
    { id: 'dots-fine', name: 'Fine Halftone', tile: 4 },
    { id: 'dots-bold', name: 'Bold Polka', tile: 12 },
    { id: 'diag-rev', name: 'Reverse Stripes', tile: 8 },
    { id: 'h-stripes', name: 'Horizontal Stripes', tile: 6 },
    { id: 'v-stripes', name: 'Vertical Stripes', tile: 6 },
    { id: 'pinstripe-h', name: 'Ledger Lines', tile: 10 },
    { id: 'pinstripe-v', name: 'Vertical Pin', tile: 10 },
    { id: 'graph-paper', name: 'Graph Paper', tile: 12 },
    { id: 'checker-sm', name: 'Micro Checker', tile: 4 },
    { id: 'checker-lg', name: 'Big Checker', tile: 16 },
    { id: 'bayer-25', name: 'Dither 25%', tile: 4 },
    { id: 'bayer-75', name: 'Dither 75%', tile: 4 },
    { id: 'crosshatch', name: 'Crosshatch', tile: 8 },
    { id: 'dense-hatch', name: 'Fine Hatch', tile: 6 },
    { id: 'herringbone', name: 'Herringbone', tile: 12 },
    { id: 'chevron', name: 'Chevron', tile: 12 },
    { id: 'diamonds', name: 'Diamonds', tile: 12 },
    { id: 'diamond-fill', name: 'Argyle', tile: 16 },
    { id: 'honeycomb', name: 'Honeycomb', tile: 16 },
    { id: 'wood-grain', name: 'Wood Grain', tile: 16 },
    { id: 'bamboo', name: 'Bamboo Slats', tile: 12 },
    { id: 'tatami', name: 'Tatami Weave', tile: 16 },
    { id: 'tartan', name: 'Tartan Plaid', tile: 16 },
    { id: 'basketweave', name: 'Basketweave', tile: 16 },
    { id: 'confetti', name: 'Paper Confetti', tile: 16 },
    { id: 'starlight', name: 'Starlight', tile: 16 },
    { id: 'scallops', name: 'Scallops', tile: 12 },
    { id: 'pebbles', name: 'River Pebbles', tile: 16 },
    { id: 'rings', name: 'Concentric Rings', tile: 16 },
    { id: 'mosaic', name: 'Mosaic Tile', tile: 12 },
    { id: 'raindrops', name: 'Raindrops', tile: 12 },
    { id: 'swiss-cross', name: 'Plus Marks', tile: 12 },
    { id: 'isometric', name: 'Isometric Grid', tile: 16 },
    { id: 'stipple', name: 'Paper Stipple', tile: 12 },
    { id: 'morse', name: 'Dash Stitch', tile: 12 },
    { id: 'archway', name: 'Archway', tile: 16 },
    { id: 'gingko-tile', name: 'Botanical Fan', tile: 16 },
    { id: 'grad-h', name: 'Horizontal Fade', tile: 16 },
    { id: 'grad-v', name: 'Vertical Fade', tile: 16 },
    { id: 'sun-rays', name: 'Sunburst Tile', tile: 16 },
  ]);

  const BAYER_4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];

  function hexToRgb(hex) {
    const clean = String(hex || '#2c2a26').replace('#', '');
    if (clean.length !== 6) return [44, 42, 38];
    const n = parseInt(clean, 16);
    if (!Number.isFinite(n)) return [44, 42, 38];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgbToHex(r, g, b) {
    const hex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  }

  function mixRgb(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t),
    ];
  }

  function mod(n, m) {
    return ((n % m) + m) % m;
  }

  /**
   * Deterministic procedural pattern ink weight (0 = paper/bg, 0.45 = soft tint, 1 = full pigment).
   * Pure math so pattern fills work identically in CanvasPattern, scanline floodFill, and Node tests.
   */
  function patternInk(patternId, x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const bayer = BAYER_4[mod(iy, 4)][mod(ix, 4)] / 16;

    switch (patternId) {
      case 'risograph-dots': {
        const ox = mod(iy, 8) >= 4 ? 4 : 0;
        const dx = mod(ix + ox, 8) - 3.5;
        const dy = mod(iy, 4) - 1.5;
        return Math.hypot(dx, dy) <= 1.35 ? 1 : 0;
      }
      case 'dots-fine':
        return (mod(ix, 4) === 1 && mod(iy, 4) === 1) || (mod(ix, 4) === 3 && mod(iy, 4) === 3) ? 1 : 0;
      case 'dots-bold': {
        const dx = mod(ix, 12) - 5.5;
        const dy = mod(iy, 12) - 5.5;
        return Math.hypot(dx, dy) <= 3.1 ? 1 : 0;
      }
      case 'terrazzo': {
        const mx = mod(ix, 16);
        const my = mod(iy, 16);
        if ((mx >= 2 && mx <= 5 && my >= 2 && my <= 4) || (mx >= 10 && mx <= 13 && my >= 9 && my <= 12)) return 1;
        if ((mx >= 9 && mx <= 11 && my >= 2 && my <= 5) || (mx >= 3 && mx <= 6 && my >= 11 && my <= 13)) return 0.48;
        if (mx === 7 && my === 7) return 1;
        return 0;
      }
      case 'seigaiha': {
        const row = Math.floor(iy / 8);
        const ox = (row & 1) ? 8 : 0;
        const dx = mod(ix + ox, 16) - 8;
        const dy = mod(iy, 8) - 8;
        const r = Math.hypot(dx, dy);
        return (Math.abs(r - 7.5) < 0.75 || Math.abs(r - 4.8) < 0.7 || Math.abs(r - 2.3) < 0.7) ? 1 : 0;
      }
      case 'brick': {
        const my = mod(iy, 16);
        const shift = my >= 8 ? 8 : 0;
        const mx = mod(ix + shift, 16);
        if (my === 0 || my === 8 || mx === 0) return 1;
        return (my === 1 || mx === 1) ? 0.25 : 0;
      }
      case 'diag-stripes':
        return mod(ix + iy, 8) < 3 ? 1 : 0;
      case 'diag-rev':
        return mod(ix - iy, 8) < 3 ? 1 : 0;
      case 'h-stripes':
        return mod(iy, 6) < 2 ? 1 : 0;
      case 'v-stripes':
        return mod(ix, 6) < 2 ? 1 : 0;
      case 'pinstripe-h':
        return mod(iy, 10) === 0 ? 1 : 0;
      case 'pinstripe-v':
        return mod(ix, 10) === 0 ? 1 : 0;
      case 'graph-paper':
        return (mod(ix, 12) === 0 || mod(iy, 12) === 0) ? 0.85 : 0;
      case 'checker-sm':
        return ((Math.floor(ix / 2) + Math.floor(iy / 2)) & 1) ? 1 : 0;
      case 'checker-md':
        return ((Math.floor(ix / 4) + Math.floor(iy / 4)) & 1) ? 1 : 0;
      case 'checker-lg':
        return ((Math.floor(ix / 8) + Math.floor(iy / 8)) & 1) ? 1 : 0;
      case 'woven-linen': {
        const mx = mod(ix, 8);
        const my = mod(iy, 8);
        const block = ((Math.floor(ix / 4) + Math.floor(iy / 4)) & 1);
        if (block === 0) return (my % 2 === 0 && mx % 4 !== 3) ? 1 : 0.18;
        return (mx % 2 === 0 && my % 4 !== 3) ? 1 : 0.18;
      }
      case 'bayer-25':
        return bayer < 0.25 ? 1 : 0;
      case 'bayer-50':
        return bayer < 0.5 ? 1 : 0;
      case 'bayer-75':
        return bayer < 0.75 ? 1 : 0;
      case 'crosshatch':
        return (mod(ix + iy, 8) === 0 || mod(ix - iy, 8) === 0) ? 1 : 0;
      case 'dense-hatch':
        return (mod(ix + iy, 6) === 0 || mod(ix - iy, 6) === 0) ? 1 : 0;
      case 'herringbone': {
        const bx = mod(ix, 12);
        const by = mod(iy, 12);
        return bx < 6 ? (mod(bx + by, 6) < 2 ? 1 : 0) : (mod(by - bx, 6) < 2 ? 1 : 0);
      }
      case 'chevron': {
        const bx = mod(ix, 12);
        const v = bx < 6 ? bx : 12 - bx;
        return mod(iy - v, 8) < 2 ? 1 : 0;
      }
      case 'diamonds': {
        const dx = Math.abs(mod(ix, 12) - 6);
        const dy = Math.abs(mod(iy, 12) - 6);
        return Math.abs((dx + dy) - 5) <= 0.75 ? 1 : 0;
      }
      case 'diamond-fill': {
        const dx = Math.abs(mod(ix, 16) - 8);
        const dy = Math.abs(mod(iy, 16) - 8);
        if (dx + dy <= 5) return 0.55;
        return (mod(ix + iy, 16) === 0 || mod(ix - iy, 16) === 0) ? 1 : 0;
      }
      case 'honeycomb': {
        const row = Math.floor(iy / 8);
        const mx = mod(ix + (row & 1 ? 8 : 0), 16);
        const my = mod(iy, 8);
        return (my === 0 && mx >= 4 && mx <= 12) || Math.abs(mx - my * 0.5 - 2) < 0.75 || Math.abs(mx + my * 0.5 - 14) < 0.75 ? 1 : 0;
      }
      case 'wood-grain': {
        const wave = Math.sin((iy * 0.35) + Math.sin(ix * 0.25) * 1.4);
        return Math.abs(wave) > 0.72 ? 1 : (Math.abs(wave) > 0.45 ? 0.3 : 0);
      }
      case 'bamboo': {
        const mx = mod(ix, 12);
        const my = mod(iy, 24);
        if (mx === 0 || mx === 1) return 1;
        if (mx < 6 && my === 11) return 1;
        if (mx >= 6 && my === 23) return 1;
        return mx === 3 || mx === 9 ? 0.25 : 0;
      }
      case 'tatami': {
        const mx = mod(ix, 16);
        const my = mod(iy, 16);
        if (mx === 0 || my === 0) return 1;
        return (my % 2 === 0 && mx > 1) ? 0.35 : 0;
      }
      case 'tartan': {
        const mx = mod(ix, 16);
        const my = mod(iy, 16);
        const sx = mx < 4 ? 0.5 : (mx === 9 ? 1 : 0);
        const sy = my < 4 ? 0.5 : (my === 9 ? 1 : 0);
        return Math.min(1, sx + sy);
      }
      case 'basketweave': {
        const bx = Math.floor(ix / 8);
        const by = Math.floor(iy / 8);
        const mx = mod(ix, 8);
        const my = mod(iy, 8);
        if ((bx + by) & 1) return (mx === 0 || mx === 7 || my === 3 || my === 4) ? 1 : 0.2;
        return (my === 0 || my === 7 || mx === 3 || mx === 4) ? 1 : 0.2;
      }
      case 'confetti': {
        const mx = mod(ix, 16);
        const my = mod(iy, 16);
        if ((mx === 2 || mx === 3) && (my >= 2 && my <= 4)) return 1;
        if ((mx >= 9 && mx <= 11) && (my === 5 || my === 6)) return 0.55;
        if ((mx === 5 || mx === 6) && (my >= 11 && my <= 13)) return 1;
        if ((mx >= 12 && mx <= 14) && (my === 12 || my === 13)) return 0.55;
        return 0;
      }
      case 'starlight': {
        const mx = mod(ix, 16);
        const my = mod(iy, 16);
        const near = (cx, cy) => (mx === cx && Math.abs(my - cy) <= 2) || (my === cy && Math.abs(mx - cx) <= 2);
        return near(4, 4) || near(12, 11) ? 1 : 0;
      }
      case 'scallops': {
        const dx = mod(ix, 12) - 6;
        const dy = mod(iy, 8) - 8;
        return Math.abs(Math.hypot(dx, dy) - 6) < 0.85 ? 1 : 0;
      }
      case 'pebbles': {
        const dx = mod(ix, 16) - 8;
        const dy = mod(iy, 16) - 8;
        const d = Math.hypot(dx * 0.9, dy * 1.15);
        return d < 5.5 && d > 4.2 ? 1 : (d <= 4.2 ? 0.22 : 0);
      }
      case 'rings': {
        const dx = mod(ix, 16) - 8;
        const dy = mod(iy, 16) - 8;
        const d = Math.hypot(dx, dy);
        return (Math.abs(d - 6.5) < 0.8 || Math.abs(d - 3.2) < 0.8) ? 1 : 0;
      }
      case 'mosaic': {
        const mx = mod(ix, 12);
        const my = mod(iy, 12);
        if (mx === 0 || my === 0) return 0;
        if (mx === 6 || my === 6) return 0;
        return ((mx < 6) !== (my < 6)) ? 1 : 0.45;
      }
      case 'raindrops': {
        const mx = mod(ix + (Math.floor(iy / 12) & 1 ? 6 : 0), 12);
        const my = mod(iy, 12);
        return (mx === 5 && my >= 2 && my <= 6) || (Math.abs(mx - 5) === 1 && my === 5) ? 1 : 0;
      }
      case 'swiss-cross': {
        const mx = mod(ix, 12);
        const my = mod(iy, 12);
        return (mx === 6 && my >= 4 && my <= 8) || (my === 6 && mx >= 4 && mx <= 8) ? 1 : 0;
      }
      case 'isometric': {
        const mx = mod(ix, 16);
        const my = mod(iy, 16);
        return (mx === 0 || mod(ix + iy * 2, 16) === 0 || mod(ix - iy * 2, 16) === 0) ? 0.9 : 0;
      }
      case 'stipple': {
        const h = ((ix * 73856093) ^ (iy * 19349663)) & 31;
        return h < 4 ? 1 : (h === 5 ? 0.4 : 0);
      }
      case 'morse': {
        const mx = mod(ix + (Math.floor(iy / 6) & 1 ? 5 : 0), 12);
        const my = mod(iy, 6);
        return my === 2 && ((mx >= 1 && mx <= 4) || mx === 7 || (mx >= 9 && mx <= 10)) ? 1 : 0;
      }
      case 'archway': {
        const mx = mod(ix, 16);
        const my = mod(iy, 16);
        if (mx === 1 || mx === 14) return my >= 6 ? 1 : 0;
        const r = Math.hypot(mx - 7.5, my - 7.5);
        return my <= 8 && Math.abs(r - 6.5) < 0.85 ? 1 : 0;
      }
      case 'gingko-tile': {
        const mx = mod(ix, 16) - 8;
        const my = mod(iy, 16) - 12;
        const r = Math.hypot(mx, my);
        return my <= 0 && r <= 8 && Math.abs(mx) <= -my * 1.15 && (r > 6.6 || Math.abs(mx) < 0.7) ? 1 : 0;
      }
      case 'grad-h':
        return (mod(ix, 16) / 16) > bayer ? 1 : 0;
      case 'grad-v':
        return (mod(iy, 16) / 16) > bayer ? 1 : 0;
      case 'sun-rays': {
        const dx = mod(ix, 16) - 8;
        const dy = mod(iy, 16) - 8;
        const angle = Math.atan2(dy, dx);
        const sector = Math.floor(((angle + Math.PI) / (Math.PI * 2)) * 12);
        return (sector & 1) ? 0.85 : 0;
      }
      default:
        return 1;
    }
  }

  /** Sample RGBA for a pattern (or solid pigment when patternId is null/'solid'). */
  function sampleFillRgb(patternId, x, y, fgRgb, bgRgb = PAPER_RGB) {
    if (!patternId || patternId === 'solid') return fgRgb;
    const ink = patternInk(patternId, x, y);
    if (ink <= 0) return bgRgb;
    if (ink >= 1) return fgRgb;
    return mixRgb(bgRgb, fgRgb, ink);
  }

  /** Render a square tile buffer (RGBA Uint8ClampedArray) for CanvasPattern or previews. */
  function buildPatternTileData(patternId, fgHex, tileSize = 16, bgHex = PAPER_COLOR) {
    const fgRgb = hexToRgb(fgHex);
    const bgRgb = hexToRgb(bgHex);
    const data = new Uint8ClampedArray(tileSize * tileSize * 4);
    for (let y = 0; y < tileSize; y += 1) {
      for (let x = 0; x < tileSize; x += 1) {
        const rgb = sampleFillRgb(patternId, x, y, fgRgb, bgRgb);
        const idx = (y * tileSize + x) * 4;
        data[idx] = rgb[0];
        data[idx + 1] = rgb[1];
        data[idx + 2] = rgb[2];
        data[idx + 3] = 255;
      }
    }
    return { width: tileSize, height: tileSize, data };
  }

  /**
   * Non-recursive scanline flood fill supporting solid colors, all 48 patterns,
   * anti-alias tolerance (Studio Smooth), exact matching (Pixel Crisp), and
   * optional Coloring Book ink line-art barrier buffers.
   */
  function floodFill(imageData, startX, startY, {
    color = '#e04f33',
    patternId = null,
    tolerance = 24,
    barrierData = null,
    barrierAlphaThreshold = 90,
  } = {}) {
    const { width, height, data } = imageData;
    const sx = Math.floor(startX);
    const sy = Math.floor(startY);
    if (sx < 0 || sy < 0 || sx >= width || sy >= height) return null;

    const fgRgb = hexToRgb(color);
    const startIdx = (sy * width + sx) * 4;
    if (barrierData && barrierData[startIdx + 3] >= barrierAlphaThreshold) return null;

    const targetR = data[startIdx];
    const targetG = data[startIdx + 1];
    const targetB = data[startIdx + 2];
    const targetA = data[startIdx + 3];

    // No-op check for solid fill onto identical pixel.
    if ((!patternId || patternId === 'solid') &&
        Math.abs(targetR - fgRgb[0]) === 0 &&
        Math.abs(targetG - fgRgb[1]) === 0 &&
        Math.abs(targetB - fgRgb[2]) === 0 &&
        targetA === 255) {
      return null;
    }

    const visited = new Uint8Array(width * height);
    const matches = (pos) => {
      if (visited[pos]) return false;
      const i = pos * 4;
      if (barrierData && barrierData[i + 3] >= barrierAlphaThreshold) return false;
      const dr = Math.abs(data[i] - targetR);
      const dg = Math.abs(data[i + 1] - targetG);
      const db = Math.abs(data[i + 2] - targetB);
      const da = Math.abs(data[i + 3] - targetA);
      return dr <= tolerance && dg <= tolerance && db <= tolerance && da <= tolerance;
    };

    const stack = [sx, sy];
    let minX = sx;
    let maxX = sx;
    let minY = sy;
    let maxY = sy;
    let changed = 0;

    while (stack.length) {
      const cy = stack.pop();
      let cx = stack.pop();
      let rowOffset = cy * width;
      if (!matches(rowOffset + cx)) continue;

      while (cx > 0 && matches(rowOffset + cx - 1)) cx -= 1;
      let spanAbove = false;
      let spanBelow = false;

      while (cx < width && matches(rowOffset + cx)) {
        const pos = rowOffset + cx;
        visited[pos] = 1;
        const rgb = sampleFillRgb(patternId, cx, cy, fgRgb, PAPER_RGB);
        const i = pos * 4;
        data[i] = rgb[0];
        data[i + 1] = rgb[1];
        data[i + 2] = rgb[2];
        data[i + 3] = 255;
        changed += 1;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        if (cy > 0) {
          const above = matches(pos - width);
          if (!spanAbove && above) {
            stack.push(cx, cy - 1);
            spanAbove = true;
          } else if (spanAbove && !above) {
            spanAbove = false;
          }
        }
        if (cy < height - 1) {
          const below = matches(pos + width);
          if (!spanBelow && below) {
            stack.push(cx, cy + 1);
            spanBelow = true;
          } else if (spanBelow && !below) {
            spanBelow = false;
          }
        }
        cx += 1;
      }
    }

    if (!changed) return null;
    return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1, pixels: changed };
  }

  /** Airbrush / spray stipple points around (cx, cy) with Gaussian falloff. */
  function sprayDabs(cx, cy, radius, density = 'medium', rng = Math.random) {
    const counts = { fine: 10, medium: 22, bold: 38 };
    const dotSizes = { fine: 1.1, medium: 1.7, bold: 2.6 };
    const count = counts[density] ?? 22;
    const maxDot = dotSizes[density] ?? 1.7;
    const r = Math.max(4, radius);
    const out = [];
    for (let i = 0; i < count; i += 1) {
      const angle = rng() * Math.PI * 2;
      // Box-like radial bias concentrates pigment toward center like a real airbrush.
      const dist = ((rng() + rng()) * 0.5) * r;
      out.push({
        x: cx + Math.cos(angle) * dist,
        y: cy + Math.sin(angle) * dist,
        size: 0.7 + rng() * maxDot,
      });
    }
    return out;
  }

  /** Constrain shape endpoints when Shift is held (45° line, square, circle). */
  function constrainShape(x0, y0, x1, y1, kind, constrained = false) {
    if (!constrained) return { x0, y0, x1, y1 };
    const dx = x1 - x0;
    const dy = y1 - y0;
    if (kind === 'line') {
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(dx, dy);
      return { x0, y0, x1: x0 + Math.cos(angle) * len, y1: y0 + Math.sin(angle) * len };
    }
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    return { x0, y0, x1: x0 + Math.sign(dx || 1) * side, y1: y0 + Math.sign(dy || 1) * side };
  }

  /**
   * Pixel Crisp shapes as whole pixels, like the brush: the canvas's own
   * strokes anti-alias, which leaves half-tinted pixels on the pixel grid.
   * Returns rectangles [x, y, w, h] in document pixels: `fill` covers the
   * shape's area (rect and ellipse), `outline` its edge, drawn on top.
   */
  function pixelShape(kind, x0, y0, x1, y1, lineWidth) {
    const lw = Math.max(1, Math.round(lineWidth));
    const ax = Math.round(x0), ay = Math.round(y0), bx = Math.round(x1), by = Math.round(y1);
    if (kind === 'line') {
      const off = Math.floor((lw - 1) / 2);
      const outline = [];
      bresenhamLine(ax, ay, bx, by, (x, y) => outline.push([x - off, y - off, lw, lw]));
      return { fill: [], outline };
    }
    const left = Math.min(ax, bx), right = Math.max(ax, bx);
    const top = Math.min(ay, by), bottom = Math.max(ay, by);
    const w = right - left + 1, h = bottom - top + 1;
    if (kind === 'rect') {
      if (w <= lw * 2 || h <= lw * 2) return { fill: [[left, top, w, h]], outline: [[left, top, w, h]] };
      return {
        fill: [[left, top, w, h]],
        outline: [
          [left, top, w, lw], [left, bottom - lw + 1, w, lw],
          [left, top + lw, lw, h - lw * 2], [right - lw + 1, top + lw, lw, h - lw * 2],
        ],
      };
    }
    // Ellipse: a pixel belongs when its centre is inside, so each row is one
    // run [s, e]. An edge pixel is one within lw steps (up/down/across) of
    // the outside; a row's interior is what every row within lw keeps, each
    // trimmed by the steps left, so a 1px ring has no gaps and no doubling.
    const cx = left + w / 2, cy = top + h / 2, rx = w / 2, ry = h / 2;
    const span = y => {
      if (y < top || y > bottom) return null;
      const d = (y + 0.5 - cy) / ry;
      if (Math.abs(d) > 1) return null;
      const half = rx * Math.sqrt(1 - d * d);
      const s = Math.ceil(cx - half - 0.5 - 1e-9), e = Math.floor(cx + half - 0.5 + 1e-9);
      return s <= e ? [s, e] : null;
    };
    const fill = [], outline = [];
    for (let y = top; y <= bottom; y += 1) {
      const row = span(y);
      if (!row) continue;
      fill.push([row[0], y, row[1] - row[0] + 1, 1]);
      let lo = row[0], hi = row[1], edge = false;
      for (let dy = -lw; dy <= lw && !edge; dy += 1) {
        const r = lw - Math.abs(dy);
        const other = span(y + dy);
        if (!other) { edge = true; break; }
        lo = Math.max(lo, other[0] + r);
        hi = Math.min(hi, other[1] - r);
        edge = lo > hi;
      }
      if (edge) { outline.push([row[0], y, row[1] - row[0] + 1, 1]); continue; }
      if (lo > row[0]) outline.push([row[0], y, lo - row[0], 1]);
      if (hi < row[1]) outline.push([hi + 1, y, row[1] - hi, 1]);
    }
    if (!outline.length) return { fill: [[left, top, w, h]], outline: [[left, top, w, h]] };
    return { fill, outline };
  }

  /** Flip a raw RGBA buffer horizontally. */
  function flipRgbaH(data, width, height) {
    const out = new Uint8ClampedArray(data.length);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const src = (y * width + x) * 4;
        const dst = (y * width + (width - 1 - x)) * 4;
        out[dst] = data[src];
        out[dst + 1] = data[src + 1];
        out[dst + 2] = data[src + 2];
        out[dst + 3] = data[src + 3];
      }
    }
    return out;
  }

  /** Flip a raw RGBA buffer vertically. */
  function flipRgbaV(data, width, height) {
    const out = new Uint8ClampedArray(data.length);
    for (let y = 0; y < height; y += 1) {
      const srcRow = y * width * 4;
      const dstRow = (height - 1 - y) * width * 4;
      out.set(data.subarray(srcRow, srcRow + width * 4), dstRow);
    }
    return out;
  }

  /** Rotate a raw RGBA buffer 90 degrees clockwise. */
  function rotateRgba90CW(data, width, height) {
    const out = new Uint8ClampedArray(data.length);
    const nextW = height;
    const nextH = width;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const src = (y * width + x) * 4;
        const nx = height - 1 - y;
        const ny = x;
        const dst = (ny * nextW + nx) * 4;
        out[dst] = data[src];
        out[dst + 1] = data[src + 1];
        out[dst + 2] = data[src + 2];
        out[dst + 3] = data[src + 3];
      }
    }
    return { data: out, width: nextW, height: nextH };
  }

  /** Downsample an RGBA selection into a 16x16 custom stamp pixel grid (ignoring paper white). */
  function captureBufferAsStamp(data, width, height, gridSize = 16) {
    const pixels = new Array(gridSize * gridSize).fill(null);
    for (let gy = 0; gy < gridSize; gy += 1) {
      for (let gx = 0; gx < gridSize; gx += 1) {
        const sx = Math.min(width - 1, Math.floor((gx + 0.5) * width / gridSize));
        const sy = Math.min(height - 1, Math.floor((gy + 0.5) * height / gridSize));
        const i = (sy * width + sx) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];
        const nearPaper = Math.abs(r - PAPER_RGB[0]) <= 8 && Math.abs(g - PAPER_RGB[1]) <= 8 && Math.abs(b - PAPER_RGB[2]) <= 8;
        if (a > 128 && !nearPaper) {
          pixels[gy * gridSize + gx] = rgbToHex(r, g, b);
        }
      }
    }
    return pixels;
  }

  function bresenhamLine(x0, y0, x1, y1, visit) {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;
    const points = visit ? null : [];
    while (true) {
      if (visit) visit(ix0, iy0);
      else points.push([ix0, iy0]);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = err * 2;
      if (e2 > -dy) { err -= dy; ix0 += sx; }
      if (e2 < dx) { err += dx; iy0 += sy; }
    }
    return points;
  }

  function pressureWidth(baseSize, pressure, pointerType, { dynamic = true } = {}) {
    const size = Math.max(1, Number(baseSize) || 1);
    if (!dynamic || pointerType !== 'pen') return size;
    const p = Number.isFinite(pressure) ? Math.max(0.05, Math.min(1, pressure)) : 0.5;
    const factor = 0.25 + (Math.pow(p, 0.85) * 1.15);
    return Math.max(1, size * factor);
  }

  function tiltScale(tiltX, tiltY) {
    const tx = Number.isFinite(tiltX) ? tiltX : 0;
    const ty = Number.isFinite(tiltY) ? tiltY : 0;
    const mag = Math.min(60, Math.hypot(tx, ty));
    return 1 + (mag / 60) * 0.45;
  }

  function midpointSegments(points) {
    if (!Array.isArray(points) || points.length === 0) return [];
    if (points.length === 1) {
      const p = points[0];
      return [{ from: p, control: p, to: p }];
    }
    const segments = [];
    let prevMid = points[0];
    for (let i = 1; i < points.length; i += 1) {
      const control = points[i - 1];
      const next = points[i];
      const mid = i === points.length - 1
        ? next
        : {
          x: (control.x + next.x) / 2,
          y: (control.y + next.y) / 2,
          pressure: ((control.pressure ?? 0.5) + (next.pressure ?? 0.5)) / 2,
        };
      segments.push({ from: prevMid, control, to: mid });
      prevMid = mid;
    }
    return segments;
  }

  // Segment i of midpointSegments(points) (0 <= i <= points.length - 2),
  // computed alone so a live stroke can draw only its new segments.
  function midpointSegmentAt(points, i) {
    const mid = (a, b) => ({
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      pressure: ((a.pressure ?? 0.5) + (b.pressure ?? 0.5)) / 2,
    });
    const from = i === 0 ? points[0] : mid(points[i - 1], points[i]);
    const to = i + 1 === points.length - 1 ? points[i + 1] : mid(points[i], points[i + 1]);
    return { from, control: points[i], to };
  }

  function clientToDoc(clientX, clientY, stageRect, view) {
    const localX = clientX - stageRect.left;
    const localY = clientY - stageRect.top;
    return {
      x: (localX - view.tx) / view.scale,
      y: (localY - view.ty) / view.scale,
    };
  }

  function fitTransform(stageWidth, stageHeight, docWidth, docHeight, { padding = 28, pixelated = false } = {}) {
    const availW = Math.max(80, stageWidth - padding * 2);
    const availH = Math.max(80, stageHeight - padding * 2);
    let scale = Math.min(availW / docWidth, availH / docHeight);
    if (pixelated) {
      scale = scale >= 1 ? Math.max(1, Math.floor(scale)) : Math.max(0.5, scale);
    } else {
      scale = Math.max(0.25, Math.min(2, scale));
    }
    return {
      scale,
      tx: Math.round((stageWidth - docWidth * scale) / 2),
      ty: Math.round((stageHeight - docHeight * scale) / 2),
    };
  }

  function clampTransform(view, stageWidth, stageHeight, docWidth, docHeight, mode = CANVAS_MODES.smooth) {
    const minScale = mode.minZoom ?? 0.35;
    const maxScale = mode.maxZoom ?? 8;
    const scale = Math.max(minScale, Math.min(maxScale, Number(view.scale) || 1));
    const drawnW = docWidth * scale;
    const drawnH = docHeight * scale;
    const marginX = Math.min(120, Math.max(48, drawnW * 0.25));
    const marginY = Math.min(120, Math.max(48, drawnH * 0.25));
    const minTx = marginX - drawnW;
    const maxTx = stageWidth - marginX;
    const minTy = marginY - drawnH;
    const maxTy = stageHeight - marginY;
    const tx = drawnW <= stageWidth - 32
      ? Math.max(16, Math.min(stageWidth - drawnW - 16, view.tx))
      : Math.max(minTx, Math.min(maxTx, view.tx));
    const ty = drawnH <= stageHeight - 32
      ? Math.max(16, Math.min(stageHeight - drawnH - 16, view.ty))
      : Math.max(minTy, Math.min(maxTy, view.ty));
    return { scale, tx, ty };
  }

  function zoomAroundPoint(view, factor, focalX, focalY, stageWidth, stageHeight, docWidth, docHeight, mode) {
    const minScale = mode.minZoom ?? 0.35;
    const maxScale = mode.maxZoom ?? 8;
    const nextScale = Math.max(minScale, Math.min(maxScale, view.scale * factor));
    const docX = (focalX - view.tx) / view.scale;
    const docY = (focalY - view.ty) / view.scale;
    const candidate = {
      scale: nextScale,
      tx: focalX - docX * nextScale,
      ty: focalY - docY * nextScale,
    };
    return clampTransform(candidate, stageWidth, stageHeight, docWidth, docHeight, mode);
  }

  function clampDirtyRect(rect, docWidth, docHeight, pad = 2) {
    if (!rect) return null;
    const x0 = Math.max(0, Math.floor(rect.minX - pad));
    const y0 = Math.max(0, Math.floor(rect.minY - pad));
    const x1 = Math.min(docWidth, Math.ceil(rect.maxX + pad));
    const y1 = Math.min(docHeight, Math.ceil(rect.maxY + pad));
    const w = x1 - x0;
    const h = y1 - y0;
    if (w <= 0 || h <= 0) return null;
    return { x: x0, y: y0, width: w, height: h };
  }

  function createUndoStack({ maxSteps = 50, maxBytes = 36 * 1024 * 1024 } = {}) {
    const undoEntries = [];
    const redoEntries = [];
    let totalBytes = 0;

    function entryBytes(entry) {
      const a = entry.before?.data?.byteLength ?? entry.before?.byteLength ?? 0;
      const b = entry.after?.data?.byteLength ?? entry.after?.byteLength ?? 0;
      return a + b;
    }

    function dropRedo() {
      while (redoEntries.length) totalBytes -= entryBytes(redoEntries.pop());
    }

    function trim() {
      while (undoEntries.length > maxSteps || (undoEntries.length > 1 && totalBytes > maxBytes)) {
        const oldest = undoEntries.shift();
        totalBytes -= entryBytes(oldest);
      }
    }

    function push(entry) {
      if (!entry || !entry.rect || !entry.before || !entry.after) return false;
      dropRedo();
      undoEntries.push(entry);
      totalBytes += entryBytes(entry);
      trim();
      return true;
    }

    function undo() {
      if (!undoEntries.length) return null;
      const entry = undoEntries.pop();
      redoEntries.push(entry);
      return entry;
    }

    function redo() {
      if (!redoEntries.length) return null;
      const entry = redoEntries.pop();
      undoEntries.push(entry);
      return entry;
    }

    function clear() {
      undoEntries.length = 0;
      redoEntries.length = 0;
      totalBytes = 0;
    }

    return {
      push,
      undo,
      redo,
      clear,
      canUndo: () => undoEntries.length > 0,
      canRedo: () => redoEntries.length > 0,
      undoCount: () => undoEntries.length,
      redoCount: () => redoEntries.length,
      bytesUsed: () => totalBytes,
    };
  }

  const exports = {
    PAPER_COLOR,
    PAPER_RGB,
    CANVAS_MODES,
    CURATED_PALETTE,
    PATTERNS,
    hexToRgb,
    rgbToHex,
    patternInk,
    sampleFillRgb,
    buildPatternTileData,
    floodFill,
    sprayDabs,
    constrainShape,
    flipRgbaH,
    flipRgbaV,
    rotateRgba90CW,
    captureBufferAsStamp,
    bresenhamLine,
    pixelShape,
    pressureWidth,
    tiltScale,
    midpointSegments,
    midpointSegmentAt,
    clientToDoc,
    fitTransform,
    clampTransform,
    zoomAroundPoint,
    clampDirtyRect,
    createUndoStack,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = exports;
  else window.PaintTools = exports;
})();
