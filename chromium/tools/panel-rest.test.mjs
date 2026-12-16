// The ⌘L panel holds still while nothing changes (Blanc Beta 2.0.0-beta.14:
// a tab row's highlight flickered under a resting pointer). The host
// announced unchanged lists, the Spaces list about once a second and other
// devices' tabs and pages sent here every 5 seconds, and the panel rebuilt
// every row for each. tests/native-panel-rest.mjs checks it in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// The body of the listener registered with `browserAPI.<name>(`.
function listener(source, name) {
  const start = source.indexOf(`  window.browserAPI.${name}((`);
  assert.ok(start >= 0, `${name} has a listener`);
  return source.slice(start, source.indexOf('\n  });\n', start));
}

test('the panel ignores an announcement that repeats what it holds', () => {
  const overlay = read('blanc/island/overlay.js');
  const spaces = listener(overlay, 'onWorkspacesUpdated');
  assert.match(spaces, /^ {2}window\.browserAPI\.onWorkspacesUpdated\(\(payload\) => \{\n {4}if \(sameWorkspacesPayload\(payload\)\) return;\n/);
  // Pulled lists count too, so a repeat after a pull changes nothing either.
  assert.match(overlay, /function applyWorkspacesPayload\(payload\) \{\n {4}workspacesPayloadKey = JSON\.stringify\(payload \?\? null\);\n/);
  assert.match(listener(overlay, 'onRemoteTabsUpdated'), /\n {4}if \(JSON\.stringify\(devices\) === JSON\.stringify\(remoteDevices\)\) return;\n/);
  assert.match(listener(overlay, 'onSentToThisDeviceUpdated'),
    /\n {4}if \(JSON\.stringify\(Array\.isArray\(items\) \? items : \[\]\) === JSON\.stringify\(sentItems\)\) return;\n/);
});

test('a Shared Spaces pass that changes nothing saves and announces nothing', () => {
  const spaces = read('blanc/browser/ui/desktop_shared_spaces.inc');
  const library = spaces.slice(spaces.indexOf('  void Library(const base::DictValue& value) {'), spaces.indexOf('  static base::DictValue ToRecord('));
  const early = library.indexOf('if (!changed) { revision_ = revision; return; }');
  assert.ok(early > 0, 'Library returns before saving when nothing changed');
  assert.ok(early < library.indexOf('"sharedSave"'), 'before the save');
  assert.ok(early < library.indexOf('spacesChanged()'), 'before the announcement');
  assert.match(library, /bool changed = \(restored_ids && !restored_ids->empty\(\)\) \|\|\n\s+meta != profile_->GetPrefs\(\)->GetDict\(kSpacesMetaPref\);/);
  assert.match(library, /if \(!before \|\| \*before != \*replacement\.GetDict\(\)\.Find\("after"\)\) changed = true;/);
});
