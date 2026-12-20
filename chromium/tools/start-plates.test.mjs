// Over your image (owner, 2026-11-13): the widgets' glass tray and the
// footer's fade keep their ink at 4.5:1 or more over pure black and over pure
// white behind them, the two extremes any image can put there. Blur only
// averages the image, so it never makes the backdrop more extreme than these.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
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

// Pure Open Sea. Read the actual light-dark pairs and gradient stops so
// changing a CSS recipe changes the contrast calculation too.
const page = fs.readFileSync(new URL('../blanc/island/pages/pages.css', import.meta.url), 'utf8');
const rule = selector => page.split(selector + ' {')[1]?.split('}')[0] ?? '';
const timed = rule('.ledger-body[data-wallpaper-phase]:not([data-wallpaper-phase="custom"], [data-wallpaper-style])');
function pair(css, name) {
  const match = new RegExp(name + ': light-dark\\((#[a-f0-9]{6}), (#[a-f0-9]{6})\\);', 'i').exec(css);
  assert.ok(match, name);
  return match.slice(1);
}

test('each Pure Open Sea footer tint keeps its text at 5:1 in both schemes', () => {
  const inks = pair(timed, '--start-footer-ink');
  const tints = {
    dawn: ['#efe4d4', '#241d15'], day: ['#e3e4e0', '#1c2126'],
    dusk: ['#c8b2a4', '#271b17'], night: ['#9aa5b6', '#131922'],
  };
  for (const [phase, expected] of Object.entries(tints)) {
    const name = '--start-footer-tint-' + (phase === 'dawn' ? 'sunrise' : phase);
    const colors = pair(page, name);
    assert.deepEqual(colors, expected);
    const selector = `[data-wallpaper-phase="${phase}"]`;
    assert.ok(rule('.ledger-body' + selector).includes(`--start-footer-tint: var(${name});`));
    assert.ok(rule('.start-wallpaper-layer' + selector).includes(`--start-wallpaper-scrim: var(${name});`));
    colors.forEach((color, i) => {
      const ratio = contrast(hex(color), hex(inks[i]));
      assert.ok(ratio >= 5, `${phase} ${inks[i]} on ${color}: ${ratio}`);
    });
  }
});

test('Dusk subtext clears 4.6:1 over the upper sky and the veil fades at the horizon', () => {
  const dusk = rule('.start-wallpaper-layer[data-wallpaper-phase="dusk"]');
  const stops = [...dusk.matchAll(/rgba\(([^)]+)\) (\d+)%/g)]
    .map(([, rgba, position]) => [Number(position), ...rgba.split(',').map(Number)]);
  assert.deepEqual(stops, [[0, 28, 20, 22, 0.50], [52, 28, 20, 22, 0.38], [82, 28, 20, 22, 0.04]]);
  assert.match(dusk, /transparent 100%\)/);
  const [, white] = pair(timed, '--text');
  assert.equal(white, '#f8f2e8');
  assert.match(timed, /--text-dim: light-dark\([^;]+, var\(--text\)\);/);
  assert.match(timed, /\.bb-blocked \{ font-size: 13px;/);
  assert.match(page, /\.bb-blocked \{[^}]*color: var\(--text-dim\);/);
  // No bundled JS JPEG decoder. Use the design system §4.2 top and mid
  // sky samples, as in the approved wallpaper studio, without rounding.
  for (const [i, sky] of ['#907f82', '#c09c85'].entries()) {
    const ratio = contrast(hex(white), over(stops[i].slice(1), hex(sky)));
    assert.ok(ratio >= 4.6, `Dusk at ${stops[i][0]}%: ${ratio}`);
  }
});

