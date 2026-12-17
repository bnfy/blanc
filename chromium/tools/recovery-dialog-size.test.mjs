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
