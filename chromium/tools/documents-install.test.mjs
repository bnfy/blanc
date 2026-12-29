// Exercise the same patch ordering as the desktop lane, including the older
// theme and updater patches which supply the controls that we restyle.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {stageInstallerWindow} from '../release/release.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const lane = JSON.parse(read('lanes/desktop.json'));

function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-documents-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  return dir;
}

test('desktop documents keep compact controls, keyboard focus and update actions', t => {
  const dir = scratch(t);
  const patch = 'patches/0172-blanc-documents-and-updates.patch';
  const targets = [...read(patch).matchAll(/^\+\+\+ b\/(.+)$/gm)].map(m => m[1]);
  const about = 'settings/about_page/about_page.html.ts';
  const resource = file => fs.readFileSync(path.join(dir, 'chrome/browser/resources', file), 'utf8');
  for (const file of targets) {
    assert.ok(file.endsWith('.css') || file === 'chrome/browser/resources/' + about);
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.copyFileSync(path.join(root, lane.upstreamDir, file), target);
  }
  let before;
  for (const name of lane.patches) {
    const source = read(name);
    const files = targets.filter(f => source.includes('+++ b/' + f + '\n'));
    if (!files.length) continue;
    if (name === patch) before = resource(about);
    execFileSync('git', ['apply', ...files.map(f => '--include=' + f), path.join(root, name)], {cwd: dir});
    if (name === patch) break;
  }

  const toolbar = resource('pdf/elements/viewer_toolbar.css');
  assert.match(toolbar, /@media \(min-width: 601px\) \{\s*#center::before \{[^}]*pointer-events: none/);
  assert.match(toolbar, /@media \(min-width: 880px\) and \(forced-colors: none\) \{\s*#title::before/);
  const thumbnail = resource('pdf/elements/viewer_thumbnail.css');
  assert.match(thumbnail, /:host\(:focus-visible\) #thumbnail \{[^}]*outline:/);
  assert.match(thumbnail, /forced-colors: active[\s\S]*border: 2px solid Highlight/);
  const header = resource('print_preview/ui/header.css');
  assert.match(header, /\.summary:not\(:empty\)/);
  assert.match(resource('print_preview/ui/button_strip.css'), /flex-wrap: wrap/);
  for (const css of [header, toolbar]) {
    const svg = css.match(/url\('data:image\/svg\+xml;base64,([^']+)'\)/);
    assert.ok(svg);
    assert.ok(Buffer.from(svg[1], 'base64').toString().includes(read('blanc/island/icons/blanc-2.svg').trim()));
  }

  const after = resource(about);
  assert.ok(after.includes('id="blancWordmark"') && after.indexOf('id="blancWordmark"') < after.indexOf('id="blancBetaUpdate"'));
  const bindings = html => html.match(/(?:@click|\?disabled|\?hidden|role|aria-live)="[^"]*"/g).sort();
  assert.deepEqual(bindings(after), bindings(before));
  for (const id of ['blancBetaUpdate', 'blancUpdate', 'blancWindowsCheck', 'relaunch']) {
    assert.ok(after.includes('id="' + id + '" class="action-button"'));
  }
});

test('installer and About lettering match the light and dark Blanc 2 sources', () => {
  execFileSync(process.execPath, [path.join(root, 'tools/install-art.mjs'), '--check']);
});

test('Finder drag-to-install layout is staged outside the stapled bundle', {skip: process.platform === 'win32'}, t => {
  const dir = scratch(t);
  const app = path.join(dir, 'Blanc Beta.app');
  fs.mkdirSync(app);
  stageInstallerWindow(dir);
  assert.deepEqual(fs.readdirSync(app), []);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['.DS_Store', '.background', 'Applications', 'Blanc Beta.app']);
  assert.equal(fs.readlinkSync(path.join(dir, 'Applications')), '/Applications');
  const layout = fs.readFileSync(path.join(dir, '.DS_Store'));
  for (const key of ['bwsp', 'icvltypeicnv', 'icvp', '/.background/background.tiff', '/Volumes/Blanc Beta']) {
    assert.ok(layout.includes(key), key);
  }
  assert.equal(layout.toString('latin1').match(/Ilocblob/g)?.length, 2);
  const art = fs.readFileSync(path.join(dir, '.background/background.tiff'));
  assert.deepEqual(art, fs.readFileSync(path.join(root, 'blanc/branding/beta/installer/background.tiff')));
  assert.equal(art.readUInt32BE(), 0x4d4d002a);
});
