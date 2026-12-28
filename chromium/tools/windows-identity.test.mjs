import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const patch = read('../patches/0098-blanc-windows-identity.patch');
// Each channel's Windows names, from its own block in the patch's BUILD.gn
// hunk; the two ids (Active Setup, toast activator) apart from the names.
const between = (start, end) => {
  const i = patch.indexOf(start), j = i < 0 ? -1 : patch.indexOf(end, i + start.length);
  return i < 0 || j < 0 ? '' : patch.slice(i, j);
};
const parse = text => Object.fromEntries([...text.matchAll(/"(BLANC_WIN_\w+)=L?\\"([^\\]*)\\""/g)]
  .map(m => [m[1], m[2]]).filter(([key]) => !/_(GUID|CLSID)$/.test(key)));
const ids = text => Object.fromEntries([...text.matchAll(/"(BLANC_WIN_\w+_(?:GUID|CLSID))=(?:L\\")?([^"\\]*)/g)].map(m => [m[1], m[2]]));
const betaBlock = between('+  if (blanc_channel == "beta") {', '+  } else {');
const previewBlock = between('+  } else {', '+  }\n');
const defines = parse(previewBlock);
const betaDefines = parse(betaBlock);
const installer = read('../../build/installer.nsh');
const pkg = JSON.parse(read('../../package.json'));
// Every Electron build's app id (Blanc and Blanc Player), from app-identity.js's APP_IDS.
const appIdsSource = /APP_IDS\s*=\s*Object\.freeze\(\{([^}]*)\}\)/.exec(read('../../src/main/app-identity.js'))[1];
const appIds = [...appIdsSource.matchAll(/'([^']+)'/g)].map(m => m[1]);

test('the preview channel has every Windows name it needs', () => {
  assert.deepEqual(defines, {
    BLANC_WIN_APP_NAME: 'Blanc Prototype', BLANC_WIN_APP_ID: 'BlancPrototype',
    BLANC_WIN_HTML_PROG_ID: 'BlancPrvHTM', BLANC_WIN_PDF_PROG_ID: 'BlancPrvPDF',
    BLANC_WIN_URL_SCHEME: 'blanc-prototype', BLANC_WIN_PUBLISHER: 'Bananify Creative',
  });
  // Chromium's limits: ProgID prefixes at most 11 characters; an app id of
  // letters, digits and dots.
  assert.ok(defines.BLANC_WIN_HTML_PROG_ID.length <= 11 && defines.BLANC_WIN_PDF_PROG_ID.length <= 11);
  assert.match(defines.BLANC_WIN_APP_ID, /^[A-Za-z0-9.]+$/);
  assert.match(patch, /assert\(blanc_channel == "preview" \|\| blanc_channel == "beta"/);
});
test('the beta channel has its own Windows names and ids, shared with no other build', () => {
  assert.deepEqual(betaDefines, {
    BLANC_WIN_APP_NAME: 'Blanc Beta', BLANC_WIN_APP_ID: 'BlancBeta',
    BLANC_WIN_HTML_PROG_ID: 'BlancBetHTM', BLANC_WIN_PDF_PROG_ID: 'BlancBetPDF',
    BLANC_WIN_URL_SCHEME: 'blanc-beta', BLANC_WIN_PUBLISHER: 'Bananify Creative',
  });
  assert.ok(betaDefines.BLANC_WIN_HTML_PROG_ID.length <= 11 && betaDefines.BLANC_WIN_PDF_PROG_ID.length <= 11);
  for (const key of Object.keys(betaDefines).filter(k => k !== 'BLANC_WIN_PUBLISHER'))
    assert.notEqual(betaDefines[key], defines[key], key);
  // Its own Active Setup and toast activator ids, unlike the preview's and Chromium's.
  const beta = ids(betaBlock), preview = ids(previewBlock);
  assert.deepEqual(Object.keys(beta).sort(), ['BLANC_WIN_ACTIVE_SETUP_GUID', 'BLANC_WIN_TOAST_CLSID']);
  assert.deepEqual(Object.keys(preview).sort(), Object.keys(beta).sort());
  for (const key of Object.keys(beta)) assert.notEqual(beta[key], preview[key], key);
  assert.match(beta.BLANC_WIN_ACTIVE_SETUP_GUID, /^\{[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}\}$/);
  assert.equal(preview.BLANC_WIN_ACTIVE_SETUP_GUID, '{FF7CE8A2-9361-41F3-B827-83DC0CB91795}');
  assert.match(preview.BLANC_WIN_TOAST_CLSID, /0x1BFC5BBC/);
});
// The stable channel (patch 0151) is called Blanc, as Electron Blanc is, and
// keeps every key and id apart from that app's, the beta's and the preview's.
test('the stable channel has its own Windows names and ids', () => {
  const stablePatch = read('../patches/0151-blanc-windows-linux-stable.patch');
  const start = stablePatch.indexOf('+  } else if (blanc_channel == "release") {\n+    blanc_win_defines');
  const block = stablePatch.slice(start, stablePatch.indexOf('+    ]\n', start));
  const names = parse(block), own = ids(block);
  assert.deepEqual(names, {
    BLANC_WIN_APP_NAME: 'Blanc', BLANC_WIN_APP_ID: 'BlancBrowser', BLANC_WIN_HTML_PROG_ID: 'BlancHTM',
    BLANC_WIN_PDF_PROG_ID: 'BlancPDF', BLANC_WIN_URL_SCHEME: 'blanc-browser', BLANC_WIN_PUBLISHER: 'Bananify Creative',
    // Empty means stable, as for Google Chrome; the beta's stays "beta".
    BLANC_WIN_UPDATE_CHANNEL: '',
  });
  const electron = [...appIds, /BLANC_URL_PROGID "([^"]+)"/.exec(installer)[1], 'BlancHTML', ...pkg.build.protocols.flatMap(p => p.schemes)];
  for (const key of ['BLANC_WIN_APP_ID', 'BLANC_WIN_HTML_PROG_ID', 'BLANC_WIN_PDF_PROG_ID', 'BLANC_WIN_URL_SCHEME']) {
    assert.ok(![defines[key], betaDefines[key], ...electron].includes(names[key]), key);
  }
  for (const key of Object.keys(own)) {
    assert.notEqual(own[key], ids(betaBlock)[key], key);
    assert.notEqual(own[key], ids(previewBlock)[key], key);
  }
  const table = read('../windows/identity.md');
  for (const value of Object.values(names).filter(Boolean)) assert.ok(table.includes('`' + value + '`'), value);
  for (const id of ['4D5920B7-7ACF-4863-A978-3810A394813A', '8AA7115D-E64E-4B49-8661-AE4224C66291']) {
    assert.ok(table.includes(id), id);
    assert.ok(block.toUpperCase().includes(id.split('-')[0]), id);
  }
  assert.match(read('../blanc/config.gni'), /blanc_product_dir_name = "Blanc Browser"/);
  assert.ok(table.includes('`Software\\Blanc Browser`'));
});
test('no Windows name of the preview is the Electron Blanc\'s or Chromium\'s', () => {
  assert.deepEqual(appIds, ['me.bnfy.bowser', 'me.bnfy.blanc.player']);
  const electron = new Set([pkg.build.productName, pkg.productName, ...appIds,
    /BLANC_URL_PROGID "([^"]+)"/.exec(installer)[1], ...pkg.build.protocols.flatMap(p => p.schemes)]);
  const chromium = new Set(['Chromium', 'ChromiumHTM', 'ChromiumPDF', 'chromium']);
  for (const value of Object.values(defines).filter(v => v !== 'Bananify Creative')) {
    assert.ok(!electron.has(value), `${value} is the Electron Blanc's`);
    assert.ok(!chromium.has(value), `${value} is Chromium's`);
  }
  // Chromium's toast activator and Active Setup ids are replaced, not kept.
  assert.doesNotMatch(patch, /^\+.*0x635EFA6F/m);
  assert.match(patch, /^-.*0x635EFA6F/m);
  assert.match(patch, /^-.*7D2B3E1D-D096/m);
});
test('the identity table names the same values as the patch', () => {
  const table = read('../windows/identity.md');
  for (const value of [...Object.values(defines), ...Object.values(betaDefines)]) assert.ok(table.includes('`' + value + '`'), value);
  for (const id of ['1BFC5BBC-FA48-49EE-BDC9-BA91E18C4B89', 'FF7CE8A2-9361-41F3-B827-83DC0CB91795',
    'FE4C251B-AD54-4F2F-B2A1-16EB186147E7', '0101E396-5BD3-487F-9265-8DE26B34795A']) {
    assert.ok(table.includes(id), id);
    assert.ok(patch.toUpperCase().includes(id.split('-')[0]), id);
  }
});
test('the Windows icon packs all seven sizes of Sunrise 2 for browser and installer', () => {
  const ico = fs.readFileSync(new URL('../blanc/branding/browser/blanc.ico', import.meta.url));
  assert.equal(ico.readUInt32LE(0), 0x10000);
  assert.equal(ico.readUInt16LE(4), 7);
  for (const [i, size] of [16, 24, 32, 48, 64, 128, 256].entries()) {
    const entry = 6 + i * 16;
    assert.equal(ico[entry] || 256, size);
    const start = ico.readUInt32LE(entry + 12);
    const png = ico.subarray(start, start + ico.readUInt32LE(entry + 8));
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
    assert.deepEqual(png, fs.readFileSync(new URL(`../blanc/branding/browser/product_logo_${size}.png`, import.meta.url)));
  }
  assert.equal((patch.match(/blanc\\+branding\\+browser\\+blanc\.ico/g) ?? []).length, 2);
});
test('the Windows preview\'s BRANDING names Bananify Creative and Blanc Prototype', () => {
  // chrome.exe, chrome.dll, setup.exe and mini_installer.exe take their
  // version resources from the file `branding_file_path` names.
  const branding = Object.fromEntries(read('../blanc/branding/win/BRANDING').split('\n')
    .filter(line => line.includes('=')).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  assert.equal(branding.COMPANY_FULLNAME, 'Bananify Creative');
  assert.equal(branding.COMPANY_SHORTNAME, 'Bananify Creative');
  assert.equal(branding.PRODUCT_FULLNAME, defines.BLANC_WIN_APP_NAME);
  assert.equal(branding.PRODUCT_SHORTNAME, defines.BLANC_WIN_APP_NAME);
  assert.equal(branding.PRODUCT_INSTALLER_FULLNAME, `${defines.BLANC_WIN_APP_NAME} Installer`);
  assert.equal(branding.PRODUCT_INSTALLER_SHORTNAME, `${defines.BLANC_WIN_APP_NAME} Installer`);
  assert.match(branding.COPYRIGHT, /Bananify Creative and The Chromium Authors/);
  assert.ok(!Object.keys(branding).some(key => key.startsWith('MAC_')), 'a Windows-only file carries no Mac keys');
  assert.match(read('../windows/args/prototype-x64.gn'), /^branding_file_path = "\/\/blanc\/branding\/win\/BRANDING"$/m);
});

// Owner, 2026-11-21: Windows shows Blanc's own words, not Chromium's: the
// shortcut tooltip (GetAppDescription) and the Default Programs description
// (GetLongAppDescription, Capabilities\ApplicationDescription).
test('the shortcut tooltip and the registered description are Blanc\'s', () => {
  const start = patch.indexOf('+++ b/chrome/installer/util/install_util.cc\n');
  const end = patch.indexOf('\ndiff --git ', start);
  const hunk = patch.slice(start, end < 0 ? undefined : end);
  const added = hunk.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).join('\n');
  assert.match(added, /return L"Browse the web";/);
  assert.match(added, /return L"A minimal web browser with ad and tracker blocking built in";/);
  assert.match(hunk, /^-\s+return installer::GetLocalizedString\(IDS_SHORTCUT_TOOLTIP_BASE\);$/m);
  assert.match(hunk, /^-\s+return installer::GetLocalizedString\(IDS_PRODUCT_DESCRIPTION_BASE\);$/m);
  assert.doesNotMatch(added, /L"[^"]*Chromium/, 'no string Windows shows names Chromium');
});

// Owner, 2026-11-21: on Windows the window title names the channel, as the
// taskbar and Start menu do ("Example Domain - Blanc Beta"), not the product
// word patch 0077 puts in Chromium's format ("… - Blanc"). Only the format's
// product word changes: the localized format stays, and a page title that
// says Blanc is left alone.
test('the window title names the Windows channel', () => {
  const start = patch.indexOf('+++ b/chrome/browser/ui/window_metadata/window_metadata_controller.cc\n');
  assert.ok(start >= 0, '0098 patches the window title');
  const end = patch.indexOf('\ndiff --git ', start);
  const hunk = patch.slice(start, end < 0 ? undefined : end);
  const added = hunk.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).join('\n');
  assert.match(added, /#if BUILDFLAG\(IS_WIN\)/);
  assert.match(added, /install_static::GetBaseAppName\(\)/);
  assert.match(added, /l10n_util::GetStringUTF16\(IDS_BROWSER_WINDOW_TITLE_FORMAT\)/, 'the localized format');
  assert.match(added, /ReplaceStringPlaceholders\(format, title/, 'the page title goes in after the product word changed');
  const manifest = JSON.parse(read('../upstream/manifest.json'));
  assert.ok(manifest.files['chrome/browser/ui/window_metadata/window_metadata_controller.cc'], 'the pristine file is pinned');
});
