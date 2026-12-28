// The move from Blanc 1 to Blanc 2 (chromium/windows/move), on a clean hosted
// Windows runner. Each case starts from Blanc 1's public installer with a
// made-up profile. The network is off throughout: the move needs none, and
// neither Blanc may update itself in the middle.
//
//   node chromium/tests/windows-move.mjs CANDIDATE_FOLDER RESULTS_FOLDER MOVE_INSTALLER FAILING_MOVE_INSTALLER BLANC_1_INSTALLER
//
// FAILING_MOVE_INSTALLER is the same program around a setup that fails.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync, spawn, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {moveNames} from '../windows/move/build.mjs';
import {updaterFolder} from '../windows/updater-check.mjs';
import {pause, powershell, regValues, updaterProgram, withoutNetwork} from './lib/windows-state.mjs';

const [candidateFolder, resultsFolder, moveInstaller, failingInstaller, blanc1Installer] = process.argv.slice(2);
if (!blanc1Installer) throw Error('Usage: windows-move.mjs CANDIDATE_FOLDER RESULTS_FOLDER MOVE_INSTALLER FAILING_MOVE_INSTALLER BLANC_1_INSTALLER');
if (process.platform !== 'win32' || process.env.GITHUB_ACTIONS !== 'true') throw Error('This check runs only on a hosted Windows runner');
const out = path.resolve(resultsFolder);
if (fs.existsSync(out)) throw Error('Refusing to overwrite earlier results');
fs.mkdirSync(out, {recursive: true});
const candidate = JSON.parse(fs.readFileSync(path.join(candidateFolder, 'candidate.json'), 'utf8'));
const {folder, appName, appId, progId, clientKey, names} = moveNames(candidate.channel);
const ownLink = {beta: 'blanc-beta', release: 'blanc-browser'}[candidate.channel]; // windows/identity.md

