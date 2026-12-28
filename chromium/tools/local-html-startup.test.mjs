// #1630, Local HTML files (N15) on Windows and Linux: a file the system asks
// Blanc to open goes through Blanc's grant path (OpenExternalLink), as the
// Mac's app controller hands it over (patch 0066). Left as a Chromium startup
// tab, the local file gate refuses it and the tab stays a blank New Tab.
// Source-level: the reconstructed desktop lane (patch 0120), no Chromium build.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-local-html-startup-'));
after(() => fs.rmSync(staging, {recursive: true, force: true}));
const lane = JSON.parse(fs.readFileSync(path.join(root, 'chromium/lanes/desktop.json')));
fs.cpSync(path.join(root, 'chromium/upstream'), staging, {recursive: true});
for (const patch of lane.patches) execFileSync('git', ['apply', path.join(root, 'chromium', patch)], {cwd: staging});
const source = fs.readFileSync(path.join(staging, 'chrome/browser/ui/startup/startup_browser_creator_impl.cc'), 'utf8');
const ui = fs.readFileSync(path.join(root, 'chromium/blanc/browser/ui/blanc_prototype_ui.cc'), 'utf8');
const between = (from, to) => {
  const start = source.indexOf(from);
  assert.ok(start >= 0, `missing ${from}`);
  return source.slice(start, source.indexOf(to, start + from.length));
};

