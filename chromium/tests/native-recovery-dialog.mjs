// The "Blocking is unavailable" dialog under GNOME's compositor (9c7a3844e,
// December 17, 2026).
//
// The dialog opens with no parent window. Before the fix it sent
// xdg_toplevel.set_min_size(440, 202) and set_max_size(671, 175), a maximum
// below the minimum; Mutter answers that with "Invalid min/max size" and
// disconnects Blanc, which then aborts. Weston, which the Wayland launch check
// uses, accepts it, so only Mutter shows the fault.
//
// One launch of the candidate under headless Mutter, without --blanc-blocker-
// assets so the blocker can't start and the dialog opens, with the client's
// Wayland traffic logged. It passes when the dialog's toplevel never sends a
// maximum below its minimum (0 means no maximum), Mutter never reports a
// protocol error, and the browser is still running 10 seconds after the
// dialog's title arrives. Its control is the registry: the compositor must
// advertise gtk_shell1, which Mutter has and Weston doesn't. A build without
// the fix fails it.
//
// On Windows and macOS, which have no such compositor rule, the same launch
// checks that the dialog opens at least as wide as its 440 px text, that it
// can't be shrunk below the size it opened at (on macOS only with
// Accessibility; without it, through Screen Recording, the size alone), and
// that the browser keeps running.
//
// On a hosted Linux runner (needs mutter; on GitHub Actions it is installed),
// a Windows runner or the Mac Studio:
//   node chromium/tests/native-recovery-dialog.mjs <runtime-config.json> <out>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const TITLE = 'Blocking is unavailable';

/** The size limits each toplevel sent, and whether any maximum was below its minimum. */
export function toplevelSizes(log, title = TITLE) {
  const named = log.match(new RegExp(`xdg_toplevel#(\\d+)\\.set_title\\("${title}"\\)`));
  if (!named) return null;
  const id = named[1], calls = [], invalid = [];
  let min = [0, 0];
  for (const m of log.matchAll(new RegExp(`xdg_toplevel#${id}\\.set_(min|max)_size\\((\\d+), (\\d+)\\)`, 'g'))) {
    const size = [Number(m[2]), Number(m[3])];
    calls.push(`${m[1]} ${size[0]}x${size[1]}`);
    if (m[1] === 'min') { min = size; continue; }
    if (size.some((value, i) => value !== 0 && value < min[i])) invalid.push(`max ${size.join('x')} < min ${min.join('x')}`);
  }
  return {toplevel: id, calls, invalid};
}

export function protocolErrors(log) {
  return log.split('\n').filter(line => /wl_display#1\.error|Invalid min\/max size|Fatal Wayland communication error/.test(line))
    .map(line => line.slice(0, 200));
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(read, label, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > end) throw Error(`Timed out waiting for ${label}`);
    await pause(250);
  }
}

// The top-level windows titled |title| that belong to |pid|'s process tree, with
// their outer size and the size Windows lets them shrink to (a SetWindowPos to
// 1 x 1, which DefWindowProc and Chromium both clamp to the minimum). Windows
// PowerShell only; one line of JSON.
const WINDOWS_PROBE = String.raw`
param([string]$Title, [int]$Root)
$ErrorActionPreference = 'Stop'
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class BlancWin {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
}
'@
$tree = @{}; $tree[[uint32]$Root] = $true
$procs = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
do { $grew = $false; foreach ($p in $procs) { if ($tree[[uint32]$p.ParentProcessId] -and -not $tree[[uint32]$p.ProcessId]) { $tree[[uint32]$p.ProcessId] = $true; $grew = $true } } } while ($grew)
$found = New-Object System.Collections.ArrayList
[BlancWin]::EnumWindows({ param($h, $l)
  $sb = New-Object System.Text.StringBuilder 512; [void][BlancWin]::GetWindowText($h, $sb, 512)
  $pid2 = [uint32]0; [void][BlancWin]::GetWindowThreadProcessId($h, [ref]$pid2)
  if ($sb.ToString() -eq $Title -and $tree[$pid2] -and [BlancWin]::IsWindowVisible($h)) { [void]$found.Add($h) }
  return $true }, [IntPtr]::Zero) | Out-Null
$out = @()
foreach ($h in $found) {
  $r = New-Object BlancWin+RECT; [void][BlancWin]::GetWindowRect($h, [ref]$r)
  $size = @(($r.R - $r.L), ($r.B - $r.T))
  [void][BlancWin]::SetWindowPos($h, [IntPtr]::Zero, 0, 0, 1, 1, 0x0016)  # SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE
  Start-Sleep -Milliseconds 300
  $m = New-Object BlancWin+RECT; [void][BlancWin]::GetWindowRect($h, [ref]$m)
  [void][BlancWin]::SetWindowPos($h, [IntPtr]::Zero, 0, 0, $size[0], $size[1], 0x0016)
  $out += @{size = $size; shrunk = @(($m.R - $m.L), ($m.B - $m.T))}
}
ConvertTo-Json -Compress -Depth 4 @{windows = @($out)}
`;