test('the palette follows loaded phases, without overriding Private or other sources', () => {
  const js = fs.readFileSync(new URL('../blanc/island/pages/newtab.js', import.meta.url), 'utf8');
  const document = {body: {dataset: {}}, documentElement: {dataset: {}}};
  const context = {document, isPrivate: false, wallpaperState: {source: 'time-of-day'}};
  const apply = vm.runInNewContext('(' + js.match(/function applyWallpaperTheme\(\) \{[^]*?\n\}/)[0] + ')', context);
  const root = document.documentElement.dataset;
  for (const phase of ['day', 'dusk', 'night', 'dawn', 'night', undefined]) {
    document.body.dataset.wallpaperPhase = phase;
    apply();
    assert.equal(root.theme, ['dusk', 'night'].includes(phase) ? 'dark' : undefined, phase);
  }
  // A previous frame can still be on screen until the photo loads.
  document.body.dataset.wallpaperPhase = 'dusk';
  for (const source of ['custom', 'web-store', 'sunrise', 'color']) {
    context.wallpaperState = {source};
    apply();
    assert.equal(root.theme, undefined, source);
  }
  context.wallpaperState = {source: 'custom', style: 'light'};
  apply();
  assert.equal(root.theme, 'light');
  context.wallpaperState = {source: 'color', color: {paint: {fill: 'solid', ink: '#ffffff'}}};
  apply();
  assert.equal(root.theme, 'dark');
  context.isPrivate = true;
  context.wallpaperState = {source: 'time-of-day'};
  root.theme = 'private';
  apply();
  assert.equal(root.theme, 'private');
});

test('Dawn and Day keep a light mid-sky wash and a strong Dark or Private veil', () => {
  for (const [phase, mid, top] of [['dawn', '0.10', '0.72'], ['day', '0.14', '0.80']]) {
    const layer = `.start-wallpaper-layer[data-wallpaper-phase="${phase}"]`;
    assert.ok(rule(layer).includes(`--start-veil: ${top};`));
    const light = rule(':root:not([data-theme="private"]) ' + layer);
    assert.ok(light.includes(`rgb(from var(--canvas) r g b / ${mid}) 50%`));
  }
  assert.match(timed, /--start-tray: light-dark\([^;]+, rgba\(24, 20, 16, 0\.54\)\);/);
  assert.match(css, /\.bb-widget \{[^}]*background: var\(--start-tray\);[^}]*backdrop-filter: blur/);
});

// Private once kept the old warm browns under every theme, so Midnight's cool
// ink and navy Island sat on a brown page (beta.25, 2026-12-19).
test('a private Start Page takes every color from the theme, readable over the landscape', () => {
  const page = fs.readFileSync(new URL('../blanc/island/pages/pages.css', import.meta.url), 'utf8')
    .replace(/\/\*[^]*?\*\//g, '');
  const rules = [...page.matchAll(/([^{}]*\[data-theme="private"\] \.(?:ledger-body|start-wallpaper-layer)[^{}]*)\{([^{}]*)\}/g)]
    .filter(([, selector]) => !selector.includes(':not('));
  assert.ok(rules.length >= 4);
  for (const [, selector, body] of rules)
    assert.doesNotMatch(body, /#[0-9a-f]{3,8}\b|rgba\(/i, selector.trim());
  const body = rules.find(([, , text]) => text.includes('--start-static-tint'))[2];
  assert.match(body, /--start-static-tint: var\(--muted-surface\);/);
  assert.match(body, /--start-base-footer-ink: var\(--secondary\);/);
  const washes = [.../--start-wallpaper-overlay: ([^;]+);/.exec(body)[1]
    .matchAll(/rgb\(from var\(--canvas\) r g b \/ ([\d.]+)\)/g)].map(m => Number(m[1]));
  assert.equal(washes.length, 3);
  // The brightest band of start-page-sunrise.jpg (its 2560 x 1600 original,
  // averaged over 24 rows).
  const brightest = [255, 241, 216];
  const {visualThemes} = JSON.parse(fs.readFileSync(new URL('../../tokens/tokens.json', import.meta.url), 'utf8'));
  const themes = Object.entries(visualThemes).filter(([, theme]) => theme.privatePlanes);
  assert.equal(themes.length, 8);
  for (const [id, {dark, privatePlanes}] of themes) {
    const p = {...dark, ...privatePlanes};
    assert.ok(contrast(hex(p.secondary), hex(p.mutedSurface)) >= 4.5, id + ' footer');
    for (const wash of washes) {
      const back = over([...hex(p.canvas), wash], brightest);
      assert.ok(contrast(hex(p.ink), back) >= 7, `${id} ink at ${wash}`);
      const small = contrast(hex(p.secondary), back);
      assert.ok(small >= 4.5, `${id} small text at ${wash}: ${small.toFixed(2)}`);
    }
  }
});
