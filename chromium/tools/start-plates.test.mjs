// Over your image (owner, 2026-11-13): the widgets' glass tray and the
// footer's fade keep their ink at 4.5:1 or more over pure black and over pure
// white behind them, the two extremes any image can put there. Blur only
// averages the image, so it never makes the backdrop more extreme than these.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const css = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)),
  '../blanc/island/pages/newtab-prototype.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = ([r, g, b, a], back) => [r, g, b].map((c, i) => c * a + back[i] * (1 - a));
const BACKS = [[0, 0, 0], [255, 255, 255]];

// Resolve the actual tray and footer recipes against each served palette.
const palettes = fs.readFileSync(new URL('../blanc/island/pages/visual-themes.css', import.meta.url), 'utf8');
const alpha = Number(/--start-tray: color-mix\(in srgb, var\(--surface-raised\) (\d+)%, transparent\);/.exec(css)?.[1]) / 100;
const dim = Number(/--start-tray-ink-dim: color-mix\(in srgb, var\(--secondary\) (\d+)%, var\(--ink\)\);/.exec(css)?.[1]) / 100;
const schemes = [...palettes.matchAll(/:root\[data-visual-theme="([\w-]+)"\](?:\[data-theme="(dark|private)"\])? \{([^{}]+)\}/g)]
  .map(([, id, mode, body]) => {
    const color = name => hex(new RegExp('--' + name + ': (#[a-f0-9]{6});', 'i').exec(body)[1]);
    const ink = color('ink');
    return {selector: id + ' ' + (mode ?? 'light'), tray: [...color('surface'), alpha], fade: color('paper'),
      inks: [['ink', ink], ['dim', over([...color('secondary'), dim], ink)], ['accent', color('accent')]]};
  });
const FADE_UNDER_TEXT = Number(/rgb\(from var\(--start-footer-fade\) r g b \/ ([\d.]+)\) var\(--start-footer-h/.exec(css)?.[1]);

test('every tray scheme is defined', () => {
  assert.equal(new Set(schemes.map(s => s.selector)).size, 24);
  assert.equal(css.match(/--start-tray:/g).length, 1);
  assert.match(css, /--start-tray-ink: var\(--ink\);/);
  assert.match(css, /--start-tray-accent: var\(--accent\);/);
  assert.match(css, /--start-footer-fade: var\(--paper\);/);
  assert.ok(alpha > 0 && alpha < 1 && dim > 0 && dim < 1);
  assert.ok(FADE_UNDER_TEXT >= 0.5, `footer fade under its text: ${FADE_UNDER_TEXT}`);
});

test('tray inks keep 4.5:1 over any backdrop', () => {
  const failures = [];
  for (const s of schemes) for (const back of BACKS) for (const [name, value] of s.inks) {
    const ratio = contrast(value, over(s.tray, back));
    if (ratio < 4.5) failures.push(`${s.selector} ${name} over ${back[0] ? 'white' : 'black'}: ${ratio.toFixed(2)}`);
  }
  assert.deepEqual(failures, []);
});

test('the footer fade keeps its ink at 4.5:1 over any backdrop', () => {
  const failures = [];
  for (const s of schemes) for (const back of BACKS) for (const [where, alpha] of [['footer', FADE_UNDER_TEXT]]) {
    const ink = s.inks.find(([name]) => name === 'dim')[1];
    const ratio = contrast(ink, over([...s.fade, alpha], back));
    if (ratio < 4.5) failures.push(`${s.selector} ${where} over ${back[0] ? 'white' : 'black'}: ${ratio.toFixed(2)}`);
  }
  assert.deepEqual(failures, []);
});