// The night's launchd agent on the Mac Studio has neither Accessibility nor
// Screen Recording, so it sees no window titles. Then the dialog is the
// process's one other normal-layer window, narrower than 800 px, beside its
// browser window (the largest).
export function dialogByShape(windows) {
  if (windows.some(w => w.name)) return [];
  const normal = windows.filter(w => w.layer === 0);
  if (normal.length < 2) return [];
  const area = w => w.size[0] * w.size[1];
  const largest = normal.reduce((a, b) => (area(b) > area(a) ? b : a));
  return normal.filter(w => w !== largest && w.size[0] < 800).map(w => ({size: w.size}));
}

// Windows and macOS: one launch without blocker files, then the dialog's
// window as the platform's probe reports it.
async function desktopMain(config, out, result) {
  const windows = process.platform === 'win32';
  let script;
  if (windows) fs.writeFileSync(script = path.join(out, 'probe.ps1'), WINDOWS_PROBE);
  else script = fileURLToPath(new URL('./lib/titled-window-mac.swift', import.meta.url));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-recovery-profile-'));
  const browserLog = fs.openSync(path.join(out, 'browser.log'), 'w');
  // A Windows or Mac Prototype counts the blocker as present only with
  // --blanc-blocker-assets (blocker_available.h); an empty folder there has no
  // bundle, so the blocker fails closed and the dialog opens.
  const noBundle = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-no-blocker-'));
  // The mock keychain: without it every run left macOS's password prompt on the
  // Mac Studio's screen.
  const browser = spawn(config.executable, [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--use-mock-keychain',
    `--blanc-blocker-assets=${noBundle}`, 'https://example.com/'], {stdio: ['ignore', browserLog, browserLog]});
  let exit = null;
  browser.on('exit', (code, signal) => { exit = {code, signal}; });
  const probe = () => {
    const run = windows
      ? spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Title', TITLE, '-Root', String(browser.pid)],
        {encoding: 'utf8', timeout: 60000})
      : spawnSync('/usr/bin/swift', [script, String(browser.pid), TITLE], {encoding: 'utf8', timeout: 120000});
    if (run.status !== 0) throw Error(`the window probe failed: ${(run.stderr || run.stdout || '').trim().slice(0, 300)}`);
    const answer = JSON.parse(run.stdout.trim());
    if ('accessibility' in answer) result.accessibility = answer.accessibility;
    if (answer.all) result.processWindows = answer.all;
    if (answer.windows?.length || !answer.all) return answer.windows ?? [];
    const shaped = dialogByShape(answer.all);
    if (shaped.length) result.identifiedBy = 'shape (no window titles without Screen Recording)';
    return shaped;
  };
  try {
    let found = [];
    await until(() => exit || (found = probe()).length, `the "${TITLE}" dialog`, 90000);
    if (!found.length) throw Error(`the browser exited before the dialog: ${JSON.stringify(exit)}`);
    result.checks.push(`the "${TITLE}" dialog opened`);
    await pause(10000);
    found = probe();
    result.windows = found;
    if (found.length !== 1) throw Error(`expected one "${TITLE}" window, found ${found.length}`);
    const [{size, shrunk}] = found;
    // Its text is 440 px wide; a window narrower than that, or one that can be
    // shrunk below the size it opened at, cuts the message off.
    if (size[0] < 440) throw Error(`the dialog is ${size.join('x')}, narrower than its 440 px text`);
    if (shrunk) {
      if (shrunk[0] < size[0] || shrunk[1] < size[1]) throw Error(`the dialog opened at ${size.join('x')} but shrinks to ${shrunk.join('x')}`);
      result.checks.push(`the dialog is ${size.join('x')} and doesn't shrink below it`);
    } else {
      // macOS without Accessibility: the size only.
      result.checks.push(`the dialog is ${size.join('x')} (not resized: no Accessibility)`);
    }
    if (exit) throw Error(`the browser exited: ${JSON.stringify(exit)}`);
    result.checks.push('the browser is still running 10 seconds after the dialog opened');
    result.status = 'passed';
  } finally {
    if (exit === null) {
      if (windows) spawnSync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], {stdio: 'ignore'});
      else {
        browser.kill('SIGTERM');
        await Promise.race([new Promise(resolve => browser.once('exit', resolve)), pause(10000)]);
        if (exit === null) browser.kill('SIGKILL');
      }
    }
  }
}

