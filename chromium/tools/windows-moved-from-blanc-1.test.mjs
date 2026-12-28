// After a move, Windows opens links with Blanc 1's link type, "BlancURL". Blanc
// 2 knows it is the default browser only if the command it finds there is the
// one it would write itself (patch 0175), so the two spellings must agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const patch = read('../patches/0175-blanc-windows-moved-from-blanc-1.patch');

test('the move installer writes the link command the way Chromium does', () => {
  const written = /WriteRegStr HKCU "\$\{LINKS\}\\shell\\open\\command" "" '"\$blanc2" (.+)'/.exec(read('../windows/move/blanc-2-move.nsi'))?.[1];
  const chromium = read('../upstream/chrome/installer/util/shell_util.cc');
  assert.match(chromium, /GetChromeShellOpenCmd\(\s*const base::FilePath& chrome_exe\) \{\s+return base::CommandLine\(chrome_exe\)\.GetCommandLineStringForShell\(\);/);
  assert.equal(written, '--single-argument %1'); // what GetCommandLineStringForShell() appends
});

test('only the stable browser treats Blanc 1\'s link type as its own', () => {
  const added = patch.split('\n').filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
  assert.equal(added.match(/#if /g).length, added.match(/#if defined\(BLANC_WIN_TAB_HANDOFF_SCHEME\)/g).length);
  assert.match(read('../patches/0164-blanc-windows-tab-handoff-link.patch'), /#if defined\(BLANC_WIN_UPDATE_CHANNEL\)\n\+#define BLANC_WIN_TAB_HANDOFF_SCHEME/);
  assert.match(added, /BLANC_WIN_TAB_HANDOFF_SCHEME, L"BlancURL"/, 'uninstalling removes it too');
});
