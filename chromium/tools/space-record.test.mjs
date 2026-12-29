// The Shared Spaces pass rewrites a closed Space's record (desktop_shared_spaces.inc
// ToRecord). Anything a record's tab can hold must be written back, or the
// pass erases it: a pinned tab's home address was lost that way through
// 2.0.0-beta.25. tests/native-space-record.mjs checks it in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, 'blanc/browser/ui', file), 'utf8');
const between = (text, from, to) => {
  const start = text.indexOf(from), end = text.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `${from} was not found`);
  return text.slice(start, end);
};

test('a rewritten Space record keeps every field its tabs can hold', () => {
  const captured = read('blanc_prototype_ui.cc')
    .split('std::optional<base::DictValue> CaptureNativeSpace(').at(-1).split('\n}\n')[0];
  const arc = between(read('tab_import_controller.inc'), 'void TabImporter::ApplyArc(', 'if (!ValidSpace(record))');
  const imported = between(read('profile_import.inc'), 'std::optional<ImportedWindow> ConvertImportedWindow(', 'if (!ValidSpace(out.record))');
  const fields = new Set(['url', 'pinned', 'group']);
  for (const [, key] of captured.matchAll(/saved_tab\.Set\("(\w+)"/g)) fields.add(key);
  for (const [, key] of captured.matchAll(/tabs\.back\(\)\.GetDict\(\)\.Set\("(\w+)"/g)) fields.add(key);
  for (const [, key] of arc.matchAll(/tab\.Set\("(\w+)"/g)) fields.add(key);
  if (/\.Set\("title", title/.test(arc)) fields.add('title');
  for (const [, key] of imported.matchAll(/\btab\.Set\("(\w+)"/g)) fields.add(key);
  for (const known of ['pinnedHomeUrl', 'sharedId', 'sharedColdNavigation', 'deferredLink', 'inheritsDocumentPolicy', 'title']) {
    assert.ok(fields.has(known), `the writers were not read: ${known}`);
  }
  const rewritten = between(read('desktop_shared_spaces.inc'), '  static base::DictValue ToRecord(', '  void Navigate(');
  const tabs = rewritten.slice(rewritten.indexOf('for (size_t i = 0; i < urls->size(); ++i) {'), rewritten.indexOf('tabs.Append(std::move(tab));'));
  for (const field of fields) assert.ok(tabs.includes(`"${field}"`), `the pass drops ${field}`);
});

test('the import carries the names people gave their tabs, and the mark on restricted ones', () => {
  const source = read('profile_import.inc');
  assert.match(source, /row\.Set\("customTitle", text\)/);
  assert.match(source, /saved\.extra_data\[kTabNameKey\] = window->names\[i\]/);
  assert.match(source, /saved\.extra_data\[kInheritedDocumentPolicyKey\] = "1"/);
});