async function main([configFile, out]) {
  if (!configFile || !out) throw Error('Usage: native-recovery-dialog.mjs <runtime-config.json> <out>');
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  fs.mkdirSync(out, {recursive: true});
  const result = {candidate: config.candidate, platform: process.platform, checks: [], status: 'failed'};
  const write = () => fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  if (process.platform === 'win32' || process.platform === 'darwin') {
    try { await desktopMain(config, out, result); } catch (error) { result.error = String(error?.message ?? error); process.exitCode = 1; }
    write();
    console.log(JSON.stringify({status: result.status, error: result.error, windows: result.windows}));
    return;
  }

  if (spawnSync('sh', ['-c', 'command -v mutter']).status !== 0) {
    if (process.env.GITHUB_ACTIONS !== 'true') throw Error('mutter is not installed');
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
    const installed = spawnSync('bash', [path.join(root, 'scripts/ci-apt-install.sh'), 'mutter'], {stdio: 'inherit'});
    if (installed.status !== 0) throw Error('could not install mutter');
  }
  result.mutter = spawnSync('mutter', ['--version'], {encoding: 'utf8'}).stdout.trim().split('\n')[0];

  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-mutter-'));
  fs.chmodSync(runtime, 0o700);
  const display = 'wayland-recovery';
  const base = {...process.env, XDG_RUNTIME_DIR: runtime};
  delete base.DISPLAY; delete base.WAYLAND_DISPLAY;
  const mutterLog = fs.openSync(path.join(out, 'mutter.log'), 'w');
  const mutter = spawn('mutter', ['--headless', '--wayland', '--no-x11', '--virtual-monitor', '1280x800',
    '--wayland-display', display], {env: base, stdio: ['ignore', mutterLog, mutterLog]});
  let browser;
  try {
    await until(() => fs.existsSync(path.join(runtime, display)), 'the Mutter socket', 20000);
    result.checks.push(`headless Mutter (${result.mutter}) is listening`);

    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-recovery-profile-'));
    const logFile = path.join(out, 'wayland.log');
    const browserLog = fs.openSync(logFile, 'w');
    // No --blanc-blocker-assets: a Prototype then can't start its blocker.
    browser = spawn(config.executable, [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
      '--ozone-platform=wayland', 'https://example.com/'], {
      env: {...base, WAYLAND_DISPLAY: display, XDG_SESSION_TYPE: 'wayland', WAYLAND_DEBUG: 'client'},
      stdio: ['ignore', browserLog, browserLog]});
    let exit = null;
    browser.on('exit', (code, signal) => { exit = {code, signal}; });
    const log = () => fs.readFileSync(logFile, 'utf8');

    await until(() => log().includes(`set_title("${TITLE}")`) || exit, `the "${TITLE}" dialog`, 90000);
    if (!log().includes(`set_title("${TITLE}")`)) throw Error(`the browser exited before the dialog: ${JSON.stringify(exit)}`);
    result.checks.push(`the "${TITLE}" dialog opened`);
    await pause(10000);

    const text = log();
    if (!/wl_registry#\d+\.global\(\d+, "gtk_shell1"/.test(text)) throw Error('the compositor is not Mutter (no gtk_shell1)');
    result.checks.push('the compositor advertised gtk_shell1, so it is Mutter');
    const sizes = toplevelSizes(text);
    result.sizes = sizes;
    const errors = protocolErrors(text);
    result.protocolErrors = errors;
    if (sizes.invalid.length) throw Error(`the dialog sent a maximum below its minimum: ${sizes.invalid.join('; ')}`);
    result.checks.push(`the dialog's size limits are valid (${sizes.calls.join(', ')})`);
    if (errors.length) throw Error(`Wayland protocol error: ${errors[0]}`);
    result.checks.push('no Wayland protocol error');
    if (exit) throw Error(`the browser exited: ${JSON.stringify(exit)}`);
    result.checks.push('the browser is still running 10 seconds after the dialog opened');
    result.status = 'passed';
  } catch (error) {
    result.error = String(error?.message ?? error);
    process.exitCode = 1;
  } finally {
    if (browser && browser.exitCode === null && browser.signalCode === null) {
      browser.kill('SIGTERM');
      await Promise.race([new Promise(resolve => browser.once('exit', resolve)), pause(10000)]);
      if (browser.exitCode === null && browser.signalCode === null) browser.kill('SIGKILL');
    }
    mutter.kill('SIGTERM');
    write();
    console.log(JSON.stringify({status: result.status, error: result.error, sizes: result.sizes?.calls}));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
