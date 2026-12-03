// Compile the launch policy without a Chromium checkout.
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('first launch, interrupted or failed import, and terminal decisions on every channel', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const unit = 'blanc/browser/ui/browser_api/first_launch_import';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-launch-import-'));
  try {
    const harness = path.join(dir, 'main.cc');
    fs.writeFileSync(harness, `#include <cassert>
#include <initializer_list>
#include "${unit}.h"
using namespace blanc::browser_api;
using A = ImportLaunchAction;
using S = ImportLaunchState;
int main() {
  for (auto state : {S::kFirst, S::kPending, S::kNoSource, S::kDeclined, S::kComplete}) {
    for (bool present : {false, true}) {
      for (bool running : {false, true}) {
        assert(DecideFirstLaunchImport(false, state, present, running) == A::kQuiet);
        A expected = A::kQuiet;
        if (state == S::kFirst && !present) expected = A::kRecordNoSource;
        if ((state == S::kFirst || state == S::kPending) && present)
          expected = running ? A::kAskToQuit : A::kStart;
        assert(DecideFirstLaunchImport(true, state, present, running) == expected);
      }
    }
  }
}
`);
    const exe = path.join(dir, 'policy');
    execFileSync('c++', ['-std=c++20', '-Wall', '-Werror', '-I', root,
      harness, path.join(root, unit + '.cc'), '-o', exe]);
    execFileSync(exe);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});
