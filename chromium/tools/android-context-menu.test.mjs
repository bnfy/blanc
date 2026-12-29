import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {patchedChromiumFile} from './android-patched-file.mjs';
import {androidText, LOCALES, resourceName} from './android-strings.mjs';

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const populator = patchedChromiumFile(
  'chrome/android/java/src/org/chromium/chrome/browser/contextmenu/ChromeContextMenuPopulator.java');
const menuItem = patchedChromiumFile(
  'chrome/android/java/src/org/chromium/chrome/browser/contextmenu/ChromeContextMenuItem.java');
const menu = populator.match(/public List<ModelList> buildContextMenu\(\) \{([\s\S]*?)\n    \}/)[1];
const itemNames = Array.from(menu.matchAll(/\bItem\.([A-Z_]+)/g), match => match[1]);
const handoffGuard = populator.match(/private void addBrowserHandoffItem\([^)]+\) \{([\s\S]*?)\n    \}/)?.[1] ?? '';
const overrideXml = directory =>
  read(`../blanc/android/res_chromium_strings/${directory}/blanc_chromium_strings.xml`);

test('only forced sign-in gates the menu on a fresh install', () => {
  const gate = populator.match(/private boolean areMandatoryFlowsCompleted\(Profile profile\) \{([\s\S]*?)\n    \}/)[1];
  assert.equal(gate.replace(/\/\/[^\n]*/g, '').trim(),
    'return !ForcedSigninStatusProvider.getForProfile(profile).isForcedSigninShowing();');
  const firstMinute = read('../blanc/android/java/src/org/chromium/blanc/firstrun/FirstMinute.java');
  assert.doesNotMatch(firstMinute, /FirstRunStatus|setFirstRunFlowComplete/);
  const target = read('../blanc/android/BUILD.gn').match(/android_library\("island_view_java"\) \{[\s\S]*?\n\}/)[0];
  assert.doesNotMatch(target, /"\/\/chrome\/browser\/first_run\/android:java"/);
});

test('only tabs already in a non-private group offer to open a link in that group', () => {
  const compact = menu.replace(/\s+/g, '');
  assert.ok(compact.includes('TabsourceTab=getTab();booleancanOpenInExistingGroup='
    + '!mItemDelegate.isIncognito()&&sourceTab!=null&&sourceTab.getTabGroupId()!=null;'),
  'the source tab must exist, be non-private and already have a group ID');
  for (const [condition, item] of [
    ['canOpenInExistingGroup', 'createManagedListItem(Item.OPEN_IN_NEW_TAB_IN_GROUP,isIncognitoForced)'],
    ['canOpenInExistingGroup&&mItemDelegate.supportsOpenInNewTabInGroup()', 'createListItem(Item.OPEN_IN_NEW_TAB_IN_GROUP)'],
  ]) {
    assert.ok(compact.includes(`if(${condition}){linkGroup.add(${item});}`), `group action requires ${condition}`);
  }
  assert.equal(itemNames.filter(name => name === 'OPEN_IN_NEW_TAB_IN_GROUP').length, 2);
});

test('normal and Thin WebView link menus offer private tabs only when they stay in the same window', () => {
  const modes = menu.match(/if \(mMode == ContextMenuMode\.NORMAL\) \{([\s\S]*?)\} else if \(mMode == ContextMenuMode\.THIN_WEB_VIEW\) \{([\s\S]*?)\n                \}/);
  const privateTab = 'linkGroup.add(createListItem(Item.OPEN_IN_INCOGNITO_TAB));';
  const supported = '!mItemDelegate.isIncognito()&&mItemDelegate.isIncognitoSupported()&&!shouldOpenIncognitoAsWindow()';
  for (const [body, condition] of [
    [modes[1], supported],
    [modes[2], supported + '&&mItemDelegate.supportsOpenInNewIncognitoTab()'],
  ]) {
    assert.ok(body.replace(/\s+/g, '').includes(`if(${condition}){${privateTab}}`), condition);
  }
});

