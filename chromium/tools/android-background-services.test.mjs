// Patch 0102 turns off Google background services from Java on Android. Its
// list must stay a superset of desktop's (blanc/common/background_services.h),
// so a service desktop stops is never left running on Android.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const header = read('blanc/common/background_services.h');
const patch = read('patches/android/0102-android-google-services-off.patch');
const added = patch.split('\n').filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');

test('android disables every desktop background feature and the same switch', () => {
  const desktop = [...header.match(/kDisabledBackgroundFeatures =\s*\{([^}]*)\}/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  const android = [...added.match(/BLANC_DISABLED_FEATURES = \{([^}]*)\}/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  assert.ok(desktop.length >= 2);
  for (const feature of desktop) assert.ok(android.includes(feature), `${feature} is missing on Android`);
  assert.equal(new Set(android).size, android.length);
  const desktopSwitch = header.match(/kDisableComponentUpdateSwitch =\s*"([^"]+)"/)[1];
  const switches = [...added.match(/BLANC_SWITCHES = \{([^}]*)\}/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  assert.ok(switches.includes(desktopSwitch), `${desktopSwitch} is missing on Android`);
});

test("android skips Chromium's first run", () => {
  const switches = [...added.match(/BLANC_SWITCHES = \{([^}]*)\}/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  assert.ok(switches.includes('disable-fre'));
});

test('android sets them right after the command line is read', () => {
  assert.match(added, /disableBlancBackgroundServices\(CommandLine\.getInstance\(\)\);/);
  assert.match(patch, / {13}CommandLineInitUtil\.initCommandLine\(\n {21}COMMAND_LINE_FILE, SplitCompatApplication::shouldUseDebugFlags\);\n\+ {12}disableBlancBackgroundServices/);
});

// ChromeSwitches.DISABLE_READER_MODE_BOTTOM_BAR: with it, ReaderModeManager.isEnabled() is false, so no
// tab gets Chromium's reader, its Custom Tab prompt or its toolbar button. Its page asks Google for fonts.
test("android turns off Chromium's own reader", () => {
  const switches = [...added.match(/BLANC_SWITCHES = \{([^}]*)\}/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  assert.ok(switches.includes('disable-reader-mode-bottom-bar'));
});

// Chrome's own bars showed over the page until it had drawn, and stayed on a page that crashed.
test("android never shows Chrome's own toolbar or bottom bar", () => {
  const features = [...added.match(/BLANC_DISABLED_FEATURES = \{([^}]*)\}/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  assert.ok(features.includes('AndroidBottomBar'));
  const island = read('patches/android/0104-android-island.patch');
  assert.match(island, /BrowserControlsState\.HIDDEN\)\);\n(?:\+ *\/\/.*\n)+\+ +browserControlsManager\.hideAndroidControlsAndClearOldToken\(/);
  assert.match(island, /\+ +if \(mControlContainer != null\) mControlContainer\.setVisibility\(View\.INVISIBLE\);/);
  assert.match(island, /toolbar_progress_bar_container\);\n\+ +if \(progressBar != null\) progressBar\.setVisibility\(View\.INVISIBLE\);/);
  // Under the Island, the strip takes the page area's color; a page without one yet left it black.
  const strip = read('patches/android/0137-android-navigation-bar-color.patch');
  assert.equal(strip.match(/^\+ +return ThemeUtils\.getBackgroundColor\(mActiveTab\);$/gm)?.length, 2);
  // The drawn copy of the toolbar in the page's layers, except on a Custom Tab.
  assert.match(read('patches/android/0138-android-no-toolbar-layer.patch'), /^\+ +if \(tab == null\n\+ +\|\| !tab\.isCustomTab\(\)$/m);
});
