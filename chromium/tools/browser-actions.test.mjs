// Chromium 160 moved browser commands to Actions (BrowserCommandController
// hands each IDC_ to its ActionItem). Blanc wraps the actions it overrides in
// one place, blanc_prototype_ui.cc's InterceptBrowserActions, instead of
// editing Chromium's command switch; patch 0012 adds only the getter that
// lets a handler that declines fall back to Chromium's own callback.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const file = rel => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const ui = fs.readFileSync(file('blanc/browser/ui/blanc_prototype_ui.cc'), 'utf8');
const body = ui.slice(ui.indexOf('void InterceptBrowserActions('), ui.indexOf('std::unique_ptr<views::WebView> CreateIsland('));

test('each overridden command is intercepted through its action', () => {
  assert.match(body, /InterceptAction\(browser, kActionNewIncognitoWindow,[\s\S]*IsIslandWindow\(browser\)[\s\S]*IsOffTheRecord\(\)/);
  for (const [action, page] of [['kActionShowBookmarkManager', 'bookmarks'], ['kActionShowHistory', 'history'],
      ['kActionShowDownloadsPage', 'downloads'], ['kActionOptions', 'settings'], ['kActionAbout', 'about']]) {
    assert.match(body, new RegExp(`InterceptAction\\(browser, ${action},[\\s\\S]{0,120}OpenUtilitySheet\\(browser, "${page}"\\)`), action);
  }
});

test('a declining handler falls back to Chromium\'s callback, installed once per Island', () => {
  assert.match(ui, /if \(handler\(browser\)\) return;\n\s*if \(chromium\) chromium\.Run\(item, std::move\(context\)\);/);
  assert.match(ui, /item->GetInvokeActionCallback\(\)\)\);/);
  // The whole function, however long it grows: up to its closing brace.
  const create = ui.slice(ui.indexOf('std::unique_ptr<views::WebView> CreateIsland(')).split('\n}\n')[0];
  assert.match(create, /return view;$/);
  assert.equal(create.match(/InterceptBrowserActions\(browser\);/g)?.length, 1);
  const patch = fs.readFileSync(file('patches/0012-utility-sheet-commands.patch'), 'utf8');
  assert.deepEqual([...patch.matchAll(/^\+\+\+ b\/(.+)$/gm)].map(m => m[1]), ['ui/actions/actions.h']);
  assert.match(patch, /\+  const InvokeActionCallback& GetInvokeActionCallback\(\) const \{\n\+    return callback_;/);
  const controller = fs.readFileSync(file('upstream/chrome/browser/ui/browser_command_controller.cc'), 'utf8');
  assert.doesNotMatch(controller, /case IDC_SHOW_HISTORY:/, 'the 160 controller no longer switches on these commands');
});
