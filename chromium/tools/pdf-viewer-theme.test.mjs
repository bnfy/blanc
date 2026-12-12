// Inspect the regular PDF extension after applying desktop patch 0137.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const patch = 'patches/0137-blanc-pdf-viewer-theme.patch';
const pdf = 'chrome/browser/resources/pdf/';
const {champagne, obsidian} = JSON.parse(read('../tokens/tokens.json')).visualThemes;

function applyPatch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-pdf-'));
  try {
    const files = [...read(patch).matchAll(/^\+\+\+ b\/(.+)$/gm)].map(m => m[1]);
    for (const file of files) {
      assert.ok(file.startsWith(pdf), file);
      assert.doesNotMatch(file, /print|icons\.html|manifest\.json|pdf_viewer_shared_style|index\.css/);
      const target = path.join(dir, file);
      fs.mkdirSync(path.dirname(target), {recursive: true});
      fs.copyFileSync(path.join(root, 'upstream', file), target);
    }
    execFileSync('git', ['apply', path.join(root, patch)], {cwd: dir});
    return Object.fromEntries(files.map(file =>
      [file.slice(pdf.length), fs.readFileSync(path.join(dir, file), 'utf8')]));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

const patched = applyPatch();
const html = patched['index.html'];
const viewer = patched['pdf_viewer.css'];
const element = name => patched[`elements/${name}.css`];
const shared = element('pdf_shared');
const toolbar = element('viewer_toolbar');
const css = Object.entries(patched).filter(([name]) => name.endsWith('.css'))
    .map(([, source]) => source).join('\n');
const colors = Object.fromEntries([...(html + css).matchAll(/--viewer-([\w-]+): (#[\da-f]+);/gi)]
    .map(([, name, value]) => [name, value]));

test('the regular viewer packages the existing Allo sheet with or without optimization', () => {
  const gn = patched['BUILD.gn'];
  const build = gn.split('if (optimize)')[0];
  assert.match(build, /extra_grdp_deps = \[[^\]]*":build_allo_grdp"/);
  assert.match(build, /extra_grdp_files = \[[^\]]*"\$target_gen_dir\/allo_resources\.grdp"/);
  const font = gn.match(/generate_grd\("build_allo_grdp"\) \{([^}]+)\}/)[1];
  assert.match(font, /input_files_base_dir = rebase_path\("\/\/blanc\/error_pages", "\/\/"\)/);
  assert.match(font, /input_files = \[ "allo-error-pages\.css" \]/);
  assert.match(font, /resource_path_prefix = "pdf"/);
  assert.match(font, /out_grd = "\$target_gen_dir\/allo_resources\.grdp"/);
  assert.match(read('blanc/error_pages/allo-error-pages.css'), /@font-face\s*\{\s*font-family: "Allo";\s*src: url\("data:font\/woff2;base64,/);
  assert.doesNotMatch(read(patch), /data:font/);
  assert.match(html, /<link rel="stylesheet" href="allo-error-pages\.css">/);
  assert.match(html, /body \{[^}]*font-family: "Allo", system-ui, sans-serif;/);
  assert.match(html, /font-feature-settings: "clig" 0, "calt" 0, "tnum" 1;/);
  for (const sheet of [toolbar, shared]) {
    for (const setting of ['family', 'feature-settings', 'variation-settings']) {
      assert.ok(sheet.includes(`font-${setting}: inherit;`));
    }
  }
});

test('the dark viewer palette uses only Obsidian and Champagne in both appearances', () => {
  const t = champagne.dark;
  assert.deepEqual(colors, {
    canvas: t.canvas, 'pdf-toolbar-background-color': obsidian.dark.surface,
    'side-background-color': t.surface, field: t.mutedSurface, ink: t.ink,
    secondary: t.secondary, glyph: t.glyph, accent: t.accent, 'on-accent': t.onAccent,
    'border-color': t.separator, 'text-annotation-active-color': champagne.light.accent,
  });
  assert.match(element('shared_vars'), /html:not\(\[is-print-preview\]\)/);
  assert.doesNotMatch(css, /#1a73e8|google-blue|var\(--cr-fallback-color-(?:inverse-)?primary|Roboto|prefers-color-scheme/i);
  assert.match(viewer, /--cr-fallback-color-primary: var\(--viewer-accent\);/);
  const changes = read(patch).split('\n').filter(line => line.startsWith('+')).join('\n');
  assert.doesNotMatch(changes.replace(/--viewer-[\w-]+: #[\da-f]+;|rgb\(0 0 0 \/ 22%\)/gi, ''),
      /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|color)\(|\bblue\b/i);
  assert.match(toolbar, /background-color: var\(--viewer-pdf-toolbar-background-color\)/);
  assert.match(toolbar, /--cr-progress-active-color: var\(--viewer-accent\)/);
  assert.match(element('viewer_pdf_sidenav'), /--sidenav-selected-tab-color: var\(--viewer-accent\)/);
  assert.match(shared, /--cr-menu-background-color: var\(--viewer-side-background-color\)/);
  assert.match(shared, /--md-select-option-bg-color: var\(--viewer-side-background-color\)/);
  for (const [, name] of css.matchAll(/var\((--viewer-[\w-]+)\)/g)) {
    assert.ok(css.includes(name + ':'), name);
  }
});

test('page gutters use the same opaque canvas as the document, with the native fallback', () => {
  assert.match(html, /background-color: var\(--viewer-canvas\)/);
  const ts = patched['pdf_viewer.ts'];
  const body = ts.match(/getBackgroundColor\(\): number \{([\s\S]+?)\n  \}/)[1];
  const background = value => runInNewContext(`(() => {${body}})()`, {
    document: {documentElement: {}}, BACKGROUND_COLOR: 0xff282828,
    getComputedStyle: () => ({getPropertyValue: key => key === '--viewer-canvas' ? value : ''}),
  });
  assert.equal(background(' ' + colors.canvas), Number('0xff' + colors.canvas.slice(1)));
  for (const value of ['', 'transparent', '#123']) assert.equal(background(value), 0xff282828);
});

test('one-pixel focus stays separate from thumbnail selection', () => {
  assert.match(element('shared_vars'), /--viewer-icon-focus-outline-color: var\(--viewer-accent\)/);
  assert.match(viewer, /#content-focus-rectangle \{\s*border: 1px solid var\(--viewer-accent\)/);
  assert.match(toolbar, /viewer-page-selector::part\(input\):focus,\s*input:focus \{\s*outline: 1px solid/);
  for (const selector of ['cr-icon-button:focus-visible', '.dropdown-item:focus-visible', '.md-select:focus']) {
    assert.ok(shared.includes(selector));
  }
  for (const sheet of [shared, element('viewer_bookmark'), element('viewer_attachment'),
    element('viewer_thumbnail'), element('ink_color_selector')]) {
    assert.match(sheet, /:focus[^{}]*\{\s*outline: 1px solid var\(--viewer-icon-focus-outline-color\)/);
  }
  assert.doesNotMatch(css, /^\s*outline: (?!none;|1px solid)|-webkit-focus-ring-color/m);
  assert.match(element('viewer_thumbnail'), /\[is-active\]\) #thumbnail \{\s*box-shadow: 0 0 0 1px var\(--viewer-accent\)/);
  assert.match(element('viewer_thumbnail'), /:focus-visible\) #thumbnail \{[^}]*outline-offset: 4px;/);
});

function contrast(a, b) {
  function luminance(hex) {
    const [r, g, b] = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255)
        .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test('text, glyphs, selection, progress and focus meet the contrast thresholds', () => {
  for (const bg of ['canvas', 'pdf-toolbar-background-color', 'side-background-color', 'field', 'border-color']) {
    for (const fg of ['ink', 'secondary', 'accent', 'glyph']) {
      assert.ok(contrast(colors[fg], colors[bg]) >= (fg === 'glyph' ? 3 : 4.5), `${fg} on ${bg}`);
    }
  }
  assert.ok(contrast(colors['on-accent'], colors.accent) >= 4.5);
  assert.ok(contrast(colors['text-annotation-active-color'], champagne.light.surface) >= 3);
});
