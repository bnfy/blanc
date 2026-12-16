// Shared desktop and Android Billboard clock settings.
(() => {
'use strict';

const Identity = globalThis.SpaceIdentity;
// The preset lookup the Color wallpaper paints with, and the tone rule the
// Start Page previews with, shared so the two never disagree.
const { presetHex } = globalThis.BlancStartPaint;
const { toneInk } = globalThis.blancClockInk;

// Allo has no width axis. Only Roboto Flex can narrow as it grows taller.
const FONTS = Object.freeze({
  allo: Object.freeze({ min: 100, max: 900, height: 100 }),
  flex: Object.freeze({ min: 100, max: 1000, height: 300 }),
});
const FONT_IDS = Object.freeze(Object.keys(FONTS));
const STYLES = Object.freeze(['solid', 'glass']);
const PRESET_IDS = Object.freeze(Identity.PRESETS.map((p) => p.id));
// `auto` draws the page's own text color, so the clock follows the theme and
// the wallpaper's text set as it always has.
const COLORS = Object.freeze(['auto', ...PRESET_IDS]);
const DEFAULTS = Object.freeze({ font: 'allo', weight: 500, color: 'auto', tone: 50, style: 'solid', height: 100 });
const WEIGHT_MIN = 100;
const WEIGHT_MAX = 1000;
// How tall the figures stand, in percent of their typeset height: the Lock
// Screen's stretch.
const HEIGHT_MIN = 100;
const HEIGHT_MAX = 300;

function normalizeFont(value) {
  if (['instrument', 'condensed', 'inter'].includes(value)) return 'allo';
  return FONT_IDS.includes(value) ? value : null;
}
const normalizeStyle = (value) => (STYLES.includes(value) ? value : null);
const normalizeColor = (value) => (COLORS.includes(value) ? value : null);
const normalizeWeight = (value) => (Number.isInteger(value) && value >= WEIGHT_MIN && value <= WEIGHT_MAX ? value : null);
const normalizeTone = (value) => (Number.isInteger(value) && value >= 0 && value <= 100 ? value : null);
const normalizeHeight = (value) => (Number.isInteger(value) && value >= HEIGHT_MIN && value <= HEIGHT_MAX ? value : null);

/** The preset at a tone, or null for `auto` (or an unknown color). */
function inkFor(color, tone) {
  const hex = presetHex(color);
  if (!hex) return null;
  const t = normalizeTone(tone) ?? DEFAULTS.tone;
  return toneInk(hex, t);
}

/** The saved weight drawn in a font: held inside the range its file carries. */
function weightIn(font, weight) {
  const range = FONTS[normalizeFont(font) ?? DEFAULTS.font];
  const w = normalizeWeight(weight) ?? DEFAULTS.weight;
  return Math.min(range.max, Math.max(range.min, w));
}

/** The saved height drawn in a font: no taller than the face can stand. */
function heightIn(font, height) {
  const most = FONTS[normalizeFont(font) ?? DEFAULTS.font].height;
  return Math.min(most, normalizeHeight(height) ?? DEFAULTS.height);
}

/**
 * What the Start Page draws and offers, from the saved settings. Unknown
 * values read as the defaults. The saved weight and height are kept as
 * chosen, so moving to a narrower face and back restores them; `weight` and
 * `height` are what is drawn, `range` and `heightRange` what the face allows.
 */
function clockStyle({ font, weight, color, tone, style, height } = {}) {
  const f = normalizeFont(font) ?? DEFAULTS.font;
  const c = normalizeColor(color) ?? DEFAULTS.color;
  const t = normalizeTone(tone) ?? DEFAULTS.tone;
  return {
    font: f,
    weight: weightIn(f, weight),
    range: { min: FONTS[f].min, max: FONTS[f].max },
    color: c,
    tone: t,
    ink: inkFor(c, t),
    // The preset itself, so the page can follow the tone slider while it is
    // dragged with the same rule (clock-ink.js).
    base: presetHex(c),
    style: normalizeStyle(style) ?? DEFAULTS.style,
    height: heightIn(f, height),
    heightRange: { min: HEIGHT_MIN, max: FONTS[f].height },
    presets: Identity.PRESETS.map(({ id, hex }) => ({ id, hex })),
  };
}

/** clockStyle() from a settings record's newtabClock* keys. */
function clockStyleFromSettings(current = {}) {
  return clockStyle({
    font: current.newtabClockFont,
    weight: current.newtabClockWeight,
    color: current.newtabClockColor,
    tone: current.newtabClockTone,
    style: current.newtabClockStyle,
    height: current.newtabClockHeight,
  });
}

/** The settings write for one Font & Color change; unknown fields are dropped. */
function settingsForClock(partial) {
  if (!partial || typeof partial !== 'object') return {};
  const write = {};
  const font = normalizeFont(partial.font);
  if (font !== null) write.newtabClockFont = font;
  if (normalizeWeight(partial.weight) !== null) write.newtabClockWeight = partial.weight;
  if (normalizeColor(partial.color) !== null) write.newtabClockColor = partial.color;
  if (normalizeTone(partial.tone) !== null) write.newtabClockTone = partial.tone;
  if (normalizeStyle(partial.style) !== null) write.newtabClockStyle = partial.style;
  if (normalizeHeight(partial.height) !== null) write.newtabClockHeight = partial.height;
  return write;
}

globalThis.BlancClockStyle = {
  FONTS,
  FONT_IDS,
  STYLES,
  COLORS,
  DEFAULTS,
  normalizeFont,
  normalizeStyle,
  normalizeColor,
  normalizeWeight,
  normalizeTone,
  normalizeHeight,
  inkFor,
  weightIn,
  heightIn,
  clockStyle,
  clockStyleFromSettings,
  settingsForClock,
};

})();
