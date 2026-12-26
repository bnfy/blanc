// Reconstruct the desktop picker from the same snapshot as the fork.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

test('the Blanc 2 profile picker keeps native profile controls and the separate Glic logo', t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const dir = 'chrome/browser/resources/signin/profile_picker';
  const lane = JSON.parse(fs.readFileSync(path.join(root, 'lanes/desktop.json'), 'utf8'));
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-profile-picker-'));
  t.after(() => fs.rmSync(temp, {recursive: true, force: true}));
  const pristine = path.join(root, lane.upstreamDir, dir);
  fs.cpSync(pristine, path.join(temp, dir), {recursive: true});
  for (const patch of lane.patches) {
    const file = path.join(root, patch);
    if (fs.readFileSync(file, 'utf8').includes(' b/' + dir + '/'))
      execFileSync('git', ['apply', '--include=' + dir + '/*', file], {cwd: temp});
  }
  const file = 'profile_picker_main_view.html.ts';
  const template = fs.readFileSync(path.join(temp, dir, file), 'utf8');
  const original = fs.readFileSync(path.join(pristine, file), 'utf8');
  stripTypeScriptTypes(template);
  const controls = html => html.slice(html.indexOf('<h1 class="title"'));
  assert.equal(controls(template), controls(original));
  assert.match(template, /<div id="pickerLogo"[^?]*isGlicVersion\(\) \? html[^?]*src="picker_logo.svg"[^?]*<svg/);
  const mark = fs.readFileSync(path.join(root, 'blanc/island/icons/blanc-2.svg'), 'utf8');
  const shapes = svg => svg.match(/<(?:g |path )[^>]+>/g);
  assert.deepEqual(shapes(template), shapes(mark));
});
