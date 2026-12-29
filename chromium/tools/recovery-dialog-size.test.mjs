// A dialog the fork opens without a parent window must never ask the window
// system for a maximum size smaller than its minimum (December 17, 2026).
//
// On Linux an unparented DialogDelegate gets no bubble frame
// (DialogDelegate::CanSupportCustomFrame), so its maximum comes from the
// contents view: a views::Label reports its unwrapped one-line size, and
// DialogClientView adds only the button row. With set_fixed_width() the text
// wraps, so the minimum is taller than that maximum. GNOME's Mutter answers
// xdg_toplevel.set_min_size(440, 202) + set_max_size(671, 175) with
// "Invalid min/max size" and disconnects Blanc, which then aborts. Seen with
// "Blocking is unavailable" on the 160 and 161 Linux Prototypes.
import assert from 'node:assert/strict';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import test from 'node:test';

const root = new URL('../blanc/', import.meta.url);
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const ui = read('../blanc/browser/ui/blanc_prototype_ui.cc');

function sources(dir) {
  return readdirSync(dir).flatMap(name => {
    const url = new URL(name, dir);
    if (statSync(url).isDirectory()) return sources(new URL(`${name}/`, dir));
    return /\.(cc|mm|h)$/.test(name) ? [url] : [];
  });
}

// The body of the function that holds `index`, from its opening line.
function enclosingFunction(text, index) {
  const start = text.lastIndexOf('\n}\n', index);
  const end = text.indexOf('\n}\n', index);
  return text.slice(start < 0 ? 0 : start + 3, end < 0 ? text.length : end + 2);
}

const parentless = /CreateDialogWidget\(\s*[\w.()]+,\s*gfx::NativeWindow\(\)/g;

test('the recovery contents report no maximum, so only the minimum reaches the window', () => {
  const start = ui.indexOf('class RecoveryDialogText final : public views::Label');
  assert.ok(start >= 0, 'RecoveryDialogText is defined');
  const body = ui.slice(start, ui.indexOf('END_METADATA', start));
  assert.match(body, /METADATA_HEADER\(RecoveryDialogText, views::Label\)/);
  // 0 x 0 is "no maximum" all the way down: DialogClientView adds the button
  // row only to a nonzero height, the Linux frames keep 0 as 0, and Wayland
  // sends no limit for it.
  assert.match(body, /gfx::Size GetMaximumSize\(\) const override \{ return gfx::Size\(\); \}/);
  assert.match(body, /SetMultiLine\(true\);/);
  assert.match(body, /SetHorizontalAlignment\(gfx::ALIGN_LEFT\);/);
  assert.match(body, /SetBorder\(views::CreateEmptyBorder\(gfx::Insets\(24\)\)\);/);
  assert.match(ui, /BEGIN_METADATA\(RecoveryDialogText\)\nEND_METADATA/);
});

test('both recovery dialogs use those contents and stay a fixed, unresizable size', () => {
  for (const name of ['ShowBlockerRecovery', 'ShowSessionRecovery']) {
    const start = ui.indexOf(`base::OnceClosure ${name}() {`);
    assert.ok(start >= 0, `${name} is defined`);
    const body = ui.slice(start, ui.indexOf('\n}\n', start));
    assert.match(body, /dialog->set_fixed_width\(440\);/, name);
    assert.match(body, /dialog->SetContentsView\(std::make_unique<RecoveryDialogText>\(/, name);
    assert.doesNotMatch(body, /std::make_unique<views::Label>/, name);
    assert.doesNotMatch(body, /SetCanResize\(true\)|SetCanMaximize\(true\)/, name);
    assert.match(body, /CreateDialogWidget\(\s*dialog\.get\(\), gfx::NativeWindow\(\), gfx::NativeView\(\)\)/, name);
  }
});

test('every parentless dialog in the fork takes contents without a maximum', () => {
  const found = [];
  for (const url of sources(root)) {
    const text = readFileSync(url, 'utf8');
    for (const match of text.matchAll(parentless)) {
      const body = enclosingFunction(text, match.index);
      found.push(url.pathname.slice(root.pathname.length));
      assert.match(body, /SetContentsView\(std::make_unique<RecoveryDialogText>\(/,
        `${url.pathname.slice(root.pathname.length)}: a parentless dialog has no bubble frame on Linux, ` +
        'so its contents must report no maximum (see RecoveryDialogText)');
    }
  }
  assert.ok(found.length >= 2, `found the recovery dialogs (${found.length})`);
});

test('the Mutter check reads the dialog\'s size limits from a Wayland trace', async () => {
  const {toplevelSizes, protocolErrors} = await import('../tests/native-recovery-dialog.mjs');
  const trace = limits => [
    '[1.0]  -> xdg_toplevel#51.set_title("example.com - Blanc")',
    '[1.1]  -> xdg_toplevel#51.set_min_size(500, 80)',
    '[1.2]  -> xdg_toplevel#51.set_max_size(0, 0)',
    '[2.0]  -> xdg_toplevel#73.set_title("Blocking is unavailable")',
    ...limits].join('\n');
  // What the 160 and 161 Prototypes sent before the fix (VM trace, December 17, 2026).
  const before = trace(['[2.1]  -> xdg_toplevel#73.set_min_size(440, 202)', '[2.2]  -> xdg_toplevel#73.set_max_size(671, 175)',
    '[2.3] {Display Queue} wl_display#1.error(wl_surface#56, 4, "Invalid min/max size")']);
  assert.deepEqual(toplevelSizes(before).invalid, ['max 671x175 < min 440x202']);
  assert.equal(protocolErrors(before).length, 1);
  const after = trace(['[2.1]  -> xdg_toplevel#73.set_min_size(440, 202)', '[2.2]  -> xdg_toplevel#73.set_max_size(0, 0)']);
  assert.deepEqual(toplevelSizes(after), {toplevel: '73', calls: ['min 440x202', 'max 0x0'], invalid: []});
  assert.deepEqual(protocolErrors(after), []);
  assert.equal(toplevelSizes(trace([])).calls.length, 0);
  assert.equal(toplevelSizes('no dialog here'), null);
});

test('without window titles, the Mac check takes the one small window beside the browser window', async () => {
  const {dialogByShape} = await import('../tests/native-recovery-dialog.mjs');
  const browser = {name: null, layer: 0, size: [1200, 924]}, dialog = {name: null, layer: 0, size: [448, 188]};
  // What the Mac Studio's agent saw for the Prototype before the fix (December 17, 2026).
  assert.deepEqual(dialogByShape([dialog, browser]), [{size: [448, 188]}]);
  assert.deepEqual(dialogByShape([browser]), []);
  assert.deepEqual(dialogByShape([browser, {name: null, layer: 3, size: [448, 188]}]), [], 'a floating layer is not the dialog');
  assert.deepEqual(dialogByShape([{...browser, name: 'Example Domain'}, dialog]), [], 'with titles, only the title counts');
});
