// The browser's half of Shared Spaces on the desktop (desktop_shared_spaces.inc) lives inside
// the UI translation unit and runs only in a build, so these read its shape. Each rule here
// was a fault found by reading on December 24, 2026; none was seen on a build.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const source = fs.readFileSync(fileURLToPath(new URL('../blanc/browser/ui/desktop_shared_spaces.inc', import.meta.url)), 'utf8');
const between = (from, to) => {
  const start = source.indexOf(from), end = source.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `expected ${from} … ${to}`);
  return source.slice(start, end);
};

// The pass over the Spaces list stopped at the first row it could not turn into a valid
// record (a Space with a page that is neither a web page nor the Start Page, or with more
// than 500 tabs). Every later Space, and the menu, then never updated on this computer.
test('one Space the fork cannot hold no longer stops the pass for the others', () => {
  const rows = between('    for (const auto& value_row : *rows) {', '    // A remote tombstone removes only a closed linked entry from the menu.');
  assert.doesNotMatch(rows, /\breturn;/, 'a row that is skipped must not end the whole pass');
  assert.match(rows, /if \(!value_row\.is_dict\(\)\) continue;/);
  assert.match(rows, /!row\.FindList\("urls"\)\) continue;/);
  assert.match(rows, /if \(!ValidSpace\(record\)\) \{ unheld\.Set\(\*id, row\.Clone\(\)\); continue; \}/);
  // A skipped row is still in the list, so the step after it never reads the Space as deleted.
  assert.match(between('    // A remote tombstone removes only a closed linked entry from the menu.', '    const int revision ='),
      /const bool present = std::ranges::any_of\(\*rows,/);
});

// The runner waits 15 seconds for each row it hands a window. A window that closed while
// its row was on the way got no answer at all.
test('a change for a window that has closed is refused at once, not left to time out', () => {
  const events = between('void DesktopSpaces::OnSyncEvent(', '    if (event == "desktop-spaces-layout") {');
  assert.match(events, /if \(!owner\) \{\s*(\/\/[^\n]*\n\s*)*if \(event == "desktop-spaces-row"\)\s*Acknowledge\(\*window, \*space, value->FindInt\("token"\)\.value_or\(0\), false\);\s*return;\s*\}/);
  // Acknowledge answers the runner itself when there is no window to capture.
  assert.match(between('  void Acknowledge(', '    if (const auto* old = disk_.FindDict(space))'),
      /if \(!ok \|\| !record\) \{\s*blanc::SyncCall\("desktop\.spaces\.rowDone"/);
});

// Saving the Spaces menu sent every Space's name, color and symbol to the runner, which
// stamps any value that differs from the shared one as a new edit. A name another device had
// just changed, not yet shown here, was put back by an unrelated save.
test('the Spaces menu sends only the name, color or symbol that this save changed', () => {
  const metadata = between('  void Metadata(const base::DictValue& next) {', '    refreshed_ = base::TimeTicks();');
  assert.match(metadata, /const auto\* old_item = old_items->FindDict\(id\);\s*if \(!value\.is_dict\(\) \|\| !old_item\) continue;/);
  assert.match(metadata, /const auto\* old_entry = old_item->FindString\(key\);/);
  assert.match(metadata, /if \(entry && entry->size\(\) <= 120 && \(!old_entry \|\| \*old_entry != \*entry\)\) patch\.Set\(key, \*entry\);/);
});

// Found in review of the fix above: the browser's next push is the runner's whole list, so a
// skipped Space left out of it was added back by the runner under a new id, pass after pass.
test('a Space the fork cannot hold goes back to the runner as it came', () => {
  assert.match(source, /unheld_ = std::move\(unheld\);/);
  const push = between('    base::ListValue rows, windows;', '    Call("push",');
  assert.match(push, /if \(unheld_\.contains\(id\.GetString\(\)\)\) continue;/);
  assert.match(push, /for \(auto \[id, row\] : unheld_\) rows\.Append\(row\.Clone\(\)\);/);
});

// A change is sent only by the save that made it, so one the runner never took is sent again.
test('a Space change the runner did not take is sent again', () => {
  const send = between('  void SendMetadata(std::string args, int attempt) {', '  base::FilePath Path() const');
  assert.match(send, /if \(ok \|\| !self \|\| attempt >= 3\) return;/);
  assert.match(send, /&DesktopSpaces::SendMetadata, self, std::move\(args\), attempt \+ 1\)/);
  assert.doesNotMatch(between('  void Metadata(const base::DictValue& next) {', ' private:'), /Call\("metadata"/);
});
