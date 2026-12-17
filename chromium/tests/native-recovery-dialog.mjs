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
// On a hosted Linux runner (needs mutter; on GitHub Actions it is installed):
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

async function main([configFile, out]) {
  if (!configFile || !out) throw Error('Usage: native-recovery-dialog.mjs <runtime-config.json> <out>');
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  fs.mkdirSync(out, {recursive: true});
  const result = {candidate: config.candidate, checks: [], status: 'failed'};
  const write = () => fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');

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