test('no menu mode offers a window action', async t => {
  await t.test('window actions and the private Custom Tab handoff never appear', () => {
    assert.deepEqual(itemNames.filter(name =>
      name.endsWith('_WINDOW') || name === 'OPEN_IN_CHROME_INCOGNITO_TAB'), []);
  });

  await t.test('web apps append Open in Blanc through the handoff guard', () => {
    assert.ok(/if \(mMode == ContextMenuMode\.WEB_APP\) \{\s*addBrowserHandoffItem\(items, items\.size\(\), Item\.OPEN_IN_CHROME\);/.test(menu));
  });

  await t.test('Custom Tabs offer exactly one destination according to the default browser', () => {
    const customTab = menu.match(/else if \(mMode == ContextMenuMode\.CUSTOM_TAB\b([\s\S]*?)\n                \}/)[1];
    assert.ok(customTab.replace(/\s+/g, '').includes(
      '&&!mItemDelegate.isIncognito()&&!UrlUtilities.isInternalScheme(mParams.getUrl())&&!isEmptyUrl(mParams.getUrl())){'
      + 'if(isDefaultBrowser()){addBrowserHandoffItem(items,0,Item.OPEN_IN_NEW_CHROME_TAB);}'
      + 'else{addBrowserHandoffItem(items,0,Item.OPEN_IN_BROWSER_ID);}'));
  });

  await t.test('the default-browser action excludes data links even when Blanc shares a window', () => {
    const guard = handoffGuard.replace(/\/\/[^\n]*/g, '').trim();
    assert.match(guard, /^if \(item == Item\.OPEN_IN_BROWSER_ID\) \{\s*if \(mParams\.getUrl\(\)\.getScheme\(\)\.equals\(UrlConstants\.DATA_SCHEME\)\) return;\s*\} else/);
  });

  await t.test('every browser handoff ID goes through one guard before insertion', () => {
    const ids = ['OPEN_IN_CHROME', 'OPEN_IN_NEW_CHROME_TAB', 'OPEN_IN_BROWSER_ID'];
    const guarded = Array.from(menu.matchAll(/addBrowserHandoffItem\(items, [^,]+, Item\.(\w+)\);/g), match => match[1]);
    assert.deepEqual(guarded, ids);
    assert.deepEqual(itemNames.filter(name => ids.includes(name)), guarded);
    assert.match(handoffGuard, /else if \(shouldOpenIncognitoAsWindow\(\)\) \{\s*return;\s*\}\s*items\.add\(index, createListItem\(item\)\);\s*$/);
  });
});

test('ordinary text links separate destinations from copy and share, preserving Reader image menus', () => {
  const between = menu.slice(menu.indexOf('Item.OPEN_IN_EPHEMERAL_TAB'), menu.indexOf('Item.COPY_LINK_ADDRESS'));
  assert.ok(between.replace(/\s+/g, '').includes(
    'if(mMode==ContextMenuMode.NORMAL&&!mParams.isImage()&&!linkGroup.isEmpty()){'
    + 'groupedItems.add(linkGroup);linkGroup=newModelList();}'));
});

test('the menu offers open, preview, copy, share and download without image search, Lens or Gemini', () => {
  assert.deepEqual(itemNames.filter(name => /GOOGLE|LENS|GEMINI|^SEARCH_BY_IMAGE$/.test(name)), []);
  // Blanc for Android has no reading list to open what this would save.
  assert.ok(!itemNames.includes('READ_LATER'), 'no "Add to reading list"');

  const normalLink = menu.match(/if \(mMode == ContextMenuMode\.NORMAL\) \{([\s\S]*?)\} else if/)[1];
  assert.match(normalLink, /openInNewTabItem\s*=\s*createManagedListItem\(Item\.OPEN_IN_NEW_TAB,/);
  assert.ok(normalLink.includes('linkGroup.add(openInNewTabItem)'));
  assert.ok(normalLink.includes('linkGroup.add(createListItem(Item.OPEN_IN_INCOGNITO_TAB))'));

  for (const [group, items] of [
    ['linkGroup', ['OPEN_IN_EPHEMERAL_TAB', 'COPY_LINK_ADDRESS', 'COPY_LINK_TEXT', 'SHARE_LINK', 'SAVE_LINK_AS']],
    ['imageGroup', ['OPEN_IMAGE_IN_NEW_TAB', 'OPEN_IMAGE_IN_EPHEMERAL_TAB', 'COPY_IMAGE', 'SHARE_IMAGE', 'SAVE_IMAGE']],
    ['videoGroup', ['SAVE_VIDEO', 'COPY_VIDEO_FRAME', 'DOWNLOAD_VIDEO_FRAME', 'PICTURE_IN_PICTURE']],
  ]) {
    for (const item of items) {
      assert.match(menu, new RegExp(`${group}\\.add\\(\\s*create(?:Share)?ListItem\\(\\s*Item\\.${item}\\b`));
    }
    assert.ok(menu.includes(`groupedItems.add(${group})`));
  }
});

const labels = [
  ['OPEN_IN_INCOGNITO_TAB', 'android.contextMenu.privateTab'],
  ['OPEN_IN_NEW_CHROME_TAB', 'android.contextMenu.newBlancTab'],
  ['OPEN_IN_CHROME', 'mini.openInBlanc'],
];

test('tab and external open actions always use Blanc resource IDs, including when Chromium prefers windows', () => {
  const titles = menuItem.match(/int\[\] STRING_IDS = \{([\s\S]*?)\};/)[1];
  for (const [item, key] of labels) {
    assert.ok(titles.includes(`org.chromium.blanc.island.R.string.${resourceName(key)}, // Item.${item}:`), item);
    assert.ok(!menuItem.includes(`case Item.${item}:`), `${item} must use its mapped title`);
  }
});

test('menu labels come from the six Blanc catalogs and default to English for other languages', () => {
  for (const [locale, directory] of LOCALES) {
    const xml = read(`../blanc/android/island/res/${directory}/blanc_strings.xml`);
    const catalog = JSON.parse(read(`../../copy/messages/${locale}.json`));
    for (const [, key] of labels) {
      const title = catalog[key].message;
      assert.doesNotMatch(title, /Chrome|Chromium|Incognito/i);
      assert.ok(xml.includes(`<string name="${resourceName(key)}">${androidText(title, [])}</string>`), `${directory} needs ${key}`);
    }
  }
});

test('the Chromium overlay only supplies the Safety Hub summary', () => {
  for (const [, directory] of LOCALES) {
    assert.deepEqual(Array.from(overrideXml(directory).matchAll(/<string name="([^"]+)"/g), match => match[1]),
      ['safety_hub_autorevocation_toggle_summary'], directory);
  }
});

test('regional Chromium overrides match the base language for every string', () => {
  for (const [regional, base] of [
    ['values-en-rGB', 'values'], ['values-es-rUS', 'values-es'],
    ['values-fr-rCA', 'values-fr'], ['values-pt-rPT', 'values-pt-rBR'],
  ]) {
    const xml = overrideXml(base);
    assert.match(xml, /<string name="safety_hub_autorevocation_toggle_summary">/);
    assert.equal(overrideXml(regional), xml, regional);
  }
  assert.ok(!fs.existsSync(new URL('../blanc/android/res_chromium_strings/values-en-rXA', import.meta.url)));
});

test("neither menu offers Chromium's reader", () => {
  assert.equal(itemNames.includes('READING_MODE'), false, 'the page menu');
  const selection = patchedChromiumFile(
    'chrome/android/java/src/org/chromium/chrome/browser/selection/TextSelectionActionMenuDelegate.java');
  const items = selection.match(/getAdditionalMenuItems\([\s\S]*?\n    \}/)[0];
  assert.match(items, /shouldShowAskGeminiForSelection/, 'the method was found');
  assert.doesNotMatch(items, /reading_mode|shouldShowReadingMode/i, 'the text selection menu');
});

// A tab restored from an earlier version can still open the page, so it must not ask Google itself.
// The toolbar button gets its signal here, not from ReaderModeManager, so turning the manager off (0102)
// isn't enough: with the reader off, the provider says so before it looks at the page.
test("the toolbar never gets Chromium's reader button", () => {
  const provider = patchedChromiumFile(
    'chrome/android/java/src/org/chromium/chrome/browser/segmentation_platform/ReaderModeActionProvider.java');
  const getAction = provider.slice(provider.indexOf('public void getAction('), provider.indexOf('public void onActionShown('));
  assert.match(getAction, /if \(tab == null\) return;\s*(?:\/\/[^\n]*\n\s*)*if \(!ReaderModeManager\.isEnabled\(\)\) \{\s*signalAccumulator\.setSignal\(AdaptiveToolbarButtonVariant\.READER_MODE, false\);\s*return;\s*\}/);
});

test("Chromium's reader page names no web host, so it asks Google for no fonts", () => {
  // The source parses the page's query with a placeholder address it never asks for.
  const named = {'core/html/web_distiller_viewer.html': [], 'content/browser/web_distiller_viewer_source.cc': ['https://host/']};
  for (const [file, expected] of Object.entries(named)) {
    // Every web address the file names, in markup or in the page's content policy; comments don't count.
    const source = patchedChromiumFile(`components/web_distiller/${file}`).replace(/^\s*\/\/.*$/gm, '');
    const addresses = source.match(/https?:\/\/[^\s"'<>;)]+/g) ?? [];
    assert.deepEqual(addresses, expected, file);
  }
});