const {APPDATA, LOCALAPPDATA, USERPROFILE} = process.env;
const HKCU = 'HKEY_CURRENT_USER';
const UNINSTALL = `${HKCU}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall`;
const LINK_COMMAND = `${HKCU}\\Software\\Classes\\BlancURL\\shell\\open\\command`;
const HANDOFF_COMMAND = `${HKCU}\\Software\\Classes\\blanc-import\\shell\\open\\command`;
const usualFolder = path.join(LOCALAPPDATA, 'Programs', 'Blanc');
const profile = path.join(APPDATA, 'Blanc');
const application = path.join(LOCALAPPDATA, folder, 'Application');
const blanc2 = path.join(application, 'chrome.exe');
const startMenu = path.join(APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
const pins = path.join(APPDATA, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar');
const shortcuts = {start: path.join(startMenu, 'Blanc.lnk'), desktop: path.join(USERPROFILE, 'Desktop', 'Blanc.lnk'), pin: path.join(pins, 'Blanc.lnk')};
const downloads = path.join(LOCALAPPDATA, 'blanc-updater');
const TOASTS = `${HKCU}\\Software\\Microsoft\\Windows\\CurrentVersion\\ApplicationAssociationToasts`;
const updater = updaterFolder(LOCALAPPDATA, names);
const moveLog = path.join(os.tmpdir(), 'blanc-2-move.log');

const readLog = () => fs.existsSync(moveLog) ? fs.readFileSync(moveLog, 'utf8').split(/\r?\n/).filter(Boolean) : [];
const until = async (test, seconds) => { for (const end = Date.now() + seconds * 1000; Date.now() < end;) { if (await test()) return true; await pause(250); } return Boolean(await test()); };
const json = script => { const text = powershell(`ConvertTo-Json -Compress -Depth 4 @(${script})`); return text ? JSON.parse(text) : []; };
// Process ids of what runs from a folder.
const running = where => json(`Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${where}\\', 'OrdinalIgnoreCase') } | ForEach-Object { $_.ProcessId }`);
const stop = where => { for (const id of running(where)) spawnSync('taskkill.exe', ['/F', '/PID', String(id)], {stdio: 'ignore'}); };
const tree = root => fs.existsSync(root) ? fs.readdirSync(root, {recursive: true, withFileTypes: true}).filter(entry => entry.isFile())
  .map(entry => path.join(entry.parentPath, entry.name)).sort() : [];
const hashes = root => Object.fromEntries(tree(root).map(file => [path.relative(root, file), crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]));
const listed = () => json(`Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' | Where-Object DisplayName -like 'Blanc*' | ForEach-Object { $_.DisplayName }`);
const readShortcut = file => fs.existsSync(file) ? json(`
  & { $folder = (New-Object -ComObject Shell.Application).NameSpace('${path.dirname(file)}')
      [ordered]@{target = (New-Object -ComObject WScript.Shell).CreateShortcut('${file}').TargetPath
        app = $folder.ParseName('${path.basename(file)}').ExtendedProperty('System.AppUserModel.ID')} }`)[0] : null;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// What Blanc 1's installer registered, to compare before and after.
const registered = () => ({links: regValues(LINK_COMMAND), entry: json(`Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\d1c6144d-fb14-5359-a6e8-f36e613cf0f4' -ErrorAction SilentlyContinue | ForEach-Object { $_.UninstallString }`),
  browser: regValues(`${HKCU}\\Software\\RegisteredApplications`)?.Blanc ?? null, html: regValues(`${HKCU}\\Software\\Classes\\BlancHTML`)});

function uninstallBlanc2() {
  stop(application);
  for (const version of fs.existsSync(application) ? fs.readdirSync(application).filter(name => /^\d/.test(name)) : []) {
    const setup = path.join(application, version, 'Installer', 'setup.exe');
    if (fs.existsSync(setup)) spawnSync(setup, ['--uninstall', '--force-uninstall'], {timeout: 300000});
  }
}

async function clean() {
  uninstallBlanc2(); stop(usualFolder);
  const updaterExe = updaterProgram(updater);
  if (updaterExe) spawnSync(updaterExe, ['--uninstall'], {timeout: 300000});
  await until(() => !fs.existsSync(blanc2) && !updaterProgram(updater), 60);
  for (const where of [usualFolder, 'C:\\Tools', profile, path.join(LOCALAPPDATA, folder), path.join(LOCALAPPDATA, 'blanc-updater')]) {
    fs.rmSync(where, {recursive: true, force: true, maxRetries: 20, retryDelay: 500});
  }
  for (const file of Object.values(shortcuts)) fs.rmSync(file, {force: true});
  for (const file of fs.existsSync(pins) ? tree(pins) : []) if (/^Blanc/.test(path.basename(file))) fs.rmSync(file, {force: true});
  fs.rmSync(path.join(path.dirname(shortcuts.desktop), `${appName}.lnk`), {force: true});
  for (const key of ['Classes\\blanc-import', 'Classes\\BlancURL', 'Classes\\BlancHTML', 'Clients\\StartMenuInternet\\Blanc', 'd1c6144d-fb14-5359-a6e8-f36e613cf0f4',
    'Microsoft\\Windows\\CurrentVersion\\Uninstall\\d1c6144d-fb14-5359-a6e8-f36e613cf0f4', clientKey.replace(/^Software\\/, '')]) {
    spawnSync('reg.exe', ['delete', `${HKCU}\\Software\\${key}`, '/f'], {stdio: 'ignore'});
  }
  if (regValues(LINK_COMMAND)) throw Error('Blanc 1\'s link type is still there; the next case would not start clean');
  spawnSync('reg.exe', ['add', `${HKCU}\\Software\\Microsoft\\Windows\\CurrentVersion\\Run`, '/f'], {stdio: 'ignore'});
}

// Blanc 1 as people have it: installed, with a profile, pinned, and with the
// installer its updater keeps. |where| is another folder to install it in.
// |first| runs on the clean machine, before it is installed.
async function blanc1(where = usualFolder, first = () => {}) {
  await clean();
  await first();
  execFileSync(path.resolve(blanc1Installer), ['/S', ...(where === usualFolder ? [] : [`/D=${where}`])], {stdio: 'ignore', timeout: 300000, windowsVerbatimArguments: true});
  if (!await until(() => fs.existsSync(path.join(where, 'Uninstall Blanc.exe')) && registered().entry.length === 1, 60)) throw Error('Blanc 1 did not install');
  fs.mkdirSync(path.join(profile, 'Local Storage'), {recursive: true});
  for (const [name, text] of Object.entries({'settings.json': '{"firstRunCompletedAt":1}', 'bookmarks.json': '{"items":[{"url":"https://example.com/","title":"Example"}]}',
    'session.json': '{"version":2,"windows":[]}', 'Local Storage\\made-up': 'kept'})) fs.writeFileSync(path.join(profile, name), text);
  fs.mkdirSync(pins, {recursive: true});
  fs.copyFileSync(shortcuts.start, shortcuts.pin);
  // Blanc 1 takes this link type each time it starts.
  spawnSync('reg.exe', ['add', HANDOFF_COMMAND, '/ve', '/d', `"${path.join(where, 'Blanc.exe')}" "%1"`, '/f'], {stdio: 'ignore'});
  return {where, files: tree(where).length, profile: hashes(profile), registered: registered(), icons: icons()};
}
// Every pin and desktop icon there is.
const icons = () => [pins, path.dirname(shortcuts.desktop)].flatMap(tree).filter(file => file.endsWith('.lnk'));

const start = (installer = moveInstaller) => {
  fs.rmSync(moveLog, {force: true});
  // Exactly what Blanc 1.57 runs (src/main/blanc-2-updater.js on main), from
  // its own download folder, which has to go too.
  const downloaded = path.join(downloads, 'pending', 'Blanc-2-Move.exe');
  fs.mkdirSync(path.dirname(downloaded), {recursive: true});
  fs.copyFileSync(path.resolve(installer), downloaded);
  const child = spawn(downloaded, ['--updated', '/S', '--force-run'], {stdio: 'ignore'});
  child.ended = new Promise(resolve => child.once('exit', resolve));
  return child;
};
const finish = async (child, minutes = 6) => {
  const started = Date.now();
  const exit = await Promise.race([child.ended, pause(minutes * 60000).then(() => 'still running')]);
  if (exit === 'still running') spawnSync('taskkill.exe', ['/F', '/T', '/PID', String(child.pid)], {stdio: 'ignore'});
  return {exit, seconds: Math.round((Date.now() - started) / 1000), log: readLog()};
};
// Reads a program's message boxes and presses OK.
const answer = id => json(`
  & { Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Boxes {
  delegate bool Each(IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Each e, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint id);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr w, uint m, IntPtr a, IntPtr b);
  static string Read(Func<IntPtr, StringBuilder, int, int> f, IntPtr w) { var s = new StringBuilder(1024); f(w, s, 1024); return s.ToString(); }
  public static string[] Answer(uint id) {
    var texts = new List<string>();
    EnumWindows((w, l) => {
      uint owner; GetWindowThreadProcessId(w, out owner);
      if (owner != id || !IsWindowVisible(w) || Read(GetClassName, w) != "#32770") return true;
      EnumChildWindows(w, (c, m) => { if (Read(GetClassName, c) == "Static") { var t = Read(GetWindowText, c); if (t != "") texts.Add(t); } return true; }, IntPtr.Zero);
      PostMessage(w, 0x0010, IntPtr.Zero, IntPtr.Zero);
      return true;
    }, IntPtr.Zero);
    return texts.ToArray();
  }
}
'@
    [Boxes]::Answer(${id}) }`);

// Everything that is true after a move, whatever happened on the way.
async function moved(before) {
  const opened = await until(() => running(application).length > 0, 30);
  const own = readShortcut(path.join(startMenu, `${appName}.lnk`));
  const given = Object.fromEntries(Object.entries(shortcuts).map(([name, file]) => [name, readShortcut(file)]));
  const after = hashes(profile);
  return {
    details: {own, given, icons: icons(), listed: listed(), links: regValues(LINK_COMMAND), left: tree(before.where).slice(0, 10)},
    checks: {
      opened,
      version: regValues(`${HKCU}\\${clientKey}`)?.pv === candidate.version,
      updater: updaterProgram(updater) !== null,
      links: regValues(LINK_COMMAND)?.['(Default)'] === `"${blanc2}" --single-argument %1`,
      linksAsItsOwn: regValues(LINK_COMMAND)?.['(Default)'] === regValues(`${HKCU}\\Software\\Classes\\${ownLink}\\shell\\open\\command`)?.['(Default)'],
      shortcuts: Boolean(own?.app?.startsWith(`${appId}.`)) && own.target.toLowerCase() === blanc2.toLowerCase()
        && Object.entries(given).every(([name, link]) => link ? same(link, own) : !before.icons.includes(shortcuts[name])),
      downloadsRemoved: await until(() => !fs.existsSync(downloads), 40),
      // Nobody chose Blanc as their browser on this machine, so Windows' own question stays.
      stillAsksAboutLinks: !Object.keys(regValues(TOASTS) ?? {}).some(name => name.startsWith(progId)),
      noNewIcons: same(icons(), before.icons),
      tabHandoff: (regValues(HANDOFF_COMMAND)?.['(Default)'] ?? null) === (candidate.channel === 'release' ? `"${blanc2}" --single-argument %1` : null),
      oneBlancListed: same(listed(), [appName]),
      appRemoved: !fs.existsSync(path.join(before.where, 'Blanc.exe')) && (before.where === usualFolder ? !fs.existsSync(before.where) : true),
      entriesRemoved: registered().browser === null && registered().html === null && regValues(`${HKCU}\\Software\\Clients\\StartMenuInternet\\Blanc`) === null,
      profileUntouched: Object.entries(before.profile).every(([name, hash]) => after[name] === hash) && Object.keys(after).length === Object.keys(before.profile).length,
    },
  };
}

const cases = {
  async 'moves'() {
    const before = await blanc1();
    const run = await finish(start());
    const end = await moved(before);
    // Only the stable browser counts BlancURL as its own (patch 0175).
    if (candidate.channel === 'release') {
      uninstallBlanc2();
      end.checks.uninstallRemovesLinks = await until(() => regValues(LINK_COMMAND) === null, 30);
    }
    return {run, details: end.details, checks: {exit: run.exit === 0, ...end.checks, logNamesNobody: !run.log.some(line => /users|https?:|\\/i.test(line))}};
  },
  async 'setup fails'() {
    const before = await blanc1();
    const child = start(failingInstaller);
    let message = [];
    await until(() => (message = answer(child.pid)).length > 0 || child.exitCode !== null, 120);
    const run = await finish(child, 1);
    return {run, details: {message}, checks: {exit: run.exit === 2, saysSo: message.some(text => /Blanc 2 couldn’t be installed/.test(text)),
      registryAsBefore: same(registered(), before.registered), filesAsBefore: tree(before.where).length === before.files,
      blanc1Runs: await until(() => running(before.where).length > 0, 30), noBlanc2: !fs.existsSync(blanc2)}};
  },
  // No icon or pin that wasn't there before.
  async 'no desktop icon and no pin'() {
    const before = await blanc1();
    for (const file of [shortcuts.desktop, shortcuts.pin]) fs.rmSync(file);
    before.icons = icons();
    const run = await finish(start());
    const end = await moved(before);
    return {run, details: end.details, checks: {exit: run.exit === 0, ...end.checks}};
  },
  async 'the disk is almost full'() {
    const before = await blanc1();
    const filler = 'C:\\blanc-filler.bin', disk = fs.statfsSync('C:\\');
    spawnSync('fsutil.exe', ['file', 'createnew', filler, String(disk.bavail * disk.bsize - 600e6)], {stdio: 'ignore'});
    try {
      const left = fs.statfsSync('C:\\');
      const child = start();
      let message = [];
      await until(() => (message = answer(child.pid)).length > 0 || child.exitCode !== null, 120);
      const run = await finish(child, 1);
      return {run, details: {message}, checks: {filled: left.bavail * left.bsize < 700e6, exit: run.exit === 2, saysSo: message.some(text => /Blanc 2 couldn’t be installed/.test(text)),
        registryAsBefore: same(registered(), before.registered), blanc1Runs: await until(() => running(before.where).length > 0, 30), noBlanc2: !fs.existsSync(blanc2)}};
    } finally { fs.rmSync(filler, {force: true}); }
  },
  async 'links can not be handed over'() {
    const before = await blanc1();
    // Opened for its permissions alone: once writing is denied, Set-Acl can't
    // open the key to allow it again.
    const setWriting = change => powershell(`
      $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software\\Classes\\BlancURL\\shell\\open\\command', 'ReadWriteSubTree', 'ReadPermissions, ChangePermissions')
      $acl = $key.GetAccessControl('Access')
      $acl.${change}((New-Object System.Security.AccessControl.RegistryAccessRule([System.Security.Principal.WindowsIdentity]::GetCurrent().Name, 'SetValue', 'Deny')))${change === 'RemoveAccessRule' ? ' | Out-Null' : ''}
      $key.SetAccessControl($acl)`);
    setWriting('AddAccessRule');
    try {
      const run = await finish(start());
      return {run, checks: {exit: run.exit === 3, bothInstalled: fs.existsSync(blanc2) && tree(before.where).length === before.files,
        blanc1OpensLinks: same(registered(), before.registered), pinIsBlanc1s: readShortcut(shortcuts.pin).target.toLowerCase() === path.join(before.where, 'Blanc.exe').toLowerCase(),
        opened: await until(() => running(application).length > 0, 30)}};
    } finally {
      setWriting('RemoveAccessRule');
    }
  },
  // Blanc 1 that doesn't quit by itself, as when a page asks "Leave site?".
  async 'Blanc 1 stays open'() {
    const before = await blanc1();
    spawn(path.join(before.where, 'Blanc.exe'), [], {detached: true, stdio: 'ignore'}).unref();
    const wasOpen = await until(() => running(before.where).length > 2, 40);
    await pause(4000);
    before.profile = {}; // a running Blanc 1 writes its own profile
    const child = start();
    let removedWhileOpen = false;
    while (child.exitCode === null && fs.existsSync(path.join(before.where, 'Blanc.exe'))) {
      const files = tree(before.where).length;
      if (files < before.files && running(before.where).length > 0) removedWhileOpen = true;
      await pause(100);
    }
    const run = await finish(child);
    const {details, checks: {profileUntouched, ...checks}} = await moved(before);
    return {run, details, checks: {wasOpen, exit: run.exit === 0, nothingRemovedWhileOpen: !removedWhileOpen, ...checks, profileKept: fs.existsSync(path.join(profile, 'bookmarks.json'))}};
  },
  async 'killed after the install'() {
    const before = await blanc1();
    const child = start();
    // The rest takes about a second, so look often and stop it at once.
    for (const end = Date.now() + 300000; Date.now() < end && !readLog().includes('Installed') && child.exitCode === null;) await pause(5);
    child.kill('SIGKILL');
    const stoppedAt = readLog().at(-1);
    await child.ended;
    const run = await finish(start());
    const end = await moved(before);
    return {run, details: {stoppedAt, ...end.details}, checks: {stoppedEarly: stoppedAt !== 'Moved', exit: run.exit === 0,
      notInstalledAgain: run.log.includes('Blanc 2 was installed already'), ...end.checks}};
  },
  async 'another folder with other things in it'() {
    const where = 'C:\\Tools\\Blanc';
    const before = await blanc1(where);
    fs.writeFileSync(path.join(where, 'notes.txt'), 'mine');
    fs.writeFileSync(path.join(where, 'resources', 'mine.txt'), 'mine too');
    const run = await finish(start());
    const end = await moved(before);
    return {run, details: end.details, checks: {exit: run.exit === 0, ...end.checks, onlyMineLeft: same(tree(where).map(file => path.relative(where, file)), ['notes.txt', 'resources\\mine.txt'])}};
  },
  // Someone who tried Blanc 2 and went back: Blanc 1's own shortcut is the one
  // in the Start menu, and it has taken the tab handoff link.
  async 'a newer Blanc 2 is there already'() {
    let installed;
    const before = await blanc1(usualFolder, () => {
      spawnSync(path.join(candidateFolder, 'mini_installer.exe'), ['--do-not-launch-chrome'], {timeout: 600000});
      installed = fs.statSync(blanc2).mtimeMs;
      spawnSync('reg.exe', ['add', `${HKCU}\\${clientKey}`, '/v', 'pv', '/d', '999.0.0.0', '/f'], {stdio: 'ignore'});
    });
    const run = await finish(start());
    const {details, checks: {version, updater: hasUpdater, ...checks}} = await moved(before);
    return {run, details, checks: {exit: run.exit === 0, ...checks, versionKept: regValues(`${HKCU}\\${clientKey}`)?.pv === '999.0.0.0' && fs.statSync(blanc2).mtimeMs === installed}};
  },
  async 'started twice'() {
    const before = await blanc1();
    const first = start();
    await pause(1500);
    const second = await finish(spawnTwin(), 1);
    const run = await finish(first);
    const end = await moved(before);
    return {run, details: {second, ...end.details}, checks: {secondLeaves: second.exit === 0 && second.seconds < 20, exit: run.exit === 0, ...end.checks}};
  },
};
const spawnTwin = () => {
  const child = spawn(path.resolve(moveInstaller), ['--updated', '/S', '--force-run'], {stdio: 'ignore'});
  child.ended = new Promise(resolve => child.once('exit', resolve));
  return child;
};

const record = {candidate: candidate.id, version: candidate.version, blanc1: path.basename(blanc1Installer), cases: {}};
try {
  await withoutNetwork('https://blanc.day/', async () => {
    for (const [name, run] of Object.entries(cases)) {
      let result;
      try { result = await run(); } catch (error) { result = {error: String(error.stack || error), log: readLog(), checks: {}}; }
      const failed = Object.entries(result.checks).filter(([, ok]) => ok !== true).map(([check]) => check);
      result.pass = !result.error && failed.length === 0;
      record.cases[name] = result;
      console.log(`${result.pass ? 'pass' : 'FAIL'}  ${name}  ${result.run ? `exit ${result.run.exit}, ${result.run.seconds} s` : ''} ${failed.join(', ')} ${result.error ?? ''}`);
    }
    await clean();
  });
} catch (error) { record.error = String(error.stack || error); }
record.pass = !record.error && Object.keys(cases).every(name => record.cases[name]?.pass);
fs.writeFileSync(path.join(out, 'move.json'), JSON.stringify(record, null, 2) + '\n');
if (!record.pass) { console.log(JSON.stringify(record, null, 2)); process.exitCode = 1; }
