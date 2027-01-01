// Reconstruct the desktop picker from the same snapshot as the fork.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

test('the Blanc 2 profile picker keeps native profile controls and the separate Glic logo', async t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const dir = 'chrome/browser/resources/signin/profile_picker';
  const native = 'chrome/browser/ui/webui/signin';
  const lane = JSON.parse(fs.readFileSync(path.join(root, 'lanes/desktop.json'), 'utf8'));
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-profile-picker-'));
  t.after(() => fs.rmSync(temp, {recursive: true, force: true}));
  const pristine = path.join(root, lane.upstreamDir, dir);
  fs.cpSync(pristine, path.join(temp, dir), {recursive: true});
  fs.cpSync(path.join(root, lane.upstreamDir, native), path.join(temp, native), {recursive: true});
  const dirs = [dir, native];
  for (const patch of lane.patches) {
    const file = path.join(root, patch);
    const diff = fs.readFileSync(file, 'utf8');
    if (dirs.some(d => diff.includes(' b/' + d + '/')))
      execFileSync('git', ['apply', ...dirs.map(d => '--include=' + d + '/*'), file], {cwd: temp});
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

  const read = (dir, name) => fs.readFileSync(path.join(temp, dir, name), 'utf8');
  const ui = read(native, 'profile_picker_ui.cc');
  await t.test('the picker only uses an already loaded regular profile for appearance', () => {
    assert.match(ui, /ProfileManager::GetLastUsedProfileIfLoaded\(\)/);
    assert.doesNotMatch(ui, /ProfileManager::GetLastUsedProfile\(/);
    assert.match(ui, /last && last->IsRegularProfile\(\)/);
    assert.match(ui, /blanc::PageVisualThemeId\(/);
    assert.match(ui, /prefs::kBrowserColorScheme/);
    const html = read(dir, 'profile_picker.html');
    for (const id of ['blancPickerScheme', 'blancPickerPalette']) {
      assert.ok(html.includes('$i18n{' + id + '}'));
      assert.ok(ui.includes('AddString("' + id + '",'));
    }
  });

  await t.test('each palette follows the same light and dark tokens as Settings', () => {
    const {visualThemes} = JSON.parse(fs.readFileSync(path.join(root, '../tokens/tokens.json'), 'utf8'));
    const css = read(dir, 'profile_picker_app.css');
    const roles = {canvas: 'canvas', ink: 'ink', secondary: 'secondary', card: 'surface',
      edge: 'separator', focus: 'accent'};
    // Chromium's color-hex-length rule requires the shortest equivalent form.
    const hex = color => color.toLowerCase().replace(/^#(.)\1(.)\2(.)\3$/, '#$1$2$3');
    for (const [id, {light, dark}] of Object.entries(visualThemes)) {
      const selector = id === 'champagne' ? ":host([app-mode_='regular-refreshed'])" :
          "&:host([data-palette='" + id + "'])";
      const rules = css.split(selector)[1]?.split('}')[0].split('&:host')[0] || '';
      for (const [role, key] of Object.entries(roles)) {
        const value = 'light-dark(' + hex(light[key]) + ', ' + hex(dark[key]) + ')';
        assert.ok(rules.includes('--blanc-' + role + ': ' + value), id + ' ' + role);
      }
    }
  });

  await t.test('the resolved photo or custom avatar takes precedence over the default mark', () => {
    const handler = read(native, 'profile_picker_handler.cc');
    const avatar = handler.slice(handler.indexOf('GetAvatarIconUrlAndAvatarRingStatus('),
        handler.indexOf('base::DictValue CreateProfileState('));
    assert.match(avatar, /GetAvatarIconWithType\(avatar_icon_size\)/);
    assert.match(avatar, /use_blanc_avatar && type == AvatarIconType::kPlaceholder\) \{\s+return \{"chrome:\/\/theme\/current-channel-logo@2x", false\}/);
    assert.match(avatar, /GetSizedAvatarIcon\(avatar,/);
    assert.ok(avatar.indexOf('AddLinearGradientRingToAvatar(') < avatar.indexOf('kPlaceholder'));
    assert.match(read(dir, 'profile_card.css'), /img\[src\^='chrome:\/\/theme\/current-channel-logo'\]/);
  });

  await t.test('the title, helper and Add button resolve in every profile language', () => {
    const {profiles} = JSON.parse(fs.readFileSync(path.join(root, 'blanc/settings-strings.json'), 'utf8'));
    const header = fs.readFileSync(path.join(root, 'blanc/common/settings_strings.h'), 'utf8');
    for (const key of ['PickerTitle', 'PickerSubtitle', 'PickerAdd']) {
      assert.ok(ui.includes('blanc::settings::' + key + '(locale)'));
      const fn = header.split(' ' + key + '(')[1].split('}')[0];
      const index = Number(fn.match(/ForLocale\(locale\)\[(\d+)\]/)[1]);
      for (const code of Object.keys(profiles.blancDefaultProfileName)) {
        const value = profiles['blanc' + key][code];
        const rows = header.split('kStrings_' + code.replace('-', '_') + ' = {{')[1].trim().split('\n');
        assert.equal(rows[index].trim(), '{"blanc' + key + '", u"' + value + '"},', code + ' ' + key);
      }
    }
  });
});
