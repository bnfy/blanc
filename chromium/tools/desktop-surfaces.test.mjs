// Exercise the shipped combination of the original branding patches and Blanc 2.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const modal = 'chrome/browser/resources/default_browser/default_browser_modal';
const reader = 'chrome/browser/resources/side_panel/read_anything';
const net = 'components/neterror/resources';
const lane = JSON.parse(read('lanes/desktop.json'));
const patches = lane.patches.filter(file => /\/(0109|0136|0171)-/.test(file));
const targets = patch => [...read(patch).matchAll(/^\+\+\+ b\/(.+)$/gm)].map(m => m[1]);

function apply() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-reader-'));
  try {
    const files = new Set(patches.flatMap(targets));
    for (const file of files) {
      const target = path.join(dir, file);
      fs.mkdirSync(path.dirname(target), {recursive: true});
      fs.copyFileSync(path.join(root, lane.upstreamDir, file), target);
    }
    for (const patch of patches) {
      execFileSync('git', ['apply', path.join(root, patch)], {cwd: dir});
    }
    return Object.fromEntries([...files].map(f => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

const files = apply();
const mark = read('blanc/island/icons/blanc-2.svg');
const drawing = mark.slice(mark.indexOf('<g stroke'), mark.indexOf('</svg>')).trim();

test('the two default-browser layouts use local art and keep the themed actions reachable', () => {
  const css = files[`${modal}/app.css`];
  assert.match(css, /content: url\('header_background\.svg'\)/);
  assert.match(css, /--color-button-background-prominent: var\(--color-sys-on-surface\)/);
  assert.match(css, /#button-row \{[^}]*flex-wrap: wrap/);
  assert.match(files[`${modal}/default_browser_modal.css`], /overflow: auto/);
  for (const name of ['header_background', 'settings_illustration']) {
    assert.ok(files[`${modal}/${name}.svg`].includes(drawing));
  }
  assert.match(files[`${modal}/settings_illustration.svg`], /Make Blanc Beta your default browser/);
});

test('Reader Mode keeps reading preferences, print rules and line focus independent of the mark', () => {
  const app = files[`${reader}/app/app.css`];
  const toolbar = files[`${reader}/app/read_anything_toolbar.css`];
  for (const setting of ['font-family', 'letter-spacing', 'line-height']) {
    assert.ok(app.includes(`${setting}: var(--${setting})`));
  }
  const print = css => css.slice(css.indexOf('@media print'));
  assert.equal(print(app), print(read(`upstream/${reader}/app/app.css`)));
  assert.match(toolbar, /@media screen and \(min-width: 520px\) and \(forced-colors: none\)/);
  assert.match(toolbar, /#toolbarContainer:not\(:has\(#line-focus-off\)\)/);
  assert.ok(toolbar.includes(Buffer.from(mark).toString('base64')));
});

test('the redesign stays out of warning pages, profile logos and browser action handlers', () => {
  for (const file of targets(patches.at(-1))) {
    assert.ok(file.startsWith(modal + '/') || file.startsWith(reader + '/') ||
        file.startsWith(net + '/'), file);
    assert.ok(/\.(css|svg)$/.test(file) || file === net + '/neterror.ts', file);
  }
  const css = files[`${net}/neterror.css`];
  const art = css.match(/data:image\/svg\+xml;base64,([\w+/=]+)/);
  assert.ok(Buffer.from(art[1], 'base64').toString().includes(drawing));
  assert.match(css, /html\[subframe\] #main-frame-error \{\s*display: none/);
});

test('offline skips only a repeated summary and retains the message for embedded frames', () => {
  // Run the real template with a string tag in place of Lit. Count the bindings
  // in both frames, including when a DNS probe changes the error.
  const source = stripTypeScriptTypes(files[`${net}/neterror.ts`].replace(/^import .*;$/gm, ''));
  const window = {};
  window.top = window;
  const getHtml = vm.runInNewContext(source + '\ngetHtml', {
    window, document: {addEventListener() {}}, html: String.raw, assert,
  });
  const data = {heading: {msg: 'No internet'}, errorCode: 'ERR_INTERNET_DISCONNECTED'};
  const render = summary => getHtml({...data, summary}, false).split('<div id="sub-frame-error">');
  const [main, embedded] = render(data.heading);
  assert.equal(main.match(/No internet/g).length, 1);
  assert.match(embedded, /No internet/);
  assert.match(main, /ERR_INTERNET_DISCONNECTED/);
  assert.match(render({msg: 'Check the connection'})[0], /Check the connection/);
  assert.equal(render(undefined).length, 1);
});
