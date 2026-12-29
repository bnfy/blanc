// A packaged release browser (Blanc Beta) for the outbound controls, driven
// over plain DevTools: no test hooks, which a beta compiles out. controls.mjs
// uses it with --browser APP, as beta-user.sh does since 2026-12-14: the run
// now uses the owner's window-server session, whose font service lists the
// owner's own fonts (Segoe UI among them, in a folder only the owner can
// read), and the Prototype, a build with DCHECKs on, stopped every renderer on
// "DCHECK failed: CanLoadInProcess(ct_font)". A release build has no such
// check. Same surface as NativeFixture where controls.mjs uses it: page,
// directory, targets(), close().
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {connect, waitFor} from '../lib/cdp.mjs';

// The first line of DevToolsActivePort, as a port number, or null.
export function debugPort(text) {
  const line = String(text).split('\n')[0].trim();
  if (!/^\d{1,5}$/.test(line)) return null;
  const port = Number(line);
  return port >= 1 && port <= 65535 ? port : null;
}

// The executable inside a macOS .app: Contents/MacOS/<CFBundleExecutable>,
// which for Blanc's apps is the bundle's name.
export function executableOf(app) {
  return path.join(app, 'Contents/MacOS', path.basename(app, '.app'));
}

export class ReleaseBrowser {
  async launch(app, extraArgs = []) {
    this.directory = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-release-browser-'));
    const profile = path.join(this.directory, 'profile');
    this.server = http.createServer((req, res) => { res.writeHead(200, {'content-type': 'text/html'}); res.end('<!doctype html><title>controls</title>Outbound controls'); });
    await new Promise(resolve => this.server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${this.server.address().port}/controls`;
    const log = fs.openSync(path.join(this.directory, 'browser.log'), 'w');
    this.child = spawn(executableOf(app), [`--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run',
      '--no-default-browser-check', '--use-mock-keychain', ...extraArgs, url], {stdio: ['ignore', log, log]});
    fs.closeSync(log);
    this.exited = false;
    this.child.on('exit', () => { this.exited = true; });
    const port = await waitFor(() => {
      if (this.exited) throw Error('the browser exited');
      try { return debugPort(fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8')); } catch { return null; }
    }, p => p !== null, 'debug port', 30000);
    this.targets = () => fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
    const target = await waitFor(async () => (await this.targets()).find(t => t.type === 'page' && t.url === url), t => !!t, 'the controls page', 30000);
    this.page = await connect(target);
    await waitFor(() => this.page.eval('document.readyState'), state => state === 'complete', 'the controls page to load', 30000);
    return this;
  }
  async close() {
    this.page?.close();
    if (this.child && !this.exited) {
      this.child.kill('SIGTERM');
      for (let i = 0; i < 100 && !this.exited; i++) await new Promise(resolve => setTimeout(resolve, 100));
      if (!this.exited) this.child.kill('SIGKILL');
    }
    await new Promise(resolve => this.server ? this.server.close(resolve) : resolve());
  }
}
