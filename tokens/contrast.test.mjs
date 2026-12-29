import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
const spec = JSON.parse(read('tokens.json'));
const css = read('generated/visual-themes.css');
const ids = ['champagne', 'golden', 'monochrome', 'midnight', 'sage', 'terracotta', 'obsidian', 'muted-blues'];
const planes = ['canvas', 'paper', 'surface', 'mutedSurface'];

function palette(id, mode) {
  const suffix = mode === 'light' ? '' : `[data-theme="${mode}"]`;
  const selector = `:root[data-visual-theme="${id}"]${suffix} {`;
  const block = css.split(selector);
  assert.equal(block.length, 2, `expected one ${selector}`);
  const declarations = block[1].split('}')[0].matchAll(/--([\w-]+): ([^;]+);/g);
  return Object.fromEntries(Array.from(declarations, ([, key, value]) =>
    [key.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), value]));
}

function luminance(hex) {
  assert.match(hex, /^#[\dA-F]{6}$/i);
  const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
    const c = parseInt(pair, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('Blanc default, legacy profile names and Android CSS aliases', () => {
  assert.deepEqual(Object.keys(spec.visualThemes).sort(), [...ids].sort());
  assert.equal(spec.defaultVisualTheme, 'golden');
  assert.deepEqual(spec.visualThemeAliases, { neutral: 'monochrome', sunrise: 'golden' });
  assert.match(css, /:root:not\(\[data-visual-theme\]\),\s*:root\[data-visual-theme="golden"\]/);
  for (const [alias, id] of Object.entries(spec.visualThemeAliases)) {
    const selectors = css.split(`:root[data-visual-theme="${alias}"]`)[1].split('{')[0];
    assert.ok(selectors.includes(`[data-visual-theme="${id}"]`));
  }
  for (const { name } of spec.tokens.filter(t => t.name.startsWith('sunrise-'))) {
    assert.ok(css.includes(`--${name}: var(--`), name);
  }
});

test('the generated washes and edges follow section 3.3', () => {
  for (const id of ids) {
    for (const mode of ['light', 'dark', 'private']) {
      const c = palette(id, mode);
      const light = mode === 'light';
      const rgb = id === 'muted-blues' ? (light ? '73 91 114' : '185 199 217')
        : [1, 3, 5].map(i => parseInt(c.secondary.slice(i, i + 2), 16)).join(' ');
      assert.equal(c.subtleFill, `rgb(${rgb} / ${light ? 0.055 : 0.07})`);
      assert.equal(c.hairline, `rgb(${rgb} / 0.14)`);
      assert.equal(c.cardBorder, `rgb(${rgb} / ${light ? 0.09 : 0.14})`);
      const edge = { monochrome: c.separator, 'muted-blues': c.cardBorder }[id];
      assert.equal(c.raisedEdge, edge ?? `rgb(${rgb} / 0.18)`);
      assert.equal(c.cardShadow, `0 4px 12px rgb(0 0 0 / ${light ? 0.06 : 0.22})`);
      if (mode === 'private') assert.equal(c.privateEdge, `1px dashed ${c.raisedEdge}`);
    }
  }
});

for (const id of ids) {
  for (const mode of ['light', 'dark', 'private']) {
    test(`${id} ${mode} text contrast`, t => {
      const colors = palette(id, mode);
      const theme = spec.visualThemes[id];
      const source = mode === 'private' ? { ...theme.dark, ...theme.privatePlanes } : theme[mode];
      for (const [key, value] of Object.entries(source)) {
        assert.equal(colors[key], value ?? (key === 'rowHover' ? 'transparent' : 'initial'), key);
      }
      const failures = [];
      function check(fg, bg, minimum) {
        const a = luminance(colors[fg]), b = luminance(colors[bg]);
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < minimum) failures.push(`${fg} on ${bg}: ${ratio.toFixed(3)}:1 < ${minimum}:1`);
      }
      for (const bg of [...planes, 'selected', 'rowHover']) {
        // Muted Blues has no hover fill. Its underlying planes are checked directly.
        if (bg === 'rowHover' && id === 'muted-blues' && colors[bg] === 'transparent') continue;
        if (mode === 'private' && planes.includes(bg)) {
          assert.ok(luminance(colors[bg]) < luminance(theme.dark[bg]), `${bg} should deepen Dark`);
        }
        check('ink', bg, 4.5);
        check('secondary', bg, 3);
        check('glyph', bg, 3);
        check('accent', bg, 4.5);
      }
      check('onAccent', 'accent', 4.5);
      assert.deepEqual(failures, []);
    });
  }
}

test('system dark follows each explicit dark palette and leaves Private intact', () => {
  const system = css.split('@media (prefers-color-scheme: dark) {')[1];
  assert.ok(system);
  for (const id of ids) {
    const selector = `:root[data-visual-theme="${id}"]`;
    const declarations = (source, key) => source.split(key + ' {')[1].split('}')[0].trim().split(/\n\s*/);
    assert.deepEqual(declarations(system, selector + ':not([data-theme])'),
      declarations(css, selector + '[data-theme="dark"]'), id);
    assert.ok(css.includes(selector + ' [data-private="true"],'), id);
  }
  assert.match(system, /:root:not\(\[data-visual-theme\]\):not\(\[data-theme\]\),\s*:root\[data-visual-theme="golden"\]:not\(\[data-theme\]\)/);
});

// Blancmail MailThemeTokens.swift, blancPalette at 66308e9d. Keep this
// reference independent of generated browser artifacts.
test('Blanc matches Mail in both modes, including switches and secondary ink', () => {
  const roles = ['canvas', 'paper', 'surface', 'mutedSurface', 'selected', 'rowHover',
    'ink', 'secondary', 'glyph', 'accent', 'onAccent', 'toggleOn', 'separator'];
  const reference = {
    light: 'FCFCFB FCFCFB FFFFFF ECEEF0 E0E3E7 E9EBEE 231C11 605648 433B30 231C11 FFFFFF F04A0A D5D7DB',
    dark: '151411 151411 26241F 302D27 3A362F 2D2A24 F5EFE1 C9BEAD E1D8C8 FFBD56 151411 F04A0A 433F38',
  };
  assert.equal(spec.visualThemes.golden.name, 'Blanc');
  for (const [mode, values] of Object.entries(reference))
    assert.deepEqual(roles.map(key => spec.visualThemes.golden[mode][key]), values.split(' ').map(v => '#' + v));
});
