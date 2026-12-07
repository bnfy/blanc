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
    fs.writeFileSync(harness, `#include <cstdio>
#include <initializer_list>
#include "${unit}.h"
using namespace blanc::browser_api;
using A = ImportLaunchAction;
using S = ImportLaunchState;
struct Row { bool replacement; S state; bool present; bool running; A expected; };
// Every replacement case written out; the manual-only channels are below.
const Row kRows[] = {
  {true, S::kFirst, false, false, A::kRecordNoSource},
  {true, S::kFirst, false, true, A::kRecordNoSource},
  {true, S::kFirst, true, false, A::kStart},
  {true, S::kFirst, true, true, A::kAskToQuit},
  {true, S::kPending, false, false, A::kQuiet},
  {true, S::kPending, false, true, A::kQuiet},
  {true, S::kPending, true, false, A::kStart},
  {true, S::kPending, true, true, A::kAskToQuit},
  {true, S::kComplete, false, false, A::kQuiet},
  {true, S::kComplete, true, false, A::kQuiet},
  {true, S::kComplete, true, true, A::kQuiet},
  {true, S::kDeclined, true, false, A::kQuiet},
  {true, S::kDeclined, true, true, A::kQuiet},
  {true, S::kNoSource, false, false, A::kQuiet},
  {true, S::kNoSource, true, false, A::kQuiet},
  {true, S::kNoSource, true, true, A::kQuiet},
};
int main() {
  int failures = 0;
  for (const Row& row : kRows) {
    if (DecideFirstLaunchImport(row.replacement, row.state, row.present, row.running) != row.expected) {
      std::printf("wrong action: state %d present %d running %d\\n", static_cast<int>(row.state), row.present, row.running);
      ++failures;
    }
  }
  // Beta and preview builds never act, whatever the state.
  for (auto state : {S::kFirst, S::kPending, S::kNoSource, S::kDeclined, S::kComplete}) {
    for (bool present : {false, true}) {
      for (bool running : {false, true}) {
        if (DecideFirstLaunchImport(false, state, present, running) != A::kQuiet) ++failures;
        if (ShouldProbeImportSource(false, state)) ++failures;
      }
    }
  }
  return failures ? 1 : 0;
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
