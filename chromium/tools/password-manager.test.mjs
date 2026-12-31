// Exercise the patched WebUI against Chromium's pinned templates.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

test('Blanc Password Manager', async t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const dir = 'chrome/browser/resources/password_manager';
  const lane = JSON.parse(fs.readFileSync(path.join(root, 'lanes/desktop.json'), 'utf8'));
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-password-manager-'));
  t.after(() => fs.rmSync(temp, {recursive: true, force: true}));
  const pristine = path.join(root, lane.upstreamDir, dir);
  fs.cpSync(pristine, path.join(temp, dir), {recursive: true});
  for (const patch of lane.patches) {
    const file = path.join(root, patch);
    if (fs.readFileSync(file, 'utf8').includes(' b/' + dir + '/')) {
      execFileSync('git', ['apply', '--include=' + dir + '/*', file], {cwd: temp});
    }
  }
  const read = name => fs.readFileSync(path.join(temp, dir, name), 'utf8');
  const original = name => fs.readFileSync(path.join(pristine, name), 'utf8');

  await t.test('drawer and toolbar use the same Blanc mark and switch at the same width', () => {
    const toolbar = read('toolbar.html.ts');
    const app = read('password_manager_app.html.ts');
    assert.match(toolbar, /slot="product-logo"[^>]+icon="passwords-icon:blanc"/);
    assert.match(app, /slot="header-icon"[^>]+icon="passwords-icon:blanc"/);
    const mark = fs.readFileSync(path.join(root, 'blanc/island/icons/blanc-2.svg'), 'utf8');
    const group = read('icons.html.ts').split('id="blanc"')[1].split('<g id=')[0];
    const shapes = svg => svg.match(/<(?:g |path )[^>]+>/g);
    assert.deepEqual(shapes(group), shapes(mark));
    const threshold = toolbar.match(/narrow-threshold="(\d+)"/)[1];
    for (const file of ['password_manager_app.ts', 'password_manager_app.css', 'toolbar.css']) {
      assert.ok(read(file).includes('(max-width: ' + threshold + 'px)'), file);
    }
  });

  await t.test('native event handlers and policy, import and authentication bindings survive', () => {
    const bindings = html => html.match(/(?:@[\w-]+|\?[\w-]+|\.innerHTML)="[^"]*"/g).sort();
    for (const file of ['toolbar.html.ts', 'password_manager_app.html.ts',
      'passwords_section.html.ts', 'checkup_section.html.ts']) {
      const html = read(file);
      stripTypeScriptTypes(html);
      assert.deepEqual(bindings(html), bindings(original(file)), file);
    }
    const passwords = read('passwords_section.html.ts');
    assert.match(passwords, /id="addPasswordButton"[^>]+passwordSavingBlockedByPolicy_/);
    assert.match(passwords, /id="importPasswords"[^>]+onImportPasswordsClick_[\s\S]*?\.innerHTML="[^"]+computeImportPasswordsText_/);
    const listAndDialogs = html => html.slice(html.indexOf('id="passwords" role="list"'));
    assert.equal(listAndDialogs(passwords), listAndDialogs(original('passwords_section.html.ts')));
  });

  await t.test('the neutral illustration leaves the native checkup results and alerts intact', () => {
    const file = 'checkup_section.html.ts';
    const checkup = read(file);
    assert.match(checkup, /bannerImage_ === 'checkup_result_banner_running' \? html/);
    const picture = html => html.match(/<picture>[\s\S]*?<\/picture>/)[0].replace(/\s+/g, ' ');
    assert.equal(picture(checkup), picture(original(file)));
    const results = html => html.slice(html.indexOf('id="checkupStatus"'));
    assert.equal(results(checkup), results(original(file)));
  });
});
