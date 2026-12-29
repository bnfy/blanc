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

// Shared identities belong to one Sync account. The runner unlinks every row when the account
// changes, but this half kept its own table of them, the open pages', the kept pages' and the
// saved records', and handed them back with the next push.
test('leaving a Sync account forgets every shared identity this half keeps', () => {
  assert.match(between('void DesktopSpaces::OnSyncEvent(', '    auto value = '),
      /if \(event == "account"\) \{Unlink\(\); return;\}/);
  const unlink = between('  void Unlink() {', '  void Loaded(');
  assert.match(unlink, /bindings_\.clear\(\); group_bindings_\.clear\(\); group_records_\.clear\(\);/);
  assert.match(unlink, /SetSharedTabId\(owner->browser, model->GetWebContentsAt\(i\), ""\);/);
  assert.match(unlink, /ClearWindowSharedGroups\(owner->browser\);/);
  // Pages of a Space kept without a window.
  assert.match(unlink, /SpaceHold::Get\(profile_\)[\s\S]*SetSharedTabId\(hold->window\(\), page, ""\);/);
  // By name, so a Space shared in the next account meanwhile still links.
  assert.match(unlink, /left_\.clear\(\);/);
  assert.match(unlink, /left_\.insert\(\*id\);/);
});

test('until the saved Spaces are unlinked too, no pass reads an identity from them', () => {
  const capture = between('  base::DictValue Capture(', '  void Unlink() {');
  // One pointer for what a saved capture names, null while it is still linked to the old one.
  assert.match(capture, /const bool left = Left\(old\);\s*const auto\* named = left \? nullptr : old;/);
  assert.match(capture, /if \(!model && !left\) \{/);
  assert.match(capture, /if \(!left\) \{\s*if \(!local\.empty\(\) && bindings_\.contains\(local\)\) shared = bindings_\.at\(local\);/);
  const loaded = between('  void Loaded(', '    Call("push",');
  assert.match(loaded, /if \(Left\(&row\)\) for \(const char\* key : \{"sharedId", "sharedLink"\}\) row\.Remove\(key\);/);
  // It ends by itself, once nothing listed is linked on disk or in the menu.
  assert.match(loaded, /if \(!left_\.empty\(\) && !AnyLeft\(\*records\)\) left_\.clear\(\);/);
});

// An open Space's record, or one set aside in a window, is kept as it is on disk through a pass.
// Showing the one set aside puts its record's identities on the pages, so they go with the link.
test('an open or set-aside Space that is no longer linked keeps no shared identity on disk', () => {
  const library = between('  void Library(const base::DictValue& value) {', '    unheld_ = std::move(unheld);');
  assert.match(library, /if \(open && !row\.contains\("sharedId"\) && !row\.contains\("recoveredFrom"\)\) ForgetIdentities\(record\);/);
  assert.ok(library.indexOf('ForgetIdentities(record)') < library.indexOf('record.Set("sharedCapture"'));
  assert.match(between('  static void ForgetIdentities(base::DictValue& record) {', '  static base::DictValue ToRecord('),
      /for \(const char\* key : \{"tabs", "groups"\}\)[\s\S]*entry\.GetDict\(\)\.Remove\("sharedId"\);/);
});
