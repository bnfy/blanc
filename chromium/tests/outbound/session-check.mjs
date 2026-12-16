// Is the window-server session fit for the outbound check? Run as blanc-test
// in the session the run will use (beta-root-remote.sh does, before the pf
// rule goes on, in the owner's session since 2026-12-14):
//   node session-check.mjs BROWSER_EXECUTABLE [SESSION_USER]
// It starts the browser once with a throwaway profile and times how long
// Chromium takes to write DevToolsActivePort, then quits it.
//
// Why (2026-12-06, the Chromium 160 move): a blanc-test session that had been
// logged in since a restart five days earlier made every app, Blanc Beta 159
// and 160 alike, wait about 30 s for its first WindowServer connection
// (NSApplication init -> SkyLight's session-port lookup). The controls then
// failed to launch within the fixture's 20 s and the run was void. After
// logging blanc-test out and in, the same builds started in 0.2 to 2 s.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';

export const SLOW_MS = 10000;
export const GIVE_UP_MS = 45000;

// sessionUser: whose window-server session the run uses (blanc-test's own
// when it's left out, as before 2026-12-14).
export function verdict(ms, sessionUser = null) {
  const where = sessionUser ? `as blanc-test in ${sessionUser}'s session` : 'in the blanc-test session';
  if (ms !== null && ms < SLOW_MS) return {ok: true, message: `A browser starts in ${ms} ms ${where}.`};
  const took = ms === null ? `didn't start within ${GIVE_UP_MS / 1000} s` : `took ${(ms / 1000).toFixed(1)} s to start`;
  return {ok: false, message: `A browser ${took} ${where} (a healthy session takes under 3 s). ` + (sessionUser
    ? `Check that ${sessionUser} is logged in on the Mac Studio's screen and the nightly suites draw there, then run this again; tell Claude if it stays slow.`
    : 'Log blanc-test out and back in (Screen Sharing works), switch the screen back to your account, then run this again.')};
}

async function timeLaunch(exe) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'session-check-'));
  const started = Date.now();
  const child = spawn(exe, [`--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run',
    '--no-default-browser-check', '--use-mock-keychain', '--disable-background-networking', 'about:blank'],
  {stdio: 'ignore'});
  let exited = false;
  child.on('exit', () => { exited = true; });
  let ms = null;
  while (!exited && Date.now() - started < GIVE_UP_MS) {
    if (fs.existsSync(path.join(profile, 'DevToolsActivePort'))) { ms = Date.now() - started; break; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  child.kill('SIGTERM');
  for (let i = 0; i < 50 && !exited; i++) await new Promise(resolve => setTimeout(resolve, 100));
  if (!exited) child.kill('SIGKILL');
  fs.rmSync(profile, {recursive: true, force: true});
  return ms;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const exe = process.argv[2];
  if (!exe || !fs.existsSync(exe)) { console.error('Usage: node session-check.mjs BROWSER_EXECUTABLE [SESSION_USER]'); process.exit(2); }
  const result = verdict(await timeLaunch(exe), process.argv[3] || null);
  (result.ok ? console.log : console.error)(result.message);
  process.exit(result.ok ? 0 : 1);
}
