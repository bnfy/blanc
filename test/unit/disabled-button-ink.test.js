'use strict';

// A disabled Back, Forward or Favorite recedes but still has to be seen. The
// border color drew it at about 1.3:1 in the open panel and the Glance header.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', '..', 'src/renderer/styles.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');
const RULES = ['.pill-btn:disabled', '.act-btn:disabled', '.glance-header .glance-nav-btn:disabled'];
const body = (selector, from = 0) => {
  const start = css.indexOf(`${selector} {`, from);
  assert.ok(start >= 0, `${selector} not found`);
  return css.slice(start, css.indexOf('}', start));
};
const token = (block, name) => {
  const value = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})\\b`, 'i').exec(block)?.[1];
  assert.ok(value, `--${name} not found`);
  return [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
};
const luminance = (color) => {
  const [r, g, b] = color.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

test('disabled Island buttons can be seen in light, dark and private', () => {
  const palettes = {
    light: body(':root'),
    dark: body(':root', css.indexOf('@media (prefers-color-scheme: dark)')),
    private: body(':root[data-theme="private"]'),
  };
  for (const rule of RULES) {
    const share = /[^-]color:\s*color-mix\(in srgb, var\(--text-dim\) (\d+)%, transparent\)/.exec(body(rule))?.[1] / 100;
    assert.ok(share > 0, `${rule} doesn't take a share of the dim ink`);
    for (const [name, palette] of Object.entries(palettes)) {
      const ink = token(palette, 'text-dim');
      for (const ground of ['surface', 'surface-raised']) {
        const surface = token(palette, ground);
        const drawn = ink.map((v, n) => v * share + surface[n] * (1 - share));
        const ratio = contrast(drawn, surface);
        assert.ok(ratio >= 1.8, `${rule} on ${name} ${ground}: ${ratio.toFixed(2)}:1`);
      }
    }
  }
});
