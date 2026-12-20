// A picture of the browser window as the screen shows it, native frame and
// caption buttons included, for captures on hosted Windows and Linux runners
// (the Mac composites its layers instead: window-snapshot.mjs). Windows
// copies the desktop (windows-desktop.mjs); Linux reads the X display with
// lib/x11-grab.py, so the runner needs no screenshot tool.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {desktopCapture} from './windows-desktop.mjs';
import {shippingPageUrl} from './page-shim.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

// The window's rectangle in screen pixels, from the active page's window.
export async function windowRect(fixture) {
  const snapshot = await fixture.snapshot();
  const active = snapshot.tabs.find(t => String(t.id) === String(snapshot.activeTabId));
  const target = (await fixture.targets()).find(t => t.type === 'page' && (t.url === active?.url || shippingPageUrl(t.url) === active?.url));
  if (!target) throw Error('No target for the active page ' + active?.url);
  const {windowId} = await fixture.browser.send('Browser.getWindowForTarget', {targetId: target.id});
  const {bounds} = await fixture.browser.send('Browser.getWindowBounds', {windowId});
  const scale = await fixture.host.eval('devicePixelRatio');
  return {left: Math.round(bounds.left * scale), top: Math.round(bounds.top * scale),
    width: Math.round(bounds.width * scale), height: Math.round(bounds.height * scale)};
}

// Clips a rectangle to an image of the given size.
export function clip(rect, width, height) {
  const left = Math.max(0, rect.left), top = Math.max(0, rect.top);
  return {left, top, width: Math.min(width, rect.left + rect.width) - left, height: Math.min(height, rect.top + rect.height) - top};
}

export async function screenCapture(fixture, file) {
  return captureRect(await windowRect(fixture), file);
}

// A rectangle of the screen, in its pixels.
export async function captureRect(rect, file) {
  if (process.platform === 'linux') {
    execFileSync('python3', [path.join(here, 'x11-grab.py'), file, String(Math.max(0, rect.left)), String(Math.max(0, rect.top)),
      String(rect.width), String(rect.height)], {stdio: ['ignore', 'ignore', 'inherit'], timeout: 60000});
    return;
  }
  if (process.platform !== 'win32') throw Error('Screen captures are for Windows and Linux; the Mac uses window-snapshot.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-screen-'));
  try {
    const {default: sharp} = await import('sharp');  // only here, so the Mac needs no sharp
    const whole = path.join(dir, 'desktop.png');
    desktopCapture(whole);
    const {width, height} = await sharp(whole).metadata();
    await sharp(whole).extract(clip(rect, width, height)).toFile(file);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}
