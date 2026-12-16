'use strict';

// Blanc Player's windows (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md): one
// window per site. A new one opens at 1100 × 720 or 80% of the work area,
// whichever is smaller, centered on the display under the pointer; a site
// then reopens where the person last left its window, while that place is
// still on a display. Pure: main.js supplies the displays and the store.

const MIN_WIDTH = 480;
const MIN_HEIGHT = 320;

function defaultPlayerBounds(workArea) {
  const width = Math.min(1100, Math.round(workArea.width * 0.8));
  const height = Math.min(720, Math.round(workArea.height * 0.8));
  return {
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + (workArea.height - height) / 2),
    width,
    height,
  };
}

function validBounds(bounds) {
  return !!bounds && ['x', 'y', 'width', 'height'].every((key) => Number.isFinite(bounds[key]))
    && bounds.width >= MIN_WIDTH && bounds.height >= MIN_HEIGHT;
}

function intersects(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Saved bounds keyed by site, keeping only well-formed entries. */
function normalizeSavedBounds(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [site, bounds] of Object.entries(raw)) {
    if (typeof site !== 'string' || !site || !validBounds(bounds)) continue;
    out[site] = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
  }
  return out;
}

/** Where `site`'s window opens: its saved bounds while they touch one of
 * `workAreas`, else the default on `pointerWorkArea`. */
function playerBoundsFor(site, saved, workAreas, pointerWorkArea) {
  const bounds = normalizeSavedBounds(saved)[site];
  if (bounds && workAreas.some((area) => intersects(bounds, area))) return bounds;
  return defaultPlayerBounds(pointerWorkArea);
}

/** The live window runtime showing `site`, if any. */
function playerRuntimeForSite(runtimes, site) {
  return runtimes.find((runtime) => runtime?.player?.site === site && !runtime.closing
    && runtime.window && !runtime.window.isDestroyed()) ?? null;
}

/** Player's open windows: every live window, minimized or behind another
 * app included, except the unclaimed hidden startup window. Player quits
 * when this is empty. */
function playerOpenWindows(windows, dormantWindow) {
  return windows.filter((window) => window && !window.isDestroyed() && window !== dormantWindow);
}

module.exports = { defaultPlayerBounds, playerBoundsFor, playerRuntimeForSite, normalizeSavedBounds, playerOpenWindows };
