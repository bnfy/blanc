// Exercise the actual Settings crop and confirmation handlers in a renderer.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));

function reconstruct(t) {
  const lane = JSON.parse(fs.readFileSync(path.join(root, 'lanes/desktop.json')));
  const dir = 'chrome/browser/resources/settings/people_page';
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-photo-'));
  t.after(() => fs.rmSync(temp, {recursive: true, force: true}));
  fs.cpSync(path.join(root, lane.upstreamDir, dir), path.join(temp, dir), {recursive: true});
  for (const patch of lane.patches) {
    const file = path.join(root, patch);
    if (fs.readFileSync(file, 'utf8').includes(' b/' + dir + '/manage_profile.')) {
      execFileSync('git', ['apply', '--include=' + dir + '/manage_profile.*', file], {cwd: temp});
    }
  }
  const read = ext => fs.readFileSync(path.join(temp, dir, 'manage_profile.' + ext), 'utf8');
  const html = read('html.ts');
  stripTypeScriptTypes(html);
  assert.match(html, /id="photoInput"[^>]*@change="\$\{this.onPhotoInputChange_\}"/);
  assert.match(html, /id="photoAction"[^>]*@click="\$\{this.onPhotoActionClick_\}"/);
  const code = read('ts');
  return stripTypeScriptTypes('class Picker {\n' +
      code.slice(code.indexOf('  private clearPhotoPreview_()'), code.indexOf('  private onProfileInfoChanged_(')) +
      '}');
}

test('a personal photo stays in preview until confirmation, and only the center square crosses WebUI', async t => {
  const code = reconstruct(t);
  const browser = await chromium.launch({chromiumSandbox: true,
    ...(fs.existsSync(chromium.executablePath()) ? {} : {channel: 'chrome'})});
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<input type="file"><button>Photo</button>');
  await page.addScriptTag({content: code + `
    const writes = [];
    const sendWithPromise = async (name, pixels) => {
      writes.push([name, pixels]);
      return !window.rejectSave;
    };
    const loadTimeData = {getString: name => name};
    const picker = new Picker();
    picker.photoRequest_ = 0;
    picker.$ = {photoInput: document.querySelector('input'), photoAction: document.querySelector('button')};
    async function select(file) {
      const dt = new DataTransfer();
      dt.items.add(file);
      picker.$.photoInput.files = dt.files;
      return picker.onPhotoInputChange_();
    }
    async function photo() {
      const canvas = document.createElement('canvas');
      canvas.width = 600;
      canvas.height = 200;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#00ff00';
      ctx.fillRect(200, 0, 200, 200);
      const blob = await new Promise(resolve => canvas.toBlob(resolve));
      return new File([blob], 'original.png', {type: blob.type});
    }
  `});
  const results = await page.evaluate(async () => {
    const file = await photo();
    await select(file);
    const pending = [picker.preview_.startsWith('data:image/png'), writes.length, picker.$.photoInput.value];
    picker.onPhotoSecondaryClick_();
    const cancelled = [picker.preview_, picker.pixels_, writes.length];
    const stale = select(file);
    picker.clearPhotoPreview_();
    await stale;
    const cleared = [picker.preview_, picker.pixels_, writes.length];
    for (const f of [new File(['invalid'], 'image.png', {type: 'image/png'}),
      new File(['<svg/>'], 'image.svg', {type: 'image/svg+xml'}),
      new File([new Uint8Array(12 * 1024 * 1024 + 1)], 'large.jpg', {type: 'image/jpeg'})]) {
      await select(f);
      if (picker.photoError_ !== 'blancPhotoInvalid' || picker.preview_ || writes.length) throw Error(f.name);
    }
    await select(file);
    window.rejectSave = true;
    await picker.savePhoto_(picker.pixels_);
    const failed = [picker.photoError_, Boolean(picker.preview_), picker.photoBusy_];
    window.rejectSave = false;
    picker.onPhotoActionClick_();
    await new Promise(resolve => setTimeout(resolve, 0));
    const raw = atob(writes[1][1]);
    const center = [writes[1][0], raw.length, [...raw.slice(0, 4)].map(c => c.charCodeAt(0)),
      [...raw.slice(-4)].map(c => c.charCodeAt(0)), picker.preview_, picker.pixels_];
    picker.onPhotoSecondaryClick_();
    return {pending, cancelled, cleared, failed, center, remove: writes[2]};
  });
  assert.deepEqual(results.pending, [true, 0, '']);
  assert.deepEqual(results.cancelled, ['', '', 0]);
  assert.deepEqual(results.cleared, ['', '', 0]);
  assert.deepEqual(results.failed, ['blancPhotoFailed', true, false]);
  assert.deepEqual(results.center, ['setBlancProfilePhoto', 144 * 144 * 4,
    [0, 255, 0, 255], [0, 255, 0, 255], '', '']);
  assert.deepEqual(results.remove, ['setBlancProfilePhoto', '']);
});

// Intercepting a file input in a renderer test bypasses WebContentsDelegate.
// The inherited delegate silently cancels choosers on embedded sheets.
test('only the top-level profile editor can open the Settings sheet file chooser', () => {
  const source = fs.readFileSync(path.join(root, 'blanc/browser/ui/blanc_prototype_ui.cc'), 'utf8');
  const sheet = source.split('class SettingsSheetDelegate : public content::WebContentsDelegate {')[1].split('\n};')[0];
  const handler = sheet.split('void RunFileChooser(')[1].split('\n  }')[0];
  for (const condition of ['frame != contents->GetPrimaryMainFrame()', '!SettingsSheetOwner(contents)',
    '!InSettingsSheet(frame->GetLastCommittedURL())', 'path() != "/manageProfile"',
    'params.mode != blink::mojom::FileChooserParams::Mode::kOpen']) {
    assert.ok(handler.includes(condition), condition);
  }
  assert.match(handler, /listener->FileSelectionCanceled\(\);\s*return;\s*}\s*FileSelectHelper::RunFileChooser\(/);
});
