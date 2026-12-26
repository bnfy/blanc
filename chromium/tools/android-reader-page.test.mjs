// Blanc for Android's reading page (blanc/android/pages/reader/), which runs the shared reader.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = file => fs.readFileSync(new URL(`../blanc/android/pages/reader/${file}`, import.meta.url), 'utf8');
const css = () => read('reader.css').replace(/\/\*[\s\S]*?\*\//g, '');

function adapter() {
  const sent = [];
  const root = new Map();
  const window = {};
  const context = vm.createContext({window, chrome: {send: (name, args) => sent.push([name, ...args])},
    document: {documentElement: {style: {setProperty: (name, value) => root.set(name, value)}}}});
  context.globalThis = context;
  vm.runInContext(read('reader-adapter.js'), context);
  const answer = (ok, value) => window.__blancReaderResolve(sent.at(-1)[1], ok, value);
  return {api: window.readerAPI, window, sent, root, answer};
}

const plain = value => JSON.parse(JSON.stringify(value));

test('each call reaches the browser by its own name and gets its answer', async () => {
  const {api, sent, answer} = adapter();
  for (const [call, method, args] of [
    [() => api.exit(), 'exit', []],
    [() => api.appearance({theme: 'dark', font: 'sans', size: 22, width: 'wide'}), 'appearance',
      [{theme: 'dark', font: 'sans', size: 22, width: 'wide'}]],
    [() => api.openLink('https://example.com/', 'background-tab'), 'openLink', ['https://example.com/', 'background-tab']],
  ]) {
    const result = call();
    assert.equal(sent.at(-1)[0], 'blancReader');
    assert.deepEqual(plain(sent.at(-1).slice(2)), [method, args]);
    answer(true, {method});
    assert.deepEqual(plain(await result), {method});
  }
  assert.equal(new Set(sent.map(call => call[1])).size, 3, 'each call has its own id');
});

test('a refused call answers null', async () => {
  const {api, answer} = adapter();
  const result = api.appearance({theme: 'neon'});
  answer(false, null);
  assert.equal(await result, null);
});

test('the page makes room for the Island on the edge it sits, from the start and when it moves', async () => {
  const {api, window, sent, root, answer} = adapter();
  const result = api.initialize();
  assert.deepEqual(plain(sent.at(-1).slice(2)), ['initialize', []]);
  answer(true, {sourceUrl: 'https://example.com/', island: {edge: 'bottom', inset: 72}});
  assert.equal((await result).sourceUrl, 'https://example.com/');
  assert.deepEqual([...root], [['--island-top', '0px'], ['--island-bottom', '72px']]);
  window.__blancReaderIsland({edge: 'top', inset: 60});
  assert.deepEqual([...root], [['--island-top', '60px'], ['--island-bottom', '0px']]);
});

test("the page has every element the shared script uses, and Blanc's three fonts", () => {
  const html = read('reader.html');
  const script = read('reader.js');
  const ids = [...script.matchAll(/getElementById\('(\w+)'\)/g)].map(m => m[1]).concat(['theme', 'font', 'size', 'width']);
  for (const id of new Set(ids)) assert.match(html, new RegExp(` id="${id}"`), id);
  assert.deepEqual([...html.matchAll(/name="reader-font" value="(\w+)"/g)].map(m => m[1]), ['serif', 'sans', 'mono']);
  assert.match(html, /id="size"[^>]*min="16" max="28" step="2"/);
});

test('the page may load only its own scripts, styles, fonts and pictures', () => {
  const policy = read('reader.html').match(/Content-Security-Policy" content="([^"]+)"/)[1];
  const directives = Object.fromEntries(policy.split(';').map(part => part.trim().split(/ (.*)/s).slice(0, 2)));
  assert.equal(directives['default-src'], "'none'");
  assert.deepEqual(Object.keys(directives).filter(name => directives[name] !== "'none'").sort(),
    ['font-src', 'img-src', 'script-src', 'style-src']);
  for (const name of ['font-src', 'img-src', 'script-src', 'style-src']) assert.equal(directives[name], "'self'", name);
  for (const name of ['base-uri', 'form-action']) assert.equal(directives[name], "'none'", `${name} has no default`);
});

test('no file names a remote address, an inline style or a font Blanc 2.0 dropped', () => {
  for (const file of ['reader.html', 'reader.css', 'reader-adapter.js']) {
    assert.doesNotMatch(read(file), /https?:|url\(\s*['"]?\/\//, file);
  }
  const html = read('reader.html').toLowerCase();
  for (const inline of ['<style', ' style=', '<script>']) assert.ok(!html.includes(inline), inline);
  for (const font of ['Allo', 'Source Serif 4', 'JetBrains Mono']) assert.ok(css().includes(font), font);
  assert.doesNotMatch(css(), /Instrument Sans|\bInter\b/);
});

test('every English word on the page comes from the catalog', () => {
  const catalog = JSON.parse(fs.readFileSync(new URL('../../copy/messages/en.json', import.meta.url), 'utf8'));
  for (const [, key, text] of read('reader.html').matchAll(/data-i18n="([\w.]+)">([^<]+)</g)) {
    assert.equal(text, catalog[key].message, key);
  }
  // The text after every tag that names no catalog entry.
  const bare = [...read('reader.html').matchAll(/<([^>]*)>([^<]*)/g)].filter(([, tag]) => !tag.includes('data-i18n=')).map(([, , text]) => text.trim()).join('');
  assert.equal(bare, '20', 'only the size readout');
});

// The colors each theme sets, read from the stylesheet.
function palettes() {
  const out = {};
  for (const [, theme, body] of css().matchAll(/:root(?:\[data-theme='(\w+)'\])? \{([^}]*--paper[^}]*)\}/g)) {
    out[theme || 'light'] = {...out.light, ...Object.fromEntries([...body.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(m => [m[1], m[2]]))};
  }
  return out;
}
const luminance = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('text stands out at 4.5:1 or more in every theme', () => {
  const themes = palettes();
  assert.deepEqual(Object.keys(themes).sort(), ['dark', 'light', 'sepia', 'system']);
  for (const [theme, colors] of Object.entries(themes)) {
    for (const back of ['paper', 'raised']) for (const ink of ['ink', 'muted', 'accent']) {
      const ratio = contrast(colors[ink], colors[back]);
      assert.ok(ratio >= 4.5, `${theme}: ${ink} on ${back} is ${ratio.toFixed(2)}`);
    }
  }
});

test("System follows the phone, with Dark's own colors", () => {
  const dark = css().match(/:root\[data-theme='dark'\] \{([^}]*)\}/)[1].trim();
  const system = css().match(/prefers-color-scheme: dark\) \{\s*:root\[data-theme='system'\] \{([^}]*)\}/)[1].trim();
  assert.equal(system.replace(/\s+/g, ' '), dark.replace(/\s+/g, ' '));
});