test('the hand-off runs on Windows and Linux only, through OpenExternalLink', () => {
  const helper = between('bool HandOffLocalFiles(StartupTabs& tabs)', '}  // namespace');
  assert.match(helper, /tab\.url\.SchemeIsFile\(\) && blanc_prototype::OpenExternalLink\(tab\.url\)/);
  const guard = source.lastIndexOf('#if', source.indexOf('bool HandOffLocalFiles('));
  assert.equal(source.slice(guard, source.indexOf('\n', guard)), '#if !BUILDFLAG(IS_MAC)');
  assert.match(source, /#include "blanc\/browser\/ui\/blanc_prototype_ui\.h"/);
});

test('every startup takes local files out of Chromium\'s own tabs', () => {
  const body = between('StartupBrowserCreatorImpl::DetermineStartupTabs(\n    const StartupTabProvider& provider,', 'LaunchResult launch_result');
  const given = body.indexOf('provider.GetCommandLineTabs(');
  const handOff = body.indexOf('HandOffLocalFiles(tabs);');
  assert.ok(given > 0 && handOff > given, 'handed off right after the command-line tabs are read');
});

test('a second launch naming only local files opens no other window', () => {
  const body = between('void StartupBrowserCreatorImpl::DetermineURLsAndLaunch(', 'auto result = DetermineStartupTabs(');
  const early = body.indexOf('process_startup == chrome::startup::IsProcessStartup::kNo');
  assert.ok(early > 0, 'only when Blanc is already running');
  const rest = body.slice(early);
  assert.match(rest, /std::ranges::all_of\(given, \[\]\(const StartupTab& tab\) \{\s*return tab\.url\.SchemeIsFile\(\);/);
  assert.match(rest, /HandOffLocalFiles\(given\)\) \{\s*return;/);
});

test('OpenExternalLink still sends every local file to the grant path', () => {
  const body = ui.slice(ui.indexOf('\nbool OpenExternalLink(const GURL& url, bool startup_complete, bool trusted) {'), ui.indexOf('\nbase::DictValue RouteActiveSite('));
  assert.match(body, /if \(url\.SchemeIsFile\(\) && IsEnabled\(\)\) \{ OpenLocalHtmlFile\(url\); return true; \}/);
});

// Tab handoff (N20) on Windows and Linux: the blanc-import: link arrives as a
// launch argument. Chromium's own command-line tabs drop it (it is not a web
// address), so the same patch hands it to OpenExternalLink.
test('a blanc-import: launch argument is handed to Blanc, on Windows and Linux only', () => {
  const helper = between('bool HandOffTabLinks(const base::CommandLine& command_line,', '}  // namespace');
  assert.match(helper, /for \(const auto& arg : command_line\.GetArgs\(\)\)/);
  assert.match(helper, /url\.is_valid\(\) && url\.SchemeIs\("blanc-import"\) &&\s*blanc_prototype::OpenExternalLink\(url, startup_complete\)/);
  // Windows passes arguments as wide strings.
  assert.match(helper, /#if BUILDFLAG\(IS_WIN\)\s*const GURL url\(base::WideToUTF8\(arg\)\);\s*#else\s*const GURL url\(arg\);/);
  assert.match(source, /#include "base\/strings\/utf_string_conversions\.h"/);
  const guard = source.lastIndexOf('#if !BUILDFLAG(IS_MAC)', source.indexOf('bool HandOffTabLinks('));
  const closed = source.indexOf('#endif', source.indexOf('}  // namespace', source.indexOf('bool HandOffTabLinks(')));
  assert.ok(guard > 0 && closed > guard && !source.slice(guard, source.indexOf('bool HandOffTabLinks(')).includes('\n#endif\n#if'), 'inside the non-Mac block');
  assert.match(ui, /if \(IsEnabled\(\) && TabHandoff::Get\(\)->Queue\(url, startup_complete\)\) return true;/);
});

test('a handoff link that starts Blanc waits for its window; into a running Blanc it opens no other window', () => {
  const body = between('void StartupBrowserCreatorImpl::DetermineURLsAndLaunch(', 'auto result = DetermineStartupTabs(');
  assert.match(body, /const bool already_running =\s*process_startup == chrome::startup::IsProcessStartup::kNo;/);
  assert.match(body, /if \(HandOffTabLinks\(\*command_line_, already_running\) && already_running &&\s*StartupTabProviderImpl\(\)\s*\.GetCommandLineTabs\(\*command_line_, cur_dir_, profile_\)\s*\.empty\(\)\) \{\s*return;/);
  assert.ok(body.indexOf('HandOffTabLinks(') < body.indexOf('HandOffLocalFiles(given)'), 'before the local files');
});

test('only the stable Linux package registers the link type (decision D1)', () => {
  const entry = fs.readFileSync(path.join(root, 'chromium/blanc/branding/linux/stable/desktop.template'), 'utf8');
  assert.match(entry, /^MimeType=.*x-scheme-handler\/https;x-scheme-handler\/blanc-import;@@uri_scheme$/m);
  assert.match(entry, /^Exec=@@desktop_exec %U$/m);
  // The preview and beta packages use Chromium's own template, which the
  // installer patch leaves without the link type.
  const others = fs.readdirSync(path.join(root, 'chromium/blanc/branding/linux'), {withFileTypes: true})
    .filter(item => item.isDirectory()).map(item => item.name);
  assert.deepEqual(others, ['stable']);
  for (const patch of lane.patches) {
    const added = fs.readFileSync(path.join(root, 'chromium', patch), 'utf8').split('\n').filter(line => line.startsWith('+'));
    assert.ok(!added.some(line => line.includes('x-scheme-handler/blanc-import')), patch);
  }
});

// The Windows half of the registration (patch 0164): the stable installer
// writes the link type the way Chromium writes its direct launch scheme, and
// removes it only while it still starts this install.
const staged = file => fs.readFileSync(path.join(staging, file), 'utf8');

test('only the stable Windows build names the link type, and nothing shared changes for it', () => {
  // Only the release channel names its update channel (the beta and the preview don't).
  const gn = staged('chrome/install_static/BUILD.gn');
  assert.equal(gn.split('BLANC_WIN_UPDATE_CHANNEL').length - 1, 1);
  const release = gn.indexOf('} else if (blanc_channel == "release") {');
  const at = gn.indexOf('BLANC_WIN_UPDATE_CHANNEL');
  assert.ok(release > 0 && at > release && at < gn.indexOf('} else {', release), 'inside the release channel\'s names');
  const define = '#if defined(BLANC_WIN_UPDATE_CHANNEL)\n#define BLANC_WIN_TAB_HANDOFF_SCHEME L"blanc-import"\n#endif\n';
  for (const file of ['chrome/installer/util/shell_util.cc', 'chrome/installer/setup/uninstall.cc']) {
    const source = staged(file);
    assert.equal(source.split(define).length - 1, 1, `${file} names the link type once, for the stable channel`);
    assert.ok(source.indexOf(define) < source.indexOf('BLANC_WIN_TAB_HANDOFF_SCHEME', source.indexOf(define) + define.length), 'before its first use');
  }
  // A build file changed on chromium/next stops the Mac night until its outputs are
  // regenerated, and a widely included header would rebuild most of the Windows browser.
  const patch = fs.readFileSync(path.join(root, 'chromium/patches/0164-blanc-windows-tab-handoff-link.patch'), 'utf8');
  const touched = [...patch.matchAll(/^\+\+\+ b\/(.*)$/gm)].map(m => m[1]);
  assert.deepEqual(touched, ['chrome/installer/setup/uninstall.cc', 'chrome/installer/util/shell_util.cc']);
});

test('the stable Windows installer registers the link type to start Blanc with the link', () => {
  const shell = staged('chrome/installer/util/shell_util.cc');
  const start = shell.indexOf('void GetBlancTabHandoffEntries(');
  assert.ok(start > 0, 'missing GetBlancTabHandoffEntries');
  const body = shell.slice(start, shell.indexOf('#endif', start));
  assert.match(body, /url_key, base::StrCat\(\{L"URL:", scheme\}\)/);
  assert.match(body, /url_key, ShellUtil::kRegUrlProtocol, std::wstring\(\)/);
  assert.match(body, /url_key \+ ShellUtil::kRegShellOpen,\s+ShellUtil::GetChromeShellOpenCmd\(chrome_exe\)/);
  const guard = shell.lastIndexOf('#if', start);
  assert.equal(shell.slice(guard, shell.indexOf('\n', guard)), '#if defined(BLANC_WIN_TAB_HANDOFF_SCHEME)');
  // Written when Blanc registers itself, and counted when it asks whether it is registered.
  const calls = [...shell.matchAll(/#if defined\(BLANC_WIN_TAB_HANDOFF_SCHEME\)\n\s+GetBlancTabHandoffEntries\(chrome_exe, &(\w+)\);\n#endif/g)].map(m => m[1]);
  assert.deepEqual(calls, ['entries', 'shell_entries']);
  assert.match(shell, /std::wstring\(BLANC_WIN_TAB_HANDOFF_SCHEME\), html_prog_id\)\);\n#endif/, 'listed with the browser\'s other link types');
});

test('uninstalling removes the link types only while they still start this install', () => {
  const uninstall = staged('chrome/installer/setup/uninstall.cc');
  // The tab handoff link, and Blanc 1's own link type after a move from it.
  const start = uninstall.indexOf('for (const wchar_t* link_type : {BLANC_WIN_TAB_HANDOFF_SCHEME, L"BlancURL"}) {');
  assert.ok(start > 0, 'missing the removal');
  const body = uninstall.slice(start, uninstall.indexOf('#endif', start));
  const same = body.indexOf('base::FilePath::CompareEqualIgnoreCase(\n            command, ShellUtil::GetChromeShellOpenCmd(chrome_exe))');
  const remove = body.indexOf('DeleteSoftwareClassesSubkey(root, link_type);');
  assert.ok(same > 0 && remove > same, 'the key is deleted only inside the same-command check');
  assert.equal(body.split('DeleteSoftwareClassesSubkey(').length - 1, 1);
});

test('uninstalling the stable build leaves the Electron app\'s own registration alone', () => {
  // Without a suffix the stable build's name is "Blanc", the Electron app's:
  // Chromium's sweep of unsuffixed leftovers took that app out of Default apps.
  const uninstall = staged('chrome/installer/setup/uninstall.cc');
  const sweeps = [...uninstall.matchAll(/DeleteChromeRegistrationKeys\(installer_state, HKEY_CURRENT_USER,\s+std::wstring\(\), &ret\);/g)];
  assert.equal(sweeps.length, 1);
  const before = uninstall.slice(0, sweeps[0].index);
  assert.equal(before.slice(before.lastIndexOf('\n#')).trim().split('\n')[0], '#if !defined(BLANC_WIN_TAB_HANDOFF_SCHEME)');
  assert.ok(uninstall.slice(sweeps[0].index + sweeps[0][0].length).startsWith('\n#endif\n'));
});
